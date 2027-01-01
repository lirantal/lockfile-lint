'use strict'

const hasExplicitSource = require('../common/hasExplicitSource')
const HTTPS_PROTOCOL = 'https:'

module.exports = class ValidateHttps {
  constructor ({packages} = {}) {
    if (typeof packages !== 'object') {
      throw new Error('expecting an object passed to validator constructor')
    }

    this.packages = packages
  }

  validate () {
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

        if (packageResolvedURL.protocol !== HTTPS_PROTOCOL) {
          validationResult.errors.push({
            message: `detected invalid protocol for package: ${packageName}\n    expected: ${HTTPS_PROTOCOL}\n    actual: ${
              packageResolvedURL.protocol
            }\n`,
            package: packageName,
            evidence: {
              resolved: packageMetadata.resolved,
              protocol: packageResolvedURL.protocol
            },
            expected: {
              protocol: HTTPS_PROTOCOL
            },
            explanation: 'Resolved package source uses a non-HTTPS protocol.',
            nextSteps: 'Use an HTTPS registry or source URL for this package.',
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
