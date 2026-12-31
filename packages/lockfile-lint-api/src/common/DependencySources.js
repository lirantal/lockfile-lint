'use strict'

// Capture declarations before npm normalization drops the root, optional
// dependencies and duplicate entries. Never turn them into synthetic packages.
function collectSources (entries, {npmTable = false, berry = false} = {}, sources = []) {
  // Berry uses #commit= in both dependency descriptors and resolved locators.
  function addSource (name, value) {
    if (typeof value !== 'string') return
    sources.push(berry ? {name, value, berryLocator: true} : {name, value})
  }

  for (const [key, metadata] of Object.entries(entries)) {
    if (!metadata || typeof metadata !== 'object') continue
    const name = npmTable ? key.split('node_modules/').pop() : key
    // npm workspace links can have a relative path like packages/app.
    const resolved =
      metadata.link === true && !/^(?:[a-z][a-z0-9+.-]*:|git@)/i.test(metadata.resolved)
        ? null
        : metadata.resolved
    addSource(name, resolved)
    addSource(name, metadata.version)
    addSource(name, metadata.from)
    for (const declarations of [
      metadata.dependencies,
      metadata.optionalDependencies,
      metadata.devDependencies,
      metadata.peerDependencies,
      metadata.requires
    ]) {
      if (!declarations || typeof declarations !== 'object') continue
      for (const [name, value] of Object.entries(declarations)) {
        addSource(name, value)
      }
    }
    if (!npmTable && metadata.dependencies && typeof metadata.dependencies === 'object') {
      collectSources(metadata.dependencies, {berry}, sources)
    }
  }
  return sources
}

module.exports = collectSources
