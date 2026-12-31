'use strict'

// Capture declarations before npm normalization drops the root, optional
// dependencies and duplicate entries. Never turn them into synthetic packages.
function collectSources (entries, {npmTable = false, berry = false} = {}, sources = []) {
  for (const [key, metadata] of Object.entries(entries)) {
    if (!metadata || typeof metadata !== 'object') continue
    const name = npmTable ? key.split('node_modules/').pop() : key
    // npm workspace links can have a relative path like packages/app.
    const resolved =
      metadata.link === true && !/^(?:[a-z][a-z0-9+.-]*:|git@)/i.test(metadata.resolved)
        ? null
        : metadata.resolved
    if (typeof resolved === 'string') {
      sources.push(berry ? {name, value: resolved, berryLocator: true} : {name, value: resolved})
    }
    for (const value of [metadata.version, metadata.from]) {
      if (typeof value === 'string') sources.push({name, value})
    }
    for (const declarations of [
      metadata.dependencies,
      metadata.optionalDependencies,
      metadata.devDependencies,
      metadata.peerDependencies,
      metadata.requires
    ]) {
      if (!declarations || typeof declarations !== 'object') continue
      for (const [name, value] of Object.entries(declarations)) {
        if (typeof value === 'string') sources.push({name, value})
      }
    }
    if (!npmTable && metadata.dependencies && typeof metadata.dependencies === 'object') {
      collectSources(metadata.dependencies, {}, sources)
    }
  }
  return sources
}

module.exports = collectSources
