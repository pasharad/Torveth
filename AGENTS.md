# Torveth development workflow

- Never implement changes on `main`. Start each milestone on a new `milestone/<name>` branch from the latest `origin/main` before editing files.
- If a milestone depends on an unmerged milestone, branch from that milestone and target it in the pull request. Retarget to `main` after the dependency merges.
- Run the relevant checks, review the diff, commit the milestone, push its branch and open a GitHub pull request with the scope and verification results. Return its URL.
- Leave merging to the maintainer.
