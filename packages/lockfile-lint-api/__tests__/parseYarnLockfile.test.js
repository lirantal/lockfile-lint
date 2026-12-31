/* eslint-disable no-new */
'use strict'

const ParseLockfile = require('../src/ParseLockfile')
const ValidateHttps = require('../src/validators/ValidateHttps')
const path = require('path')

describe('ParseLockfile Yarn', () => {
  it('parsing a yarn lockfile returns an object with packages', () => {
    const mockYarnLockfilePath = path.join(__dirname, './__fixtures__/yarn.lock')
    const options = {
      lockfilePath: mockYarnLockfilePath
    }
    const parser = new ParseLockfile(options)
    const lockfile = parser.parseSync()

    // console.log(lockfile)

    expect(lockfile.type).toEqual('success')
    expect(lockfile.object).toEqual(
      expect.objectContaining({
        'debug@^4.1.1': expect.any(Object),
        'ms@^2.1.1': expect.any(Object)
      })
    )
  })

  it('parsing a yarn berry lockfile returns an object with packages', () => {
    const mockYarnLockfilePath = path.join(__dirname, './__fixtures__/yarnberry.lock')
    const options = {
      lockfilePath: mockYarnLockfilePath,
      lockfileType: 'yarn'
    }
    const parser = new ParseLockfile(options)
    const lockfile = parser.parseSync()

    expect(lockfile.type).toEqual('success')
    expect(lockfile.object).toEqual(
      expect.objectContaining({
        'debug@npm:4.1.1': expect.objectContaining({resolved: 'npm:4.1.1'}),
        'ms@npm:2.1.2': expect.any(Object),
        'ms@npm:^2.1.1': expect.any(Object),
        'test@workspace:.': expect.objectContaining({resolved: 'workspace:.'})
      })
    )
  })

  describe('Yarn Berry resolutions', () => {
    function parseResolution (name, resolution) {
      const descriptor = `${name}@npm:1.0.0`
      const lockfileText = `__metadata:
  version: 8
${JSON.stringify(descriptor)}:
  version: 1.0.0
  resolution: ${JSON.stringify(resolution)}
`
      const parser = new ParseLockfile({lockfileText, lockfileType: 'yarn'})

      return Object.values(parser.parseSync().object)[0]
    }

    it.each(['package-name', '@scope/package-name'])(
      'preserves the full URL reference for %s',
      name => {
        const reference = 'https://registry.example/archive/package-name@1.0.0.tgz'

        expect(parseResolution(name, `${name}@${reference}`).resolved).toBe(reference)
      }
    )

    it('preserves a reference containing a nested locator', () => {
      const reference = 'patch:package-name@npm%3A1.0.0#./fix.patch'

      expect(parseResolution('package-name', `package-name@${reference}`).resolved).toBe(reference)
    })

    it.each(['package-name', '@scope/package-name@', 'package-name@unknown', '', 42])(
      'rejects the invalid resolution %p',
      resolution => {
        expect(() => parseResolution('package-name', resolution)).toThrow(
          'Unable to parse yarn lockfile'
        )
      }
    )
  })

  describe('Yarn v1 lockfiles that start with a local dependency', () => {
    // Yarn v1 sorts entries by name and writes no "resolved" field for local directories.
    const registryEntry = `
ms@2.1.3:
  version "2.1.3"
  resolved "https://registry.yarnpkg.com/ms/-/ms-2.1.3.tgz#574c8138ce1d2b5861f0b44579dbadd60c6615b2"
`
    const parse = entries =>
      new ParseLockfile({
        lockfileText: `# yarn lockfile v1\n\n\n${entries}`,
        lockfileType: 'yarn'
      }).parseSync().object

    it.each([
      ['"aaa-local@file:../aaa-local"', 'version "1.0.0"'],
      ['"aaa-local@link:../aaa-local"', 'version "0.0.0"\n  uid ""'],
      ['aaa-local@../aaa-local', 'version "1.0.0"'],
      ['"@scope/aaa-local@file:../aaa-local"', 'version "1.0.0"']
    ])('parses a lockfile whose first entry is %s', (key, fields) => {
      const packages = parse(`${key}:\n  ${fields}\n${registryEntry}`)

      expect(Object.keys(packages)).toEqual([key.replace(/"/g, ''), 'ms@2.1.3'])
    })

    it('parses a lockfile with only local dependencies', () => {
      const packages = parse('"aaa-local@file:../aaa-local":\n  version "1.0.0"\n')

      expect(Object.keys(packages)).toEqual(['aaa-local@file:../aaa-local'])
    })

    // Yarn v1 does write "resolved" for archives, so one without it is not a directory.
    it.each([
      'aaa@1.0.0',
      '"aaa@http://example.com/aaa.tgz"',
      '"aaa@file:../aaa.tgz"',
      'aaa@../aaa.tar.gz',
      '"aaa@file:../aaa", "aaa@file:../aaa.TGZ"'
    ])(
      'still rejects a lockfile whose first entry is %s without a resolved field',
      key => {
        expect(() => parse(`${key}:\n  version "1.0.0"\n${registryEntry}`)).toThrowError(
          'Unable to parse yarn lockfile'
        )
      }
    )

    it('still rejects a first entry that shares a local and a non-local selector', () => {
      expect(() => parse('"aaa@file:../aaa", ms@2.1.3:\n  version "2.1.3"\n')).toThrowError(
        'Unable to parse yarn lockfile'
      )
    })

    it('still validates the entries that follow', () => {
      const packages = parse(
        `"aaa-local@file:../aaa-local":\n  version "1.0.0"\n${registryEntry.replace('https:', 'http:')}`
      )
      const result = new ValidateHttps({packages}).validate()

      expect(result.errors.map(error => error.package)).toEqual(['ms@2.1.3'])
    })
  })

  it('providing empty content for lockfileText throws an error', () => {
    const parser = new ParseLockfile({lockfileText: '\n\n', lockfileType: 'yarn'})
    expect(() => {
      parser.parseSync()
    }).toThrowError('Unable to parse yarn lockfile ""')
  })

  it('providing invalid content for lockfileText throws an error', () => {
    const parser = new ParseLockfile({lockfileText: '{'.repeat(9000), lockfileType: 'yarn'})
    expect(() => {
      parser.parseSync()
    }).toThrowError('Unable to parse yarn lockfile ""')
  })
  it('providing garbled content for lockfileText throws an error', () => {
    const parser = new ParseLockfile({lockfileText: '# yarn lockfile v1', lockfileType: 'yarn'})
    expect(() => {
      parser.parseSync()
    }).toThrowError('Unable to parse yarn lockfile ""')
  })

  it('parsing a yarn lockfile with invalid content throws an error', () => {
    const mockYarnLockfilePath = path.join(__dirname, './__fixtures__/bad-yarn.lock')
    const options = {
      lockfilePath: mockYarnLockfilePath,
      lockfileType: 'yarn'
    }
    const parser = new ParseLockfile(options)
    expect(() => parser.parseSync()).toThrowError(
      `Unable to parse yarn lockfile "${mockYarnLockfilePath}"`
    )
  })
})
