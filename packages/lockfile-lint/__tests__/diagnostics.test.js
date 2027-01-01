'use strict'

const {renderDiagnostics} = require('../src/diagnostics')

function finding (overrides) {
  const validationError = overrides.validationError || {}
  return Object.assign(
    {
      lockfilePath: 'package-lock.json',
      validatorName: 'validateHttps',
      displayName: 'HTTPS source verification',
      commandArgument: '--validate-https',
      package: validationError.package,
      validationError
    },
    overrides
  )
}

describe('diagnostics renderer', () => {
  test('returns no output for missing or empty findings', () => {
    expect(renderDiagnostics()).toEqual([])
    expect(renderDiagnostics({findings: []})).toEqual([])
    expect(renderDiagnostics({findings: null})).toEqual([])
  })

  test('groups findings by lockfile, package and check with structured sections', () => {
    const lines = renderDiagnostics({
      lockfilePath: 'fallback.lock',
      findings: [
        finding({
          lockfilePath: 'yarn.lock',
          validationError: {
            package: 'debug@^4.1.1',
            message: 'legacy debug message',
            evidence: {
              resolved: 'http://registry.yarnpkg.com/debug/-/debug-4.4.3.tgz',
              protocol: 'http:'
            },
            expected: {protocol: 'https:'},
            explanation: 'Resolved package source uses a non-HTTPS protocol.',
            nextSteps: 'Use an HTTPS registry or source URL for this package.',
            category: 'policyViolation'
          }
        }),
        finding({
          lockfilePath: 'yarn.lock',
          validationError: {
            package: 'debug@^4.1.1',
            message: 'legacy host message',
            evidence: {resolved: 'https://evil.example/debug.tgz', host: 'evil.example'},
            expected: {allowedHosts: ['registry.yarnpkg.com']},
            explanation: 'Resolved package host is outside the configured allowed host policy.',
            nextSteps:
              'Use a package source from an allowed host or intentionally update the allowed host policy.',
            category: 'policyViolation'
          },
          validatorName: 'validateHosts',
          displayName: 'Allowed host policy',
          commandArgument: '--allowed-hosts'
        }),
        finding({
          lockfilePath: 'package-lock.json',
          validationError: {
            message:
              '--validate-integrity-strict does not support Yarn Berry lockfiles (which use "checksum" instead of "integrity").',
            unsupportedFormat: true,
            evidence: {format: 'yarn-berry'},
            expected: {supportedFormats: ['npm', 'Yarn Classic', 'pnpm 9.x']},
            explanation:
              'Strict integrity validation requires integrity metadata, but Yarn Berry lockfiles use checksum metadata instead.',
            nextSteps:
              'Use non-strict integrity validation for Yarn Berry lockfiles or validate integrity with tooling that supports Yarn Berry checksums.',
            category: 'unsupportedFormat'
          },
          validatorName: 'validateIntegrity',
          displayName: 'Strict integrity metadata verification',
          commandArgument: '--validate-integrity-strict'
        })
      ],
      format: 'plain'
    })

    expect(lines).toEqual(
      expect.arrayContaining([
        'Lockfile diagnostics: yarn.lock',
        '  Package: debug@^4.1.1',
        '    Check: HTTPS source verification (--validate-https)',
        '      Evidence:',
        '        resolved: http://registry.yarnpkg.com/debug/-/debug-4.4.3.tgz',
        '        protocol: http:',
        '      Expected policy:',
        '        protocol: https:',
        '    Check: Allowed host policy (--allowed-hosts)',
        '        allowed hosts: registry.yarnpkg.com',
        'Lockfile diagnostics: package-lock.json',
        '  Lockfile-level checks',
        '    Check: Strict integrity metadata verification (--validate-integrity-strict)',
        '      Details:',
        '        --validate-integrity-strict does not support Yarn Berry lockfiles (which use "checksum" instead of "integrity").'
      ])
    )
    expect(lines.join('\n')).not.toContain('\x1b[')
  })

  test('numbers multiple findings for the same package and check', () => {
    const lines = renderDiagnostics({
      lockfilePath: 'yarn.lock',
      findings: [
        finding({validationError: {package: 'ms@^2.1.1', message: 'first legacy detail'}}),
        finding({validationError: {package: 'ms@^2.1.1', message: 'second legacy detail'}})
      ]
    })

    expect(lines).toEqual(
      expect.arrayContaining([
        '      Finding 1:',
        '        Details:',
        '          first legacy detail',
        '      Finding 2:',
        '        Details:',
        '          second legacy detail'
      ])
    )
  })

  test('renders partial legacy diagnostics under Details and indents multiline messages', () => {
    const lines = renderDiagnostics({
      lockfilePath: 'yarn.lock',
      findings: [
        finding({
          validationError: {
            package: 'left-pad@1.0.0',
            evidence: {resolved: 'http://example.test/left-pad.tgz'},
            message: 'legacy line one\nlegacy line two\n'
          }
        })
      ]
    })

    expect(lines).toEqual(
      expect.arrayContaining([
        '      Evidence:',
        '        resolved: http://example.test/left-pad.tgz',
        '      Details:',
        '        legacy line one',
        '        legacy line two',
        ''
      ])
    )
  })

  test('distinguishes GitHub policy violations from lookup failures', () => {
    const policyOutput = renderDiagnostics({
      lockfilePath: 'package-lock.json',
      findings: [
        finding({
          validatorName: 'validateGithubCommits',
          displayName: 'GitHub commit verification',
          commandArgument: '--validate-github-commits',
          package: '@example/setup',
          validationError: {
            package: '@example/setup',
            host: 'github.com',
            repository: 'example/upstream',
            pinnedSha: 'a'.repeat(40),
            checkedBranch: 'refs/heads/main',
            code: 'UNREACHABLE',
            category: 'policyViolation',
            reason: 'commit is not reachable from refs/heads/main',
            message: 'GitHub policy legacy details'
          }
        })
      ]
    }).join('\n')

    expect(policyOutput).toContain('repository: github.com/example/upstream')
    expect(policyOutput).toContain(`pinned sha: ${'a'.repeat(40)}`)
    expect(policyOutput).toContain('checked branch: refs/heads/main')
    expect(policyOutput).toContain('code: UNREACHABLE')
    expect(policyOutput).toContain('category: policyViolation')
    expect(policyOutput).toContain('outside the expected branch history')
    expect(policyOutput).not.toContain('not a confirmed trust policy violation')

    const lookupOutput = renderDiagnostics({
      lockfilePath: 'package-lock.json',
      findings: [
        finding({
          validatorName: 'validateGithubCommits',
          displayName: 'GitHub commit verification',
          commandArgument: '--validate-github-commits',
          package: '@example/setup',
          validationError: {
            name: '@example/setup',
            host: 'github.com',
            repository: 'example/upstream',
            sha: 'b'.repeat(40),
            checkedBranch: 'repository default',
            code: 'UNVERIFIABLE',
            category: 'lookupFailure',
            reason: 'HTTP 403 while requesting repository metadata',
            message:
              'Unable to verify GitHub dependency @example/setup\nHTTP 403 while requesting repository metadata'
          }
        })
      ]
    }).join('\n')

    expect(lookupOutput).toContain('code: UNVERIFIABLE')
    expect(lookupOutput).toContain('category: lookupFailure')
    expect(lookupOutput).toContain('could not be completed')
    expect(lookupOutput).toContain('not a confirmed trust policy violation')
    expect(lookupOutput).toContain('Details:')
    expect(lookupOutput).toContain('HTTP 403 while requesting repository metadata')
  })

  test('treats every non-pretty format as the plain semantic baseline', () => {
    const options = {
      lockfilePath: 'yarn.lock',
      findings: [
        Object.assign(
          finding({validationError: {package: 'debug@^4.1.1', message: 'legacy detail'}}),
          {lockfilePath: undefined}
        )
      ]
    }

    expect(renderDiagnostics(Object.assign({}, options, {format: 'plain'}))).toEqual(
      renderDiagnostics(Object.assign({}, options, {format: 'json'}))
    )
    expect(renderDiagnostics(Object.assign({}, options, {format: 'pretty'}))[0]).toBe(
      'Lockfile diagnostics: yarn.lock'
    )
  })

  test('renders standard validator defaults and configured policies', () => {
    const lines = renderDiagnostics({
      lockfilePath: 'npm-shrinkwrap.json',
      findings: [
        finding({
          validatorName: 'validateHosts',
          displayName: 'Allowed host policy',
          commandArgument: '--allowed-hosts',
          validatorValues: ['registry.npmjs.org'],
          validatorOptions: {allowedUrls: ['https://registry.npmjs.org/']},
          validationError: {
            package: 'left-pad@1.3.0',
            host: 'evil.example',
            message: 'host detail'
          }
        }),
        finding({
          validatorName: 'validateUrls',
          displayName: 'Allowed URL policy',
          commandArgument: '--allowed-urls',
          validatorValues: ['https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz'],
          validationError: {
            package: 'left-pad@1.3.0',
            evidence: {resolved: 'https://evil.example/left-pad.tgz'},
            message: 'url detail'
          }
        }),
        finding({
          validatorName: 'validateSchemes',
          displayName: 'Allowed scheme policy',
          commandArgument: '--allowed-schemes',
          validatorValues: ['https:'],
          validationError: {
            package: 'left-pad@1.3.0',
            evidence: {scheme: 'git+ssh:'},
            message: 'scheme detail'
          }
        }),
        finding({
          validatorName: 'ValidatePackageNames',
          displayName: 'Package name verification',
          commandArgument: '--validate-package-names',
          validationError: {
            package: 'alias-left-pad@npm:left-pad@1.3.0',
            evidence: {expectedName: 'alias-left-pad', actualName: 'left-pad'},
            message: 'package name detail'
          }
        }),
        finding({
          validatorName: undefined,
          displayName: 'Integrity metadata verification',
          commandArgument: '--validate-integrity',
          package: 'left-pad@1.3.0',
          validationError: {
            evidence: {integrity: '(missing)'},
            message: 'integrity detail'
          }
        }),
        finding({
          validatorName: undefined,
          displayName: 'Strict integrity metadata verification',
          commandArgument: '--validate-integrity-strict',
          validationError: {
            unsupportedFormat: true,
            message: 'strict integrity unsupported detail'
          }
        })
      ]
    }).join('\n')

    expect(lines).toContain('allowed hosts: registry.npmjs.org')
    expect(lines).toContain('allowed urls: https://registry.npmjs.org/')
    expect(lines).toContain(
      'configured policy: https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz'
    )
    expect(lines).toContain('Resolved package URL is outside the configured allowed URL policy.')
    expect(lines).toContain('configured policy: https:')
    expect(lines).toContain(
      'Resolved package source uses a scheme outside the configured allowed scheme policy.'
    )
    expect(lines).toContain('Lockfile entry should match the resolved package name')
    expect(lines).toContain('Package integrity metadata is missing or invalid.')
    expect(lines).toContain('package: left-pad@1.3.0')
    expect(lines).toContain('strict integrity unsupported detail')
  })

  test('renders arrays, nested objects, empty values, and generic fallbacks', () => {
    const lines = renderDiagnostics({
      findings: [
        {
          lockfilePath: undefined,
          displayName: undefined,
          validatorName: undefined,
          commandArgument: undefined,
          validationError: {
            name: 'legacy-package@1.0.0',
            validatorName: 'legacyValidator',
            host: 'registry.example',
            repository: 'example/legacy-package',
            sha: 'c'.repeat(40),
            branch: 'main',
            code: 'LEGACY_CODE',
            category: 'legacyCategory',
            expected: {policy: 'legacy policy'},
            reason: 'legacy reason',
            nextSteps: [{step: 'inspect lockfile', optional: ''}, 'rerun lockfile-lint'],
            evidence: {
              nested: {source: 'lockfile'},
              empty: '',
              relatedUrls: ['https://registry.example/legacy-package.tgz']
            }
          }
        },
        {
          error: {
            package: 'error-shaped-package@1.0.0',
            message: 'error-shaped detail'
          }
        },
        {
          package: 'direct-shaped-package@1.0.0',
          message: 'direct-shaped detail'
        },
        {
          validationError: {}
        }
      ]
    }).join('\n')

    expect(lines).toContain('Lockfile diagnostics: lockfile')
    expect(lines).toContain('Package: legacy-package@1.0.0')
    expect(lines).toContain('Check: legacyValidator')
    expect(lines).toContain('nested:')
    expect(lines).toContain('source: lockfile')
    expect(lines).toContain('related urls: https://registry.example/legacy-package.tgz')
    expect(lines).toContain('-')
    expect(lines).toContain('step: inspect lockfile')
    expect(lines).toContain('- rerun lockfile-lint')
    expect(lines).not.toContain('empty:')
    expect(lines).toContain('Package: error-shaped-package@1.0.0')
    expect(lines).toContain('error-shaped detail')
    expect(lines).toContain('Package: direct-shaped-package@1.0.0')
    expect(lines).toContain('direct-shaped detail')
    expect(lines).toContain('No additional diagnostic details were provided.')
  })

  test('renders GitHub variants with repository fallbacks and specific next steps', () => {
    const lines = renderDiagnostics({
      lockfilePath: 'package-lock.json',
      findings: [
        {
          validationError: {
            repository: 'example/unpinned',
            code: 'UNPINNED',
            category: 'policyViolation',
            message: 'unpinned detail'
          }
        },
        finding({
          validatorName: 'validateGithubCommits',
          displayName: undefined,
          commandArgument: undefined,
          validationError: {
            host: 'github.com',
            code: 'INVALID_PORT',
            category: 'policyViolation',
            reason: '',
            message: 'invalid port detail'
          }
        }),
        finding({
          validatorName: 'validateGithubCommits',
          displayName: undefined,
          commandArgument: undefined,
          validationError: {
            package: 'github-default@1.0.0',
            host: 'github.com',
            repository: 'example/default-policy',
            pinnedSha: 'd'.repeat(40),
            checkedBranch: 'repository default',
            code: 'OTHER_POLICY_FAILURE',
            category: 'policyViolation',
            message: 'default policy detail'
          }
        }),
        finding({
          validatorName: 'validateGithubCommits',
          displayName: undefined,
          commandArgument: undefined,
          validationError: {
            package: 'github-lookup@1.0.0',
            host: 'github.com',
            repository: 'example/lookup',
            sha: 'e'.repeat(40),
            code: 'UNVERIFIABLE',
            category: 'lookupFailure',
            reason: 'temporary lookup failure',
            message: 'temporary lookup failure'
          }
        })
      ]
    }).join('\n')

    expect(lines).toContain('repository: example/unpinned')
    expect(lines).toContain('pinned sha: (full SHA required)')
    expect(lines).toContain('Update the dependency to reference a full commit SHA')
    expect(lines).toContain('repository: github.com/(invalid)')
    expect(lines).toContain('Use the trusted GitHub endpoint without an unexpected port')
    expect(lines).toContain(
      'Update the dependency source so it satisfies the expected GitHub trust and pinning policy.'
    )
    expect(lines).toContain('temporary lookup failure')
  })
})

test.each(['plain', 'pretty'])(
  'redacts diagnostic URLs and escapes controls in %s output',
  format => {
    const resolved = 'http://account:password@mirror.example/pkg.tgz?token=signed#private-pin'
    const allowedUrl = 'https://exception:secret@allow.example/pkg.tgz?token=allow-token#allow-pin'
    const lines = renderDiagnostics({
      format,
      findings: [
        finding({
          lockfilePath: 'yarn.lock\r',
          validatorName: 'validateHosts',
          validatorOptions: {allowedUrls: [allowedUrl]},
          validationError: {
            package: 'demo\u001b[2J\nnested',
            evidence: {resolved, note: 'one\u009btwo'},
            message: 'legacy\t' + resolved + '\nsecond\u202eline'
          }
        })
      ]
    })
    expect(lines).toEqual(
      expect.arrayContaining([
        'Lockfile diagnostics: yarn.lock\\u000d',
        '  Package: demo\\u001b[2J\\u000anested',
        '        resolved: http://mirror.example/pkg.tgz',
        '        note: one\\u009btwo',
        '        allowed urls: https://allow.example/pkg.tgz',
        '        legacy\\u0009http://mirror.example/pkg.tgz',
        '        second\\u202eline'
      ])
    )
  }
)

test('redacts URL evidence when the URL uses noncanonical separators', () => {
  const output = renderDiagnostics({
    findings: [
      finding({
        validationError: {
          evidence: {resolved: 'http:account:password@mirror.example/path?token=secret#pin'}
        }
      })
    ]
  }).join('\n')
  expect(output).toContain('resolved: http://mirror.example/path')
  expect(output).not.toMatch(/account|password|secret|#pin/)
})
