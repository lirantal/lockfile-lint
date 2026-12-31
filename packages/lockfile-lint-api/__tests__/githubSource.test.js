'use strict'

const {ParseLockfile} = require('..')
const {githubSource} = require('../src/common/GitHubSource')
const sha = 'a'.repeat(40)

test.each([
  'github:Org/Repo#', 'org/repo#', 'git+https://github.com/org/repo.git#',
  'git@github.com:org/repo.git#', 'git+ssh://git@github.com/org/repo.git#',
  'https://github.com/org/repo#commit=', 'https://codeload.github.com/org/repo/tar.gz/',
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
          optionalDependencies: {payload: value}, resolved: 'https://registry.npmjs.org/parent'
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
  '# yarn lockfile v1\n\n"pkg@1":\n  version "1"\n  resolved "https://github.com/org/repo.git#' + sha + '"',
  '__metadata:\n  version: 6\n"pkg@1":\n  version: 1\n  resolution: "pkg@git+ssh://git@github.com/org/repo.git#commit=' + sha + '"'
])('captures resolved Yarn source %#', lockfileText => {
  const parser = new ParseLockfile({lockfileText, lockfileType: 'yarn'})
  const {sources} = parser.parseSync({includeSources: true})
  expect(githubSource(sources[0].value).sha).toBe(sha)
})
