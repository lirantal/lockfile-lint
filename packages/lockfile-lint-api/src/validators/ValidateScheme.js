'use strict'

const hasExplicitSource = require('../common/hasExplicitSource')
module.exports = class ValidateProtocol {
  constructor ({packages} = {}) {
    if (typeof packages !== 'object') {
      throw new Error('expecting an object passed to validator constructor')
    }

    this.packages = packages
  }

  validate (schemes) {
    if (!Array.isArray(schemes)) {
      throw new Error('validate method requires an array')
    }

    const validationResult = {
      type: 'success',
      errors: []
    }

    for (const [packageName, packageMetadata] of Object.entries(this.packages)) {
      if (!hasExplicitSource(packageMetadata, validationResult)) {
        continue
      }

      let packageResolvedURL = {}

      try {
        packageResolvedURL = new URL(packageMetadata.resolved)

        if (packageResolvedURL.protocol && !schemes.includes(packageResolvedURL.protocol)) {
          validationResult.errors.push({
            message: `detected invalid scheme(s) for package: ${packageName}\n    expected: ${schemes}\n    actual: ${
              packageResolvedURL.protocol
            }\n`,
            package: packageName,
            evidence: {
              resolved: packageMetadata.resolved,
              scheme: packageResolvedURL.protocol
            },
            expected: {
              allowedSchemes: schemes
            },
            explanation: 'Resolved package source uses a scheme outside the configured allowed scheme policy.',
            nextSteps: 'Use a package source with an allowed scheme or intentionally update the allowed scheme policy.',
            category: 'policyViolation'
          })
        }
      } catch (error) {
        // swallow error (assume that the version is correct)
      }
    }

    if (validationResult.errors.length !== 0) {
      validationResult.type = 'error'
    }

    return validationResult
  }
}
