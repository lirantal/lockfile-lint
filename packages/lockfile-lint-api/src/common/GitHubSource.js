'use strict'

const fullSha = /^[a-f0-9]{40}$/i
const slug = /^[a-z0-9_.-]+$/i

// Only return validated path components. Never use a dependency URL as
// an HTTP destination, even for a recognized host.
function githubSource (value, server = 'github.com') {
  let source = value.trim()
  if (!source.includes('/') && !/^github:/i.test(source)) return null
  if (source.startsWith('./') || source.startsWith('../')) return null
  if (/^github:/i.test(source)) {
    source = 'https://github.com/' + source.slice(7)
  } else if (/^[\w.-]+\/[\w.-]+$/.test(source.split('#', 1)[0])) {
    source = 'https://github.com/' + source
  }
  source = source
    .replace(/^git@([^/:]+):/, 'ssh://git@$1/')
    .replace(/^(?:git\+)?ssh:\/\/git@([^/:]+):(?![0-9]+\/)/, 'ssh://git@$1/')
  let url
  try {
    url = new URL(source)
  } catch (error) {
    return null
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '')
  const codeload = hostname === 'codeload.github.com' || hostname === 'codeload.' + server
  let host = codeload ? hostname.slice('codeload.'.length) : hostname
  let path = url.pathname
  if (hostname === 'api.github.com' && path.startsWith('/repos/')) {
    host = 'github.com'
    path = path.slice('/repos'.length)
  } else if (hostname === server && server !== 'github.com' && path.startsWith('/api/v3/repos/')) {
    path = path.slice('/api/v3/repos'.length)
  }
  if (host !== 'github.com' && host !== server) return null

  const [, owner, project, ...rest] = path.replace(/\/$/, '').split('/')
  const repo = (project || '').replace(/\.git$/i, '')
  if (![owner, repo].every(part => part && slug.test(part) && part !== '.' && part !== '..')) {
    return {host, invalid: true}
  }

  let ref = url.hash.slice(1)
  if (codeload || rest.length) {
    const [kind, pin] = rest
    if (
      rest.length !== 2 ||
      ref ||
      !(codeload
        ? ['tar.gz', 'zip', 'legacy.tar.gz', 'legacy.zip']
        : ['archive', 'tarball', 'zipball']
      ).includes(kind)
    ) {
      return {host, invalid: true}
    }
    ref = kind === 'archive' ? pin.replace(/\.(tar\.gz|zip)$/, '') : pin
  } else if (ref.startsWith('commit=')) {
    ref = ref.slice(7)
  }
  const repository = (owner + '/' + repo).toLowerCase()
  const sha = fullSha.test(ref) && !url.search ? ref.toLowerCase() : null
  return {host, repository, sha}
}

module.exports = {githubSource, fullSha}
