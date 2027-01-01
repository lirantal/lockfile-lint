'use strict'

const https = require('https')
const {EventEmitter} = require('events')
const {PassThrough} = require('stream')
const {ValidateGitHubCommit} = require('..')
const {configuration, requestJson, createVerifier} = require('../src/common/GitHubClient')
const tip = 'b'.repeat(40)
const pin = 'a'.repeat(40)
const metadata = {default_branch: 'master'}
const ref = {ref: 'refs/heads/master', object: {type: 'commit', sha: tip}}
const origin = 'https://api.github.com/repos/org/repo'
const source = {host: 'github.com', repository: 'org/repo', sha: pin}
const dep = {name: 'tool', value: 'github:org/repo#' + pin}

function expectStructuredGitHubDiagnostic (error, expected) {
  expect(error).toMatchObject(
    Object.assign(
      {
        package: error.name,
        host: 'github.com',
        repository: 'org/repo',
        category: 'policyViolation'
      },
      expected
    )
  )
  expect(error.message).toContain('Package: ' + error.name)
  expect(error.message).toContain('Repository: github.com/org/repo')
}

function response (body, statusCode = 200) {
  return (url, options, callback) => {
    const req = new EventEmitter()
    const res = new PassThrough()
    res.statusCode = statusCode
    res.on('close', () => req.emit('close'))
    callback(res)
    res.end(typeof body === 'string' ? body : JSON.stringify(body))
    return req
  }
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.spyOn(https, 'get').mockImplementation(() => {
    throw new Error('Unexpected network request')
  })
})
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

test('sync and async are explicit and missing evidence fails closed', () => {
  expect(() => new ValidateGitHubCommit()).toThrow('includeSources')
  const check = new ValidateGitHubCommit({sources: [dep], env: {}})
  expect(() => check.validateSync()).toThrow('lookup')
  expect(check.validateSync(() => true).type).toBe('success')
  const unreachable = check.validateSync(() => false).errors[0]
  expectStructuredGitHubDiagnostic(unreachable, {
    code: 'UNREACHABLE',
    name: 'tool',
    sha: pin,
    pinnedSha: pin,
    checkedBranch: 'repository default',
    reason: 'GitHub commit is outside the upstream default branch history'
  })
  const unverifiable = check.validateSync(() => undefined).errors[0]
  expectStructuredGitHubDiagnostic(unverifiable, {
    code: 'UNVERIFIABLE',
    name: 'tool',
    sha: pin,
    pinnedSha: pin,
    checkedBranch: 'repository default',
    reason: 'Could not verify GitHub commit',
    category: 'lookupFailure'
  })
  expect(
    check.validateSync(() => {
      throw new Error('secret')
    }).errors[0].message
  ).not.toContain('secret')
  expect(https.get).not.toHaveBeenCalled()
})

test('branches, tags, short refs and missing pins fail locally without leaking selectors', async () => {
  const sources = ['main', 'v2', 'abcdef0', ''].map((ref, i) => ({
    name: '@scope/pkg' + i + '@https://secret@github.com/org/repo',
    value: 'github:org/repo#' + ref
  }))
  sources.push({name: 'registry', value: 'https://registry.npmjs.org/pkg/-/pkg.tgz'})
  const result = await new ValidateGitHubCommit({sources, env: {}}).validate()
  expect(result.errors.map(error => error.code)).toEqual(Array(4).fill('UNPINNED'))
  expect(result.errors[0].name).toBe('@scope/pkg0')
  expect(result.errors[0]).toMatchObject({
    package: '@scope/pkg0',
    repository: 'org/repo',
    code: 'UNPINNED',
    checkedBranch: 'repository default',
    reason: 'Expected a GitHub dependency pinned to a full commit SHA',
    category: 'policyViolation'
  })
  expect(result.errors[0].message).toContain('Commit: (full SHA required)')
  expect(JSON.stringify(result)).not.toContain('secret')
  expect(https.get).not.toHaveBeenCalled()
})

test('anonymous verification shares the tip and comparisons and spaces requests', async () => {
  const other = 'c'.repeat(40)
  https.get
    .mockImplementationOnce(response(metadata))
    .mockImplementationOnce(response(ref))
    .mockImplementationOnce(response({base_commit: {sha: pin}, merge_base_commit: {sha: pin}}))
    .mockImplementationOnce(response({base_commit: {sha: other}, merge_base_commit: {sha: pin}}))
  const sources = [
    dep,
    dep,
    {name: 'alias', value: dep.value},
    {name: 'tip', value: 'org/repo#' + tip},
    {name: 'fork', value: 'org/repo#' + other}
  ]
  const promise = new ValidateGitHubCommit({sources, env: {}}).validate()
  await jest.advanceTimersByTimeAsync(999)
  expect(https.get).toHaveBeenCalledTimes(1)
  expect(https.get.mock.calls[0][1].headers.Authorization).toBeUndefined()
  await jest.advanceTimersByTimeAsync(2001)
  expect(https.get.mock.calls.map(call => call[0])).toEqual([
    origin,
    origin + '/git/ref/heads/master',
    origin + '/compare/' + pin + '...' + tip + '?per_page=1',
    origin + '/compare/' + other + '...' + tip + '?per_page=1'
  ])
  const result = await promise
  expect(result.errors).toHaveLength(1)
  expect(result.errors[0].message).toContain('refs/heads/master')
  expect(result.errors[0]).toMatchObject({
    code: 'UNREACHABLE',
    name: 'fork',
    package: 'fork',
    sha: other,
    pinnedSha: other,
    branch: 'master',
    checkedBranch: 'refs/heads/master',
    reason: 'GitHub commit is outside the upstream default branch history',
    category: 'policyViolation'
  })
})

test.each([301, 401, 403, 404, 429, 500])('HTTP %i cannot verify ancestry', async status => {
  https.get.mockImplementationOnce(response({}, status))
  const result = await new ValidateGitHubCommit({
    sources: [dep],
    env: {GITHUB_TOKEN: 'secret'}
  }).validate()
  expect(https.get).toHaveBeenCalledTimes(1)
  expect(https.get.mock.calls[0][1].headers.Authorization).toBe('Bearer secret')
  expect(result.errors[0]).toMatchObject({
    code: 'UNVERIFIABLE',
    name: 'tool',
    package: 'tool',
    repository: 'org/repo',
    sha: pin,
    pinnedSha: pin,
    checkedBranch: 'repository default',
    reason: 'Could not verify GitHub commit (HTTP ' + status + ')',
    category: 'lookupFailure'
  })
  expect(result.errors[0].message).toContain('HTTP ' + status)
  expect(JSON.stringify(result)).not.toContain('secret')
})

test('stops after rate limiting across repositories', async () => {
  https.get.mockImplementationOnce(response({}, 429))
  const sources = [dep, {name: 'two', value: 'other/project#' + tip}]
  const result = await new ValidateGitHubCommit({sources, env: {}}).validate()
  expect(result.errors).toHaveLength(2)
  expect(https.get).toHaveBeenCalledTimes(1)
})

test('enterprise credentials stay on the configured server', async () => {
  const env = {GITHUB_SERVER_URL: 'https://git.corp/', GITHUB_TOKEN: 'secret'}
  const sources = [
    {name: 'enterprise', value: 'https://git.corp/org/repo#' + tip},
    {name: 'public', value: 'org/repo#' + tip}
  ]
  https.get
    .mockImplementationOnce(response(metadata))
    .mockImplementationOnce(response(ref))
    .mockImplementationOnce(response({default_branch: 'release/v1#stable'}))
    .mockImplementationOnce(response({ref: 'refs/heads/release/v1#stable', object: ref.object}))
  const check = new ValidateGitHubCommit({sources, env})
  expect(JSON.stringify(check)).not.toContain('secret')
  const promise = check.validate()
  await jest.advanceTimersByTimeAsync(3000)
  expect((await promise).type).toBe('success')
  expect(https.get.mock.calls.map(call => call[0])).toEqual([
    'https://git.corp/api/v3/repos/org/repo',
    'https://git.corp/api/v3/repos/org/repo/git/ref/heads/master',
    origin,
    origin + '/git/ref/heads/release/v1%23stable'
  ])
  expect(https.get.mock.calls[0][1].headers.Authorization).toBe('Bearer secret')
  expect(https.get.mock.calls[1][1].headers.Authorization).toBe('Bearer secret')
  expect(https.get.mock.calls[2][1].headers.Authorization).toBeUndefined()
  expect(https.get.mock.calls[3][1].headers.Authorization).toBeUndefined()
})

test('accepts Actions endpoints and rejects unsafe combinations', () => {
  const api = 'https://git.corp/api/v3'
  expect(configuration({GITHUB_API_URL: api}).server).toBe('git.corp')
  expect(configuration({GITHUB_API_URL: 'https://api.github.com'}).server).toBe('github.com')
  expect(() => configuration({GITHUB_SERVER_URL: 'http://git.corp'})).toThrow('HTTPS')
  expect(() =>
    configuration({GITHUB_SERVER_URL: 'https://github.com', GITHUB_API_URL: api})
  ).toThrow('Inconsistent')
})

test('malformed or mismatched responses fail closed', async () => {
  for (const data of [
    'bad json',
    {},
    {default_branch: ''},
    {default_branch: '../main'},
    {default_branch: 'foo//bar'},
    {default_branch: 'bad branch'}
  ]) {
    https.get.mockImplementationOnce(response(data))
    const result = await new ValidateGitHubCommit({sources: [dep], env: {}}).validate()
    expect(result.errors[0].code).toBe('UNVERIFIABLE')
  }
  const request = jest
    .fn()
    .mockResolvedValueOnce(metadata)
    .mockResolvedValueOnce(ref)
    .mockResolvedValueOnce({
      base_commit: {sha: tip},
      merge_base_commit: {sha: pin}
    })
  const promise = createVerifier(configuration({}), request)(source)
  const assertion = expect(promise).rejects.toThrow('Invalid comparison')
  await jest.advanceTimersByTimeAsync(2000)
  await assertion
})

test('times out an unresponsive endpoint', async () => {
  const req = new EventEmitter()
  req.destroy = error => req.emit('error', error)
  https.get.mockReturnValueOnce(req)
  const assertion = expect(requestJson(origin)).rejects.toThrow('Timeout')
  await jest.advanceTimersByTimeAsync(10000)
  await assertion
})

test('rejects malformed GitHub paths without attempting to fetch them', async () => {
  const sources = [
    {name: 'invalid', value: 'github:org'},
    {name: 'escaped', value: 'https://github.com/a/%2F#' + pin}
  ]
  const result = await new ValidateGitHubCommit({sources, env: {}}).validate()
  expect(result.errors).toHaveLength(2)
  expect(result.errors[0].message).toContain('(invalid)')
  expect(https.get).not.toHaveBeenCalled()
})

test('caps oversized GitHub responses', async () => {
  https.get.mockImplementationOnce(response('x'.repeat(8 * 1024 * 1024 + 1)))
  const assertion = expect(requestJson(origin)).rejects.toThrow('Response too large')
  await jest.advanceTimersByTimeAsync(0)
  await assertion
})

test.each([
  {ref: 'refs/tags/master', object: ref.object},
  {ref: 'refs/heads/main', object: ref.object},
  {ref: ref.ref, object: {type: 'commit', sha: 'abc'}},
  {ref: ref.ref, object: {type: 'tag', sha: tip}}
])('rejects mismatched branch evidence %# without fallback', async data => {
  https.get.mockImplementationOnce(response(metadata)).mockImplementationOnce(response(data))
  const promise = new ValidateGitHubCommit({sources: [dep], env: {}}).validate()
  await jest.advanceTimersByTimeAsync(1000)
  expect((await promise).errors[0].code).toBe('UNVERIFIABLE')
  expect(https.get).toHaveBeenCalledTimes(2)
})

test('caches missing metadata per repository within one run and refreshes on the next', async () => {
  const sources = [dep, {name: 'another', value: 'Org/Repo#' + tip}]
  const validator = new ValidateGitHubCommit({sources, env: {}})
  https.get.mockImplementationOnce(response({}, 404)).mockImplementationOnce(response({}, 404))
  for (let i = 0; i < 2; i++) {
    const result = await validator.validate()
    expect(result.errors.map(e => e.code)).toEqual(['UNVERIFIABLE', 'UNVERIFIABLE'])
  }
  expect(https.get).toHaveBeenCalledTimes(2)
})
