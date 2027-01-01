'use strict'

const semver = require('semver')
const path = require('path')
// eslint-disable-next-line security/detect-child-process
const childProcess = require('child_process')
const cliExecPath = path.join(__dirname, '../bin/lockfile-lint.js')
const {
  ValidateHostManager,
  ValidateUrlManager,
  ValidateIntegrityManager,
  ValidatePackageNamesManager
} = require('../src/validators/index')

describe('CLI tests', () => {
  test('Running without parameters should display help', done => {
    const process = childProcess.spawn('node', [cliExecPath])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stdout.on('close', () => {
      expect(output).toContain('Usage:')
      expect(output).toContain('Options:')
      expect(output).toContain('Examples:')
      done()
    })
  })

  test('Running without parameters should display a requirement for the p option', done => {
    const process = childProcess.spawn('node', [cliExecPath])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stdout.on('close', () => {
      expect(output).toContain('Missing required argument: p')
      done()
    })
  })

  test('Checking for version number should be semver compatible and exit with no errors', done => {
    const process = childProcess.spawn('node', [cliExecPath, '--version'])

    let output = ''
    process.stdout.on('data', chunk => {
      output += chunk
    })

    process.on('close', exit => {
      expect(semver.valid(output.trim())).toBeTruthy()
      expect(exit).toBe(0)
      done()
    })
  })

  test('Linting a file that has wrong host should display grouped diagnostics and use exit code 1', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-only-http.lock',
      '--validate-https',
      '--format',
      'plain'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output).toContain('Lockfile diagnostics: __tests__/fixtures/yarn-only-http.lock')
      expect(output).toContain('Package: debug@^4.1.1')
      expect(output).toContain('Check: HTTPS source verification (--validate-https)')
      expect(output).toContain('protocol: http:')
      expect(output).toContain('protocol: https:')
      expect(output).toContain('Package: ms@^2.1.1')
      expect(output).toContain('Error: security issues detected!')
      expect(exitCode).toBe(1)
      done()
    })
  })

  test.each([
    ['a file that does not exist', '__tests__/fixtures/yarn-only-htp.lock'],
    ['a glob without matches', '__tests__/fixtures/nothing-here/**/yarn.lock'],
    ['an empty path', '']
  ])('Linting %s should display an error message and use exit code 1', (_, lockfilePath, done) => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      lockfilePath,
      '--validate-https'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output).toContain(`Error: no lockfile found for path: ${lockfilePath}`)
      expect(exitCode).toBe(1)
      done()
    })
  })

  test('Linting a file that has wrong host should return exit code 1', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-only-http.lock',
      '--validate-https'
    ])

    process.on('close', exitCode => {
      expect(exitCode).toBe(1)
      done()
    })
  })

  test('Linting a file that has incorrect package name in resolved url should return exit code 1', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-incorrect-package-name.lock',
      '--validate-package-names',
      '--allowed-hosts',
      'yarn'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output).toContain('Package name verification (--validate-package-names)')
      expect(output).toContain('actual package name')
      expect(exitCode).toBe(1)
      done()
    })
  })

  test('Linting a file that has invalid integrity hash type should return exit code 1', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'npm',
      '--path',
      '__tests__/fixtures/package-lock-sha1.json',
      '--validate-integrity',
      '--allowed-hosts',
      'npm'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output).toContain('Integrity metadata verification (--validate-integrity)')
      expect(output).toContain('integrity: sha1-')
      expect(exitCode).toBe(1)
      done()
    })
  })

  test('Linting should not run a validator when its flag is not set', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'npm',
      '--path',
      '__tests__/fixtures/package-lock-sha1.json',
      '--allowed-hosts',
      'npm'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output.indexOf('detected invalid integrity hash type for package')).toBe(-1)
      expect(exitCode).toBe(0)
      done()
    })
  })

  test('Linting should not run a validator when its flag is set to "false"', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'npm',
      '--path',
      '__tests__/fixtures/package-lock-sha1.json',
      '--validate-integrity',
      'false',
      '--allowed-hosts',
      'npm'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output.indexOf('detected invalid integrity hash type for package')).toBe(-1)
      expect(exitCode).toBe(0)
      done()
    })
  })

  test('Providing conflicting arguments should display an error', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-only-http.lock',
      '--validate-https',
      '--allowed-schemes',
      'https:'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stderr.on('close', _ => {
      expect(
        output.indexOf('Arguments allowed-schemes and validate-https are mutually exclusive')
      ).not.toBe(-1)
      done()
    })
  })

  test('Allowed hosts and allowed urls flags should work together', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-and-github-url.lock',
      '--allowed-hosts',
      'yarn',
      '--allowed-urls',
      'https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stderr.on('close', _ => {
      expect(output).toBe('')
      done()
    })
  })

  test('default usage has output with symbols and color', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-incorrect-package-name.lock',
      '--validate-package-names',
      '--allowed-hosts',
      'yarn'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stderr.on('close', _ => {
      expect(output).toMatch(/[×✖]/)
      expect(output).toContain('\x1b[0m')
      done()
    })
  })

  test('When using --pretty formatting then output has symbols and color', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-incorrect-package-name.lock',
      '--validate-package-names',
      '--allowed-hosts',
      'yarn',
      '--format',
      'pretty'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stderr.on('close', _ => {
      expect(output).toMatch(/[×✖]/)
      expect(output).toContain('\x1b[0m')
      done()
    })
  })

  test('When using --plain formatting then output does not have symbols or color', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'yarn',
      '--path',
      '__tests__/fixtures/yarn-incorrect-package-name.lock',
      '--validate-package-names',
      '--allowed-hosts',
      'yarn',
      '--format',
      'plain'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.stderr.on('close', _ => {
      expect(output).not.toMatch(/[×✖]/)
      expect(output).not.toContain('\x1b[0m')
      done()
    })
  })

  test('Package lock which has aliases to other packages should detect that and return errors', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'npm',
      '--path',
      '__tests__/fixtures/package-lock-v3-package-name-aliases.json',
      '--validate-package-names',
      '--allowed-hosts',
      'npm'
    ])

    let output = ''
    process.stderr.on('data', chunk => {
      output += chunk
    })

    process.on('close', exitCode => {
      expect(output).toMatch(/Package: string-width-cjs/)
      expect(output).toMatch(/Package: strip-ansi-cjs/)
      expect(output).toMatch(/Package: wrap-ansi-cjs/)
      expect(output).toMatch(/actual package name: string-width/)
      expect(output).toMatch(/actual package name: strip-ansi/)
      expect(output).toMatch(/actual package name: wrap-ansi/)
      expect(output).toMatch(/Error: security issues detected!/)
      expect(exitCode).toBe(1)
      done()
    })
  })

  test('Package lock which has aliases to other packages should allow passing when aliases are provided', done => {
    const process = childProcess.spawn('node', [
      cliExecPath,
      '--type',
      'npm',
      '--path',
      '__tests__/fixtures/package-lock-v3-package-name-aliases.json',
      '--validate-package-names',
      '--allowed-package-name-aliases',
      'string-width-cjs:string-width',
      'wrap-ansi-cjs:wrap-ansi',
      'strip-ansi-cjs:strip-ansi',
      '--allowed-hosts',
      'npm'
    ])

    process.on('close', exitCode => {
      // No error should be thrown
      expect(exitCode).toBe(0)
      done()
    })
  })

  describe('cosmiconfig integration', () => {
    test('options are loaded from cosmiconfig files', done => {
      const lintProcess = childProcess.spawn('node', [cliExecPath], {
        cwd: path.join(__dirname, 'fixtures/valid-config')
      })

      lintProcess.on('close', exitCode => {
        expect(exitCode).toBe(0)
        done()
      })
    })

    test('command-line options take precedence', done => {
      const lintProcess = childProcess.spawn(
        'node',
        [cliExecPath, '-p', '../yarn-only-http.lock'],
        {
          cwd: path.join(__dirname, 'fixtures/valid-config')
        }
      )

      lintProcess.on('close', exitCode => {
        expect(exitCode).toBe(1)
        done()
      })
    })

    test('invalid config files are ignored', done => {
      const lintProcess = childProcess.spawn(
        'node',
        [cliExecPath, '-p', '../yarn-only-https.lock', '--type', 'yarn', '--validate-https'],
        {
          cwd: path.join(__dirname, 'fixtures/invalid-config'),
          env: Object.assign({}, process.env, {DEBUG: 'lockfile-lint'})
        }
      )

      let stderr = ''
      lintProcess.stderr.on('data', chunk => {
        stderr += chunk
      })

      lintProcess.on('close', exitCode => {
        expect(stderr).toEqual(
          expect.stringMatching(/error encountered while loading configuration/i)
        )
        expect(exitCode).toBe(0)
        done()
      })
    })
  })
})

describe('Validator managers:', () => {
  test('Host manager should work together with URL manager', () => {
    const result = ValidateHostManager({
      path: '__tests__/fixtures/yarn-and-github-url.lock',
      type: 'yarn',
      validatorValues: ['yarn'],
      validatorOptions: {
        allowedUrls: ['https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247']
      }
    })
    expect(result).toEqual({
      type: 'success',
      errors: []
    })
  })

  test('Host manager should return errors for lock file with packages on other hosts', () => {
    const result = ValidateHostManager({
      path: '__tests__/fixtures/yarn-and-github-url.lock',
      type: 'yarn',
      validatorValues: ['yarn']
    })
    expect(result).toMatchObject({
      type: 'error',
      errors: [
        {
          message:
            'detected invalid host(s) for package: bolt11@https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247\n    expected: registry.yarnpkg.com\n    actual: github.com\n',
          package:
            'bolt11@https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247',
          evidence: {
            host: 'github.com'
          },
          expected: {
            allowedHosts: ['registry.yarnpkg.com']
          },
          category: 'policyViolation'
        }
      ]
    })
  })

  test('URL manager should return errors for lock file with packages on other URLs', () => {
    const result = ValidateUrlManager({
      path: '__tests__/fixtures/yarn-and-github-url.lock',
      type: 'yarn',
      validatorValues: ['https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247']
    })

    expect(result).toMatchObject({
      type: 'error',
      errors: [
        {
          message:
            'detected invalid url(s) for package: ms@^2.1.1\n    expected: https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247\n    actual: https://registry.yarnpkg.com/ms/-/ms-2.1.2.tgz#d09d1f357b443f493382a8eb3ccd183872ae6009\n',
          package: 'ms@^2.1.1',
          evidence: {
            resolved:
              'https://registry.yarnpkg.com/ms/-/ms-2.1.2.tgz#d09d1f357b443f493382a8eb3ccd183872ae6009'
          },
          expected: {
            allowedUrls: [
              'https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247'
            ]
          },
          category: 'policyViolation'
        }
      ]
    })
  })

  test('Integrity manager should return errors for lock file with packages with sha1 integrity', () => {
    const result = ValidateIntegrityManager({
      path: '__tests__/fixtures/package-lock-sha1.json',
      type: 'npm',
      validatorValues: ['https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247']
    })

    expect(result).toMatchObject({
      type: 'error',
      errors: [
        {
          message:
            'detected invalid integrity hash type for package: typescript@4.8.3-4b39c20edf186cd85bb485386ba7d48590c3bf0c\n    expected: sha512\n    actual: sha1-1ZNEUixLxGSmWnMKxpUAf9tm3Yg=\n',
          package: 'typescript@4.8.3-4b39c20edf186cd85bb485386ba7d48590c3bf0c',
          evidence: {
            integrity: 'sha1-1ZNEUixLxGSmWnMKxpUAf9tm3Yg='
          },
          expected: {
            integrity: 'sha512'
          },
          category: 'policyViolation'
        }
      ]
    })
  })

  test('Package name validator should error if aliases are used and not added as trusted policy', () => {
    const result = ValidatePackageNamesManager({
      path: '__tests__/fixtures/package-lock-v3-package-name-aliases.json',
      type: 'npm',
      validatorValues: []
    })

    expect(result).toMatchObject({
      type: 'error',
      errors: [
        {
          message:
            'detected resolved URL for package with a different name: string-width-cjs\n    expected: string-width-cjs\n    actual: string-width\n',
          package: 'string-width-cjs',
          evidence: {
            expectedPackageName: 'string-width-cjs',
            actualPackageName: 'string-width'
          },
          category: 'policyViolation'
        },
        {
          message:
            'detected resolved URL for package with a different name: strip-ansi-cjs\n    expected: strip-ansi-cjs\n    actual: strip-ansi\n',
          package: 'strip-ansi-cjs',
          evidence: {
            expectedPackageName: 'strip-ansi-cjs',
            actualPackageName: 'strip-ansi'
          },
          category: 'policyViolation'
        },
        {
          message:
            'detected resolved URL for package with a different name: wrap-ansi-cjs\n    expected: wrap-ansi-cjs\n    actual: wrap-ansi\n',
          package: 'wrap-ansi-cjs',
          evidence: {
            expectedPackageName: 'wrap-ansi-cjs',
            actualPackageName: 'wrap-ansi'
          },
          category: 'policyViolation'
        }
      ]
    })
  })
})
