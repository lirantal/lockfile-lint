'use strict'

const {renderDiagnostics} = require('../src/diagnostics')

function finding (overrides) {
  const validationError = overrides.validationError || {}
  return Object.assign({
    lockfilePath: 'package-lock.json',
    validatorName: 'validateHttps',
    displayName: 'HTTPS source verification',
    commandArgument: '--validate-https',
    package: validationError.package,
    validationError
  }, overrides)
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
            evidence: {resolved: 'http://registry.yarnpkg.com/debug/-/debug-4.4.3.tgz', protocol: 'http:'},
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
            nextSteps: 'Use a package source from an allowed host or intentionally update the allowed host policy.',
            category: 'policyViolation'
          },
          validatorName: 'validateHosts',
          displayName: 'Allowed host policy',
          commandArgument: '--allowed-hosts'
        }),
        finding({
          lockfilePath: 'package-lock.json',
          validationError: {
            message: '--validate-integrity-strict does not support Yarn Berry lockfiles (which use "checksum" instead of "integrity").',
            unsupportedFormat: true,
            evidence: {format: 'yarn-berry'},
            expected: {supportedFormats: ['npm', 'yarn']},
            explanation: 'Strict integrity validation requires integrity metadata, but Yarn Berry lockfiles use checksum metadata instead.',
            nextSteps: 'Use non-strict integrity validation for Yarn Berry lockfiles or validate integrity with tooling that supports Yarn Berry checksums.',
            category: 'unsupportedFormat'
          },
          validatorName: 'validateIntegrity',
          displayName: 'Strict integrity metadata verification',
          commandArgument: '--validate-integrity-strict'
        })
      ],
      format: 'plain'
    })

    expect(lines).toEqual(expect.arrayContaining([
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
    ]))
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

    expect(lines).toEqual(expect.arrayContaining([
      '      Finding 1:',
      '        Details:',
      '          first legacy detail',
      '      Finding 2:',
      '        Details:',
      '          second legacy detail'
    ]))
  })

  test('renders partial legacy diagnostics under Details and indents multiline messages', () => {
    const lines = renderDiagnostics({
      lockfilePath: 'yarn.lock',
      findings: [finding({
        validationError: {
          package: 'left-pad@1.0.0',
          evidence: {resolved: 'http://example.test/left-pad.tgz'},
          message: 'legacy line one\nlegacy line two\n'
        }
      })]
    })

    expect(lines).toEqual(expect.arrayContaining([
      '      Evidence:',
      '        resolved: http://example.test/left-pad.tgz',
      '      Details:',
      '        legacy line one',
      '        legacy line two',
      ''
    ]))
  })

  test('distinguishes GitHub policy violations from lookup failures', () => {
    const policyOutput = renderDiagnostics({
      lockfilePath: 'package-lock.json',
      findings: [finding({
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
      })]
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
      findings: [finding({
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
          message: 'Unable to verify GitHub dependency @example/setup\nHTTP 403 while requesting repository metadata'
        }
      })]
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
      findings: [Object.assign(finding({validationError: {package: 'debug@^4.1.1', message: 'legacy detail'}}), {lockfilePath: undefined})]
    }

    expect(renderDiagnostics(Object.assign({}, options, {format: 'plain'}))).toEqual(
      renderDiagnostics(Object.assign({}, options, {format: 'json'}))
    )
    expect(renderDiagnostics(Object.assign({}, options, {format: 'pretty'}))[0]).toBe(
      'Lockfile diagnostics: yarn.lock'
    )
  })
})
