# Investigating and verifying GitHub dependencies

[Issue #212](https://github.com/lirantal/lockfile-lint/issues/212) requested detection of
commits that resolve under an upstream GitHub URL but exist only in its fork network.
This is a new trust policy. Existing validators check hosts, schemes, exact URLs,
registry names and integrity metadata. None of those checks establishes ancestry.

## Incident evidence

[TanStack's May 2026 postmortem](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem)
identifies 84 compromised versions across 42 packages. It records the following
optional dependency and identifies the payload commit as an orphan in the fork
network. A Git dependency's `prepare` step could run during installation.

```json
{
  "optionalDependencies": {
    "@tanstack/setup": "github:tanstack/router#79ac49eedf774dd4b0cfa308722bc463cfe5885c"
  }
}
```

This excerpt is historical evidence. Do not install it. The incident report establishes
the historical state. The commit's present availability may change as forks disappear.
See also the [incident analysis cited in the issue](https://snyk.io/blog/tanstack-npm-packages-compromised/).

## Local reproduction before the feature

At [4aa803a](https://github.com/lirantal/lockfile-lint/tree/4aa803a83206fffeb56ba013a27e186d5f2cb4e9)
(CLI 5.1.0, API 5.10.0, Node 24.19.0), synthetic npm v3 lockfiles used a registry
parent with a syntactically complete SHA-512 digest, the declaration above, and
one of three representations for the optional child. Only the linter read the files.
The investigation did not install the dependency or execute the payload.

| Child representation | `--allowed-hosts npm` | `--validate-https` | GitHub hosts allowed with strict integrity |
| --- | --- | --- | --- |
| `git+ssh://git@github.com/tanstack/router.git#<sha>` | failed | failed | passed |
| `https://codeload.github.com/tanstack/router/tar.gz/<sha>` | failed | passed | passed |
| Declaration only, no resolved child | passed | passed | passed |

The third policy used `--allowed-hosts npm github.com codeload.github.com --validate-integrity-strict`.
Direct API checks with `ValidateHost` and strict `ValidateIntegrity` also passed.
The pinned Git exemptions in [IntegrityPolicy](../packages/lockfile-lint-api/src/common/IntegrityPolicy.js)
are intentional. Normalization also drops the npm root and optional declarations.
The new parser option collects sources before flattening, without adding synthetic
packages to existing checks.

To repeat the declaration-only case safely, run these commands from the repository
root using the [synthetic fixture](../packages/lockfile-lint/__tests__/fixtures/github-policy/package-lock.json).
The first passes. The second rejects the branch name locally without a network request.

```sh
fixture=packages/lockfile-lint/__tests__/fixtures/github-policy/package-lock.json
node packages/lockfile-lint/bin/lockfile-lint.js --path "$fixture" --allowed-hosts npm
node packages/lockfile-lint/bin/lockfile-lint.js --path "$fixture" --allowed-hosts npm --validate-github-commits
```

## Decision and evidence required

Use the branch GitHub identifies as the upstream default, including `master`
or a custom name. A tag with the same name, another branch or a pull request
alone cannot establish ancestry. A GitHub commit lookup, a
signature, a full SHA and successful download each answer different questions.

1. Require a 40-hex pin for each recognized GitHub source, including declarations.
2. Read `default_branch` from [repository metadata](https://docs.github.com/en/rest/repos/repos#get-a-repository).
   [Read the exact branch ref](https://docs.github.com/en/rest/git/refs#get-a-reference)
   under `refs/heads/`, preserving slash-separated names. Check the returned name
   and object type. Cache the branch and tip SHA together per host and repository
   for this validation, including failed lookups. The next run refreshes them.
   Missing metadata fails verification without guessing a branch.
3. Accept equality. Otherwise [compare](https://docs.github.com/en/rest/commits/commits#compare-two-commits)
   `candidate...tip` with immutable IDs. Require the returned base to match the
   candidate. The candidate is an ancestor exactly when the merge base equals it.
   This avoids walking paginated commit lists or racing a moving branch.
4. Report a different merge base as `UNREACHABLE`. Missing or unusable evidence,
   including an HTTP 404 for a private repository or a missing comparison, is
   `UNVERIFIABLE`. Both fail CI. Neither is proof of malicious intent.

The [LavaMoat suggestion](https://github.com/lirantal/lockfile-lint/issues/212#issuecomment-4429160084)
provided useful prior art. Version 1.0.5 of
[`@lavamoat/git-safe-dependencies`](https://www.npmjs.com/package/@lavamoat/git-safe-dependencies/v/1.0.5)
checked branch or tag presence via GitHub's web `branch_commits` route.
The documented REST endpoints let us enforce a specific branch anonymously
for public repositories and use credentials for private repositories.

## Risks and limits

- Run from trusted tooling and configuration **before installation**. Generating a
  lockfile with an unsafe install can already execute code. A lockfile cannot
  expose sources missing from it, registry payload contents or arbitrary script downloads.
- Ancestry includes direct pushes and all parents of real merges. It cannot prove
  review, authorship, signature validity, repository ownership or code safety.
  A declared attacker-owned repository can have its own default branch. Keep host and
  exact source restrictions where appropriate. Teams that forbid Git should
  retain that policy.
- Squash merges, rebases, deleted branches and force pushes can leave legitimate
  original SHAs outside the default branch. Pin the integrated SHA. Results describe the tip
  observed during that run. A tag pointing to a valid ancestor still fails as
  a dependency specifier because tags can move.
- Coverage is limited to recognized sources in npm, Yarn and pnpm lockfiles.
  For pnpm 9.x lockfile format, only explicit package resolutions are checked.
  Importers and snapshots do not supply additional sources. Implicit registry
  entries contribute to the skipped count. npm's
  nonempty `packages` table takes precedence over the legacy tree. Yarn selectors
  alone, nested protocols such as patches, mirrors, nonstandard URL forms,
  indirect redirects and Git hosts outside the configured scope can escape
  recognition. Keep independent host and scheme checks enabled.
- Each online run discloses repository names and pins to the relevant API.
  Timeouts, service availability, token permissions, large comparisons and
  [rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
  can block a build. No network request occurs for this check unless enabled.
  Use trusted environment values, never endpoints supplied by a lockfile.
- Tests mock HTTP and time. See the [source cases](../packages/lockfile-lint-api/__tests__/githubSource.test.js),
  [verification tests](../packages/lockfile-lint-api/__tests__/githubCommit.test.js)
  and [CLI regressions](../packages/lockfile-lint/__tests__/githubCommit.test.js).
  A separate anonymous smoke check verified the known ancestor `4aa803a`
  against this repository's main tip `2ffd696`. Live default branch checks
  accepted `octocat/Hello-World`'s `master` tip and rejected feature commit
  `ce7420d` outside this repository's `main`. Enterprise tests simulated HTTP responses.

See [CLI configuration](../packages/lockfile-lint/README.md#github-commit-verification)
and [API usage](../packages/lockfile-lint-api/README.md#github-commit-verification).
Terminal presentation improvements are tracked separately in [#259](https://github.com/lirantal/lockfile-lint/issues/259).
