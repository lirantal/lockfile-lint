'use strict'

const LOCKFILE_LEVEL_GROUP = 'Lockfile-level checks'

function renderDiagnostics ({lockfilePath, findings = [], format = 'plain'} = {}) {
  const isPrettyFormat = format === 'pretty'
  const lines = []

  if (!Array.isArray(findings) || findings.length === 0) {
    return lines
  }

  const lockfileGroups = groupFindings({lockfilePath, findings})

  for (const [groupLockfilePath, packageGroups] of lockfileGroups) {
    lines.push(lockfileHeading(groupLockfilePath, isPrettyFormat))

    for (const [packageLabel, checkGroups] of packageGroups) {
      lines.push(indent(1) + packageHeading(packageLabel))

      for (const [checkLabel, checkFindings] of checkGroups) {
        lines.push(indent(2) + checkLabel)
        appendCheckFindings(lines, checkFindings)
      }
    }
  }

  return lines
}

function groupFindings ({lockfilePath, findings}) {
  const lockfileGroups = new Map()

  for (const finding of findings) {
    const validationError = validationErrorFor(finding)
    const findingLockfilePath = finding.lockfilePath || lockfilePath || 'lockfile'
    const packageLabel = packageLabelFor(finding, validationError)
    const checkLabel = checkLabelFor(finding, validationError)

    if (!lockfileGroups.has(findingLockfilePath)) {
      lockfileGroups.set(findingLockfilePath, new Map())
    }

    const packageGroups = lockfileGroups.get(findingLockfilePath)
    if (!packageGroups.has(packageLabel)) {
      packageGroups.set(packageLabel, new Map())
    }

    const checkGroups = packageGroups.get(packageLabel)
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
    appendSection(lines, 'Evidence', evidenceFor(validationError), indentLevel),
    appendSection(lines, 'Expected policy', expectedFor(finding, validationError), indentLevel),
    appendSection(lines, 'Explanation', validationError.explanation || validationError.reason, indentLevel),
    appendSection(lines, 'Next steps', validationError.nextSteps, indentLevel)
  ]

  const hasStructuredSections = renderedSections.some(Boolean)
  const hasCompleteStructuredSections = renderedSections.every(Boolean)

  if ((!hasCompleteStructuredSections || !hasStructuredSections) && validationError.message) {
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
  const hasCompleteStructuredSections = renderedSections.every(Boolean)

  if (((!hasCompleteStructuredSections || !hasStructuredSections) || shouldRenderGitHubDetails(validationError)) && validationError.message) {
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
  appendValue(lines, value, indentLevel + 1)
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

  appendMultilineString(lines, String(value), indentLevel)
}

function appendArrayValue (lines, values, indentLevel) {
  values.forEach(value => {
    if (value && typeof value === 'object') {
      lines.push(indent(indentLevel) + '-')
      appendValue(lines, value, indentLevel + 1)
    } else {
      appendMultilineString(lines, `- ${String(value)}`, indentLevel)
    }
  })
}

function appendObjectValue (lines, value, indentLevel) {
  Object.keys(value).forEach(key => {
    const entryValue = value[key]

    if (!hasRenderableValue(entryValue)) {
      return
    }

    const label = labelForKey(key)
    if (Array.isArray(entryValue)) {
      lines.push(indent(indentLevel) + `${label}: ${entryValue.map(String).join(', ')}`)
    } else if (entryValue && typeof entryValue === 'object') {
      lines.push(indent(indentLevel) + `${label}:`)
      appendValue(lines, entryValue, indentLevel + 1)
    } else {
      appendMultilineString(lines, `${label}: ${String(entryValue)}`, indentLevel)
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
  return finding.validatorName === 'validateGithubCommits' ||
    finding.commandArgument === '--validate-github-commits' ||
    (
      hasRenderableValue(validationError.repository) &&
      ['INVALID_PORT', 'UNPINNED', 'UNREACHABLE', 'UNVERIFIABLE'].includes(validationError.code)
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

function shouldRenderGitHubDetails (validationError) {
  return (validationError.category === 'lookupFailure' || validationError.code === 'UNVERIFIABLE') &&
    validationError.message !== validationError.reason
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
    const value = validationError[key]
    if (hasRenderableValue(value)) {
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
  return finding.package || validationError.package || validationError.name || LOCKFILE_LEVEL_GROUP
}

function checkLabelFor (finding, validationError) {
  const displayName = finding.displayName || finding.validatorName || validationError.validatorName || validationError.code || 'Check'
  const commandArgument = finding.commandArgument

  if (commandArgument && commandArgument !== displayName) {
    return `Check: ${displayName} (${commandArgument})`
  }

  return `Check: ${displayName}`
}

function packageHeading (packageLabel) {
  if (packageLabel === LOCKFILE_LEVEL_GROUP) {
    return LOCKFILE_LEVEL_GROUP
  }

  return `Package: ${packageLabel}`
}

function lockfileHeading (lockfilePath, isPrettyFormat) {
  const heading = 'Lockfile diagnostics'

  if (isPrettyFormat) {
    return `${heading}: ${lockfilePath}`
  }

  return `${heading}: ${lockfilePath}`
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
    return Object.keys(value).some(key => hasRenderableValue(value[key]))
  }

  return true
}

function indent (level) {
  return '  '.repeat(level)
}

module.exports = {
  renderDiagnostics
}
