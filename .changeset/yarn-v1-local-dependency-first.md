---
"lockfile-lint": patch
"lockfile-lint-api": patch
---

Accept Yarn v1 lockfiles whose first entry is a local dependency (`file:`, `link:` or a path), which has no `resolved` field.
