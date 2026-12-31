// @ts-check
/* eslint-disable security/detect-object-injection */
'use strict'

const debug = require('debug')('lockfile-lint')

const path = require('path')
const yarnParseSyml = require('@yarnpkg/parsers').parseSyml
const parsePnpm = require('./common/pnpm')
const hash = require('object-hash')
const collectSources = require('./common/DependencySources')
const {VERIFIED_BUNDLE, hasStrictIntegrity, isIntegrityExempt} = require('./common/IntegrityPolicy')
const {ParsingError, ERROR_MESSAGES} = require('./common/ParsingError')
const {
  NO_OPTIONS,
  NO_LOCKFILE,
  NO_PARSER_FOR_PATH,
  NO_PARSER_FOR_TEXT,
  NO_PARSER_FOR_TYPE,
  READ_FAILED,
  PARSE_NPMLOCKFILE_FAILED,
  PARSE_YARNLOCKFILE_FAILED
} = ERROR_MESSAGES

// Match Yarn Berry's locator boundary and retain the entire reference.
const YARN_BERRY_LOCATOR = /^(?:@[^/]+\/[^@/]+|[^@/]+)@(.+)$/

// Yarn v1 writes no "resolved" field for local directories: file:, link: or a path.
const YARN_V1_LOCAL_DIRECTORY = /^@?[^@]+@(?:file:|link:|\.{0,2}\/)/
// Archives do get "resolved" (same extensions as IntegrityPolicy); link: is always a directory.
const YARN_V1_LOCAL_ARCHIVE = /^@?[^@]+@(?!link:).*\.(?:tgz|tar\.gz)(?:[?#]|$)/i

function isBundled (metadata) {
  return metadata.inBundle === true || metadata.bundled === true
}

function isVerifiedBundler (metadata) {
  // Check the ancestor on its own merits, without a bundled exemption or exclusions.
  return hasStrictIntegrity(metadata) || isIntegrityExempt(metadata, {allowBundle: false})
}

/**
 * Checks if a sample object is a valid dependency structure
 * @return boolean
 */
function checkSampleContent (lockfile, isYarnBerry) {
  if (Object.entries(lockfile).length < (isYarnBerry ? 2 : 1)) {
    return false
  }
  const [sampleKey, sampleValue] = Object.entries(lockfile)[isYarnBerry ? 1 : 0]
  return (
    sampleKey.match(/.*@.*/) &&
    sampleValue &&
    typeof sampleValue === 'object' &&
    Object.hasOwn(sampleValue, 'version') &&
    (Object.hasOwn(sampleValue, 'resolved') ||
      Object.hasOwn(sampleValue, 'resolution') ||
      (!isYarnBerry &&
        // "a, b:" becomes one key per selector sharing a value: all of them must be local.
        Object.entries(lockfile).every(
          ([key, value]) =>
            value !== sampleValue ||
            (YARN_V1_LOCAL_DIRECTORY.test(key) && !YARN_V1_LOCAL_ARCHIVE.test(key))
        )))
  )
}
/**
 * @param {string|Buffer} lockfileBuffer - the lockfile contents
 * @return {{ type: string, object: any }}
 */
function yarnParseAndVerify (lockfileBuffer) {
  const lockfile = yarnParseSyml(lockfileBuffer.toString())
  const isYarnBerry = typeof lockfile.__metadata === 'object'
  const hasSensibleContent =
    lockfile && typeof lockfile === 'object' && checkSampleContent(lockfile, isYarnBerry)
  if (!hasSensibleContent) {
    throw Error('Lockfile does not seem to contain a valid dependency list')
  }

  if (isYarnBerry) {
    const normalizedLockFile = {}
    for (const [packageName, packageDetails] of Object.entries(lockfile)) {
      if (packageName === '__metadata') continue

      const resolution = packageDetails && packageDetails.resolution
      const locator = typeof resolution === 'string' && YARN_BERRY_LOCATOR.exec(resolution)
      if (!locator || locator[1] === 'unknown') {
        throw Error('Lockfile contains an invalid Yarn Berry resolution')
      }
      normalizedLockFile[packageName] = Object.assign({}, packageDetails, {resolved: locator[1]})
    }
    return {type: 'success', object: normalizedLockFile, format: 'yarn-berry'}
  }
  return {type: 'success', object: lockfile}
}
class ParseLockfile {
  /**
   * constructor
   * @param {object} options
   * @param {string} [options.lockfilePath] - path to the lockfile
   * @param {string} [options.lockfileText] - utf-8 string content of the lockfile
   * @param {string} [options.lockfileType] - the package manager type; required
   * when providing lockfile text without a file path
   */
  constructor (options) {
    if (!options || typeof options !== 'object') {
      throw new ParsingError(NO_OPTIONS)
    }
    if (!options.lockfilePath && !options.lockfileText) {
      throw new ParsingError(NO_LOCKFILE)
    }

    this.options = {}
    this.options.lockfilePath = options.lockfilePath
    this.options.lockfileText = options.lockfileText
    this.options.lockfileType = options.lockfileType
  }

  /**
   * Checks if lockfile type option was provided
   * @return boolean
   */
  isLockfileTypeGiven () {
    return typeof this.options.lockfileType === 'string' && this.options.lockfileType
  }

  /**
   * Synchronously parses a lockfile
   * @param {{includeSources?: boolean}} [options] Include raw source declarations and resolutions.
   * @return {object} parsed file
   */
  parseSync ({includeSources = false} = {}) {
    const lockfileParser = this.resolvePkgMgrForLockfile()
    if (!lockfileParser) {
      if (this.isLockfileTypeGiven()) {
        throw new ParsingError(NO_PARSER_FOR_TYPE, this.options.lockfileType)
      }
      if (!this.options.lockfilePath) {
        throw new ParsingError(NO_PARSER_FOR_TEXT)
      }
      throw new ParsingError(NO_PARSER_FOR_PATH, this.options.lockfilePath)
    }

    let file
    if (this.options.lockfileText) {
      file = this.options.lockfileText
    } else {
      try {
        const fs = require('fs')
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        file = fs.readFileSync(this.options.lockfilePath, 'utf-8')
      } catch (error) {
        throw new ParsingError(READ_FAILED, this.options.lockfilePath, error)
      }
    }

    return lockfileParser.call(this, file, includeSources)
  }

  resolvePkgMgrForLockfile () {
    const lockfileResolversByPackageManager = {
      pnpm: this.parsePnpmLockfile,
      npm: this.parseNpmLockfile,
      npmjs: this.parseNpmLockfile,
      yarn: this.parseYarnLockfile,
      yarnpkg: this.parseYarnLockfile
    }

    let resolver
    if (this.isLockfileTypeGiven()) {
      resolver = lockfileResolversByPackageManager[this.options.lockfileType]
    }

    if (!resolver) {
      resolver = this.resolvePkgMgrByFilename()
    }

    return resolver
  }

  resolvePkgMgrByFilename () {
    if (!this.options.lockfilePath) {
      return undefined
    }

    const lockfileResolverByFilename = {
      'pnpm-lock.yaml': this.parsePnpmLockfile,
      'package-lock.json': this.parseNpmLockfile,
      'npm-shrinkwrap.json': this.parseNpmLockfile,
      'yarn.lock': this.parseYarnLockfile
    }

    const pathInfo = path.parse(this.options.lockfilePath)
    const baseFilename = pathInfo.base

    return lockfileResolverByFilename[baseFilename]
  }

  parseYarnLockfile (lockfileBuffer, includeSources) {
    let parsedFile
    try {
      parsedFile = yarnParseAndVerify(lockfileBuffer)
    } catch (error) {
      throw new ParsingError(PARSE_YARNLOCKFILE_FAILED, this.options.lockfilePath, error)
    }
    if (includeSources) {
      parsedFile.sources = collectSources(parsedFile.object, {berry: parsedFile.format === 'yarn-berry'})
    }
    return parsedFile
  }

  parsePnpmLockfile (lockfileBuffer, includeSources) {
    try {
      const parsed = parsePnpm(lockfileBuffer)
      if (includeSources) {
        // Only the normalized resolution describes the pnpm download source.
        parsed.sources = Object.entries(parsed.object).map(([name, metadata]) =>
          metadata.implicitRegistry ? {name, implicitRegistry: true} : {name, value: metadata.resolved}
        )
      }
      return parsed
    } catch (error) {
      throw new ParsingError(ERROR_MESSAGES.PARSE_PNPMLOCKFILE_FAILED, this.options.lockfilePath, error)
    }
  }

  parseNpmLockfile (lockfileBuffer, includeSources) {
    let sources
    let flattenedDepTree
    try {
      const packageJsonParsed = JSON.parse(lockfileBuffer)

      // transform original format of npm's package-json to match yarns
      // so we have a unified format to validate against
      // const npmDepsTree = packageJsonParsed.dependencies
      let npmDepsTree = null

      if (
        packageJsonParsed.dependencies &&
        Object.keys(packageJsonParsed.dependencies).length > 0
      ) {
        npmDepsTree = packageJsonParsed.dependencies
      }

      if (packageJsonParsed.packages && Object.keys(packageJsonParsed.packages).length > 0) {
        npmDepsTree = packageJsonParsed.packages
      }

      if (includeSources) {
        sources = collectSources(npmDepsTree || {}, {npmTable: npmDepsTree === packageJsonParsed.packages})
      }
      flattenedDepTree = npmDepsTree
        ? this._flattenNpmDepsTree(npmDepsTree, {}, npmDepsTree === packageJsonParsed.packages)
        : {}
    } catch (error) {
      throw new ParsingError(PARSE_NPMLOCKFILE_FAILED, this.options.lockfilePath, error)
    }

    const result = {type: 'success', object: flattenedDepTree}
    if (includeSources) result.sources = sources
    return result
  }

  _hasVerifiedBundler (packagePath, packages) {
    let ancestorPath = packagePath
    while (ancestorPath.includes('/node_modules/')) {
      ancestorPath = ancestorPath.slice(0, ancestorPath.lastIndexOf('/node_modules/'))
      const ancestor = packages[ancestorPath]
      if (!ancestor || typeof ancestor !== 'object') return false
      if (isBundled(ancestor)) continue

      const declaration = ancestor.bundleDependencies
      const declaresBundle =
        declaration === true || (Array.isArray(declaration) && declaration.length > 0)
      const bundler = Object.assign({}, ancestor, {
        link: ancestor.link === true || !ancestorPath.split('/').includes('node_modules')
      })
      return declaresBundle && isVerifiedBundler(bundler)
    }
    return false
  }

  _flattenNpmDepsTree (npmDepsTree, npmDepMap, isPackageTable, bundler) {
    for (const [depName, depMetadata] of Object.entries(npmDepsTree)) {
      // only evaluate dependency metadata if it's an object with actual metadata
      // @TODO potentially, this entry can be just a dependency name and version
      // which would inject a new dependency on npm install - warn based on diff?
      if (typeof depMetadata === 'object' && depName.length > 0) {
        const depMetadataShortend = {
          version: depMetadata.version,
          resolved: depMetadata.resolved ? depMetadata.resolved : depMetadata.version,
          integrity: depMetadata.integrity,
          requires: depMetadata.requires
        }
        // Preserve source exceptions for integrity policies. Workspace package
        // entries describe local directories rather than downloaded artifacts.
        if (
          depMetadata.link === true ||
          (isPackageTable && !depName.split('/').includes('node_modules'))
        ) {
          depMetadataShortend.link = true
        }
        const verifiedBundle =
          isBundled(depMetadata) &&
          (isPackageTable
            ? this._hasVerifiedBundler(depName, npmDepsTree)
            : bundler && isVerifiedBundler(bundler))
        if (verifiedBundle) {
          depMetadataShortend.inBundle = true
          // A lockfile cannot forge this marker with an inBundle/bundled field.
          depMetadataShortend[VERIFIED_BUNDLE] = true
        }
        const hashedDepValues = hash(depMetadataShortend)

        // @TODO should we implement a clean package name
        // or stay aligned with npm's lockfile reporting of full package path on disk?
        // it has advantages in monorepos, such as reporting something like:
        //   packages/lockfile-lint/node_modules/yargs-parser
        // instead of just
        //   yargs-parser
        //
        // npm package-lock.json v3 has depName set to path on disk, i.e:
        // "node_modules/@babel/compat-data": {
        //  "version": "7.22.5",
        //  ..}
        // we strip off the 'node_modules/' suffix to print pretty package name
        // let depNameClean = depName
        // if (depName.indexOf('node_modules/') === 0) {
        //   depNameClean = depName.substring('node_modules/'.length)
        // }

        debug(`dependency full name: ${depName}`)
        const depNameClean = this.extractedPackageName(depName)

        npmDepMap[`${depNameClean}@${depMetadata.version}-${hashedDepValues}`] = depMetadataShortend

        const nestedDepsTree = depMetadata.dependencies

        if (nestedDepsTree && Object.keys(nestedDepsTree).length !== 0) {
          this._flattenNpmDepsTree(
            nestedDepsTree,
            npmDepMap,
            false,
            isBundled(depMetadata) ? bundler : depMetadataShortend
          )
        }
      }
    }

    return npmDepMap
  }

  extractedPackageName (packageName) {
    const parts = packageName.split('/')
    const lastIndex = parts.lastIndexOf('node_modules')

    if (lastIndex === -1) {
      // If "node_modules" is not found, return the last part of the input
      return parts[parts.length - 1]
    } else {
      // If "node_modules" is found, return the part after it
      return parts.slice(lastIndex + 1).join('/')
    }
  }
}

module.exports = ParseLockfile
