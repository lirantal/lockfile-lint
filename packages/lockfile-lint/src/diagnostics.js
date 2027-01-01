'use strict'

const LOCKFILE_LEVEL_GROUP = Symbol('Lockfile-level checks')
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi
// Escape C0/C1 controls, Unicode line separators, and bidi formatting controls.
// eslint-disable-next-line no-control-regex
const TERMINAL_CONTROLS = /[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g

function redactUrl (value) {
  // Parse a copy for display, including URLs whose separators the URL parser normalizes.
  try {
    const url = new URL(value)
    if (!url.username && !url.password && !url.href.includes('?') && !url.href.includes('#')) {
      return value
    }
    url.username = ''
    url.password = ''
    url.search = ''
    url.hash = ''
    return url.href
  } catch (error) {
    return value
      .split(/[?#]/, 1)[0]
      .replace(/^(\w[\w+.-]*:\/\/|\/\/)[^/]*@/, '$1')
      .replace(/^git@([^/:]+):/, '$1:')
  }
}

function terminalSafe (line) {
  return line.replace(URL_IN_TEXT, redactUrl).replace(
    TERMINAL_CONTROLS,
    char =>
      '\\u' +
      char
        .charCodeAt(0)
        .toString(16)
        .padStart(4, '0')
  )
}

function renderDiagnostics ({lockfilePath, findings = [], format = 'plain'} = {}) {
  const outputFormat = normalizedFormat(format)
  const lines = []

  if (!Array.isArray(findings) || findings.length === 0) {
    return lines
  }

  const lockfileGroups = groupFindings({lockfilePath, findings})

  for (const [groupLockfilePath, packageGroups] of lockfileGroups) {
    lines.push(lockfileHeading(groupLockfilePath, outputFormat))

    for (const {packageLabel, checkGroups} of packageGroups.values()) {
      lines.push(indent(1) + packageHeading(packageLabel))

      for (const [checkLabel, checkFindings] of checkGroups) {
        lines.push(indent(2) + checkLabel)
        appendCheckFindings(lines, checkFindings)
      }
    }
  }

  return lines.map(terminalSafe)
}

function groupFindings ({lockfilePath, findings}) {
  const lockfileGroups = new Map()

  for (const finding of findings) {
    const validationError = validationErrorFor(finding)
    const findingLockfilePath = finding.lockfilePath || lockfilePath || 'lockfile'
    const packageLabel = packageLabelFor(finding, validationError)
    const entryKey = finding.entryKey || validationError.entryKey
    const groupKey = packageLabel === LOCKFILE_LEVEL_GROUP ? packageLabel : entryKey || packageLabel
    const checkLabel = checkLabelFor(finding, validationError)

    if (!lockfileGroups.has(findingLockfilePath)) {
      lockfileGroups.set(findingLockfilePath, new Map())
    }

    const packageGroups = lockfileGroups.get(findingLockfilePath)
    if (!packageGroups.has(groupKey)) {
      packageGroups.set(groupKey, {packageLabel: groupKey, checkGroups: new Map()})
    }

    const group = packageGroups.get(groupKey)
    if (isGitHubFinding(finding, validationError)) {
      // A Yarn entry key can contain a raw Git selector. Use the safe dependency label.
      group.packageLabel = packageLabel
    }
    const {checkGroups} = group
    if (!checkGroups.has(checkLabel)) {
      checkGroups.set(checkLabel, [])
    }

    checkGroups.get(checkLabel).push({finding, validationError})
  }

  return lockfileGroups
}

function appendCheckFindings (lines, checkFindings) {
  const includeFindingHeadings = checkFindings.length > 1

  checkFindings.forEach((checkFinding, index) => {
    if (includeFindingHeadings) {
      lines.push(indent(3) + `Finding ${index + 1}:`)
    }

    appendFinding(lines, checkFinding, includeFindingHeadings ? 4 : 3)
  })
}

function appendFinding (lines, {finding, validationError}, indentLevel) {
  if (isGitHubFinding(finding, validationError)) {
    appendGitHubFinding(lines, {finding, validationError}, indentLevel)
    return
  }

  const renderedSections = [
    appendSection(lines, 'Evidence', standardEvidenceFor(finding, validationError), indentLevel),
    appendSection(
      lines,
      'Expected policy',
      standardExpectedPolicyFor(finding, validationError),
      indentLevel
    ),
    appendSection(
      lines,
      'Explanation',
      standardExplanationFor(finding, validationError),
      indentLevel
    ),
    appendSection(lines, 'Next steps', standardNextStepsFor(finding, validationError), indentLevel)
  ]

  const hasStructuredSections = renderedSections.some(Boolean)

  if (shouldRenderCompatibilityDetails(validationError)) {
    appendSection(lines, 'Details', validationError.message, indentLevel)
  } else if (!hasStructuredSections) {
    appendSection(lines, 'Details', 'No additional diagnostic details were provided.', indentLevel)
  }
}

function appendGitHubFinding (lines, {finding, validationError}, indentLevel) {
  const renderedSections = [
    appendSection(lines, 'Evidence', githubEvidenceFor(finding, validationError), indentLevel),
    appendSection(lines, 'Expected policy', githubExpectedPolicyFor(validationError), indentLevel),
    appendSection(lines, 'Explanation', githubExplanationFor(validationError), indentLevel),
    appendSection(lines, 'Next steps', githubNextStepsFor(validationError), indentLevel)
  ]

  const hasStructuredSections = renderedSections.some(Boolean)

  if (
    shouldRenderCompatibilityDetails(validationError) ||
    shouldRenderGitHubDetails(validationError)
  ) {
    appendSection(lines, 'Details', validationError.message, indentLevel)
  } else if (!hasStructuredSections) {
    appendSection(lines, 'Details', 'No additional diagnostic details were provided.', indentLevel)
  }
}

function appendSection (lines, label, value, indentLevel) {
  if (!hasRenderableValue(value)) {
    return false
  }

  lines.push(indent(indentLevel) + `${label}:`)
  if (label === 'Details' && typeof value === 'string') {
    appendMultilineString(lines, value, indentLevel + 1)
  } else {
    appendValue(lines, value, indentLevel + 1)
  }
  return true
}

function appendValue (lines, value, indentLevel) {
  if (Array.isArray(value)) {
    appendArrayValue(lines, value, indentLevel)
    return
  }

  if (value && typeof value === 'object') {
    appendObjectValue(lines, value, indentLevel)
    return
  }

  lines.push(indent(indentLevel) + String(value))
}

function appendArrayValue (lines, values, indentLevel) {
  values.forEach(value => {
    if (value && typeof value === 'object') {
      lines.push(indent(indentLevel) + '-')
      appendValue(lines, value, indentLevel + 1)
    } else {
      lines.push(indent(indentLevel) + `- ${String(value)}`)
    }
  })
}

function appendObjectValue (lines, value, indentLevel) {
  Object.entries(value).forEach(([key, entryValue]) => {
    if (!hasRenderableValue(entryValue)) {
      return
    }

    const label = labelForKey(key)
    const formatValue =
      key === 'resolved' || key === 'allowedUrls' ? value => redactUrl(String(value)) : String
    if (Array.isArray(entryValue)) {
      lines.push(indent(indentLevel) + `${label}: ${entryValue.map(formatValue).join(', ')}`)
    } else if (entryValue && typeof entryValue === 'object') {
      lines.push(indent(indentLevel) + `${label}:`)
      appendValue(lines, entryValue, indentLevel + 1)
    } else {
      lines.push(indent(indentLevel) + `${label}: ${formatValue(entryValue)}`)
    }
  })
}

function appendMultilineString (lines, value, indentLevel) {
  const valueLines = String(value).split('\n')

  valueLines.forEach(valueLine => {
    if (valueLine.length === 0) {
      lines.push('')
    } else {
      lines.push(indent(indentLevel) + valueLine)
    }
  })
}

function isGitHubFinding (finding, validationError) {
  return (
    finding.validatorName === 'validateGithubCommits' ||
    finding.commandArgument === '--validate-github-commits' ||
    (hasRenderableValue(validationError.repository) &&
      ['INVALID_PORT', 'UNPINNED', 'UNREACHABLE', 'UNVERIFIABLE'].includes(validationError.code))
  )
}

function githubEvidenceFor (finding, validationError) {
  const evidence = {}
  const dependency = finding.package || validationError.package || validationError.name
  const repository = githubRepositoryFor(validationError)
  const pinnedSha = validationError.pinnedSha || validationError.sha

  if (hasRenderableValue(dependency)) {
    evidence.dependency = dependency
  }
  if (hasRenderableValue(repository)) {
    evidence.repository = repository
  }
  if (hasRenderableValue(pinnedSha)) {
    evidence.pinnedSha = pinnedSha
  } else if (validationError.code === 'UNPINNED') {
    evidence.pinnedSha = '(full SHA required)'
  }
  if (hasRenderableValue(validationError.checkedBranch)) {
    evidence.checkedBranch = validationError.checkedBranch
  }
  if (hasRenderableValue(validationError.code)) {
    evidence.code = validationError.code
  }
  if (hasRenderableValue(validationError.category)) {
    evidence.category = validationError.category
  }
  if (hasRenderableValue(validationError.reason)) {
    evidence.reason = validationError.reason
  }

  return evidence
}

function githubRepositoryFor (validationError) {
  if (hasRenderableValue(validationError.host) && hasRenderableValue(validationError.repository)) {
    return `${validationError.host}/${validationError.repository}`
  }

  if (hasRenderableValue(validationError.repository)) {
    return validationError.repository
  }

  if (hasRenderableValue(validationError.host)) {
    return `${validationError.host}/(invalid)`
  }
}

function githubExpectedPolicyFor (validationError) {
  if (validationError.category === 'lookupFailure') {
    return 'GitHub commit verification must be able to confirm that the pinned SHA exists in the expected repository history for the checked branch.'
  }

  return 'GitHub dependencies must use the trusted GitHub endpoint, be pinned to a full commit SHA, and resolve to a commit reachable from the checked branch or repository default branch.'
}

function githubExplanationFor (validationError) {
  const reason = hasRenderableValue(validationError.reason) ? ` ${validationError.reason}.` : ''

  if (validationError.category === 'lookupFailure' || validationError.code === 'UNVERIFIABLE') {
    return `GitHub commit verification could not be completed for this dependency; this is an incomplete lookup, not a confirmed trust policy violation.${reason}`
  }

  if (validationError.code === 'UNREACHABLE') {
    return `The pinned GitHub commit was checked and is outside the expected branch history, so the dependency does not satisfy the configured trust policy.${reason}`
  }

  return `The observed GitHub dependency does not satisfy the expected trust or pinning policy.${reason}`
}

function githubNextStepsFor (validationError) {
  if (validationError.category === 'lookupFailure' || validationError.code === 'UNVERIFIABLE') {
    return 'Check GitHub availability, credentials, repository access, and the referenced branch/SHA, then rerun verification.'
  }

  if (validationError.code === 'UNPINNED') {
    return 'Update the dependency to reference a full commit SHA from the expected GitHub repository and branch.'
  }

  if (validationError.code === 'UNREACHABLE') {
    return 'Use a commit that is reachable from the checked branch or repository default branch, or intentionally update the dependency source.'
  }

  if (validationError.code === 'INVALID_PORT') {
    return 'Use the trusted GitHub endpoint without an unexpected port, or intentionally update the dependency source.'
  }

  return 'Update the dependency source so it satisfies the expected GitHub trust and pinning policy.'
}

function shouldRenderCompatibilityDetails (validationError) {
  return (
    hasRenderableValue(validationError.message) &&
    (validationError.unsupportedFormat === true ||
      !hasCompleteStructuredDiagnostic(validationError))
  )
}

function hasCompleteStructuredDiagnostic (validationError) {
  return (
    hasRenderableValue(validationError.evidence) &&
    hasRenderableValue(validationError.expected) &&
    hasRenderableValue(validationError.explanation) &&
    hasRenderableValue(validationError.nextSteps)
  )
}

function shouldRenderGitHubDetails (validationError) {
  return (
    hasRenderableValue(validationError.message) &&
    (validationError.category === 'lookupFailure' || validationError.code === 'UNVERIFIABLE') &&
    validationError.message !== validationError.reason
  )
}

function standardEvidenceFor (finding, validationError) {
  if (isHostFinding(finding)) {
    return validationError.evidence || evidenceFor(validationError)
  }

  if (isHttpsFinding(finding)) {
    return validationError.evidence || evidenceFor(validationError)
  }

  if (isUrlFinding(finding)) {
    return validationError.evidence || evidenceFor(validationError)
  }

  if (isSchemeFinding(finding)) {
    return validationError.evidence || evidenceFor(validationError)
  }

  if (isPackageNameFinding(finding)) {
    return validationError.evidence || evidenceFor(validationError)
  }

  if (isIntegrityFinding(finding)) {
    const evidence = Object.assign({}, validationError.evidence)
    const packageName = finding.package || validationError.package || validationError.name

    if (hasRenderableValue(packageName) && !hasRenderableValue(evidence.package)) {
      evidence.package = packageName
    }

    return hasRenderableValue(evidence) ? evidence : evidenceFor(validationError)
  }

  return evidenceFor(validationError)
}

function standardExpectedPolicyFor (finding, validationError) {
  if (isHostFinding(finding)) {
    return hostExpectedPolicyFor(finding, validationError)
  }

  if (isHttpsFinding(finding)) {
    return (
      validationError.expected || {
        protocol: 'https:'
      }
    )
  }

  if (isUrlFinding(finding)) {
    return validationError.expected || expectedFor(finding, validationError)
  }

  if (isSchemeFinding(finding)) {
    return validationError.expected || expectedFor(finding, validationError)
  }

  if (isPackageNameFinding(finding)) {
    return packageNameExpectedPolicyFor(validationError)
  }

  if (isIntegrityFinding(finding)) {
    return integrityExpectedPolicyFor(validationError)
  }

  return expectedFor(finding, validationError)
}

function standardExplanationFor (finding, validationError) {
  if (hasRenderableValue(validationError.explanation)) {
    return validationError.explanation
  }

  if (isHostFinding(finding)) {
    return 'Resolved package host is outside the configured allowed host policy.'
  }

  if (isHttpsFinding(finding)) {
    return 'Resolved package source uses a non-HTTPS protocol.'
  }

  if (isUrlFinding(finding)) {
    return 'Resolved package URL is outside the configured allowed URL policy.'
  }

  if (isSchemeFinding(finding)) {
    return 'Resolved package source uses a scheme outside the configured allowed scheme policy.'
  }

  if (isPackageNameFinding(finding)) {
    return 'Resolved package source appears to point to a different package name.'
  }

  if (isIntegrityFinding(finding)) {
    return 'Package integrity metadata is missing or invalid.'
  }

  return validationError.reason
}

function standardNextStepsFor (finding, validationError) {
  if (hasRenderableValue(validationError.nextSteps)) {
    return validationError.nextSteps
  }

  if (isHostFinding(finding)) {
    return 'Use a package source from an allowed host or intentionally update the allowed host policy.'
  }

  if (isHttpsFinding(finding)) {
    return 'Use an HTTPS registry or source URL for this package.'
  }

  if (isUrlFinding(finding)) {
    return 'Use a package source from an allowed URL or intentionally update the allowed URL policy.'
  }

  if (isSchemeFinding(finding)) {
    return 'Use a package source with an allowed scheme or intentionally update the allowed scheme policy.'
  }

  if (isPackageNameFinding(finding)) {
    return 'Inspect dependency aliasing or intentionally update the allowed package name aliases.'
  }

  if (isIntegrityFinding(finding)) {
    return 'Regenerate or update the lockfile with integrity metadata for this package.'
  }
}

function hostExpectedPolicyFor (finding, validationError) {
  const expected = Object.assign({}, validationError.expected)

  if (hasRenderableValue(finding.validatorValues) && !hasRenderableValue(expected.allowedHosts)) {
    expected.allowedHosts = finding.validatorValues
  }

  if (
    finding.validatorOptions &&
    hasRenderableValue(finding.validatorOptions.allowedUrls) &&
    !hasRenderableValue(expected.allowedUrls)
  ) {
    expected.allowedUrls = finding.validatorOptions.allowedUrls
  }

  return hasRenderableValue(expected) ? expected : expectedFor(finding, validationError)
}

function packageNameExpectedPolicyFor (validationError) {
  const expected = Object.assign(
    {
      policy:
        'Lockfile entry should match the resolved package name, accounting for configured aliases.'
    },
    validationError.expected
  )

  return expected
}

function integrityExpectedPolicyFor (validationError) {
  const expected = Object.assign(
    {
      policy: 'Package entries should include required integrity metadata.'
    },
    validationError.expected
  )

  return expected
}

function isHostFinding (finding) {
  return finding.validatorName === 'validateHosts' || finding.commandArgument === '--allowed-hosts'
}

function isHttpsFinding (finding) {
  return finding.validatorName === 'validateHttps' || finding.commandArgument === '--validate-https'
}

function isUrlFinding (finding) {
  return finding.validatorName === 'validateUrls' || finding.commandArgument === '--allowed-urls'
}

function isSchemeFinding (finding) {
  return (
    finding.validatorName === 'validateSchemes' || finding.commandArgument === '--allowed-schemes'
  )
}

function isPackageNameFinding (finding) {
  return (
    finding.validatorName === 'ValidatePackageNames' ||
    finding.commandArgument === '--validate-package-names'
  )
}

function isIntegrityFinding (finding) {
  return (
    finding.validatorName === 'validateIntegrity' ||
    finding.commandArgument === '--validate-integrity' ||
    finding.commandArgument === '--validate-integrity-strict' ||
    validationErrorFor(finding).unsupportedFormat === true
  )
}

function evidenceFor (validationError) {
  if (hasRenderableValue(validationError.evidence)) {
    return validationError.evidence
  }

  const evidence = {}
  ;[
    'host',
    'repository',
    'sha',
    'pinnedSha',
    'branch',
    'checkedBranch',
    'code',
    'category'
  ].forEach(key => {
    // eslint-disable-next-line security/detect-object-injection -- fixed allowlist of diagnostic keys
    const value = validationError[key]
    if (hasRenderableValue(value)) {
      // eslint-disable-next-line security/detect-object-injection -- fixed allowlist of diagnostic keys
      evidence[key] = value
    }
  })

  return evidence
}

function expectedFor (finding, validationError) {
  if (hasRenderableValue(validationError.expected)) {
    return validationError.expected
  }

  if (hasRenderableValue(finding.validatorValues) && finding.validatorValues !== true) {
    return {
      configuredPolicy: finding.validatorValues
    }
  }
}

function validationErrorFor (finding) {
  return finding.validationError || finding.error || finding
}

function packageLabelFor (finding, validationError) {
  if (validationError.unsupportedFormat === true) {
    return LOCKFILE_LEVEL_GROUP
  }

  return finding.package || validationError.package || validationError.name || LOCKFILE_LEVEL_GROUP
}

function checkLabelFor (finding, validationError) {
  const displayName =
    finding.displayName ||
    finding.validatorName ||
    validationError.validatorName ||
    validationError.code ||
    'Check'
  const commandArgument = finding.commandArgument

  if (commandArgument && commandArgument !== displayName) {
    return `Check: ${displayName} (${commandArgument})`
  }

  return `Check: ${displayName}`
}

function packageHeading (packageLabel) {
  if (packageLabel === LOCKFILE_LEVEL_GROUP) {
    return 'Lockfile-level checks'
  }

  return `Package: ${packageLabel}`
}

function lockfileHeading (lockfilePath, outputFormat) {
  const heading = 'Lockfile diagnostics'

  if (outputFormat === 'pretty') {
    return `${heading}: ${lockfilePath}`
  }

  return `${heading}: ${lockfilePath}`
}

function normalizedFormat (format) {
  return format === 'pretty' ? 'pretty' : 'plain'
}

function labelForKey (key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .toLowerCase()
}

function hasRenderableValue (value) {
  if (value === undefined || value === null) {
    return false
  }

  if (typeof value === 'string') {
    return value.length > 0
  }

  if (Array.isArray(value)) {
    return value.length > 0
  }

  if (typeof value === 'object') {
    return Object.values(value).some(hasRenderableValue)
  }

  return true
}

function indent (level) {
  return '  '.repeat(level)
}

module.exports = {
  renderDiagnostics
}
