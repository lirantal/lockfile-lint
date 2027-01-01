'use strict'

// Read declarations from the original entries to retain the root, optional
// dependencies and duplicates that npm normalization can drop.
function collectSources (
  entries,
  {npmTable = false, berry = false, entryKeyFor} = {},
  sources = []
) {
  // Berry uses #commit= in both dependency descriptors and resolved locators.
  function addSource (name, value, entryKey) {
    if (typeof value !== 'string') return
    const source = berry ? {name, value, berryLocator: true} : {name, value}
    if (entryKey) source.entryKey = entryKey
    sources.push(source)
  }

  for (const [key, metadata] of Object.entries(entries)) {
    if (!metadata || typeof metadata !== 'object') continue
    const name = npmTable ? key.split('node_modules/').pop() : key
    // npm workspace links can have a relative path like packages/app.
    const resolved =
      metadata.link === true && !/^(?:[a-z][a-z0-9+.-]*:|git@)/i.test(metadata.resolved)
        ? null
        : metadata.resolved
    const entryKey = entryKeyFor && entryKeyFor(key, metadata)
    addSource(name, resolved, entryKey)
    addSource(name, metadata.version, entryKey)
    addSource(name, metadata.from, entryKey)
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
      collectSources(metadata.dependencies, {berry, entryKeyFor}, sources)
    }
  }
  return sources
}

module.exports = collectSources
