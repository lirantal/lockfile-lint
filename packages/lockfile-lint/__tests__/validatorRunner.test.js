'use strict'

jest.mock('../src/validators', () => ({
  ValidateGitHubCommitManager: jest.fn(),
  ValidateHttpsManager: jest.fn()
}))

const {ValidateGitHubCommitManager, ValidateHttpsManager} = require('../src/validators')
const {runValidators} = require('../src/main')

const validators = [{name: 'validateGithubCommits'}, {name: 'validateHttps'}]

afterEach(() => {
  jest.resetAllMocks()
})

test('waits for an async result before starting the next local check', async () => {
  const calls = []
  ValidateGitHubCommitManager.mockImplementation(async () => {
    await Promise.resolve()
    calls.push('lookup finished')
    return {type: 'success', errors: []}
  })
  ValidateHttpsManager.mockImplementation(() => {
    calls.push('local check started')
    return {type: 'success', errors: []}
  })

  const summary = await runValidators({validators})
  expect(calls).toEqual(['lookup finished', 'local check started'])
  expect(summary).toMatchObject({validatorCount: 2, validatorSuccesses: 2, validatorFailures: 0})
})

test('propagates a rejection and stops before the next validator', async () => {
  const failure = new Error('unexpected lookup failure')
  ValidateGitHubCommitManager.mockRejectedValue(failure)

  await expect(runValidators({validators})).rejects.toBe(failure)
  expect(ValidateHttpsManager).not.toHaveBeenCalled()
})

test.each([
  {type: 'unknown', errors: []},
  {type: 'success'},
  {type: 'success', errors: [{message: 'unexpected finding'}]},
  {type: 'error', errors: []}
])('rejects inconsistent validator results %p', async result => {
  ValidateGitHubCommitManager.mockResolvedValue(result)
  ValidateHttpsManager.mockReturnValue({type: 'success', errors: []})
  await expect(runValidators({validators})).rejects.toThrow('Invalid result from validateGithubCommits')
  expect(ValidateHttpsManager).not.toHaveBeenCalled()
})
