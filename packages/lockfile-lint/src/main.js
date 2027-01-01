'use strict'

const debug = require('debug')('lockfile-lint')
const {
  ValidateGitHubCommitManager,
  ValidateHostManager,
  ValidateHttpsManager,
  ValidatePackageNamesManager,
  ValidateSchemeManager,
  ValidateUrlManager,
  ValidateIntegrityManager
} = require('../src/validators')

const validatorFunctions = new Map([
  ['validateGithubCommits', ValidateGitHubCommitManager],
  ['validateHosts', ValidateHostManager],
  ['validateHttps', ValidateHttpsManager],
  ['ValidatePackageNames', ValidatePackageNamesManager],
  ['validateSchemes', ValidateSchemeManager],
  ['validateUrls', ValidateUrlManager],
  ['validateIntegrity', ValidateIntegrityManager]
])

function createFinding ({path, validator, validationError}) {
  return {
    lockfilePath: path,
    validatorName: validator.name,
    displayName: validator.displayName || validator.name,
    commandArgument: validator.commandArgument || validator.name,
    validatorValues: validator.values,
    validatorOptions: validator.options,
    package: validationError.package || validationError.name,
    entryKey: validationError.entryKey || validationError.package,
    validationError
  }
}

async function runValidators ({type, path, validators, collectFindings = false} = {}) {
  const findings = []
  let skippedImplicitRegistries = 0
  let unverifiableFailures = 0
  let validatorCount = 0
  let validatorFailures = 0
  let validatorSuccesses = 0
  let unsupportedFormatFailures = 0

  if (!Array.isArray(validators)) {
    throw new Error('provided object must have a validators array list')
  }

  for (const validator of validators) {
    const validatorFunction = validatorFunctions.get(validator.name)
    if (!validatorFunction) {
      continue
    }

    validatorCount++
    debug(`invoking validator for: ${validator.name}`)

    // eslint-disable-next-line security/detect-object-injection
    const validationResult = await validatorFunction({
      path,
      type,
      validatorValues: validator.values,
      validatorOptions: validator.options,
      collectFindings
    })

    // Each URL policy reports the same implicit packages for this file.
    if (validationResult.skippedImplicitRegistries) {
      skippedImplicitRegistries = validationResult.skippedImplicitRegistries
    }
    if (validationResult.type === 'error') {
      validationResult.errors.forEach(validationError => {
        if (collectFindings) {
          findings.push(createFinding({path, validator, validationError}))
        } else {
          console.error(validationError.message)
        }
        validatorFailures++
        if (validationError.code === 'UNVERIFIABLE') unverifiableFailures++
        if (validationError.unsupportedFormat === true) unsupportedFormatFailures++
      })
    } else {
      debug(`validator ${validator.name} reported no issues`)
      validatorSuccesses++
    }
  }

  const result = {
    skippedImplicitRegistries,
    unverifiableFailures,
    validatorCount,
    validatorFailures,
    validatorSuccesses,
    unsupportedFormatFailures
  }

  if (collectFindings) {
    result.findings = findings
  }

  return result
}

module.exports = {
  runValidators
}
