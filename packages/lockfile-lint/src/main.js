'use strict'

const debug = require('debug')('lockfile-lint')
const {
  ValidateHostManager,
  ValidateHttpsManager,
  ValidatePackageNamesManager,
  ValidateSchemeManager,
  ValidateUrlManager,
  ValidateIntegrityManager
} = require('../src/validators')

const validatorFunctions = new Map([
  ['validateHosts', ValidateHostManager],
  ['validateHttps', ValidateHttpsManager],
  ['ValidatePackageNames', ValidatePackageNamesManager],
  ['validateSchemes', ValidateSchemeManager],
  ['validateUrls', ValidateUrlManager],
  ['validateIntegrity', ValidateIntegrityManager]
])

function runValidators ({type, path, validators} = {}) {
  let skippedImplicitRegistries = 0
  let validatorCount = 0
  let validatorFailures = 0
  let validatorSuccesses = 0
  let unsupportedFormatFailures = 0

  if (!Array.isArray(validators)) {
    throw new Error('provided object must have a validators array list')
  }

  validators.forEach(validator => {
    const validatorFunction = validatorFunctions.get(validator.name)
    if (!validatorFunction) {
      return false
    }

    validatorCount++
    debug(`invoking validator for: ${validator.name}`)

    // eslint-disable-next-line security/detect-object-injection
    const validationResult = validatorFunction({
      path,
      type,
      validatorValues: validator.values,
      validatorOptions: validator.options
    })

    // Each URL policy reports the same implicit packages for this file.
    if (validationResult.skippedImplicitRegistries) {
      skippedImplicitRegistries = validationResult.skippedImplicitRegistries
    }
    if (validationResult.type === 'error') {
      validationResult.errors.forEach(validationError => {
        console.error(validationError.message)
        validatorFailures++
        if (validationError.unsupportedFormat === true) unsupportedFormatFailures++
      })
    } else {
      debug(`validator ${validator.name} reported no issues`)
      validatorSuccesses++
    }
  })

  return {
    skippedImplicitRegistries,
    validatorCount,
    validatorFailures,
    validatorSuccesses,
    unsupportedFormatFailures
  }
}

module.exports = {
  runValidators
}
