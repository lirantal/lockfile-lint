'use strict'

const {githubSource} = require('../common/GitHubSource')
const {configuration, createVerifier} = require('../common/GitHubClient')

function categoryForCode (code) {
  return code === 'UNVERIFIABLE' ? 'lookupFailure' : 'policyViolation'
}

function finding (source, code, reason, branch) {
  const {name, host, repository, sha, entryKey} = source
  const checkedBranch = branch ? 'refs/heads/' + branch : 'repository default'
  const message = [
    reason,
    '    Package: ' + name,
    '    Repository: ' + host + '/' + (repository || '(invalid)'),
    '    Commit: ' + (sha || '(full SHA required)'),
    '    Branch: ' + checkedBranch
  ].join('\n')
  const error = {
    name,
    package: name,
    host,
    repository,
    sha,
    pinnedSha: sha,
    branch: branch || null,
    checkedBranch,
    reason,
    category: categoryForCode(code),
    code,
    message
  }
  if (entryKey) error.entryKey = entryKey
  return error
}

function evaluate ({sources, skippedImplicitRegistries}, lookup) {
  const errors = []
  for (const source of sources) {
    if (source.invalidPort) {
      errors.push(
        finding(source, 'INVALID_PORT', 'GitHub source port does not match the trusted endpoint')
      )
      continue
    }
    if (!source.sha) {
      errors.push(
        finding(source, 'UNPINNED', 'Expected a GitHub dependency pinned to a full commit SHA')
      )
      continue
    }
    let result
    try {
      result = lookup(source)
    } catch (error) {
      result = {error}
    }
    if (result.reachable === false) {
      errors.push(
        finding(
          source,
          'UNREACHABLE',
          'GitHub commit is outside the upstream default branch history',
          result.branch
        )
      )
    } else if (result.reachable !== true) {
      const detail =
        result.error instanceof Error && /^HTTP [0-9]{3}$/.test(result.error.message)
          ? ' (' + result.error.message + ')'
          : ''
      errors.push(finding(source, 'UNVERIFIABLE', 'Could not verify GitHub commit' + detail))
    }
  }
  const result = {type: errors.length ? 'error' : 'success', errors}
  if (skippedImplicitRegistries) result.skippedImplicitRegistries = skippedImplicitRegistries
  return result
}

module.exports = class ValidateGitHubCommit {
  constructor ({sources, env = process.env} = {}) {
    if (!Array.isArray(sources)) throw new Error('Parse with includeSources: true')
    const config = configuration(env)
    Object.defineProperty(this, 'config', {value: config})
    const unique = new Map()
    this.skippedImplicitRegistries = 0
    for (const {name, value, berryLocator, implicitRegistry, entryKey} of sources) {
      if (implicitRegistry === true && value === undefined) {
        this.skippedImplicitRegistries++
        continue
      }
      const source = githubSource(value, this.config.server, berryLocator)
      if (!source) continue
      // Yarn keys can include credentials in the selector. Keep only the name.
      const label = name
        .split('@', name.startsWith('@') ? 2 : 1)
        .join('@')
        .replace(/[^@a-z0-9._/-]/gi, '')
      const key = [source.host, source.repository, source.sha, source.invalidPort].join('/')
      const findingKey = label + ':' + key
      // Keep the existing deduplication, preferring a concrete resolved entry over a declaration.
      const previous = unique.get(findingKey)
      const diagnosticKey = (previous && previous.entryKey) || entryKey
      const record = Object.assign({name: label, key}, source)
      if (diagnosticKey) record.entryKey = diagnosticKey
      unique.set(findingKey, record)
    }
    this.sources = [...unique.values()]
  }

  validateSync (lookup) {
    if (typeof lookup !== 'function') throw new Error('A synchronous ancestry lookup is required')
    return evaluate(this, source => ({reachable: lookup(source)}))
  }

  async validate () {
    const verify = createVerifier(this.config)
    const results = new Map()
    for (const source of this.sources) {
      if (!source.sha || results.has(source.key)) continue
      try {
        results.set(source.key, await verify(source))
      } catch (error) {
        results.set(source.key, {error})
      }
    }
    return evaluate(this, source => results.get(source.key))
  }
}
