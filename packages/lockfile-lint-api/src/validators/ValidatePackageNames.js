'use strict'

const hasExplicitSource = require('../common/hasExplicitSource')
const debug = require('debug')('lockfile-lint')
const {REGISTRY} = require('../common/constants')

module.exports = class ValidatePackageNames {
  constructor ({packages} = {}) {
    if (typeof packages !== 'object') {
      throw new Error('expecting an object passed to validator constructor')
    }

    this.packages = packages
  }

  validate (packageNameAliases) {
    const validationResult = {
      type: 'success',
      errors: []
    }

    const packageNameAliasPairs = this._getPackageNameAliasPairs(packageNameAliases)

    for (const [packageName, packageMetadata] of Object.entries(this.packages)) {
      if (!hasExplicitSource(packageMetadata, validationResult)) {
        continue
      }

      const packageNameOnly = this._getPackageNameOnly(packageName)
      if (packageNameAliasPairs.has(packageNameOnly)) {
        const aliasedPackageName = packageNameAliasPairs.get(packageNameOnly)
        debug(
          `skipping package name validation for aliased package name: ${packageName} resolving to: ${aliasedPackageName}`
        )
        continue
      }

      try {
        const packageResolvedURL = new URL(packageMetadata.resolved)

        // Only handle package name validation matching per registry URL
        // when the registry is one of the official public registries:
        if (!Object.values(REGISTRY).includes(packageResolvedURL.host)) {
          debug(
            `skipping package name '${packageName}' validation for non-official registry '${packageResolvedURL.origin}'`
          )
          continue
        }

        const path = packageResolvedURL.pathname
        const packageNameFromResolved = path.split('/-/')[0].slice(1)

        // Use the normalized pathname from the parsed URL to prevent path traversal bypasses
        // (e.g. "meow/../evil/..." raw-string-matches "meow/" but normalizes to "/evil/...").
        const expectedPathPrefix = `/${packageNameOnly}/`

        const isPassing = packageResolvedURL.pathname.startsWith(expectedPathPrefix)
        if (!isPassing) {
          validationResult.errors.push({
            message: `detected resolved URL for package with a different name: ${packageNameOnly}\n    expected: ${packageNameOnly}\n    actual: ${packageNameFromResolved}\n`,
            package: packageNameOnly,
            entryKey: packageName,
            evidence: {
              resolved: packageMetadata.resolved,
              expectedPackageName: packageNameOnly,
              actualPackageName: packageNameFromResolved
            },
            expected: {
              packageName: packageNameOnly,
              aliases: Object.fromEntries(packageNameAliasPairs)
            },
            explanation: 'Resolved package source appears to point to a different package name.',
            nextSteps:
              'Inspect dependency aliasing or intentionally update the allowed package name aliases.',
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

  _getPackageNameOnly (packageName) {
    // Remove versioning info from packageName. The @ sign is the delimiter, but could also be the
    // first character of a scoped package name. We handle this edge-case here.
    const packageNameOnly = packageName.startsWith('@')
      ? `@${packageName.slice(1).split('@')[0]}`
      : packageName.split('@')[0]

    return packageNameOnly
  }

  _getPackageNameAliasPairs (packageNameAliases) {
    const packageNameAliasPairs = new Map()

    if (!packageNameAliases || !Array.isArray(packageNameAliases)) {
      return packageNameAliasPairs
    }

    for (const packageNameAlias of packageNameAliases) {
      const [packageName, aliasedPackageName] = packageNameAlias.split(':')
      packageNameAliasPairs.set(packageName, aliasedPackageName)
    }

    return packageNameAliasPairs
  }
}
