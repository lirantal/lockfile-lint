'use strict'

const {githubSource} = require('../common/GitHubSource')
const {configuration, createVerifier} = require('../common/GitHubClient')

function finding (source, code, reason) {
  const {name, host, repository, sha} = source
  const message = [
    reason,
    '    Package: ' + name,
    '    Repository: ' + host + '/' + (repository || '(invalid)'),
    '    Commit: ' + (sha || '(full SHA required)'),
    '    Branch: refs/heads/main'
  ].join('\n')
  return {name, host, repository, sha, code, message}
}

function evaluate (sources, lookup) {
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
      result = error
    }
    if (result === false) {
      errors.push(finding(source, 'UNREACHABLE', 'GitHub commit is outside upstream main history'))
    } else if (result !== true) {
      const detail =
        result instanceof Error && /^HTTP [0-9]{3}$/.test(result.message)
          ? ' (' + result.message + ')'
          : ''
      errors.push(finding(source, 'UNVERIFIABLE', 'Could not verify GitHub commit' + detail))
    }
  }
  return {type: errors.length ? 'error' : 'success', errors}
}

module.exports = class ValidateGitHubCommit {
  constructor ({sources, env = process.env} = {}) {
    if (!Array.isArray(sources)) throw new Error('Parse with includeSources: true')
    const config = configuration(env)
    Object.defineProperty(this, 'config', {value: config})
    const unique = new Map()
    for (const {name, value, berryLocator} of sources) {
      const source = githubSource(value, this.config.server, berryLocator)
      if (!source) continue
      // Yarn keys can include credentials in the selector. Keep only the name.
      const label = name
        .split('@', name.startsWith('@') ? 2 : 1)
        .join('@')
        .replace(/[^@a-z0-9._/-]/gi, '')
      const key = [source.host, source.repository, source.sha, source.invalidPort].join('/')
      unique.set(label + ':' + key, Object.assign({name: label, key}, source))
    }
    this.sources = [...unique.values()]
  }

  validateSync (lookup) {
    if (typeof lookup !== 'function') throw new Error('A synchronous ancestry lookup is required')
    return evaluate(this.sources, lookup)
  }

  async validate () {
    const verify = createVerifier(this.config)
    const results = new Map()
    for (const source of this.sources) {
      if (!source.sha || results.has(source.key)) continue
      try {
        results.set(source.key, await verify(source))
      } catch (error) {
        results.set(source.key, error)
      }
    }
    return this.validateSync(source => results.get(source.key))
  }
}
