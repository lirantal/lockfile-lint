<p align="center"><h1 align="center">
  lockfile linting 🌈
</h1>

<p align="center">
  lint lockfiles for improved security and trust policies
</p>

<p align="center">
  <img src="https://github.com/lirantal/lockfile-lint/actions/workflows/ci.yml/badge.svg" alt="lockfile-lint main CI">
  <a href="https://codecov.io/gh/lirantal/lockfile-lint" > 
   <img src="https://codecov.io/gh/lirantal/lockfile-lint/graph/badge.svg?token=P36VJa7ksa"/> 
   </a>
  <a href="https://www.npmjs.org/package/lockfile-lint-api"><img src="https://badgen.net/npm/license/lockfile-lint-api" alt="license"/></a>
  <a href="./SECURITY.md"><img src="https://img.shields.io/badge/Security-Responsible%20Disclosure-yellow.svg" alt="Security Responsible Disclosure" /></a>
  <a href="https://github.com/lirantal/lockfile-lint#usage"><img src="https://badgen.net/badge/npx/lockfile-lint%20--path%20yarn.lock%20--type%20yarn%20--validate-https%20--allowed-hosts%20npm/blue?icon=npm" alt="npx lockfile-lint" /></a>
</p>

# About

Lockfiles are used as trusted whitelist of resources manifest to fetch packages from.
However, keeping track of the changes introduced to lockfiles is not an easy task as they are designed to be consumed by machines 🤖.

What happens when someone creates a Pull Request and sneaks a malicious resource package that replaces a real library? 😱

Exactly!
Lint your lockfiles to ensure they adhere to pre-defined security policies and mitigate this vector of attack.

**Why is this important?** read: [Why npm lockfiles can be a security blindspot for injecting malicious modules](https://snyk.io/blog/why-npm-lockfiles-can-be-a-security-blindspot-for-injecting-malicious-modules/)

# Learn Node.js Security

<div align="center">
  <p>
    <a href="https://nodejs-security.com">
      <img alt="Node.js Security" align="center" src="https://img.shields.io/badge/%F0%9F%A6%84-Learn%20Node.js%20Security%E2%86%92-gray.svg?colorA=5734F5&colorB=5734F5&style=flat" />
    </a>
  </p>
  
  ![Screenshot 2024-09-12 at 20 08 07](https://github.com/user-attachments/assets/970a97fd-16bd-4b3c-b535-ae7445b52d4c)

  <p>
    Learn Node.js Secure Coding techniques and best practices from <a href="https://www.lirantal.com">Liran Tal</a>
  </p>
</div>

# Usage

Easily invoked with npx on any project and lint it:

```bash
npx lockfile-lint --path yarn.lock --allowed-hosts npm yarn --validate-https
```

The standard `npm-shrinkwrap.json` filename is detected automatically, like
`package-lock.json`:

```bash
npx lockfile-lint --path npm-shrinkwrap.json --allowed-hosts npm yarn --validate-https
```

For a nonstandard npm lockfile filename, pass `--type npm` explicitly.

If you get no results, congratulations, the file passes!

If lockfile-lint detects exceptions to the policies it will report them:

![carbon](https://user-images.githubusercontent.com/316371/59755684-09923200-9291-11e9-9add-6886dfc6689a.png)

Refer to [lockfile-lint](https://github.com/lirantal/lockfile-lint/tree/main/packages/lockfile-lint) for more details on the CLI usage.

You can use `lockfile-lint` as a standalone CLI tool, or as an API library using the following npm packages:

- [lockfile-lint](https://github.com/lirantal/lockfile-lint/tree/main/packages/lockfile-lint) - a CLI tool that can be easily integrated as a pre-commit hook or part of a CI/build
- [lockfile-lint-api](https://github.com/lirantal/lockfile-lint/tree/main/packages/lockfile-lint-api) - a library providing a programmatic API

## Verify GitHub dependencies before installation

For projects that allow GitHub dependencies, opt in to checking full commit
pins against the declared repository's default branch history.

```sh
lockfile-lint --path package-lock.json --validate-github-commits
```

Use a trusted installation of the CLI. This sends repository names and SHAs
to the GitHub API. Public checks work anonymously. Branches, tags, missing
evidence and commits outside the default branch fail the check. Existing policies remain
offline by default. See [configuration and migration](./packages/lockfile-lint/README.md#github-commit-verification)
and [the investigation and limitations](./docs/github-commit-verification.md).

## Security Disclaimer

Please be advised of the following security disclaimers that are outside of the control of a lockfile linter:

When you whitelist all hosts from npmjs, yarnpkg, github or other registries you implicitly convey that you trust all the packages originating from these sources. As such, a malicious package can exist in a registry source that you whitelist. Direct dependencies that you should add to a project should be well vetted before adding such as using a tool like [npq](https://github.com/lirantal/npq).

# References

- [Secure Nodejs Guidelines section on Lockfile Attack](https://securenodejsguidelines.ulisesgascon.com/attacks/lockfile-posioned)
- [pnpm's lockfile injection #4361](https://github.com/pnpm/pnpm/issues/4361)
- [yarn's lockfile injection #4136](https://github.com/yarnpkg/berry/discussions/4136)

# FAQ

## What about pnpm support?

Use the CLI or API with pnpm lockfile format 9.x.

```bash
npx lockfile-lint --path pnpm-lock.yaml --validate-integrity-strict --validate-https --allowed-hosts npm
```

pnpm often records only a digest for registry packages. Integrity checks still apply.
URL policies check explicit sources and report how many packages lack a registry URL.
See the [CLI guide](./packages/lockfile-lint/README.md#pnpm) for how to include tarball URLs.

## How is this different from `npm audit`?

`npm audit` is a tool to audit your dependencies for known vulnerabilities. However, it doesn't address the issue of malicious packages being injected into your lockfile. `lockfile-lint` is a tool that is designed to address this issue.

## Documentation

- [Project documentation](./docs/README.md) - development, testing, architecture, and conventions.

## Contributing

Please consult [CONTRIBUTING](./CONTRIBUTING.md) for guidelines on contributing to this project.

# Author

**lockfile-lint** © [Liran Tal](https://github.com/lirantal), Released under the [Apache-2.0](./LICENSE) License.
