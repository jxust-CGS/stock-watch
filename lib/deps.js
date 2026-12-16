/**
 * Dependency inference: each rule instance carries its own `data` list (bound
 * when the rule is created, defaulted from its kind) and each agent prompt
 * declares what it needs through `{{variables}}`. Selecting a rule set / agent
 * in a task aggregates those bindings into the collection stage.
 */
import { COLLECT_BLOCKS } from './collect.js'
import { defaultData } from './rulecatalog.js'

/** Blocks each prompt variable needs to be replaced with real data. */
export const DEPS_REV = 2

export const PROMPT_BLOCKS = {
  '{{stocks}}': ['quotes'],
  '{{indices}}': ['indices'],
  '{{breadth}}': ['breadth'],
  '{{sector}}': ['boards'],
  '{{sentiment}}': ['breadth', 'limits'],
  '{{market}}': ['market'],
  '{{news}}': ['news'],
  '{{fundflow}}': ['fundflow'],
  '{{chip}}': ['chip'],
  '{{boards}}': ['boards'],
  '{{date}}': [],
  '{{time}}': [],
  '{{triggers}}': [],
  '{{signals}}': ['signals'],
  '{{memory}}': [],
}

const BLOCK_ORDER = COLLECT_BLOCKS.map((block) => block.id)
const BLOCK_LABEL = Object.fromEntries(COLLECT_BLOCKS.map((block) => [block.id, block.name]))

function ordered(ids) {
  const set = new Set(ids)
  return BLOCK_ORDER.filter((id) => set.has(id))
}

/** Data blocks a single rule instance declares. */
export function ruleData(rule) {
  if (Array.isArray(rule?.data)) return rule.data
  return defaultData(rule?.kind)
}

/** Union of blocks required by the enabled rules of a rule set. */
export function blocksForRuleSet(ruleSet) {
  const required = new Map()
  for (const rule of ruleSet?.rules || []) {
    if (rule.enabled === false) continue
    for (const block of ruleData(rule)) {
      if (!required.has(block)) required.set(block, [])
      required.get(block).push(rule.name || rule.kind)
    }
  }
  return required
}

/** Union of blocks required by the variables used in a prompt/system text. */
export function blocksForPrompt(text) {
  const required = new Map()
  const source = String(text || '')
  for (const [variable, blocks] of Object.entries(PROMPT_BLOCKS)) {
    if (!source.includes(variable)) continue
    for (const block of blocks) {
      if (!required.has(block)) required.set(block, [])
      required.get(block).push(variable)
    }
  }
  return required
}

export function blocksForAgent(agent) {
  return blocksForPrompt(`${agent?.system || ''}\n${agent?.prompt || ''}`)
}

/**
 * Resolve the effective block list for one run.
 *
 * @returns {{ blocks: string[], added: string[], auto: string[], notes: string[] }}
 *   blocks  ordered union (manual + auto)
 *   added   auto blocks that were missing from the manual selection
 *   auto    every block auto-enabled by rules or prompt
 *   notes   human readable reasons (`板块共振 → 相关板块`)
 */
export function resolveDependencies({ pipeline, ruleSet, agent, mode = 'rule' }) {
  const manual = Array.isArray(pipeline?.collect?.blocks) ? pipeline.collect.blocks : []
  const auto = new Map()
  const notes = []
  const useRules = mode === 'rule' || mode === 'both'
  const useAgent = mode === 'agent' || mode === 'both'

  if (useRules && ruleSet) {
    for (const [block, rules] of blocksForRuleSet(ruleSet)) {
      auto.set(block, [...(auto.get(block) || []), ...rules])
    }
  }
  if (useAgent && agent) {
    for (const [block, variables] of blocksForAgent(agent)) {
      auto.set(block, [...(auto.get(block) || []), ...variables])
    }
  }

  // Quotes are the backbone of every analysis: rows carry price/pct/gap.
  if (useRules || useAgent) {
    if (!auto.has('quotes')) auto.set('quotes', ['自选行情'])
    for (const block of ['quotes', 'indices', 'breadth', 'market']) {
      if (!auto.has(block)) auto.set(block, ['基础数据'])
    }
  }

  const union = ordered([...manual, ...auto.keys()])
  const added = ordered([...auto.keys()].filter((id) => !manual.includes(id)))
  for (const [block, reasons] of auto) {
    if (added.includes(block)) notes.push(`${[...new Set(reasons)].join('、')} → ${BLOCK_LABEL[block] || block}`)
  }
  return { blocks: union, added, auto: ordered(auto.keys()), notes }
}
