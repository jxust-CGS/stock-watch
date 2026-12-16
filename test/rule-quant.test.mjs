import test from 'node:test'
import assert from 'node:assert/strict'
import { RULE_KINDS, defaultParams, defaultData, evaluateRule, normalizeRule } from '../lib/rulecatalog.js'
import { BUILTIN_RULE_SETS, builtinRuleSets } from '../lib/rules.js'
import { PROMPT_TEMPLATES } from '../lib/templates.js'
import { blocksForPrompt, blocksForRuleSet, resolveDependencies } from '../lib/deps.js'

test('new rule kinds are declared with their data blocks', () => {
  const kinds = new Map(RULE_KINDS.map((kind) => [kind.id, kind]))
  for (const [id, data] of [
    ['fund-inflow', ['fundflow', 'quotes']],
    ['chip-support', ['chip', 'quotes']],
    ['signal-cross', ['signals', 'quotes']],
  ]) {
    assert.ok(kinds.has(id), `${id} registered`)
    assert.deepEqual(defaultData(id), data)
  }
  assert.deepEqual(Object.keys(defaultParams('fund-inflow')), ['mainPct', 'days'])
})

test('fund-inflow flags net inflow and outflow', () => {
  const ctx = {
    rows: [
      { code: '600519', name: '贵州茅台', pct: 1.2 },
      { code: '000063', name: '中兴通讯', pct: -1.5 },
    ],
    fundflow: {
      '600519': { flow: [{ date: '2026-12-14', mainPct: 6 }, { date: '2026-12-15', mainPct: 7.5 }] },
      '000063': { flow: [{ date: '2026-12-15', mainPct: -8 }] },
    },
  }
  const rule = normalizeRule({ kind: 'fund-inflow', name: '主力资金' })
  const result = evaluateRule(rule, ctx)
  assert.equal(result.hints['600519'], 'add')
  assert.equal(result.hints['000063'], 'trim')
  assert.ok(result.signals.some((item) => item.code === '600519' && /净流入/.test(item.title)))
  assert.equal(result.triggers.length, 2)
})

test('chip-support reads profit ratio and average cost', () => {
  const ctx = {
    rows: [
      { code: '600519', name: '贵州茅台', pct: 2.1 },
      { code: '002460', name: '赣锋锂业', pct: -0.4 },
      { code: '588200', name: '科创芯片ETF', pct: 0.2 },
    ],
    chip: {
      '600519': { profitRatio: 0.92, avgCost: 1400 },
      '002460': { profitRatio: 0.08, avgCost: 30 },
    },
  }
  const rule = normalizeRule({ kind: 'chip-support', name: '筹码分布' })
  const result = evaluateRule(rule, ctx)
  assert.equal(result.hints['600519'], 'trim')
  assert.equal(result.hints['002460'], 'watch')
  const high = result.signals.find((item) => item.code === '600519')
  assert.match(high.detail, /获利盘 92%/)
  assert.match(high.detail, /1400/)
})

test('signal-cross filters direction, age and emits per-stock hints', () => {
  const now = new Date('2026-12-16T10:00:00+08:00')
  const ctx = {
    now,
    rows: [
      { code: '600519', name: '贵州茅台', pct: 1.4 },
      { code: '000063', name: '中兴通讯', pct: -1.2 },
      { code: '002425', name: '凯撒文化', pct: 0.1 },
    ],
    signals: {
      '600519': [{ type: 'ma_golden_cross', label: 'MA 金叉', date: '2026-12-15', close: 1410 }],
      '000063': [{ type: 'rsi_overbought', label: 'RSI 超买', date: '2026-12-15', close: 28 }],
      '002425': [{ type: 'kdj_golden_cross', label: 'KDJ 金叉', date: '2026-11-01', close: 4 }],
    },
  }
  const both = evaluateRule(normalizeRule({ kind: 'signal-cross', name: '技术信号', params: { direction: 'both', within: 3 } }), ctx)
  assert.equal(both.hints['600519'], 'add')
  assert.equal(both.hints['000063'], 'trim')
  assert.equal(both.hints['002425'], undefined)

  const upOnly = evaluateRule(normalizeRule({ kind: 'signal-cross', name: '技术信号', params: { direction: 'up', within: 3 } }), ctx)
  assert.equal(upOnly.hints['600519'], 'add')
  assert.equal(upOnly.hints['000063'], undefined)
})

test('prompt templates and the quant rule set pull the new blocks', () => {
  const trader = PROMPT_TEMPLATES.find((item) => item.id === 'prompt-trader')
  const promptBlocks = [...blocksForPrompt(trader.prompt).keys()]
  for (const block of ['fundflow', 'chip', 'signals']) assert.ok(promptBlocks.includes(block), `${block} block`)

  const quant = BUILTIN_RULE_SETS.find((set) => set.id === 'rs-quant')
  assert.ok(quant, 'rs-quant builtin set')
  const set = builtinRuleSets().find((item) => item.id === 'rs-quant')
  const ruleBlocks = [...blocksForRuleSet(set).keys()]
  for (const block of ['fundflow', 'chip', 'signals']) assert.ok(ruleBlocks.includes(block), `${block} rule block`)

  const resolved = resolveDependencies({
    pipeline: { collect: { blocks: [] } },
    ruleSet: null,
    agent: { system: '', prompt: '信息：{{signals}}' },
    mode: 'agent',
  })
  assert.ok(resolved.blocks.includes('signals'))
})
