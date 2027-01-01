'use strict'

const path = require('path')
const {
  ParseLockfile,
  ValidateIntegrity,
  ValidateHost,
  ValidateHttps,
  ValidateScheme,
  ValidateUrl,
  ValidatePackageNames
} = require('..')
const {ParsingError} = require('../src/common/ParsingError')

function parse (lockfileText) {
  return new ParseLockfile({lockfileType: 'pnpm', lockfileText}).parseSync()
}

function entry (resolution) {
  return parse(`lockfileVersion: 9.0
packages:
  demo@1.0.0:
    resolution: ${resolution}`).object
}

describe('pnpm v9', () => {
  const lockfilePath = path.join(__dirname, '__fixtures__/pnpm/pnpm-lock.yaml')

  test('infers the basename, keeps scoped keys and never invents a registry', () => {
    const {type, format, object} = new ParseLockfile({lockfilePath}).parseSync()
    expect(type).toBe('success')
    expect(format).toBe('pnpm')
    expect(Object.getPrototypeOf(object)).toBeNull()
    expect(Object.keys(object)).toEqual(['@scope/demo@1.0.0', 'other@2.0.0'])
    expect(object['@scope/demo@1.0.0']).toEqual({
      version: '1.0.0',
      integrity: expect.stringMatching(/^sha512-/),
      implicitRegistry: true
    })
    expect(object['other@2.0.0'].resolved).toBe('http://mirror.example.org/other.tgz')
    const integrity = new ValidateIntegrity({packages: object, format})
    for (const integrityStrict of [false, true]) {
      const result = integrity.validate({integrityStrict})
      expect(result.errors.map(e => e.package)).toEqual(['other@2.0.0'])
      expect(integrity.validate({integrityStrict, integrityExclude: ['other']}).type).toBe(
        'success'
      )
    }
  })

  test('accepts a workspace without external dependencies', () => {
    expect(parse("lockfileVersion: '9.0'\nimporters: {.: {}}").object).toEqual({})
  })

  test.each([
    'lockfileVersion: 6.0',
    'lockfileVersion: 13.0',
    'lockfileVersion: 9.x',
    'packages: {}',
    '[]',
    'bad: [',
    'lockfileVersion: 9.0\npackages: null',
    'lockfileVersion: 9.0\npackages: []',
    'lockfileVersion: 9.0\npackages: {foo: {}}',
    'lockfileVersion: 9.0\npackages: {}\npackages: {}',
    'lockfileVersion: 9.0\n---\nlockfileVersion: 9.0'
  ])('rejects unsupported or ambiguous input %s', text => {
    expect(() => parse(text)).toThrow(ParsingError)
  })

  test.each([
    '[]',
    '{}',
    '{integrity: []}',
    '{tarball: bad}',
    '{tarball: "https://"}',
    '{tarball: "https://one.test", tarball: "https://two.test"}',
    '{type: unknown, integrity: sha512-x}',
    '{type: git, repo: git://example.org/pkg}',
    '{type: directory, directory: ., tarball: "http://example.org/x"}',
    '{repo: "https://example.org/a", integrity: sha512-x}'
  ])('rejects malformed or conflicting resolution %s', resolution => {
    expect(() => entry(resolution)).toThrow(ParsingError)
  })

  test('checks explicit sources with the existing validators', () => {
    const packages = entry('{tarball: "http://registry.npmjs.org/other/-/other.tgz"}')
    expect(new ValidateHost({packages}).validate(['npm']).type).toBe('success')
    expect(new ValidateHttps({packages}).validate().type).toBe('error')
    expect(new ValidateScheme({packages}).validate(['https:']).type).toBe('error')
    expect(new ValidateUrl({packages}).validate([]).type).toBe('error')
    expect(new ValidatePackageNames({packages}).validate().type).toBe('error')
    expect(new ValidateIntegrity({packages}).validate({integrityStrict: true}).type).toBe('error')
  })
})

describe('pnpm resolution policies', () => {
  test('reports implicit registries separately from successful URL checks', () => {
    const packages = entry('{integrity: sha1-old}')
    const host = new ValidateHost({packages})
    const url = new ValidateUrl({packages})
    for (const result of [
      host.validate(['npm']),
      url.validate([]),
      new ValidateHttps({packages}).validate(),
      new ValidateScheme({packages}).validate(['https:']),
      new ValidatePackageNames({packages}).validate()
    ]) {
      expect(result).toEqual({type: 'success', errors: [], skippedImplicitRegistries: 1})
    }
    expect(host.validateSingle('demo@1.0.0', ['npm'])).toBe(false)
    expect(url.validateSingle('demo@1.0.0', [])).toBe(false)
  })

  test.each([
    ['../local lib ', 'file:../local%20lib%20'],
    ['../lib#1?%20', 'file:../lib%231%3F%2520'],
    [' ', 'file:%20']
  ])('preserves directory path characters in %j', (directory, expected) => {
    const packages = entry(`{type: directory, directory: "${directory}"}`)
    expect(packages['demo@1.0.0'].resolved).toBe(expected)
    expect(new ValidateUrl({packages}).validate([expected]).type).toBe('success')
    expect(new ValidateHttps({packages}).validate().type).toBe('error')
  })

  const commit = 'a'.repeat(40)
  test.each([
    ['{type: directory, directory: ../lib}', 'file:../lib', true],
    [`{type: git, repo: file:///repo, commit: ${commit}}`, `file:///repo#${commit}`, true],
    [
      `{type: git, repo: git+ssh://git@example.org/demo, commit: ${commit}}`,
      `git+ssh://git@example.org/demo#${commit}`,
      true
    ],
    ['{type: binary, url: "https://example.org/bin"}', 'https://example.org/bin', false],
    ['{tarball: "file:archive"}', 'file:archive', false],
    [
      `{tarball: "https://github.com/demo/demo#${commit}"}`,
      `https://github.com/demo/demo#${commit}`,
      false
    ]
  ])('keeps source and strict integrity semantics for %s', (resolution, resolved, exempt) => {
    const packages = entry(resolution)
    expect(packages['demo@1.0.0'].resolved).toBe(resolved)
    expect(
      new ValidateIntegrity({packages}).validateSingle('demo@1.0.0', {integrityStrict: true})
    ).toBe(exempt)
    expect(new ValidateScheme({packages}).validate([new URL(resolved).protocol]).type).toBe(
      'success'
    )
  })

  test.each([
    '{tarball: "ftp://example.org/a"}',
    '{tarball: "git+ssh:foo"}',
    '{type: git, repo: "https://example.org/repo#main", commit: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}',
    '{type: git, repo: "https://example.org/repo", commit: main}',
    '{type: directory, directory: "//["}',
    '{type: binary, url: []}',
    '{type: directory, directory: ""}',
    '{<<: {integrity: sha512-x}}'
  ])('rejects ambiguous sources %s', resolution => {
    expect(() => entry(resolution)).toThrow(ParsingError)
  })

  test('rejects malformed package metadata', () => {
    for (const value of [
      '{bad: {resolution: {integrity: x}}}',
      '{demo@1: {version: [], resolution: {integrity: x}}}'
    ]) {
      expect(() => parse(`lockfileVersion: 9.0\npackages: ${value}`)).toThrow(ParsingError)
    }
  })
})

test('rejects truncated lockfiles and orphan snapshots', () => {
  expect(() => parse('lockfileVersion: 9.0')).toThrow(ParsingError)
  expect(() => parse('lockfileVersion: 9.0\npackages: {}\nsnapshots: {demo@1: {}}')).toThrow(
    ParsingError
  )
})

test.each(['[]', 'null', 'invalid', ''])(
  'rejects non-mapping snapshots (%s) with valid packages',
  value => {
    const text = `lockfileVersion: 9.0
packages:
  demo@1.0.0:
    resolution: {integrity: sha512-demo}
snapshots: ${value}`
    expect(() => parse(text)).toThrow(ParsingError)
  }
)

test('validates importers even when a package table exists', () => {
  expect(() => parse('lockfileVersion: 9.0\npackages: {}\nimporters: []')).toThrow(ParsingError)
})
