'use strict'

const path = require('path')
const main = require('../src/main')

describe('Main CLI logic', () => {
  test.each([false, true])(
    'counts unsupported formats separately from findings (HTTPS: %s)',
    async withHttps => {
      const validators = [{name: 'validateIntegrity', options: {integrityStrict: true}}]
      if (withHttps) validators.push({name: 'validateHttps'})
      const result = await main.runValidators({
        path: path.join(__dirname, '../../lockfile-lint-api/__tests__/__fixtures__/yarnberry.lock'),
        type: 'yarn',
        validators
      })
      expect(result.unsupportedFormatFailures).toBe(1)
      expect(result.validatorFailures).toBe(withHttps ? 5 : 1)
    }
  )

  describe('Invoking validators should handle errors and defaults', () => {
    test('when no validator function is provided expect to fail', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-only-http.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateHttps',
          options: []
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(2)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(0)
    })

    test('should handle exceptions when validators arent provided for runValidators method', async () => {
      await expect(main.runValidators()).rejects.toThrow('provided object must have a validators array list')
    })

    test('should handle unknown validator function name gracefully', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-only-http.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: `unknown-validator-function-${Math.random().toString(36)}`,
          options: []
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(0)
      expect(result.validatorCount).toEqual(0)
      expect(result.validatorSuccesses).toEqual(0)
    })
  })

  describe('validateHttp', () => {
    test('a failing validator should return proper validation failed object', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-only-http.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateHttps',
          options: []
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(2)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(0)
    })

    test('a successful validator should return proper validation object', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-only-https.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateHttps',
          options: []
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(0)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(1)
    })
  })

  describe('validateHosts', () => {
    test('a failing validator should return proper validation failed object', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-only-https.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateHosts',
          values: ['npm']
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(2)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(0)
    })

    test('a failing validator should throw an error if an empty host is not allowed', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/package-lock-empty-hostname.json')
      const lockfileType = 'npm'
      const validators = [
        {
          name: 'validateHosts',
          values: ['npm'],
          options: {
            emptyHostname: false
          }
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(2)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(0)
    })

    test('a successful validator should return proper validation object', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-only-https.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateHosts',
          values: ['yarn']
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(0)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(1)
    })

    test('should fail with an empty npm lock file', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/empty.json')
      const lockfileType = 'npm'
      const validators = [
        {
          name: 'validateHosts',
          values: ['npm']
        }
      ]

      await expect(
        main.runValidators({path: lockfilePath, type: lockfileType, validators})
      ).rejects.toThrow('Unable to parse npm lockfile')
    })

    test('should fail with an empty yarn lock file', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/empty.json')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateHosts',
          values: ['yarn']
        }
      ]

      await expect(
        main.runValidators({path: lockfilePath, type: lockfileType, validators})
      ).rejects.toThrow('Unable to parse yarn lockfile')
    })
  })

  describe('validateSchemes', () => {
    test('should fail validating allowed schemes for a package-lock.json file', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/package-lock-git-scheme.json')
      const lockfileType = 'npm'
      const validators = [
        {
          name: 'validateSchemes',
          values: ['https']
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(2)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(0)
    })

    test('should succeed validating allowed schemes for a package-lock.json file', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/package-lock-git-scheme.json')
      const lockfileType = 'npm'
      const validators = [
        {
          name: 'validateSchemes',
          values: ['https:', 'git+https:']
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(0)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(1)
    })

    test('should fail validating allowed schemes for a yarn.lock file', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-lock-schemes.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateSchemes',
          values: ['https']
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(3)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(0)
    })

    test('should succeed validating allowed schemes for a yarn.lock file', async () => {
      const lockfilePath = path.join(__dirname, '/fixtures/yarn-lock-schemes.lock')
      const lockfileType = 'yarn'
      const validators = [
        {
          name: 'validateSchemes',
          values: ['https:', 'git+https:']
        }
      ]

      const result = await main.runValidators({
        path: lockfilePath,
        type: lockfileType,
        validators
      })

      expect(result.validatorFailures).toEqual(0)
      expect(result.validatorCount).toEqual(1)
      expect(result.validatorSuccesses).toEqual(1)
    })
  })
})
