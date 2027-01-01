'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
// eslint-disable-next-line security/detect-child-process
const {spawnSync} = require('child_process')

const cli = path.join(__dirname, '../bin/lockfile-lint.js')
const digest = 'sha512-' + Buffer.alloc(64).toString('base64')
const registry = `lockfileVersion: '9.0'
packages:
  '@demo/lib@1.0.0':
    resolution: {integrity: ${digest}}
`
const mixed =
  registry +
  `  other@2.0.0:
    resolution: {tarball: "http://mirror.example.org/pkg.tgz", integrity: sha1-old}
`

function run (text, args, filename = 'pnpm-lock.yaml') {
  // Isolate filename inference from the repository's npm configuration.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-pnpm-'))
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fs.writeFileSync(path.join(cwd, filename), text)
    const result = spawnSync(
      process.execPath,
      [cli, '--path', filename, '--format', 'plain', ...args],
      {cwd, encoding: 'utf8'}
    )
    expect(result.error).toBeUndefined()
    return result
  } finally {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fs.rmSync(cwd, {recursive: true, force: true})
  }
}

test('infers pnpm and checks implicit registry integrity without a URL warning', () => {
  const result = run(registry, ['--validate-integrity-strict'])
  expect(result.status).toBe(0)
  expect(result.stderr).toBe('')
})

test('reports unverifiable sources once across policies, even on success', () => {
  const result = run(registry, [
    '--allowed-hosts',
    'npm',
    '--validate-https',
    '--validate-package-names'
  ])
  expect(result.status).toBe(0)
  expect(result.stderr.match(/implicit registry URLs/g)).toHaveLength(1)
  expect(result.stdout).toContain('checks performed')
})

test('explicit type on a custom path enforces all requested policies', () => {
  const result = run(
    mixed,
    ['--type', 'pnpm', '--validate-integrity-strict', '--allowed-hosts', 'npm', '--validate-https'],
    'custom.yaml'
  )
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('skipped for 1 package')
  expect(result.stderr).toContain('Allowed host policy (--allowed-hosts)')
  expect(result.stderr).toContain('HTTPS source verification (--validate-https)')
  expect(result.stderr).toContain(
    'Strict integrity metadata verification (--validate-integrity-strict)'
  )
  expect(result.stderr).toContain('Package: other@2.0.0')
})

test('explicit URL exceptions still work with implicit registries', () => {
  const result = run(mixed, [
    '--allowed-hosts',
    'npm',
    '--allowed-urls',
    'http://mirror.example.org/pkg.tgz'
  ])
  expect(result.status).toBe(0)
  expect(result.stderr).toContain('implicit registry URLs')
})

test.each([
  [mixed, '--allowed-schemes', 'https:', 'Allowed scheme policy (--allowed-schemes)'],
  [mixed, '--validate-integrity', null, 'Integrity metadata verification (--validate-integrity)'],
  [
    registry.replace(digest, 'sha512-truncated'),
    '--validate-integrity-strict',
    null,
    'invalid integrity'
  ],
  ['lockfileVersion: 6.0', '--validate-https', null, 'Unsupported pnpm lockfileVersion'],
  [registry + 'packages: {}', '--validate-https', null, 'Unable to parse pnpm lockfile']
])('fails closed for %s with %s', (text, flag, value, message) => {
  const result = run(text, value ? [flag, value] : [flag])
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(message)
  expect(result.stdout).not.toContain('No issues detected')
})

test('counts skipped packages once per file across URL validators', async () => {
  const {runValidators} = require('../src/main')
  const result = await runValidators({
    path: path.join(
      __dirname,
      '../../lockfile-lint-api/__tests__/__fixtures__/pnpm/pnpm-lock.yaml'
    ),
    validators: [
      {name: 'validateHosts', values: ['mirror.example.org']},
      {name: 'validateSchemes', values: ['http:']}
    ]
  })
  expect(result.skippedImplicitRegistries).toBe(1)
  expect(result.validatorSuccesses).toBe(2)
})

test('an invalid directory URL cannot pass HTTPS validation', () => {
  const result = run(
    registry +
      `  local@file:lib:
    resolution: {type: directory, directory: "//["}
`,
    ['--validate-https']
  )
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Unable to parse pnpm lockfile')
})

test('local Git sources respect the selected URL policy', () => {
  const text = `lockfileVersion: '9.0'
packages:
  demo@git+file:///repo:
    resolution: {type: git, repo: file:///repo, commit: '0123456789012345678901234567890123456789'}
`
  expect(run(text, ['--allowed-schemes', 'file:', '--validate-integrity-strict']).status).toBe(0)
  const result = run(text, ['--validate-https'])
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('HTTPS source verification (--validate-https)')
  expect(result.stderr).toContain('protocol: file:')
})

test('checks explicit GitHub sources and warns once about implicit pnpm registries', () => {
  const result = run(
    registry +
      `  demo@1.0.0:
    resolution: {tarball: "https://codeload.github.com/org/demo/tar.gz/release"}
`,
    ['--validate-github-commits', '--allowed-hosts', 'npm']
  )
  expect(result.status).toBe(1)
  expect(result.stderr.match(/implicit registry URLs/g)).toHaveLength(1)
  expect(result.stderr).toContain('full commit SHA')
  expect(result.stderr).toContain('github.com/org/demo')
  expect(result.stderr.match(/^ {2}Package: .*$/gm)).toEqual(['  Package: demo'])
  expect(result.stderr).toContain('Allowed host policy (--allowed-hosts)')
})

test('GitHub checks alone preserve the pnpm implicit registry warning', () => {
  const result = run(registry, ['--validate-github-commits'])
  expect(result.status).toBe(0)
  expect(result.stderr).toContain('skipped for 1 package')
})
