import test from 'node:test'
import assert from 'node:assert/strict'

import { buildLedger, ledgerCsv } from '../lib/ledger.js'
import { estimateCost } from '../lib/llm.js'

test('ledger rolls runs, trades and picks into weekly and monthly buckets', () => {
  const now = Date.now()
  const ledger = buildLedger({
    runs: [
      { at: now - 3600_000, status: 'ok', decisions: [{ code: '600519' }, { code: '000063' }] },
      { at: now - 7200_000, status: 'quiet', decisions: [] },
      { at: now - 300 * 86_400_000, status: 'ok', decisions: [] },
    ],
    trades: [
      { at: now - 1800_000, side: 'buy', price: 10, qty: 100, verdict: 'aligned' },
      { at: now - 1700_000, side: 'sell', price: 11, qty: 100, verdict: 'chased' },
    ],
    picks: [{ at: now - 3 * 86_400_000, count: 6, judged: 4, hits: 3 }],
    days: 30,
  })

  assert.equal(ledger.months.length, 1)
  const month = ledger.months[0]
  assert.equal(month.runs, 2)
  assert.equal(month.quiet, 1)
  assert.equal(month.decisions, 2)
  assert.equal(month.trades, 2)
  assert.equal(month.buys, 1)
  assert.equal(month.sells, 1)
  assert.equal(month.turnover, 2100)
  assert.equal(month.picks, 6)
  assert.equal(month.pickJudged, 4)
  assert.equal(month.pickHits, 3)
  assert.equal(month.pickHitRate, 75)
  assert.equal(ledger.summary.trades, 2)
})

test('ledger keeps buckets separate across months', () => {
  const now = Date.now()
  const old = now - 70 * 86_400_000
  const ledger = buildLedger({
    runs: [
      { at: now, status: 'ok', decisions: [{}] },
      { at: old, status: 'ok', decisions: [{}, {}] },
    ],
    days: 120,
  })
  assert.equal(ledger.months.length, 2)
  const total = ledger.months.reduce((sum, row) => sum + row.decisions, 0)
  assert.equal(total, 3)
})

test('ledger csv has a header and one row per bucket', () => {
  const ledger = buildLedger({ runs: [{ at: Date.now(), status: 'ok', decisions: [] }], days: 30 })
  const csv = ledgerCsv(ledger)
  const lines = csv.split('\n')
  assert.match(lines[0], /^kind,bucket,runs/)
  assert.equal(lines.length, 1 + ledger.months.length + ledger.weeks.length)
})

test('estimateCost prices known models and leaves unknown ones unpriced', () => {
  const priced = estimateCost('deepseek-flash', { inputTokens: 1_000_000, outputTokens: 500_000 })
  assert.equal(priced.priced, true)
  assert.equal(priced.cost, 1.5)
  const unknown = estimateCost('mystery-model', { inputTokens: 1000, outputTokens: 1000 })
  assert.equal(unknown.priced, false)
  assert.equal(unknown.cost, null)
  const overridden = estimateCost('deepseek-flash', { inputTokens: 1_000_000, outputTokens: 0 }, {
    'deepseek-flash': { in: 2, out: 8 },
  })
  assert.equal(overridden.cost, 2)
})
