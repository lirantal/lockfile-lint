#!/usr/bin/env node
'use strict'

const debug = require('debug')('lockfile-lint')
const {globSync} = require('tinyglobby')
const main = require('../src/main')
const {renderDiagnostics} = require('../src/diagnostics')

const isSupported =
  process.platform !== 'win32' || process.env.CI || process.env.TERM === 'xterm-256color'

const symbolsDefault = {
  info: 'ℹ',
  success: '✔',
  error: '✖'
}

const symbolsFallback = {
  info: 'i',
  success: '√',
  error: '×'
}

const symbols = isSupported ? symbolsDefault : symbolsFallback

const RESET = '\x1b[0m'
const RED = '\x1b[31m'
const GREEN = '\x1b[32m'
const YELLOW = '\x1b[33m'

const PNPM_IMPLICIT_REGISTRY_WARNING = count =>
  `pnpm URL checks skipped for ${count} package(s) with implicit registry URLs. Check your registry configuration separately.`
const SUMMARY_UNSUPPORTED_INTEGRITY_FORMAT =
  'Error: unsupported lockfile format for --validate-integrity-strict'
const SUMMARY_GITHUB_VERIFICATION_INCOMPLETE = 'Error: GitHub commit verification incomplete'
const SUMMARY_SECURITY_ISSUES_DETECTED = 'Error: security issues detected!'
const SUCCESS_NO_ISSUES = 'No issues detected'
const SUCCESS_NO_ISSUES_IN_CHECKS_PERFORMED = 'No issues detected in the checks performed'

async function run () {
  let config

  try {
    config = await require('../src/config')(process.argv)
    debug(`parsed the following options: ${JSON.stringify(config)}`)
  } catch (errorPayload) {
    debug(`error loading options from CLI arguments/files: ${errorPayload}`)
    process.exit(1)
  }

  const isPrettyFormat = config.format === 'pretty'

  const supportedValidators = new Map([
    ['validate-github-commits', 'validateGithubCommits'],
    ['allowed-hosts', 'validateHosts'],
    ['validate-https', 'validateHttps'],
    ['validate-package-names', 'ValidatePackageNames'],
    ['allowed-schemes', 'validateSchemes'],
    ['allowed-urls', 'validateUrls'],
    ['validate-integrity', 'validateIntegrity'],
    ['validate-integrity-strict', 'validateIntegrity']
  ])

  const validatorDisplayNames = new Map([
    ['validate-github-commits', 'GitHub commit verification'],
    ['allowed-hosts', 'Allowed host policy'],
    ['validate-https', 'HTTPS source verification'],
    ['validate-package-names', 'Package name verification'],
    ['allowed-schemes', 'Allowed scheme policy'],
    ['allowed-urls', 'Allowed URL policy'],
    ['validate-integrity', 'Integrity metadata verification'],
    ['validate-integrity-strict', 'Strict integrity metadata verification']
  ])

  let lockfilesList = []
  // there is no path with --help and --version
  if (config.path !== undefined) {
    lockfilesList = config.path ? globSync(config.path) : []

    if (lockfilesList.length === 0) {
      warn('ABORTING lockfile lint process because there is nothing to check')
      error(`Error: no lockfile found for path: ${config.path}`)
      process.exit(1)
    }
  }

  for (const lockfilePath of lockfilesList) {
    if (lockfilesList.length > 1) {
      console.log(`\nlockfile-lint scanning: ${lockfilePath}\n`)
    }

    const validators = []
    for (const [commandArgument, commandValue] of Object.entries(config)) {
      /**
       * If we have both --allowed-urls and --allowed-hosts flags active
       * then we can skip doing the work for allowed urls as the validator
       * for allowed hosts will check for both.
       *
       * We only need to run the check for allowed urls if the user does not
       * specify allowed hosts.
       */
      if (commandArgument === 'allowed-urls' && config['allowed-hosts']) {
        continue
      }

      if (commandArgument === 'validate-integrity' && config['validate-integrity-strict']) {
        continue
      }

      if (commandValue && supportedValidators.has(commandArgument)) {
        const validatorItem = supportedValidators.get(commandArgument)
        validators.push({
          name: validatorItem,
          commandArgument: `--${commandArgument}`,
          displayName: validatorDisplayNames.get(commandArgument),
          values: commandValue,
          options: {
            emptyHostname: config['empty-hostname'],
            allowedHosts: config['allowed-hosts'],
            allowedUrls: config['allowed-urls'],
            allowedPackageNameAliases: config['allowed-package-name-aliases'],
            integrityExclude: config['integrity-exclude'],
            integrityStrict: config['validate-integrity-strict']
          }
        })
      }
    }

    let result
    try {
      result = await main.runValidators({
        path: lockfilePath,
        type: config.type,
        validators,
        collectFindings: true
      })
    } catch (errorPayload) {
      warn('ABORTING lockfile lint process due to error exceptions')
      console.error(errorPayload.message, '\n')
      console.error(errorPayload.stack, '\n')
      error('Error: command failed with exit code 1')
      process.exit(1)
    }

    const {
      skippedImplicitRegistries,
      unverifiableFailures,
      validatorCount,
      validatorFailures,
      validatorSuccesses,
      unsupportedFormatFailures,
      findings
    } = result

    debug(`total validators invoked: ${validatorCount}`)
    debug(`total validator failures: ${validatorFailures}`)
    debug(`total validator successes: ${validatorSuccesses}`)

    if (validatorFailures !== 0 && findings && findings.length > 0) {
      console.error(
        renderDiagnostics({
          lockfilePath,
          findings,
          format: config.format
        }).join('\n')
      )
    }

    if (skippedImplicitRegistries) {
      warn(PNPM_IMPLICIT_REGISTRY_WARNING(skippedImplicitRegistries))
    }

    if (validatorFailures !== 0) {
      if (validatorFailures === unsupportedFormatFailures) {
        error(SUMMARY_UNSUPPORTED_INTEGRITY_FORMAT)
      } else if (validatorFailures === unverifiableFailures + unsupportedFormatFailures) {
        error(SUMMARY_GITHUB_VERIFICATION_INCOMPLETE)
      } else {
        error(SUMMARY_SECURITY_ISSUES_DETECTED)
      }
      process.exit(1)
    } else {
      success(skippedImplicitRegistries ? SUCCESS_NO_ISSUES_IN_CHECKS_PERFORMED : SUCCESS_NO_ISSUES)
    }
  }

  function success (message) {
    const m = [
      isPrettyFormat ? GREEN : '',
      isPrettyFormat ? symbols.success : '',
      message,
      '\n',
      isPrettyFormat ? RESET : ''
    ].filter(e => !!e)

    console.info(m.join(' '))
  }

  function warn (message) {
    const m = [
      isPrettyFormat ? YELLOW : '',
      isPrettyFormat ? symbols.info : '',
      message,
      '\n',
      isPrettyFormat ? RESET : ''
    ].filter(e => !!e)

    console.error(m.join(' '))
  }

  function error (message) {
    const m = [
      isPrettyFormat ? RED : '',
      isPrettyFormat ? symbols.error : '',
      message,
      '\n',
      isPrettyFormat ? RESET : ''
    ].filter(e => !!e)

    console.error(m.join(' '))
  }
}

run().catch(error => {
  console.error('Fatal error:', error)
  process.exit(1)
})
