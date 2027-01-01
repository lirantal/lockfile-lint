'use strict'

const debug = require('debug')('lockfile-lint')
const {resolve} = require('path')
const yargs = require('yargs')
const {lilconfig} = require('lilconfig')
const yaml = require('yaml')

// the extension-less .lockfile-lintrc is parsed as YAML (a superset of JSON),
// matching the behavior of cosmiconfig which lilconfig replaced
const yamlLoader = (_, content) => yaml.parse(content, {merge: true})
const jsonLoader = (_, content) => JSON.parse(content.replace(/^\uFEFF/, ''))

module.exports = async (argv, exitProcess = false, searchFrom = process.cwd()) => {
  const searchDir = resolve(searchFrom)
  let searchResult
  try {
    const explorer = lilconfig('lockfile-lint', {
      searchPlaces: [
        'package.json',
        '.lockfile-lintrc',
        '.lockfile-lintrc.json',
        '.lockfile-lintrc.yaml',
        '.lockfile-lintrc.yml',
        '.lockfile-lintrc.js',
        '.lockfile-lintrc.cjs',
        '.lockfile-lintrc.mjs',
        'lockfile-lint.config.js',
        'lockfile-lint.config.cjs',
        'lockfile-lint.config.mjs'
      ],
      loaders: {
        '.json': jsonLoader,
        '.yaml': yamlLoader,
        '.yml': yamlLoader,
        noExt: yamlLoader
      },
      // only search in searchDir itself, without traversing up the
      // directory tree, matching cosmiconfig@9's default search strategy
      stopDir: searchDir
    })
    searchResult = await explorer.search(searchDir)
  } catch (err) {
    debug(`error encountered while loading configuration: ${err}`)
  }

  let fileConfig = {}
  if (searchResult && searchResult.config != null) {
    fileConfig = searchResult.config
    if (Object.prototype.hasOwnProperty.call(fileConfig, '$import')) {
      throw new Error(`${searchResult.filepath}: $import is unsupported. Inline the imported settings in this config.`)
    }
    debug(
      `loaded the following config from ${searchResult.filepath}: ${JSON.stringify(fileConfig)}`
    )
  }

  return yargs(argv)
    .version()
    .config(fileConfig)
    .usage('Usage: lockfile-lint --path <path-to-lockfile> --allowed-hosts yarn npm')
    .help('help')
    .alias('help', 'h')
    .options({
      path: {
        alias: ['p'],
        type: 'string',
        describe: 'path to the lockfile',
        demandOption: true
      },
      type: {
        alias: ['t'],
        type: 'string',
        describe: 'lockfile type, options are "npm", "yarn" or "pnpm"'
      },
      'validate-github-commits': {
        type: 'boolean',
        describe: 'check GitHub pins against the upstream default branch using the GitHub API'
      },
      'validate-https': {
        alias: ['s'],
        type: 'boolean',
        describe: 'validates the use of HTTPS as protocol schema for all resources'
      },
      'validate-package-names': {
        alias: ['n'],
        type: 'boolean',
        describe:
          "validates that the resource URL specifies the same package name as that listed as the lockfile entry's key",
        implies: 'allowed-hosts'
      },
      'validate-integrity': {
        alias: ['i'],
        type: 'boolean',
        describe: 'validates that the integrity hash type is sha512'
      },
      'validate-integrity-strict': {
        type: 'boolean',
        describe:
          'requires a complete sha512 integrity hash, except for Git, local directory, linked and bundled dependencies'
      },
      'empty-hostname': {
        alias: 'e',
        type: 'boolean',
        default: true,
        describe: 'allows empty hostnames, or set to false if you wish for a stricter policy'
      },
      'allowed-hosts': {
        alias: ['a'],
        type: 'array',
        describe: 'validates a whitelist of allowed hosts to be used for resources in the lockfile'
      },
      'allowed-schemes': {
        alias: ['o'],
        type: 'array',
        describe:
          'validates a whitelist of allowed schemes to be used for resources in the lockfile',
        conflicts: ['validate-https', 's']
      },
      'allowed-urls': {
        alias: ['u'],
        type: 'array',
        describe: 'validates a whitelist of allowed URLs to be used for resources in the lockfile'
      },
      'allowed-package-name-aliases': {
        alias: ['l'],
        type: 'array',
        describe: 'validates an alias of package names to be used for resources in the lockfile'
      },
      'integrity-exclude': {
        type: 'array',
        describe: 'do not validate integrity for these package'
      },
      format: {
        alias: ['f'],
        type: 'string',
        description: 'format of the report output',
        choices: ['plain', 'pretty'],
        default: 'pretty'
      }
    })
    .example('lockfile-lint --path pnpm-lock.yaml --validate-integrity-strict')
    .example('lockfile-lint --path yarn.lock --validate-https')
    .example('lockfile-lint --path yarn.lock --validate-https --allowed-hosts npm yarn verdaccio')
    .example(
      'lockfile-lint --path yarn.lock --allowed-schemes "https:" "git+ssh:" --allowed-hosts npm yarn verdaccio'
    )
    .epilogue('curated by Liran Tal at https://github.com/lirantal/lockfile-lint')
    .detectLocale(false)
    .exitProcess(exitProcess)
    .parse()
}
