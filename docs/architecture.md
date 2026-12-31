# Architecture

## Overview

lockfile-lint contains the source, package configuration, and release tooling for `lockfile-lint`.

## Repository Structure

- `packages/lockfile-lint` - package source and package-specific documentation.
- `packages/lockfile-lint-api` - package source and package-specific documentation.
- `.changeset/` - Changesets configuration and pending release notes.
- `docs/` - project documentation for maintainers and coding agents.

## Boundaries

- Keep user-facing usage, installation, and examples in the root `README.md`.
- Keep contribution rules in `CONTRIBUTING.md`.
- Keep release workflow details in `RELEASE.md`.
- Keep deeper development and architecture notes in `docs/`.

## Validator contract

The CLI's internal `runValidators()` awaits each registered manager in order.
A manager can return a result directly or a promise for that result. Return
the promise to the runner, or await it before filtering findings. Keep the
public local validators synchronous and require explicit opt-in for network I/O.

- Return `{type: 'success', errors: []}` when the checks performed pass.
  Preserve coverage information such as `skippedImplicitRegistries`.
- Return `{type: 'error', errors: [...]}` with a message for each finding.
  The runner counts individual errors and continues to the next validator.
  Use `UNVERIFIABLE` for missing evidence. The CLI currently names GitHub
  in its incomplete verification summary, so revisit that wording before
  adding a second policy that uses this code.
- Throw or reject on unexpected execution failures. The runner stops and
  the CLI exits with status 1. An unknown type, missing errors array or
  disagreement between the type and error count also aborts the run.

## GitHub verification

Only the opt-in GitHub manager requests raw sources from the parser.
The API normalizes these sources, then applies one policy to either caller-provided
synchronous evidence or asynchronous REST results. Request state is scoped to one
validation. See the [investigation and design](./github-commit-verification.md).
