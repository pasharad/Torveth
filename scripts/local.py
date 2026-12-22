"""Operate Torveth's single-user loopback development stack."""

import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BIN = ROOT / "bin"
DATA = Path(os.environ.get("TORVETH_LOCAL_DIR", BIN / "manual")).resolve()
DB = DATA / "postgres"
TEMPORAL = str(BIN / "temporal") if (BIN / "temporal").exists() else "temporal"
# (command, label, install hint) — one canonical prerequisite list shared by
# `make doctor`, `up()` enforcement, and the README first-run checklist.
PREREQUISITES = [
    ("python3", "Python 3", "install Python 3.12+ (python3.org or your package manager)"),
    ("node", "Node.js 22.12+ or 24 LTS", "brew install node, or download from nodejs.org"),
    ("npm", "npm (with Node.js)", "comes with Node.js from nodejs.org"),
    ("go", "Go 1.25+", "brew install go, or download from go.dev"),
    ("pg_ctl", "PostgreSQL tools (pg_ctl, initdb, createdb, psql)", "brew install postgresql@16 (provides all four)"),
    ("initdb", "PostgreSQL server tools", "brew install postgresql@16 (provides all four)"),
    ("createdb", "PostgreSQL client tools", "brew install postgresql@16 (provides all four)"),
    ("psql", "PostgreSQL client", "brew install postgresql@16 (provides all four)"),
    ("uv", "uv (Python environments)", "brew install uv, or see docs.astral.sh/uv"),
    ("openssl", "OpenSSL with -addext support", "brew install openssl"),
    (TEMPORAL, "Temporal CLI", "brew install temporal, or place the CLI at bin/temporal"),
]
ENV = dict(
    os.environ,
    PGHOST=str(DATA),
    PGPORT="55432",
    PGUSER="torveth",
    TORVETH_DATABASE_URL="postgres:///torveth",
    TORVETH_EINO_PORT="50052",
    TORVETH_LANGGRAPH_PORT="50051",
)
EXAMPLES = {
    "go-summary": [str(BIN / "go-summary")],
    "python-summary": [
        str(BIN / "interop/bin/python"),
        "-IB",
        "examples/plugins/python/summary.py",
    ],
}
SERVICES = {
    "temporal": [
        TEMPORAL,
        "server",
        "start-dev",
        "--ip",
        "127.0.0.1",
        "--headless",
        "--db-filename",
        str(DATA / "temporal.db"),
    ],
    "eino": [
        str(BIN / "eino-fixture"),
        "--port",
        "50052",
        "--database",
        str(DATA / "eino.db"),
    ],
    "langgraph": [
        str(BIN / "interop/bin/python"),
        "-IB",
        "contracts/interop_worker.py",
        "--port",
        "50051",
        "--database",
        str(DATA / "langgraph.sqlite"),
    ],
    **EXAMPLES,
    "worker": [str(BIN / "control"), "worker"],
    "gateway": [
        str(BIN / "control"),
        "gateway",
        str(DATA / "gateway.crt"),
        str(DATA / "gateway.key"),
    ],
    "runner": [
        str(BIN / "runner"),
        "--credential",
        str(DATA / "runner.json"),
        "--ca",
        str(DATA / "gateway.crt"),
    ],
    "api": [str(BIN / "control"), "serve"],
    "studio": [
        "node",
        "node_modules/vite/bin/vite.js",
        "preview",
        "--host",
        "127.0.0.1",
        "--port",
        "5173",
        "--strictPort",
    ],
}


def run(*args, **opts):
    return subprocess.run(args, check=True, env=ENV, **opts)


def process(pid):
    return subprocess.run(
        ["ps", "-p", str(pid), "-o", "lstart=", "-o", "command="],
        check=False,
        capture_output=True,
        text=True,
    ).stdout.strip()


def active(name):
    path = DATA / (name + ".pid")
    if not path.exists():
        return None
    pid, identity = json.loads(path.read_text())
    return pid if pid > 1 and identity and process(pid) == identity else None


def pg_running():
    return (
        DB.exists()
        and subprocess.run(
            ["pg_ctl", "-D", DB, "status"], stdout=subprocess.DEVNULL, check=False
        ).returncode
        == 0
    )


def wait_for(check, description):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        try:
            if check():
                return
        except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass
        time.sleep(0.25)
    raise RuntimeError(f"{description} timed out; see {DATA}")


def stop(name):
    if name == "postgres":
        if pg_running():
            run("pg_ctl", "-D", DB, "stop", "-m", "fast", "-w")
        return
    pid = active(name)
    if pid:
        os.kill(pid, signal.SIGTERM)
        wait_for(lambda: not active(name), "stopping " + name)
    (DATA / (name + ".pid")).unlink(missing_ok=True)


def launch(name):
    with (DATA / (name + ".log")).open("ab") as log:
        child = subprocess.Popen(
            SERVICES[name],
            cwd=ROOT / "frontend" if name == "studio" else ROOT,
            env=ENV,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    identity = process(child.pid)
    if not identity or child.poll() is not None:
        raise RuntimeError(f"{name} failed to start; see {log.name}")
    (DATA / (name + ".pid")).write_text(json.dumps([child.pid, identity]))
    return child


def ready(url):
    with urllib.request.urlopen(url, timeout=2) as response:
        return response.status == 200


def version_of(command):
    try:
        args = ["version"] if Path(command).name == "go" else ["--version"]
        out = subprocess.run(
            [command, *args], capture_output=True, text=True, timeout=5
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    line = (out.stdout or out.stderr).strip().splitlines()
    return (" " + line[0].strip()[:60]) if line else ""


def doctor():
    missing = []
    for command, label, hint in PREREQUISITES:
        found = shutil.which(command)
        if found:
            print(f"ok       {label}{version_of(command)}")
        else:
            missing.append(label)
            print(f"MISSING  {label} — install: {hint}")
    interop = BIN / "interop/bin/python"
    note = "present (stacks will reuse it)" if interop.exists() else "absent (created on first make up)"
    print(f"info     Python interop environment: {note}")
    if missing:
        print(f"\n{len(missing)} prerequisite(s) missing; fix the lines above, then run make up.")
        sys.exit(1)
    print("\nAll prerequisites present; run make up (or make sdk-up).")


def reset_data():
    if os.environ.get("TORVETH_CONFIRM_RESET") != "1":
        sys.exit(
            "Refusing to delete local data without confirmation. "
            "Re-run with TORVETH_CONFIRM_RESET=1 make reset to wipe "
            f"{DATA} (PostgreSQL cluster, owner token, workspaces, runners) and start clean."
        )
    if DATA in (ROOT, Path("/")) or not DATA.exists():
        sys.exit(f"Refusing to reset unexpected path: {DATA}")
    shutil.rmtree(DATA)
    print(f"Local data deleted: {DATA}. Run make up for a fresh stack.")


def status_counts():
    if not pg_running():
        return
    try:
        out = run(
            "psql",
            "-d",
            "torveth",
            "-Atc",
            "SELECT (SELECT count(*) FROM workspaces) || ' workspaces, ' || "
            "(SELECT count(*) FROM principals) || ' principals'",
            capture_output=True,
            text=True,
        ).stdout.strip()
    except Exception:
        return
    if out:
        print(f"data     {out} in {DATA} (make reset wipes this)")


def ensure_credential_key():
    path = DATA / "credential.key"
    if not path.exists():
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            os.write(fd, os.urandom(32))
        finally:
            os.close(fd)
        print(f"Generated credential encryption key: {path}")
    if "TORVETH_CREDENTIAL_KEY" not in os.environ:
        ENV["TORVETH_CREDENTIAL_KEY_FILE"] = str(path)
    print(
        f"Credential key: {path} — back it up with {DATA}; losing it means "
        "stored provider credentials must be recreated. Set "
        "TORVETH_CREDENTIAL_KEY to override."
    )


def install_examples():
    run(
        "uv", "pip", "install", "--python", BIN / "interop/bin/python", "--no-deps", "."
    )
    run("go", "build", "-o", BIN / "go-summary", "./examples/plugins/go")
    ports = json.loads(ENV.get("TORVETH_PLUGIN_PORTS") or "{}")
    for port, (name, cmd) in enumerate(EXAMPLES.items(), 50153):
        raw = run(*cmd, capture_output=True).stdout
        descriptor = json.dumps(
            json.loads(raw)["manifest"],
            sort_keys=True,
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode()
        ports["sha256:" + hashlib.sha256(descriptor).hexdigest()] = str(port)
        package = DATA / (name + ".json")
        package.write_bytes(raw)
        print(f"Import in Studio: {package}")
        SERVICES[name] = [
            *cmd,
            "--port",
            str(port),
            "--database",
            str(DATA / (name + ".db")),
        ]
    ENV["TORVETH_PLUGIN_PORTS"] = json.dumps(ports)


def up(examples=False):
    if any(active(name) for name in SERVICES):
        raise RuntimeError("Stack already started; use make status or make down first")
    for command, label, hint in PREREQUISITES:
        if not shutil.which(command):
            raise RuntimeError(f"Missing prerequisite: {label} — install: {hint}. Run make doctor for the full list.")
    if not (BIN / "interop/bin/python").exists():
        run("uv", "venv", "--python", "3.12", BIN / "interop")
    run(
        "uv",
        "pip",
        "install",
        "--python",
        BIN / "interop/bin/python",
        "-r",
        "contracts/requirements-interop.txt",
        "-r",
        "contracts/requirements-runner.txt",
    )
    if not (DATA / "gateway.crt").exists():
        run(
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "ec",
            "-pkeyopt",
            "ec_paramgen_curve:P-256",
            "-nodes",
            "-days",
            "365",
            "-subj",
            "/CN=Torveth local execution gateway",
            "-addext",
            "subjectAltName=IP:127.0.0.1",
            "-keyout",
            DATA / "gateway.key",
            "-out",
            DATA / "gateway.crt",
        )
    for target in ["control", "eino-fixture", "runner"]:
        run("go", "build", "-o", BIN / target, "./cmd/" + target)
    if examples:
        install_examples()
    run("npm", "ci", "--no-audit", "--no-fund", cwd=ROOT / "frontend")
    run("npm", "run", "build", cwd=ROOT / "frontend")
    if not DB.exists():
        run(
            "initdb",
            "-D",
            DB,
            "--auth-local=trust",
            "--auth-host=reject",
            "--no-locale",
            "-E",
            "UTF8",
            "-U",
            "torveth",
        )
    started = []
    try:
        if not pg_running():
            run(
                "pg_ctl",
                "-D",
                DB,
                "-l",
                DATA / "postgres.log",
                "-o",
                f"-k '{DATA}' -h '' -p 55432",
                "start",
                "-w",
            )
            started.append("postgres")
        exists = run(
            "psql",
            "-d",
            "postgres",
            "-Atc",
            "SELECT 1 FROM pg_database WHERE datname='torveth'",
            capture_output=True,
        ).stdout
        if not exists.strip():
            run("createdb", "torveth")
        ensure_credential_key()
        run(BIN / "control", "migrate")
        if not (DATA / "owner.json").exists():
            owner = run(
                BIN / "control", "provision", "local-owner", capture_output=True
            )
            (DATA / "owner.json").write_bytes(owner.stdout)
        children = []
        for name in SERVICES:
            if name in EXAMPLES and not examples:
                continue
            if name == "runner" and not (DATA / "runner.json").exists():
                continue
            child = launch(name)
            started.append(name)
            children.append(child)
            if name == "temporal":
                wait_for(
                    lambda: (
                        run(
                            TEMPORAL,
                            "operator",
                            "cluster",
                            "health",
                            capture_output=True,
                            timeout=3,
                        ).returncode
                        == 0
                    ),
                    "Temporal",
                )
        for url in ["http://127.0.0.1:8080/ready", "http://127.0.0.1:5173/"]:
            wait_for(lambda url=url: ready(url), url)
        if any(child.poll() is not None for child in children):
            raise RuntimeError("A service exited; check make logs")
        print(f"Studio: http://127.0.0.1:5173/  Local credentials: {DATA}/owner.json")
    except BaseException:
        for name in reversed(started):
            stop(name)
        raise


if __name__ == "__main__":
    os.chdir(ROOT)
    os.umask(0o077)
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    if DATA.stat().st_uid != os.getuid() or DATA.stat().st_mode & 0o077:
        sys.exit(
            "The local data directory must be private and owned by the current user"
        )
    names = ["postgres", *SERVICES]
    if sys.argv[1] == "doctor":
        doctor()
    elif sys.argv[1] == "reset":
        if os.environ.get("TORVETH_CONFIRM_RESET") != "1":
            reset_data()  # exits with the confirmation instructions
        for name in reversed(names):
            stop(name)
        reset_data()
    elif sys.argv[1] in ("up", "sdk-up"):
        up(sys.argv[1] == "sdk-up")
    elif sys.argv[1] == "enroll":
        if not active("gateway") or not all(
            os.environ.get(k) for k in ("WORKSPACE", "TARGET", "ENDPOINT")
        ):
            sys.exit(
                "Start with make up; pass WORKSPACE, TARGET and ENDPOINT to make enroll"
            )
        with (DATA / "runner.json").open("xb") as output:
            try:
                run(
                    BIN / "control",
                    "enroll",
                    os.environ["WORKSPACE"],
                    "local",
                    os.environ["TARGET"],
                    "local",
                    os.environ["ENDPOINT"],
                    stdout=output,
                )
            except subprocess.CalledProcessError:
                (DATA / "runner.json").unlink()
                sys.exit("Enrollment failed; verify the workspace and target")
        launch("runner")
        print(
            "Runner enrolled and starting. It reports a heartbeat within a few "
            "seconds and then shows Online under Studio → Runners (the list "
            "refreshes every 10 seconds). Next: create the environment in "
            "Studio, then start an authorized run."
        )
    elif sys.argv[1] == "down":
        for name in reversed(names):
            stop(name)
    elif sys.argv[1] == "status":
        for name in names:
            print(
                name,
                "running"
                if (pg_running() if name == "postgres" else active(name))
                else "stopped",
            )
        status_counts()
    elif sys.argv[1] == "logs":
        for path in sorted(DATA.glob("*.log")):
            print(path.name, flush=True)
            run("tail", "-n", "15", path)
