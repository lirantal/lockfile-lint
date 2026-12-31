'use strict'

// URL policies can inspect only the sources recorded in the lockfile.
// Keep existing result shapes for formats with no implicit registries.
module.exports = function hasExplicitSource (metadata, result) {
  if ('resolved' in metadata) return true
  if (metadata.implicitRegistry === true) {
    result.skippedImplicitRegistries = (result.skippedImplicitRegistries || 0) + 1
  }
  return false
}
