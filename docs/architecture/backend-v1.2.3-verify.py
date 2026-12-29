#!/usr/bin/env python3
"""Backend v1.2.3 static consistency checks (documentation-level only).

Run from the repository root:
    python3 -I docs/architecture/backend-v1.2.3-verify.py

This script performs STATIC checks over the Markdown documents only. It does
not execute PostgreSQL, application tests, or OpenAPI validation. Exit code 0
means every static check passed.
"""
import os
import re
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
V123_DOCS = [
    "backend-adrs.md",
    "backend-api-contracts.md",
    "backend-domain-design.md",
    "backend-domain-mapping.md",
    "backend-execution-design.md",
    "backend-final-report.md",
    "backend-integration-design.md",
    "backend-implementation-plan.md",
]
EXTRA_DOCS = [
    "backend-v1.2.2-change-log.md",
    "backend-v1.2.2-findings-matrix.md",
    "backend-v1.2.2-ux-impact.md",
    "backend-v1.2.2-open-product-decisions.md",
    "backend-v1.2.3-change-log.md",
    "backend-v1.2.3-findings-matrix.md",
    "backend-v1.2.3-final-report.md",
]


def read(name):
    with open(os.path.join(BASE, name), encoding="utf-8") as fh:
        return fh.read()


def main():
    docs = {}
    missing = []
    for name in V123_DOCS + EXTRA_DOCS:
        path = os.path.join(BASE, name)
        if os.path.exists(path):
            docs[name] = read(name)
        else:
            missing.append(name)
    errors = []
    notes = []

    if missing:
        errors.append("missing documents: " + ", ".join(missing))

    dd = docs.get("backend-domain-design.md", "")
    api = docs.get("backend-api-contracts.md", "")
    adr = docs.get("backend-adrs.md", "")
    execd = docs.get("backend-execution-design.md", "")
    integ = docs.get("backend-integration-design.md", "")
    plan = docs.get("backend-implementation-plan.md", "")
    final = docs.get("backend-final-report.md", "")

    # 1. Capability registry and matrix
    m = re.search(r"### 12\.1 Canonical Capability Registry.*?\n(\| ID \|.*?)\n\n", dd, re.S)
    registry = set(re.findall(r"^\| `([^`]+)`", m.group(1), re.M)) if m else set()
    if len(registry) < 30:
        errors.append(f"capability registry has {len(registry)} rows (expected >= 30)")
    for required in ["decision.propose", "failure.propose", "failure.classify", "qa.decide",
                     "evidence.override", "evidence.retention", "workspace.principals",
                     "report.generate", "requirement.manage", "workspace.audit"]:
        if required not in registry:
            errors.append(f"registry missing capability {required}")
    mm = re.search(r"### 12\.2 Six-role default matrix.*?\n(\| Capability \|.*?)\n\n", dd, re.S)
    matrix = set(re.findall(r"^\| `([^`]+)`", mm.group(1), re.M)) if mm else set()
    if matrix != registry:
        errors.append(f"role matrix != registry: {sorted(registry ^ matrix)}")

    # 2. Every API AuthZ first token is a registered capability
    for line in api.splitlines():
        if "AuthZ" in line:
            toks = re.findall(r"`([a-z_]+\.[a-z_]+)`", line)
            if toks and toks[0] not in registry:
                # AuthZ lines may start with a non-capability phrase; only flag
                # if the line begins with AuthZ: `token`
                if re.search(r"AuthZ[^`]*`" + re.escape(toks[0]) + r"`", line):
                    errors.append(f"API AuthZ capability not in registry: {toks[0]} :: {line[:100]}")

    # 3. Canonical endpoint paths
    if "failures/{failure}/classifications" not in api:
        errors.append("canonical failure classification path missing from API")
    if "failures/{failure}/classification`" in api:
        errors.append("singular /classification endpoint still present in API")
    if "W/me/permissions" in api and "No `W/me/permissions` route exists" not in api:
        errors.append("W/me/permissions route still documented as canonical")
    if "GET P/me/permissions" not in api:
        errors.append("GET P/me/permissions route missing")
    if "POST `P/evidence/uploads/{id}/abort`" not in api:
        errors.append("evidence upload abort endpoint missing from API")
    if "replace=true" not in api:
        errors.append("evidence chunk replacement (?replace=true) missing from API")

    # 4. Defect transition matrix: every edge has a capability; no broad category wording
    for edge in ["in_progress | deferred", "confirmed | in_progress", "open | confirmed",
                 "rejected | open", "closed | open"]:
        if edge not in dd:
            errors.append(f"defect transition edge missing in Domain Design: {edge}")
    if "in_progress | deferred | `defect.manage`" not in dd:
        errors.append("in_progress -> deferred must be defect.manage in Domain Design")
    if "capability depends on the edge (`defect.confirm` or `defect.manage`, below)" in api:
        errors.append("API still uses the old broad defect capability wording")

    # 5. Evidence scope authorization: every scope_kind in DDL has a resolver row
    scope = re.search(r"scope_kind text NOT NULL CHECK\(scope_kind IN \(([^)]*)\)\)", dd)
    scope_kinds = set(re.findall(r"'([a-z_]+)'", scope.group(1))) if scope else set()
    resolver = re.search(r"Scope-to-authorization resolver.*?\n(\| Scope kind \|.*?)\n\n", dd, re.S)
    resolver_kinds = set(re.findall(r"^\| `([a-z_]+)`", resolver.group(1), re.M)) if resolver else set()
    if scope_kinds != resolver_kinds:
        errors.append(f"evidence scope resolver mismatch: ddl={sorted(scope_kinds)} resolver={sorted(resolver_kinds)}")

    # 6. Actor attribution: 422 only, never "ignored"
    if "Also returned for `actor.forbidden_field` misuse" in api:
        errors.append("403 still claims actor.forbidden_field")
    if "Client-supplied actor fields are ignored" in api:
        errors.append("API still says actor fields are ignored")
    if "client-supplied `actor_type` is ignored" in dd:
        errors.append("Domain Design still says actor_type is ignored")
    if "422 `actor.forbidden_field`" not in api:
        errors.append("API missing 422 actor.forbidden_field")

    # 7. Migrations
    if "016_admin_step_types.sql" not in dd:
        errors.append("baseline migration 016 reference missing")
    for mig in ["017_tasks_cycles_grants.sql", "018_test_assets.sql", "019_manual_evidence.sql",
                "020_quality.sql", "021_teams_reports.sql", "022_integrations.sql"]:
        if mig not in dd or mig not in plan:
            errors.append(f"migration {mig} missing in Domain Design or Plan")

    # 8. Product decisions and metrics
    if "Draft / Pending Product Sign-off" not in final:
        errors.append("Final Report no longer marks metrics Draft / Pending Product Sign-off")
    for name in ["Requirement Design Coverage", "Requirement Execution Coverage", "Test Case Traceability",
                 "Test Execution Rate", "Pass Rate", "Evidence Completeness", "Retry Recovery Rate",
                 "Flaky Test Rate", "Defect Yield"]:
        if name not in final or name not in dd:
            errors.append(f"metric missing: {name}")
    open_doc = docs.get("backend-v1.2.2-open-product-decisions.md", "")
    if "PD-FC-1" not in open_doc or "OPEN" not in open_doc:
        errors.append("PD-FC-1 open decision record missing")

    # 9. Lock order consistency (R1)
    if "Global lock acquisition order (normative; every operation below acquires locks in exactly this order)" not in dd:
        errors.append("Domain Design lock order table missing")
    if "Task row" not in dd or "Run membership advisory lock" not in dd:
        errors.append("Domain Design lock order steps missing")
    if "lock task FOR SHARE" not in execd:
        errors.append("Execution Design Run start does not lock task FOR SHARE first")
    if "lock cycle FOR UPDATE" not in execd:
        errors.append("Execution Design Run start does not mention cycle FOR UPDATE")
    if "Concurrency scenario matrix" not in dd:
        errors.append("Domain Design concurrency scenario matrix missing")

    # 10. Requirement inventory immutability (R7)
    for token in ["guard_requirement_inventory_update", "requirement_inventory_no_delete",
                  "immutable_rii", "requirement_inventories_one_active", "guard_requirement_item_insert"]:
        if token not in dd:
            errors.append(f"requirement inventory immutability token missing: {token}")

    # 11. Integration refresh deterministic response (R8)
    if "reused" not in integ or "FOR UPDATE" not in integ:
        errors.append("Integration Design manual refresh transaction/response missing")
    if "200 `{\"job_id\"" not in integ and "reused:true" not in integ:
        errors.append("Integration Design manual refresh reused response missing")

    # 12. Version labels
    for name in V123_DOCS:
        if "v1.2.3" not in docs.get(name, ""):
            errors.append(f"{name} header not labelled v1.2.3")

    # 13. Static DDL inspection (tables, FKs, key sets, balanced parens)
    sql = "\n".join(re.findall(r"```sql\n(.*?)```", dd + "\n" + integ, re.S))
    sql_nc = re.sub(r"--[^\n]*", "", sql)
    for block in re.findall(r"```sql\n(.*?)```", dd + "\n" + integ, re.S):
        if block.count("(") != block.count(")"):
            errors.append("unbalanced parentheses in a SQL block")
        if block.count("$$") % 2:
            errors.append("unbalanced $$ in a SQL block")
    parts, cur, ind, ins = [], "", False, False
    i = 0
    while i < len(sql_nc):
        if sql_nc[i:i + 2] == "$$" and not ins:
            ind = not ind
            cur += "$$"
            i += 2
            continue
        ch = sql_nc[i]
        if ch == "'" and not ind:
            ins = not ins
        if ch == ";" and not ind and not ins:
            parts.append(cur)
            cur = ""
            i += 1
            continue
        cur += ch
        i += 1
    tables = {}
    for st in parts:
        tm = re.search(r"CREATE TABLE (\w+)\s*\((.*)\)\s*$", st.strip(), re.S)
        if not tm:
            continue
        name, body = tm.group(1), tm.group(2)
        depth, items, cur, ins = 0, [], "", False
        for ch in body:
            if ch == "'":
                ins = not ins
            if not ins:
                if ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                elif ch == "," and depth == 0:
                    items.append(cur)
                    cur = ""
                    continue
            cur += ch
        items.append(cur)
        cols, keys, fks = set(), [], []
        for it in items:
            t = it.strip()
            for km in re.finditer(r"(PRIMARY KEY|UNIQUE)\s*\(([^)]*)\)", t):
                keys.append(tuple(x.strip() for x in km.group(2).split(",")))
            for fm in re.finditer(r"FOREIGN KEY\s*\(([^)]*)\)\s*REFERENCES\s+(\w+)\s*\(([^)]*)\)", t):
                fks.append(([x.strip() for x in fm.group(1).split(",")], fm.group(2),
                            [x.strip() for x in fm.group(3).split(",")]))
            if not re.match(r"^(PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK|CONSTRAINT)\b", t):
                cm = re.match(r"^(\w+)\s+", t)
                if cm:
                    cols.add(cm.group(1))
        tables[name] = {"cols": cols, "keys": keys, "fks": fks}
    for st in parts:
        am = re.search(r"ALTER TABLE (\w+) ADD CONSTRAINT \w+ FOREIGN KEY\(([^)]*)\) REFERENCES (\w+)\(([^)]*)\)", st, re.S)
        if am and am.group(1) in tables:
            tables[am.group(1)]["fks"].append(([x.strip() for x in am.group(2).split(",")], am.group(3),
                                               [x.strip() for x in am.group(4).split(",")]))
    for um in re.finditer(r"CREATE UNIQUE INDEX \w+ ON (\w+)\(([^)]*)\)", sql_nc):
        if um.group(1) in tables:
            tables[um.group(1)]["keys"].append(tuple(x.strip() for x in um.group(2).split(",")))
    external = {"workspaces": {"id"}, "principals": {"id"}, "members": {"workspace", "actor"},
                "projects": {"workspace", "id"}, "runs": {"workspace", "project", "id"},
                "versions": {"workspace", "project", "id"}, "agents": {"workspace", "id"},
                "credentials": {"workspace", "id"}}
    fk_count = 0
    for name, t in tables.items():
        for src, ref, refcols in t["fks"]:
            fk_count += 1
            for x in src:
                if x not in t["cols"]:
                    errors.append(f"{name}: FK column {x} not defined")
            if ref in tables:
                for x in refcols:
                    if x not in tables[ref]["cols"]:
                        errors.append(f"{name}: FK references {ref}.{x} (undefined)")
                if not any(set(refcols) == set(k) for k in tables[ref]["keys"]):
                    errors.append(f"{name}: FK target {ref}({','.join(refcols)}) has no matching PK/UNIQUE")
            elif ref in external:
                for x in refcols:
                    if x not in external[ref]:
                        errors.append(f"{name}: external FK target {ref}.{x} unknown")
            else:
                errors.append(f"{name}: unknown FK target table {ref}")
    notes.append(f"static DDL: {len(tables)} tables, {fk_count} FKs checked")

    # 14. Registry usage: decision.propose in matrix/API/plan
    if "decision.propose" not in matrix:
        errors.append("decision.propose missing from role matrix")
    if "decision.propose" not in api:
        errors.append("decision.propose missing from API contracts")

    print("Backend v1.2.3 static verification")
    for n in notes:
        print("  note:", n)
    if errors:
        print("FAILED (%d):" % len(errors))
        for e in errors:
            print("  -", e)
        return 1
    print("PASSED: all static checks green (documentation-level only; no PostgreSQL, runtime or OpenAPI validation performed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
