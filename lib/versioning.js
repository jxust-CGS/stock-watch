/**
 * Content-addressed versions for prompts and rule sets.
 *
 * Two runs are only comparable when they used the same instructions, so every
 * run records a short hash of what it actually sent: the agent prompt plus its
 * system preamble and model, or the ordered rule set definition. Hashes are
 * stable across tasks, so the same prompt reused by two agents aggregates into
 * one version in the quality report.
 */

import { createHash } from 'node:crypto'

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function digest(text) {
  return createHash('sha1').update(String(text || ''), 'utf8').digest('hex').slice(0, 8)
}

export function promptVersion({ provider, model, system, prompt } = {}) {
  const body = [provider || '', model || '', system || '', prompt || ''].join('\u0000')
  return digest(body)
}

export function ruleSetVersion(ruleSet) {
  if (!ruleSet) return ''
  const rules = Array.isArray(ruleSet.rules) ? ruleSet.rules : []
  const shape = rules.map((rule) => ({
    kind: rule.kind,
    enabled: rule.enabled !== false,
    params: rule.params || {},
    data: rule.data || [],
  }))
  return digest(stable({ name: ruleSet.name || '', rules: shape }))
}

/** Short human label, e.g. "v3f2a91c7". */
export function versionLabel(version) {
  return version ? `v${version}` : ''
}
