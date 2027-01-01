'use strict'

const ValidatorHost = require('../src/validators/ValidateHost')
const ValidatorHTTPS = require('../src/validators/ValidateHttps')
const ValidatorUrl = require('../src/validators/ValidateUrl')
const ValidatorScheme = require('../src/validators/ValidateScheme')
const ValidatorPackageNames = require('../src/validators/ValidatePackageNames')
const ValidatorIntegrity = require('../src/validators/ValidateIntegrity')

describe('Validator structured diagnostics', () => {
  test('host diagnostics preserve the legacy message and add policy evidence', () => {
    const validator = new ValidatorHost({
      packages: {
        '@babel/code-frame': {
          resolved: 'https://registry.yarnpkg.com/@babel/code-frame/-/code-frame-7.0.0.tgz'
        }
      }
    })

    const result = validator.validate(['npm'])

    expect(result.type).toBe('error')
    expect(result.errors[0]).toMatchObject({
      message:
        'detected invalid host(s) for package: @babel/code-frame\n    expected: registry.npmjs.org\n    actual: registry.yarnpkg.com\n',
      package: '@babel/code-frame',
      evidence: {
        resolved: 'https://registry.yarnpkg.com/@babel/code-frame/-/code-frame-7.0.0.tgz',
        host: 'registry.yarnpkg.com'
      },
      expected: {
        allowedHosts: ['registry.npmjs.org']
      },
      explanation: 'Resolved package host is outside the configured allowed host policy.',
      nextSteps:
        'Use a package source from an allowed host or intentionally update the allowed host policy.',
      category: 'policyViolation'
    })
  })

  test('HTTPS diagnostics preserve the legacy message and add protocol evidence', () => {
    const validator = new ValidatorHTTPS({
      packages: {
        meow: {
          resolved: 'http://registry.npmjs.org/meow/-/meow-4.0.1.tgz'
        }
      }
    })

    const result = validator.validate()

    expect(result.type).toBe('error')
    expect(result.errors[0]).toMatchObject({
      message:
        'detected invalid protocol for package: meow\n    expected: https:\n    actual: http:\n',
      package: 'meow',
      evidence: {
        resolved: 'http://registry.npmjs.org/meow/-/meow-4.0.1.tgz',
        protocol: 'http:'
      },
      expected: {
        protocol: 'https:'
      },
      explanation: 'Resolved package source uses a non-HTTPS protocol.',
      nextSteps: 'Use an HTTPS registry or source URL for this package.',
      category: 'policyViolation'
    })
  })

  test('URL diagnostics preserve the legacy message and add allowed URL policy', () => {
    const validator = new ValidatorUrl({
      packages: {
        bolt11: {
          resolved: 'https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247'
        }
      }
    })

    const result = validator.validate(['https://registry.npmjs.org'])

    expect(result.type).toBe('error')
    expect(result.errors[0]).toMatchObject({
      message:
        'detected invalid url(s) for package: bolt11\n    expected: https://registry.npmjs.org\n    actual: https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247\n',
      package: 'bolt11',
      evidence: {
        resolved: 'https://github.com/LN-Zap/bolt11#0492874ea9ced4ab49bf0f59a62368687f147247'
      },
      expected: {
        allowedUrls: ['https://registry.npmjs.org']
      },
      explanation: 'Resolved package URL is outside the configured allowed URL policy.',
      nextSteps:
        'Use a package source from an allowed URL or intentionally update the allowed URL policy.',
      category: 'policyViolation'
    })
  })

  test('scheme diagnostics preserve the legacy message and add allowed scheme policy', () => {
    const validator = new ValidatorScheme({
      packages: {
        package1: {
          resolved: 'git+ssh://git@github.com/example/package1.git'
        }
      }
    })

    const result = validator.validate(['https:'])

    expect(result.type).toBe('error')
    expect(result.errors[0]).toMatchObject({
      message:
        'detected invalid scheme(s) for package: package1\n    expected: https:\n    actual: git+ssh:\n',
      package: 'package1',
      evidence: {
        resolved: 'git+ssh://git@github.com/example/package1.git',
        scheme: 'git+ssh:'
      },
      expected: {
        allowedSchemes: ['https:']
      },
      explanation:
        'Resolved package source uses a scheme outside the configured allowed scheme policy.',
      nextSteps:
        'Use a package source with an allowed scheme or intentionally update the allowed scheme policy.',
      category: 'policyViolation'
    })
  })

  test('package-name diagnostics preserve the legacy message and add name evidence', () => {
    const validator = new ValidatorPackageNames({
      packages: {
        'string-width-cjs@npm:string-width@^4.2.0': {
          resolved: 'https://registry.npmjs.org/string-width/-/string-width-4.2.3.tgz'
        }
      }
    })

    const result = validator.validate([])

    expect(result.type).toBe('error')
    expect(result.errors[0]).toMatchObject({
      message:
        'detected resolved URL for package with a different name: string-width-cjs\n    expected: string-width-cjs\n    actual: string-width\n',
      package: 'string-width-cjs',
      evidence: {
        resolved: 'https://registry.npmjs.org/string-width/-/string-width-4.2.3.tgz',
        expectedPackageName: 'string-width-cjs',
        actualPackageName: 'string-width'
      },
      expected: {
        packageName: 'string-width-cjs',
        aliases: {}
      },
      explanation: 'Resolved package source appears to point to a different package name.',
      nextSteps:
        'Inspect dependency aliasing or intentionally update the allowed package name aliases.',
      category: 'policyViolation'
    })
  })

  test('integrity diagnostics preserve legacy messages for invalid and unsupported checks', () => {
    const invalid = new ValidatorIntegrity({
      packages: {
        'typescript@4.8.3': {
          integrity: 'sha1-1ZNEUixLxGSmWnMKxpUAf9tm3Yg='
        }
      }
    }).validate()

    expect(invalid.type).toBe('error')
    expect(invalid.errors[0]).toMatchObject({
      message:
        'detected invalid integrity hash type for package: typescript@4.8.3\n    expected: sha512\n    actual: sha1-1ZNEUixLxGSmWnMKxpUAf9tm3Yg=\n',
      package: 'typescript@4.8.3',
      evidence: {
        integrity: 'sha1-1ZNEUixLxGSmWnMKxpUAf9tm3Yg='
      },
      expected: {
        integrity: 'sha512'
      },
      explanation: 'Package integrity metadata does not include a sha512 hash.',
      nextSteps:
        'Regenerate or update the lockfile with sha512 integrity metadata for this package.',
      category: 'policyViolation'
    })

    const unsupported = new ValidatorIntegrity({packages: {}, format: 'yarn-berry'}).validate({
      integrityStrict: true
    })

    expect(unsupported.type).toBe('error')
    expect(unsupported.errors[0]).toMatchObject({
      message:
        '--validate-integrity-strict does not support Yarn Berry lockfiles (which use "checksum" instead of "integrity").',
      unsupportedFormat: true,
      evidence: {
        format: 'yarn-berry'
      },
      expected: {
        supportedFormats: ['npm', 'Yarn Classic', 'pnpm 9.x']
      },
      explanation:
        'Strict integrity validation requires integrity metadata, but Yarn Berry lockfiles use checksum metadata instead.',
      nextSteps:
        'Use non-strict integrity validation for Yarn Berry lockfiles or validate integrity with tooling that supports Yarn Berry checksums.',
      category: 'unsupportedFormat'
    })
  })
})
