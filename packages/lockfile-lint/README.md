<p align="center"><h1 align="center">
lockfile-lint

</h1>

<p align="center">
  A CLI to lint a lockfile for security policies
</p>

<p align="center">
<a href="https://www.npmjs.org/package/lockfile-lint"><img src="https://badgen.net/npm/v/lockfile-lint" alt="npm version"/></a>
  <a href="https://www.npmjs.org/package/lockfile-lint"><img src="https://badgen.net/npm/license/lockfile-lint" alt="license"/></a>
  <a href="https://www.npmjs.org/package/lockfile-lint"><img src="https://badgen.net/npm/dt/lockfile-lint" alt="downloads"/></a>
  <a href="https://travis-ci.org/lirantal/lockfile-lint"><img src="https://badgen.net/travis/lirantal/lockfile-lint" alt="build"/></a>
  <a href="https://codecov.io/gh/lirantal/lockfile-lint"><img src="https://badgen.net/codecov/c/github/lirantal/lockfile-lint" alt="codecov"/></a>
<a href="https://snyk.io/test/npm/lockfile-lint"><img src="https://snyk.io/test/npm/lockfile-lint/badge.svg" alt="Known Vulnerabilities" data-canonical-src="https://snyk.io/test/npm/lockfile-lint" style="max-width:100%;"></a>
  <a href="https://github.com/nodejs/security-wg/blob/main/processes/responsible_disclosure_template.md"><img src="https://img.shields.io/badge/Security-Responsible%20Disclosure-yellow.svg" alt="Security Responsible Disclosure" /></a>
</p>

# About

A CLI tool to lint a lockfile for security policies

# Install

```bash
npm install --save lockfile-lint
```

# Usage

`lockfile-lint` can be installed per a project scope, or globally and exposes a `lockfile-lint` executable that should be practiced during builds, CIs, and general static code analysis procedures to ensure that lockfiles are kept up to date with pre-defined security and usage policies.

```bash
lockfile-lint --type <yarn|npm|pnpm> --path <path-to-lockfile> --validate-https --allowed-hosts <host-to-match> --allowed-urls <urls-to-match>
```

Supported lockfiles:
- npm's `package-lock.json` and `npm-shrinkwrap.json`
- yarn's `yarn.lock`
- pnpm's `pnpm-lock.yaml` (lockfile format 9.x)

## pnpm

```bash
lockfile-lint --path pnpm-lock.yaml --validate-integrity-strict
lockfile-lint --path custom.yaml --type pnpm --allowed-hosts npm --validate-https
```

The CLI checks each entry in the `packages` table once per policy. It does
not resolve importer aliases, read registry configuration or fetch packages.
Host, HTTPS, scheme, URL and package-name policies skip registry entries
without a recorded URL. The CLI reports the count once per file on stderr.
This warning alone leaves the exit code at zero, even if every URL was implicit.
Integrity checks still run when requested.

To record registry tarball URLs with pnpm 12, set `lockfileIncludeTarballUrl: true`
in `pnpm-workspace.yaml` and regenerate the lockfile. Review the resulting URLs
before committing. Check your registry configuration separately.

Strict integrity requires a complete SHA-512 digest for registry packages,
tarballs (including local archives) and binaries. Typed local directories and
Git repositories pinned to a full commit are exempt. For projects that allow
local directories or local Git repositories, use `--allowed-schemes https: file:`.
The `--validate-https` policy rejects both kinds of `file:` sources.

The CLI parses a lockfile only when a validation policy is enabled through
flags or configuration. With a policy enabled, unsupported versions, duplicate
keys, multiple YAML documents and unsupported resolution types cause a
parsing error and exit code 1.

# Example

An example of running the linter with debug output for a yarn lockfile and asserting that all resources are using the official npm registry as source for packages:

```bash
DEBUG=* lockfile-lint --path yarn.lock --type yarn --allowed-hosts npm
```

**Example 2**: specify hostnames and enforce the use of HTTPS as a protocol

```bash
lockfile-lint --path yarn.lock --allowed-hosts registry.yarnpkg.com --validate-https
```

- `--type yarn` is ommitted since lockfile-lint can figure it out on it's own
- `--allowed-hosts` explicitly set to match yarn's mirror host

**Example 3**: allow the lockfile to contain packages served over github and so need to specify github.com as a host as well as the `git+https:` as a valid URI scheme

```bash
lockfile-lint --path yarn.lock --allowed-hosts yarn github.com --allowed-schemes "https:" "git+https:"
```

- `--allowed-hosts` explicitly set to match github.com as a host and specifies `yarn` as the alias for yarn's official mirror host
- `--allowed-schemes` is used instead of `validate-https` and it explicitly allows both `https:` and `git+https:` as the [HTTP Scheme](https://tools.ietf.org/html/rfc3986#section-3.1) for the github URL. Note that `--allowed-schemes` and `--validate-https` are mutually exclusive.

**Example 4**: allow the lockfile to contain a package which resolves to a specific URL specified by the `--allowed-urls` option while all other packages must resolve to yarn as specified by `--allowed-hosts`

```bash
lockfile-lint --path yarn.lock --allowed-hosts yarn --allowed-urls https://github.com/lirantal/lockfile-lint#d30ce73a3e5977dede29450df1c79b09f02779b2
```

- `--allowed-hosts` allows packages from yarn only
- `--allowed-urls` overrides `allowed-hosts` and allows a specific Github URL to pass validation

# CLI command options

| command line argument            | description                                                                                                                                                                                                                                                                           | implemented   |
|----------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------|
| `--path`, `-p`                   | path to the lockfile but you can also provide a glob matching pattern as long as it isn't expanded by a shell like bash or zsh. If that's the case, you can provide it as a string, for example: `-p '/Users/lirantal/repos/**/package-lock.json'` to match multiple lockfiles. The command fails if no file matches        | ✅            |
| `--type`, `-t`                   | lockfile type, options are `npm`, `yarn` or `pnpm`                                                                                                                                                                                                                                            | ✅            |
| `--format`, `-f`                 | sets what type of report output is desired, one of [ `pretty`, `plain` ] with `plain` removing colors & status symbols from output                                                                                                                                                    | ✅            |
| `--validate-https`, `-s`         | validates the use of HTTPS as protocol schema for all resources in the lockfile                                                                                                                                                                                                       | ✅            |
| `--allowed-hosts`, `-a`          | validates a list of allowed hosts to be used for all resources in the lockfile. Supported short-hands aliases are `npm`, `yarn`, and `verdaccio` which will match URLs `https://registry.npmjs.org`, `https://registry.yarnpkg.com` and `https://registry.verdaccio.org` respectively | ✅            |
| `--allowed-schemes`, `-o`        | allowed [URI schemes](https://tools.ietf.org/html/rfc2396#section-3.1) such as "https:", "http", "git+ssh:", or "git+https:"                                                                                                                                                          | ✅            |
| `--allowed-urls`, `-u`           | allowed URLs (e.g. `https://github.com/some-org/some-repo#some-hash`)                                                                                                                                                                                                                 | ✅            |
| `--empty-hostname`, `-e`         | allow empty hostnames, or set to false if you wish for a stricter policy                                                                                                                                                                                                              | ✅            |
| `--validate-package-names`, `-n` | validates that the resolved URL matches the package name                                                                                                                                                                                                                              | ✅            |
| `--validate-integrity`, `-i`     | validates the integrity field is a sha512 hash                                                                                                                                                                                                                                        | ✅            |
| `--validate-github-commits` | verify full GitHub pins against upstream default branch history over HTTPS | ✅ |
| `--validate-integrity-strict` | requires complete SHA-512 integrity, with exceptions for Git, local directory, linked and bundled dependencies | ✅ |
| `--allowed-package-name-aliases`, `-l` | allow package name aliases to be used by specifying package name and their alias as pairs (e.g: `string-width-cjs:string-width`)                                                                                                                                                | ✅            |
| `--integrity-exclude`            | exclude packages from the `--validate-integrity` check                                                                                                                                                                                                                                | ✅            |

# Strict integrity validation

Use `--validate-integrity-strict` to require a complete, base64-encoded SHA-512
digest for each dependency in npm lockfiles (versions 1, 2 and 3), pnpm lockfile
format 9.x or Yarn Classic lockfiles:

```bash
lockfile-lint --path package-lock.json --validate-integrity-strict
```

The flag works on its own and takes precedence over `--validate-integrity` when
both are passed. The existing `--validate-integrity` behavior is unchanged.
`--integrity-exclude` applies to either mode.

Git dependencies, local directories (`file:`), workspace links and bundled
dependencies are exempt because they may not have an integrity field. Local
tarballs (`.tgz` or `.tar.gz`) and HTTP(S) tarballs still require integrity,
including tarballs hosted on GitHub. Registry entries require complete `integrity` regardless of whether `resolved`
is present. Missing or incomplete integrity is reported in either case.

This validates the recorded hash's presence and format; it does not download
packages or establish that their contents are trustworthy. Yarn Berry uses a
different checksum format and is not supported by this SHA-512 integrity policy.

In a configuration file, set `validateIntegrityStrict: true`.

For npm v2/v3, bundled entries require a verified bundler ancestor. The parser
walks up the package path, skipping ancestors marked `inBundle`/`bundled`, to the
nearest non-bundled ancestor. That ancestor must exist and declare
`bundleDependencies` as a non-empty array or `true`. It must also have a complete
SHA-512 integrity value or qualify independently as a commit-pinned Git source,
local directory or workspace link. Transitive bundled dependencies are covered
even when their names are absent from the declaration.

For npm v1, the nearest enclosing non-bundled ancestor must meet the same
integrity/source requirement. The v1 dependency tree does not record the parent's
`bundleDependencies`, so the parser cannot confirm the declaration itself.
Missing or unverified ancestors leave children subject to the integrity check;
excluding a parent from validation does not verify its bundle.

Raw `link`, `bundled` or `inBundle` flags do not exempt HTTP(S) sources or local
`.tgz`/`.tar.gz` files; the Git source exceptions below still apply.

Git-protocol URLs and Git-host shorthands require a 7-40-character hexadecimal
commit fragment to qualify for an exemption. Branches, tags, semver ranges and
missing refs require complete SHA-512 integrity. Link/bundle flags cannot bypass
this pin requirement. Local file URLs are classified using their decoded path:
percent-encoded `.tgz`/`.tar.gz` extensions still require integrity, and malformed
URL escapes do not qualify as local directories.

Yarn Classic GitHub sources are also exempt when the URL is exactly
`https://codeload.github.com/<owner>/<repo>/tar.gz/<40-hex-commit-sha>`,
without a query string or fragment. Codeload URLs using tags, branches or short
SHAs, and archive URLs that do not match this shape, still require integrity.

HTTPS GitHub, GitLab and Bitbucket repository URLs of the form
`https://<host>/<owner>/<repo>#<commit>` are exempt when the commit is 7-40
hexadecimal characters and there is no query string. This separate Git-remote
exception accepts abbreviated commits; archive/download paths remain subject
to the tarball rules above.

Strict mode rejects Yarn Berry with one unsupported-format message and exits
non-zero. When this is the only failure, the CLI reports
`Error: unsupported lockfile format for --validate-integrity-strict` without
claiming security issues. If other validators also fail (for example,
`--validate-https`), it retains `Error: security issues detected!` for those
findings. This applies to both plain and pretty output.

# GitHub commit verification

Version 6 keeps existing policies offline. To enable the new policy, use
`validateGithubCommits: true` in a trusted configuration file or run:

```sh
lockfile-lint --path package-lock.json --validate-github-commits
```

Use `--no-validate-github-commits` to override the configuration. Run before
installing dependencies, using a trusted CLI and configuration. Keep independent
host, scheme and integrity policies. Allowing a URL does not waive this check.

Each recognized GitHub declaration and resolution must pin a full 40-hex SHA
equal to or ancestral to the declared repository's **default branch**.
Replace tag, branch and short references with full integrated SHAs, including
optional declarations even when a resolved pin exists. GitHub identifies the default branch, which may be
`main`, `master` or a custom name. Missing branch metadata fails verification. A squash merge may require a new pin. Ancestry alone
cannot establish review, code safety or which repositories you should trust.

The check covers npm lockfiles and shrinkwrap, Yarn Classic and Berry, and
explicit package resolutions in pnpm lockfiles (format 9.x). For pnpm, Git
resolutions use their recorded repository and commit. Registry entries without
a URL produce the usual skipped-package warning.
Recognized forms include `github:owner/repo#SHA`, `owner/repo#SHA`, Git HTTPS
and SSH URLs, Berry `#commit=SHA` and common GitHub archive and codeload paths.
Yarn Berry declarations and resolutions both support `#commit=SHA`.
npm and Yarn Classic require a bare SHA. Web ports must match the configured endpoint. SSH and
native Git use their standard ports (22 and 9418). Local workspace paths,
unsupported protocols, other hosts, wrappers and sources absent from the
lockfile can go unchecked.

| Optional environment variable | Behavior |
| --- | --- |
| `GITHUB_TOKEN` | Uses a bearer token for the configured server. Grant only repository Contents read access. Public requests are anonymous by default. |
| `GITHUB_SERVER_URL` | Defaults to `https://github.com`. Set to a trusted Enterprise origin such as `https://git.example.org`. |
| `GITHUB_API_URL` | Defaults to `https://api.github.com` or the Enterprise origin plus `/api/v3`. A standard Enterprise API URL alone also selects its server. Configured values must agree. |

On Enterprise, public GitHub URLs and shorthand still use public GitHub anonymously.
Only the configured API receives the token. The check sends repository names and
SHAs, follows no redirects, and spaces request starts at least one second apart
within each lockfile. It reads the repository metadata and exact default branch ref
once per host and repository, then compares each
distinct non-tip SHA once. Requests time out after ten seconds. HTTP 401, 403 and
429 suspend further requests to that host for the file. On Node versions with
environment proxy support, use `NODE_USE_ENV_PROXY=1` when required.

Exit status 1 includes both policy violations and incomplete verification.
For incomplete checks, inspect connectivity, rate limits, repository access
and the existence of `main`. See [evidence and limitations](https://github.com/lirantal/lockfile-lint/blob/main/docs/github-commit-verification.md).

# File-Based Configuration

Lockfile-lint uses [lilconfig](https://github.com/antonk52/lilconfig) for configuration file support. You can configure the above options via (in order of precedence):

- A "lockfile-lint" key in your package.json file.
- A .lockfile-lintrc file, written in JSON or YAML, with optional extensions: .json/.yaml/.yml (without extension takes precedence).
- A .lockfile-lintrc.js, .lockfile-lintrc.cjs, or .lockfile-lintrc.mjs file that exports an object.
- A lockfile-lint.config.js, lockfile-lint.config.cjs, or lockfile-lint.config.mjs file that exports an object.

ESM syntax is supported in `.mjs` files. For example:

```javascript
export default {
  path: 'yarn.lock',
  type: 'yarn',
  allowedHosts: ['npm', 'yarn'],
  validateHttps: true
}
```

Configuration files are searched for only in the current working directory; parent directories are not searched. Run lockfile-lint from the directory containing the configuration you want to use. Command-line options take precedence over any file-based configuration.

The options accepted in the configuration file are the same as the options above in camelcase (e.g. "path", "allowedHosts").

When upgrading from a release that used Cosmiconfig, inline any settings loaded via `$import` into your lockfile-lint configuration. Move settings supplied through a top-level `cosmiconfig` key or `.config/config.*` into one of the locations listed above. The CLI exits with an error when its configuration contains `$import`.

# References

- [This package aliasing article](https://snyk.io/blog/exploring-extensions-of-dependency-confusion-attacks-via-npm-package-aliasing/) explains the rational for error reporting on package aliases in lockfiles.
- [Why npm lockfiles can be a security blindspot for injecting malicious modules](https://snyk.io/blog/why-npm-lockfiles-can-be-a-security-blindspot-for-injecting-malicious-modules/)

# Contributing

Please consult [CONTRIBUTING](../../CONTRIBUTING.md) for guidelines on contributing to this project.

# Author

**lockfile-lint** © [Liran Tal](https://github.com/lirantal), Released under the [Apache-2.0](./LICENSE) License.
