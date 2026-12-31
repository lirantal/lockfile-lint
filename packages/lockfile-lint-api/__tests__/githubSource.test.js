'use strict'

const {ParseLockfile, ValidateGitHubCommit} = require('..')
const {githubSource} = require('../src/common/GitHubSource')
const sha = 'a'.repeat(40)

test.each([
  'github:Org/Repo#',
  'org/repo#',
  'git+https://github.com/org/repo.git#',
  'git@github.com:org/repo.git#',
  'git+ssh://git@github.com/org/repo.git#',
  'https://codeload.github.com/org/repo/tar.gz/',
  'https://github.com/org/repo/tarball/'
])('normalizes %s', prefix => {
  expect(githubSource(prefix + sha)).toEqual({host: 'github.com', repository: 'org/repo', sha})
})

test('distinguishes enterprise, archives, foreign URLs and malformed paths', () => {
  expect(githubSource('https://git.corp/org/repo#' + sha, 'git.corp').host).toBe('git.corp')
  expect(githubSource('https://github.com/org/repo/archive/' + sha + '.tar.gz').sha).toBe(sha)
  expect(githubSource('https://github.com.evil.test/org/repo#' + sha)).toBeNull()
  expect(githubSource('1.0.0')).toBeNull()
  expect(githubSource('https://github.com/org/%2frepo#' + sha).invalid).toBe(true)
  expect(githubSource('https://github.com/org/repo/extra#' + sha).invalid).toBe(true)
  expect(githubSource('github:org/repo#main').sha).toBeNull()
})

test('preserves root and transitive declarations even without a resolved entry', () => {
  const value = 'github:org/repo#' + sha
  const parser = new ParseLockfile({
    lockfileType: 'npm',
    lockfileText: JSON.stringify({
      packages: {
        '': {devDependencies: {tool: value}},
        'node_modules/parent': {
          optionalDependencies: {payload: value},
          resolved: 'https://registry.npmjs.org/parent'
        }
      }
    })
  })
  const ordinary = parser.parseSync()
  const parsed = parser.parseSync({includeSources: true})
  expect(ordinary.sources).toBeUndefined()
  expect(parsed.object).toEqual(ordinary.object)
  expect(parsed.sources).toContainEqual({name: 'payload', value})
  expect(parsed.sources).toContainEqual({name: 'tool', value})
})

test('captures nested v1 dependencies and requires', () => {
  const value = 'org/repo#' + sha
  const parser = new ParseLockfile({
    lockfileType: 'npm',
    lockfileText: JSON.stringify({
      dependencies: {parent: {requires: {foo: value}, dependencies: {foo: {version: value}}}}
    })
  })
  expect(parser.parseSync({includeSources: true}).sources).toHaveLength(2)
})

test.each([
  '# yarn lockfile v1\n\n"pkg@1":\n  version "1"\n  resolved "https://github.com/org/repo.git#' +
    sha +
    '"',
  '__metadata:\n  version: 6\n"pkg@1":\n  version: 1\n  resolution: "pkg@git+ssh://git@github.com/org/repo.git#commit=' +
    sha +
    '"'
])('captures resolved Yarn source %#', lockfileText => {
  const parser = new ParseLockfile({lockfileText, lockfileType: 'yarn'})
  const {sources} = parser.parseSync({includeSources: true})
  const lookup = jest.fn(() => true)
  expect(new ValidateGitHubCommit({sources, env: {}}).validateSync(lookup).type).toBe('success')
  expect(lookup).toHaveBeenCalledWith(expect.objectContaining({sha}))
})

test.each([
  ['https://api.github.com/repos/org/repo/tarball/', 'github.com'],
  ['https://git.corp/api/v3/repos/org/repo/zipball/', 'git.corp'],
  ['https://codeload.git.corp/org/repo/legacy.tar.gz/', 'git.corp'],
  ['git+ssh://git@github.com:org/repo.git#', 'github.com']
])('checks archive and SSH source %s', (prefix, host) => {
  expect(githubSource(prefix + sha, 'git.corp')).toEqual({host, repository: 'org/repo', sha})
})

test('leaves relative paths and npm workspace links alone', () => {
  expect(githubSource('./project')).toBeNull()
  expect(githubSource('../project')).toBeNull()
  const parser = new ParseLockfile({
    lockfileType: 'npm',
    lockfileText: JSON.stringify({
      packages: {
        'node_modules/app': {link: true, resolved: 'packages/app'},
        'node_modules/hash': {link: true, resolved: 'packages/app#' + sha},
        'node_modules/missing': '1'
      }
    })
  })
  expect(parser.parseSync({includeSources: true}).sources).toEqual([])
})

test.each(['file:', 'ftp:', 'svn:'])('ignores non-Git protocol %s', protocol => {
  expect(githubSource(protocol + '//github.com/org/repo#' + sha)).toBeNull()
})

test.each([
  [
    'npm',
    JSON.stringify({packages: {'': {optionalDependencies: {pkg: 'github:org/repo#commit=' + sha}}}})
  ],
  [
    'yarn',
    '# yarn lockfile v1\n\n"pkg@1":\n  version "1"\n  resolved "https://github.com/org/repo.git#commit=' +
      sha +
      '"'
  ]
])('treats commit= as a mutable ref for %s', (lockfileType, lockfileText) => {
  const {sources} = new ParseLockfile({lockfileType, lockfileText}).parseSync({
    includeSources: true
  })
  const lookup = jest.fn(() => true)
  const result = new ValidateGitHubCommit({sources, env: {}}).validateSync(lookup)
  expect(result.errors[0].code).toBe('UNPINNED')
  expect(lookup).not.toHaveBeenCalled()
})

test('matches the normalized Enterprise authority and keeps SSH ports independent', () => {
  const env = {
    GITHUB_SERVER_URL: 'https://git.corp.:8443',
    GITHUB_API_URL: 'https://git.corp:8443/api/v3'
  }
  const sources = [
    'https://git.corp:8443/org/repo/archive/' + sha + '.tar.gz',
    'git+ssh://git@git.corp.:22/org/repo.git#' + sha,
    'https://git.corp:9443/org/repo/archive/' + sha + '.tar.gz',
    'https://git.corp/org/repo#' + sha,
    'https://codeload.github.com:8443/org/repo/tar.gz/' + sha,
    'git+ssh://git@github.com:2222/org/repo#' + sha
  ].map((value, i) => ({name: 'pkg' + i, value}))
  const lookup = jest.fn(() => true)
  const result = new ValidateGitHubCommit({sources, env}).validateSync(lookup)
  expect(lookup).toHaveBeenCalledTimes(2)
  expect(lookup).toHaveBeenCalledWith(expect.objectContaining({host: 'git.corp:8443', sha}))
  expect(result.errors.map(e => e.code)).toEqual(Array(4).fill('INVALID_PORT'))
})

test('pnpm checks only the recorded resolution and counts implicit registries', () => {
  const lockfileText = `lockfileVersion: '9.0'
packages:
  '@scope/demo@1.0.0':
    resolution: {type: git, repo: 'https://github.com/org/demo.git', commit: '${sha}'}
  other@2.0.0:
    version: 'github:unrelated/repo#branch'
    resolution: {integrity: sha512-example}
`
  const parser = new ParseLockfile({lockfileType: 'pnpm', lockfileText})
  expect(parser.parseSync().sources).toBeUndefined()
  const {sources} = parser.parseSync({includeSources: true})
  const validator = new ValidateGitHubCommit({sources, env: {}})
  const lookup = jest.fn(() => false)
  const result = validator.validateSync(lookup)
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(result.skippedImplicitRegistries).toBe(1)
  expect(result.errors).toEqual([
    expect.objectContaining({name: '@scope/demo', repository: 'org/demo', sha, code: 'UNREACHABLE'})
  ])
})

test('Berry declaration-only commit selectors require ancestry evidence', () => {
  const lockfileText = `__metadata:
  version: 8
"app@workspace:.":
  version: 0.0.0
  resolution: "app@workspace:."
  dependencies:
    tool: "https://github.com/org/tool.git#commit=${sha}"
    nested: "npm:1.0.0"
    optional: "https://github.com/org/optional.git#commit=${sha}"
    short: "https://github.com/org/short.git#commit=abcdef0"
  dependenciesMeta:
    optional:
      optional: true
"nested@npm:1.0.0":
  version: 1.0.0
  resolution: "nested@npm:1.0.0"
  dependencies:
    child: "git+ssh://git@github.com/org/child.git#commit=${sha}"
`
  const parser = new ParseLockfile({lockfileType: 'yarn', lockfileText})
  const {sources} = parser.parseSync({includeSources: true})
  const lookup = jest.fn(source => source.repository !== 'org/optional')
  const result = new ValidateGitHubCommit({sources, env: {}}).validateSync(lookup)
  expect(lookup).toHaveBeenCalledTimes(3)
  expect(result.errors).toEqual([
    expect.objectContaining({name: 'optional', sha, code: 'UNREACHABLE'}),
    expect.objectContaining({name: 'short', code: 'UNPINNED'})
  ])
})
