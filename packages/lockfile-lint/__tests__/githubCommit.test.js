'use strict'

const path = require('path')
// eslint-disable-next-line security/detect-child-process
const {spawnSync} = require('child_process')
const {ValidateGitHubCommit} = require('lockfile-lint-api')
const {runValidators} = require('../src/main')
const fixture = path.join(__dirname, 'fixtures/github-policy')
const cli = path.join(__dirname, '../bin/lockfile-lint.js')

function run (cwd, ...flags) {
  return spawnSync(process.execPath, [cli, ...flags], {encoding: 'utf8', cwd})
}

test('only checks declarations when explicitly enabled', () => {
  const args = [
    '--path',
    '__tests__/fixtures/github-policy/package-lock.json',
    '--allowed-hosts',
    'npm'
  ]
  const cwd = path.join(__dirname, '..')
  expect(run(cwd, ...args).status).toBe(0)
  const result = run(cwd, ...args, '--validate-github-commits', '--format', 'plain')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('@example/setup')
  expect(result.stderr).toContain('example/upstream')
  expect(result.stderr).toContain('Branch: repository default')
  expect(result.stderr).toContain('full commit SHA')
})

test('supports config opt-in and CLI override', () => {
  expect(run(fixture).status).toBe(1)
  expect(run(fixture, '--no-validate-github-commits').status).toBe(0)
})

test('awaits lookup failures alongside local validators', async () => {
  const validate = jest.spyOn(ValidateGitHubCommit.prototype, 'validate').mockResolvedValue({
    type: 'error',
    errors: [{code: 'UNVERIFIABLE', message: 'unavailable'}]
  })
  try {
    const result = await runValidators({
      path: path.join(fixture, 'package-lock.json'),
      validators: [{name: 'validateGithubCommits'}, {name: 'validateHttps'}]
    })
    expect(result).toMatchObject({
      validatorFailures: 1,
      unverifiableFailures: 1,
      validatorSuccesses: 1
    })
  } finally {
    validate.mockRestore()
  }
})

test('groups a Yarn GitHub selector with source checks using a safe heading', () => {
  const result = run(
    path.join(__dirname, '..'),
    '--path',
    '__tests__/fixtures/yarn-github-diagnostic.lock',
    '--type',
    'yarn',
    '--validate-github-commits',
    '--validate-https',
    '--format',
    'plain'
  )
  expect(result.status).toBe(1)
  expect(result.stderr.match(/^ {2}Package: .*$/gm)).toEqual(['  Package: demo'])
  expect(result.stderr).toContain('resolved: git+https://github.com/example/demo.git')
  expect(result.stderr).toContain('HTTPS source verification (--validate-https)')
  expect(result.stderr).not.toMatch(/fixture-(?:user|password|branch)/)
})
