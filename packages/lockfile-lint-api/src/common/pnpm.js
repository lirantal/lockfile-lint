'use strict'

const {createRequire} = require('module')
const {PNPM_SOURCE} = require('./IntegrityPolicy')

// Yarn's parseSyml enables JSON compatibility (last duplicate key wins).
// Use its YAML dependency in single-document mode with duplicate checking.
// Resolve from Yarn so this also works with non-hoisted installations.
function readYaml (text) {
  const requireFromYarn = createRequire(require.resolve('@yarnpkg/parsers'))
  // Fail closed if Yarn drops its YAML dependency.
  const {dependencies} = require('@yarnpkg/parsers/package.json')
  if (!dependencies['js-yaml']) throw new Error('Yarn YAML parser unavailable')
  const yaml = requireFromYarn('js-yaml')
  return yaml.load(text, {schema: yaml.FAILSAFE_SCHEMA, json: false})
}

function mapping (value, label) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.hasOwn(value, '<<')) {
    throw new Error(`Expected a pnpm mapping without merge keys for ${label}`)
  }
  return value
}

function sourceUrl (source, protocols) {
  if (typeof source !== 'string' || source !== source.trim()) throw new Error('Invalid pnpm URL')
  const url = new URL(source)
  if (!protocols.includes(url.protocol) || (!url.host && url.protocol !== 'file:')) {
    throw new Error('Unsupported pnpm source URL')
  }
  return source
}

function normalize (id, entry) {
  const boundary = id.indexOf('@', 1)
  if (boundary < 1 || boundary === id.length - 1) throw new Error(`Invalid pnpm package ID: ${id}`)
  const resolution = mapping(mapping(entry, id).resolution, id)
  const {type, tarball, repo, commit, directory, url, integrity} = resolution
  const metadata = {version: entry.version || id.slice(boundary + 1)}
  if (typeof metadata.version !== 'string') throw new Error(`Invalid version for ${id}`)
  if (integrity !== undefined) {
    if (typeof integrity !== 'string') throw new Error(`Invalid integrity for ${id}`)
    metadata.integrity = integrity
  }

  // Do not let an unrelated field override the source used by a policy.
  let kind
  const sources = [tarball, repo, directory, url].filter(value => value !== undefined)
  if (sources.length === 0 && type === undefined && integrity !== undefined) {
    metadata.implicitRegistry = true
    kind = 'registry'
  } else if (sources.length !== 1) {
    throw new Error(`Missing or conflicting pnpm sources for ${id}`)
  } else if (type === undefined && tarball !== undefined) {
    metadata.resolved = sourceUrl(tarball, ['https:', 'http:', 'file:'])
    kind = 'tarball'
  } else if (type === 'binary') {
    metadata.resolved = sourceUrl(url, ['https:', 'http:'])
    kind = 'binary'
  } else if (type === 'directory' && typeof directory === 'string' && directory.length) {
    // pnpm stores a path here. Keep relative segments and separators intact
    // while escaping whitespace, literal percent signs and URL delimiters.
    const path = encodeURI(directory).replace(/[?#]/g, encodeURIComponent)
    metadata.resolved = sourceUrl(`file:${path}`, ['file:'])
    kind = 'directory'
  } else if (type === 'git' && typeof commit === 'string' && /^[a-f0-9]{40}$/i.test(commit)) {
    const remote = sourceUrl(repo, [
      'file:',
      'git:',
      'ssh:',
      'https:',
      'http:',
      'git+https:',
      'git+ssh:'
    ])
    if (remote.includes('#')) throw new Error(`Conflicting Git reference for ${id}`)
    metadata.resolved = `${remote}#${commit}`
    kind = 'git'
  } else {
    throw new Error(`Unsupported pnpm resolution for ${id}`)
  }
  return Object.defineProperty(metadata, PNPM_SOURCE, {value: kind})
}

module.exports = function parsePnpm (text) {
  const lockfile = mapping(readYaml(text.toString()), 'lockfile')
  if (typeof lockfile.lockfileVersion !== 'string' || !/^9\.\d+$/.test(lockfile.lockfileVersion)) {
    throw new Error('Unsupported pnpm lockfileVersion (expected 9.x)')
  }
  const {packages = {}, snapshots = {}} = lockfile
  if (lockfile.packages === undefined || lockfile.importers !== undefined) {
    mapping(lockfile.importers, 'importers')
  }
  const entries = Object.entries(mapping(packages, 'packages'))
  if (Object.keys(mapping(snapshots, 'snapshots')).length && !entries.length) {
    throw new Error('Missing pnpm packages for snapshots')
  }
  const object = Object.create(null)
  for (const [id, entry] of entries) {
    // eslint-disable-next-line security/detect-object-injection -- null-prototype map
    object[id] = normalize(id, entry)
  }
  return {type: 'success', format: 'pnpm', object}
}
