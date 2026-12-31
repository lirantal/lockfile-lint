---
"lockfile-lint": major
"lockfile-lint-api": major
---

Add opt-in GitHub dependency verification against the declared repository's default branch history. Enable `--validate-github-commits` to require full, integrated SHAs and fail on incomplete verification. The CLI now awaits validators. Existing public synchronous checks remain available. API consumers can use `ValidateGitHubCommit.validate()` online or `validateSync(lookup)` with trusted local evidence.
