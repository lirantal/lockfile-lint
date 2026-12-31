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

async function runValidators ({type, path, validators} = {}) {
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
      validatorOptions: validator.options
    })

    const errors = validationResult && validationResult.errors
    if (!Array.isArray(errors) || validationResult.type !== (errors.length ? 'error' : 'success')) {
      throw new Error(`Invalid result from ${validator.name}`)
    }

    // Each URL policy reports the same implicit packages for this file.
    if (validationResult.skippedImplicitRegistries) {
      skippedImplicitRegistries = validationResult.skippedImplicitRegistries
    }
    if (validationResult.type === 'error') {
      errors.forEach(validationError => {
        console.error(validationError.message)
        validatorFailures++
        if (validationError.code === 'UNVERIFIABLE') unverifiableFailures++
        if (validationError.unsupportedFormat === true) unsupportedFormatFailures++
      })
    } else {
      debug(`validator ${validator.name} reported no issues`)
      validatorSuccesses++
    }
  }

  return {
    skippedImplicitRegistries,
    unverifiableFailures,
    validatorCount,
    validatorFailures,
    validatorSuccesses,
    unsupportedFormatFailures
  }
}

module.exports = {
  runValidators
}
