'use strict'

const path = require('path')
const {ParseLockfile, ValidateIntegrity, ValidateHost, ValidateHttps, ValidateScheme, ValidateUrl, ValidatePackageNames} = require('..')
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
      version: '1.0.0', integrity: expect.stringMatching(/^sha512-/), implicitRegistry: true
    })
    expect(object['other@2.0.0'].resolved).toBe('http://mirror.example.org/other.tgz')
    const integrity = new ValidateIntegrity({packages: object, format})
    for (const integrityStrict of [false, true]) {
      const result = integrity.validate({integrityStrict})
      expect(result.errors.map(e => e.package)).toEqual(['other@2.0.0'])
      expect(integrity.validate({integrityStrict, integrityExclude: ['other']}).type).toBe('success')
    }
  })

  test('accepts a workspace without external dependencies', () => {
    expect(parse("lockfileVersion: '9.0'\nimporters: {.: {}}").object).toEqual({})
  })

  test.each([
    'lockfileVersion: 6.0', 'lockfileVersion: 13.0', 'lockfileVersion: 9.x',
    'packages: {}', '[]', 'bad: [', 'lockfileVersion: 9.0\npackages: null',
    'lockfileVersion: 9.0\npackages: []', 'lockfileVersion: 9.0\npackages: {foo: {}}',
    'lockfileVersion: 9.0\npackages: {}\npackages: {}',
    'lockfileVersion: 9.0\n---\nlockfileVersion: 9.0'
  ])('rejects unsupported or ambiguous input %s', text => {
    expect(() => parse(text)).toThrow(ParsingError)
  })

  test.each([
    '[]', '{}', '{integrity: []}', '{tarball: bad}', '{tarball: "https://"}',
    '{tarball: "https://one.test", tarball: "https://two.test"}',
    '{type: unknown, integrity: sha512-x}', '{type: git, repo: git://example.org/pkg}',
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
