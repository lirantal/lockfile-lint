'use strict'

const https = require('https')
const {fullSha} = require('./GitHubSource')

function endpoint (value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Expected a trusted HTTPS GitHub endpoint')
  }
  url.hostname = url.hostname.replace(/\.$/, '')
  return url
}

function configuration ({GITHUB_SERVER_URL, GITHUB_API_URL, GITHUB_TOKEN}) {
  const api = GITHUB_API_URL && endpoint(GITHUB_API_URL)
  const server = endpoint(
    GITHUB_SERVER_URL ||
      (api && api.origin !== 'https://api.github.com' ? api.origin : 'https://github.com')
  )
  const base =
    server.origin === 'https://github.com' ? 'https://api.github.com' : server.origin + '/api/v3'
  if (server.pathname !== '/' || (api && api.href.replace(/\/$/, '') !== base)) {
    throw new Error('Inconsistent GITHUB_SERVER_URL and GITHUB_API_URL')
  }
  return {server: server.host, base, token: GITHUB_TOKEN}
}

// https.get does not follow redirects. Never include transport errors, headers
// or response bodies in diagnostics, since they can contain credentials.
function requestJson (url, token) {
  const headers = {'User-Agent': 'lockfile-lint', Accept: 'application/vnd.github+json'}
  if (token) headers.Authorization = 'Bearer ' + token
  return new Promise((resolve, reject) => {
    const request = https.get(url, {headers}, response => {
      response.on('error', reject)
      if (response.statusCode !== 200) {
        reject(new Error('HTTP ' + response.statusCode))
        response.destroy()
        return
      }
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => {
        body += chunk
        if (body.length > 8 * 1024 * 1024) response.destroy(new Error('Response too large'))
      })
      response.on('end', () => {
        try {
          resolve(JSON.parse(body))
        } catch (error) {
          reject(error)
        }
      })
    })
    const timer = setTimeout(() => request.destroy(new Error('Timeout')), 10000)
    request.on('error', reject)
    request.on('close', () => clearTimeout(timer))
  })
}

function createVerifier ({server, base, token}, request = requestJson) {
  const tips = new Map()
  const blocked = new Set()
  let nextRequest = 0

  async function get (host, path) {
    if (blocked.has(host)) throw new Error('Requests suspended')
    const delay = nextRequest - Date.now()
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
    nextRequest = Date.now() + 1000
    try {
      // An Enterprise token must never be sent to public GitHub.
      if (host === server) return await request(base + path, token)
      return await request('https://api.github.com' + path)
    } catch (error) {
      if (['HTTP 401', 'HTTP 403', 'HTTP 429'].includes(error.message)) blocked.add(host)
      throw error
    }
  }

  async function defaultTip (host, path) {
    const {default_branch: branch} = await get(host, path)
    // Preserve slash-separated names and reject path traversal before URL construction.
    if (
      typeof branch !== 'string' ||
      !branch ||
      branch.includes('..') ||
      /[\s~^:?*[\\]/.test(branch) ||
      branch.split('/').some(part => !part || part.startsWith('.'))
    ) {
      throw new Error('Invalid default branch')
    }
    const encoded = branch
      .split('/')
      .map(encodeURIComponent)
      .join('/')
    const data = await get(host, path + '/git/ref/heads/' + encoded)
    if (
      data.ref !== 'refs/heads/' + branch ||
      data.object.type !== 'commit' ||
      !fullSha.test(data.object.sha)
    ) {
      throw new Error('Invalid default branch ref')
    }
    return {branch, tip: data.object.sha}
  }

  return async function verify ({host, repository, sha}) {
    const path = '/repos/' + repository
    const key = host + path
    if (!tips.has(key)) tips.set(key, defaultTip(host, path))
    const {branch, tip} = await tips.get(key)
    if (tip === sha) return {branch, reachable: true}
    // Compare immutable IDs. An ancestor is its own merge base with the tip.
    const comparison = await get(host, path + '/compare/' + sha + '...' + tip + '?per_page=1')
    const mergeBase = comparison.merge_base_commit.sha
    if (comparison.base_commit.sha !== sha || !fullSha.test(mergeBase)) {
      throw new Error('Invalid comparison')
    }
    return {branch, reachable: mergeBase === sha}
  }
}

module.exports = {configuration, createVerifier, requestJson}
