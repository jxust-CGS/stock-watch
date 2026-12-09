import test from 'node:test'
import assert from 'node:assert/strict'
import { COLLECT_BLOCKS } from '../lib/collect.js'
import { eventLines } from '../lib/flow.js'
import { fundNav, resetFundCache } from '../lib/fund.js'

test('collect blocks include the new data sources', () => {
  const ids = COLLECT_BLOCKS.map((block) => block.id)
  for (const id of ['northbound', 'dragon', 'macro', 'fund']) assert.ok(ids.includes(id), id)
})

test('eventLines renders northbound, dragon tiger, macro and fund nav', () => {
  const ctx = {
    northbound: { rows: [{ date: '2026-12-08', net: 0, buy: 0, sell: 0 }] },
    dragon: { rows: [{ name: '新疆火炬', net: 39_325_635, changePct: 9.99 }] },
    macro: { items: [{ name: 'LPR', date: '2026-10-20', value: 'LPR1Y 3 / LPR5Y 3.5' }] },
    funds: { '588200': { code: '588200', date: '2026-12-08', nav: 1.026, changePct: 1.2 } },
    stocks: [{ code: '588200', name: '科创芯片ETF' }],
  }
  const lines = eventLines(ctx)
  const text = lines.join('\n')
  assert.match(text, /已停止披露/)
  assert.match(text, /龙虎榜：新疆火炬/)
  assert.match(text, /宏观：LPR/)
  assert.match(text, /基金净值：科创芯片ETF 1.026/)
})

test('fundNav parses the eastmoney payload', async () => {
  resetFundCache()
  const original = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ Data: { LSJZList: [{ FSRQ: '2026-12-08', DWJZ: '1.0260', LJJZ: '1.0260', JZZZL: '1.20' }, { FSRQ: '2026-12-05', DWJZ: '1.0130' }] } }),
  })
  try {
    const value = await fundNav('588200')
    assert.equal(value.code, '588200')
    assert.equal(value.nav, 1.026)
    assert.equal(value.changePct, 1.2)
    assert.equal(value.date, '2026-12-08')
  } finally {
    globalThis.fetch = original
  }
})

test('fundNav reports http failures without throwing', async () => {
  resetFundCache()
  const original = globalThis.fetch
  globalThis.fetch = async () => ({ ok: false, status: 503 })
  try {
    const value = await fundNav('000001')
    assert.match(value.error, /HTTP 503/)
  } finally {
    globalThis.fetch = original
  }
})
