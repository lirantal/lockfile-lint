<p align="center"><h1 align="center">
  lockfile-lint-api
</h1>

<p align="center">
  Lint an npm, Yarn or pnpm lockfile to analyze and detect issues
</p>

<p align="center">
  <a href="https://www.npmjs.org/package/lockfile-lint-api"><img src="https://badgen.net/npm/v/lockfile-lint-api" alt="npm version"/></a>
  <a href="https://www.npmjs.org/package/lockfile-lint-api"><img src="https://badgen.net/npm/license/lockfile-lint-api" alt="license"/></a>
  <a href="https://www.npmjs.org/package/lockfile-lint-api"><img src="https://badgen.net/npm/dt/lockfile-lint-api" alt="downloads"/></a>
  <a href="https://travis-ci.org/lirantal/lockfile-lint"><img src="https://badgen.net/travis/lirantal/lockfile-lint" alt="build"/></a>
  <a href="https://codecov.io/gh/lirantal/lockfile-lint"><img src="https://badgen.net/codecov/c/github/lirantal/lockfile-lint" alt="codecov"/></a>
<a href="https://snyk.io/test/npm/lockfile-lint-api"><img src="https://snyk.io/test/npm/lockfile-lint-api/badge.svg" alt="Known Vulnerabilities" data-canonical-src="https://snyk.io/test/npm/lockfile-lint-api" style="max-width:100%;"></a>
  <a href="https://github.com/nodejs/security-wg/blob/main/processes/responsible_disclosure_template.md"><img src="https://img.shields.io/badge/Security-Responsible%20Disclosure-yellow.svg" alt="Security Responsible Disclosure" /></a>
</p>

# About

Lints an npm, Yarn or pnpm lockfile to analyze and detect issues

# Install

```bash
npm install --save lockfile-lint-api
```

# Usage

`lockfile-lint-api` exposes a set of validator APIs that can be used for programmatic use-cases, such as being employed by other tools and programs if needed.

To parse lockfile contents already in memory, pass `lockfileText` and specify
the package manager as `lockfileType` (`npm`, `yarn` or `pnpm`). Without a file path,
the parser cannot infer the lockfile type.

```js
const {ParseLockfile} = require('lockfile-lint-api')
const result = new ParseLockfile({lockfileText: '{}', lockfileType: 'npm'}).parseSync()
```

## pnpm

The parser recognizes `pnpm-lock.yaml` or accepts `lockfileType: 'pnpm'` for
text and custom paths. It reads the `packages` table in a single YAML document
with lockfile format 9.x. Unsupported formats and ambiguous resolutions throw
`ParsingError`. Importers and peer snapshots do not generate extra entries.

```js
const {ParseLockfile, ValidateHost, ValidateIntegrity} = require('lockfile-lint-api')
const {object: packages, format} = new ParseLockfile({lockfilePath: 'pnpm-lock.yaml'}).parseSync()
const integrity = new ValidateIntegrity({packages, format}).validate({integrityStrict: true})
const hosts = new ValidateHost({packages}).validate(['npm'])
if (integrity.errors.length || hosts.errors.length || hosts.skippedImplicitRegistries) {
  throw new Error('Integrity or host policy failed or could not be verified')
}
```

The result has `format: 'pnpm'` and a map keyed by the original package IDs.
Pass the parsed entries directly to validators to preserve source metadata.
Typed Git URLs, including local `file:` repositories, include the 40-character
commit fragment. Local directories use `file:` with URL-encoded paths. For
example, `../my lib ` becomes `file:../my%20lib%20` for exact URL checks.
Both source types are exempt from strict integrity.
Tarballs and binaries
require a complete SHA-512 digest in strict mode.

Registry entries without a recorded tarball have `implicitRegistry: true` and
no `resolved` property. Host, HTTPS, scheme, URL, GitHub commit and package-name validators
return an optional `skippedImplicitRegistries` count alongside `type` and
`errors`. A successful result may include skipped entries. The example treats
any skip as a failure. Host and URL `validateSingle` return false for these entries.

## Validators

`ValidateIntegrity.validate({integrityStrict: true})` requires a complete
base64-encoded SHA-512 digest for dependencies in npm v1-v3, pnpm lockfile
format 9.x and Yarn Classic lockfiles. Default validation checks
the hash type only when present.
For example:

```js
const {ParseLockfile, ValidateIntegrity} = require('lockfile-lint-api')
const {object: packages, format} = new ParseLockfile({lockfilePath: 'package-lock.json'}).parseSync()
const result = new ValidateIntegrity({packages, format}).validate({integrityStrict: true})
```

Strict mode exempts Git dependencies, local directories, workspace links and
bundled dependencies. The parser resolves bundle ancestry before flattening and
records verified bundle provenance for validation. Local `.tgz`/`.tar.gz` files
and HTTP(S) tarballs still require integrity.
An SRI list is accepted if it contains a complete SHA-512 digest. Package
exclusions use `integrityExclude` as in the default mode. You can also pass
`{integrityStrict: true}` as the second argument to `validateSingle(packageName)`.
This checks metadata without fetching package contents, and does not support
Yarn Berry's different checksum format.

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

For Yarn Berry, strict `validate()` returns one unsupported-format error without
a `package` field:

```json
{
  "type": "error",
  "errors": [
    {
      "message": "--validate-integrity-strict does not support Yarn Berry lockfiles (which use \"checksum\" instead of \"integrity\").",
      "unsupportedFormat": true
    }
  ]
}
```

Consumers can inspect `unsupportedFormat` without matching message text. Strict
`validateSingle()` throws an `Error` with the same message and
`unsupportedFormat: true`; for supported formats it returns a boolean.
The CLI exits non-zero with an unsupported-format summary. It prints
"security issues detected!" only if other validators report security findings.

API consumers should pass the parser result's `format` alongside `packages` to
`ValidateIntegrity` so unsupported Yarn Berry input is identified. Pass the
parsed package objects directly to preserve the parser's internal bundle
provenance; raw bundle flags or JSON-serialized copies alone do not establish
verified ancestry.

The following lockfile validators are supported

| Validator API        | description                                                                     | implemented |
|----------------------|---------------------------------------------------------------------------------| ----------- |
| ValidateHttps        | validates the use of HTTPS as protocol schema for all resources                 | ✅          |
| ValidateHost         | validates a whitelist of allowed hosts to be used for resources in the lockfile | ✅          |
| ValidatePackageNames | validates that the resolved URL matches the package name                        | ✅          |
| ValidateScheme       | validates a whitelist of allowed URI schemes to be used for hosts               | ✅          |
| ValidateUrl          | checks resolved URLs against an allowlist                                      | ✅ |
| ValidateGitHubCommit | checks GitHub pins against default branch history through REST or synchronous evidence | ✅ |
| ValidateIntegrity    | validates that the integrity hash type is sha512                                | ✅          |

**NOTE:** package entries without a `resolved` field (for example, those installed from the local filesystem) are skipped by resolved-URL checks. GitHub verification also reads declarations.

## GitHub commit verification

Version 6 preserves the existing synchronous validators and default parser output.
For this policy request the extra `sources` array, which includes raw declarations
and may contain sensitive URLs. Do not log it.

```js
const {ParseLockfile, ValidateGitHubCommit} = require('lockfile-lint-api')
const {sources} = new ParseLockfile({lockfilePath: 'package-lock.json'})
  .parseSync({includeSources: true})
const validator = new ValidateGitHubCommit({sources})

async function checkOnline () {
  const result = await validator.validate()
  if (result.type === 'error') throw new Error(result.errors.map(e => e.message).join('\n'))
}

function checkOffline (evidence) {
  return validator.validateSync(({host, repository, sha}) =>
    evidence.get(host + '/' + repository + '/' + sha)
  )
}
```

Choose one path. `validate()` uses the GitHub REST API and reads `GITHUB_TOKEN`,
`GITHUB_SERVER_URL` and `GITHUB_API_URL` from the environment. Pass `env: {}`
to the constructor for anonymous public defaults. See [CLI configuration](https://github.com/lirantal/lockfile-lint/tree/main/packages/lockfile-lint#github-commit-verification)
for endpoints, request limits and coverage.

`validateSync(lookup)` performs no network I/O. Supply a synchronous function
backed by trusted, fresh evidence for the exact repository and its current default branch.
Refresh the evidence when the branch name or tip changes.
Return `true` for the tip or an ancestor, `false` for a proven non-ancestor and
`undefined` for missing evidence. A cache of known commit IDs alone is insufficient.
Keys use lowercase hosts (including any configured Enterprise port), repositories and SHAs. Both paths return the usual
result shape (a promise for online checks). Errors include `name`, `host`,
`repository`, `sha`, `message` and one of these codes.

- `INVALID_PORT` means the source port does not match the trusted endpoint.
- `UNPINNED` means a recognized source lacks a usable full SHA.
- `UNREACHABLE` means the pin is outside the default branch history.
- `UNVERIFIABLE` means ancestry could not be established, including failed lookups.

## Success and failures

The six local validators return a result synchronously. Only
`ValidateGitHubCommit.validate()` returns a promise. Await it before reading
`type` or `errors`. Its offline counterpart, `validateSync(lookup)`, returns
the result directly.

A completed check reports findings in `errors`, including GitHub lookups
that could not establish ancestry. Handle exceptions and rejected promises
separately from these results. They indicate the check could not run to completion.

### Successful validation

When validation is successful the following object will be returned from the validating function:

```json
{
  "type": "success",
  "errors": []
}
```

### Failed validation

When validation has failed the following object will be returned from the validating function:

```json
{
  "type": "error",
  "errors": [
    {
      "package": "@babel/cli",
      "message": "detected invalid origin for package: @babel/cli"
    }
  ]
}
```

Notes about the returned object:

- An errors object will always return an array of errors metadata, even if there's only one error associated with the validation being performed
- All errors should always have a message
- The availability of the `package` property and other metadata depends on the specific validators being used

### Example

```js
const validator = new ValidateHost({packages: lockfile.object})
let result
try {
  result = validator.validate(['npm'])
} catch (error) {
  // something bad happened during validation and the validation
  // process couldn't take place
}

console.log(result)
/* prints
{
  "type": "error",
  "errors": [
    {
      "message": "detected invalid origin for package: meow",
      "package": "meow"
    }
  ]
}
*/
```

# Example

```js
const {ValidateHost, ParseLockfile} = require('lockfile-lint-api')

// path to the lockfile
const yarnLockfilePath = '/path/to/my/yarn.lock'
const options = {
  lockfilePath: yarnLockfilePath
}

// instantiate a new parser with options object
const parser = new ParseLockfile(options)

// read the file synchronously and parses it
// providing back an object that is compatible
// with the @yarn/lockfile library which has
// all the packages listed in `lockfile.object`
const lockfile = parser.parseSync()

// now instantiate a validator object with those
// list of packages
const validator = new ValidateHost({packages: lockfile.object})
let result
try {
  // validation is synchronous and is being called
  // with 'npm' as a shortcut for the npm registry
  // host to validate all lockfile resources are
  // whitelisted to the npm host
  result = validator.validate(['npm'])
} catch (error) {
  // couldn't process the validation
}

if (result.type === 'success') {
  // validation succeeded
}
```

# Contributing

Please consult [CONTRIBUTING](../../CONTRIBUTING.md) for guidelines on contributing to this project.

# Author

**lockfile-lint-api** © [Liran Tal](https://github.com/lirantal), Released under the [Apache-2.0](./LICENSE) License.
