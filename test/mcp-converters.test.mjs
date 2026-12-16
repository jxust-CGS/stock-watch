import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aShareCodeOf,
  chipFromMcp,
  codeOf,
  dragonTigerFromMcp,
  fundFlowFromMcp,
  signalsFromMcp,
  ztPoolFromMcp,
} from '../lib/mcp.js'
import { createSources } from '../lib/sources.js'

test('fundFlowFromMcp sorts by date and keeps the latest rows', () => {
  const rows = fundFlowFromMcp(
    {
      sample: [
        { date: '2026-12-15', mainNetInflow: 1200, smallNetInflow: -300, mainNetInflowPercent: 3.2 },
        { date: '2026-12-12', mainNetInflow: -500, mainNetInflowPercent: -1.1 },
        { date: '2026-12-15', mainNetInflow: null },
      ],
    },
    1,
  )
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], {
    date: '2026-12-15',
    main: 1200,
    small: -300,
    medium: null,
    large: null,
    superLarge: null,
    mainPct: 3.2,
  })
  assert.deepEqual(fundFlowFromMcp({ sample: [] }), [])
})

test('ztPoolFromMcp counts limit-up rows, 20cm and consecutive boards', () => {
  const pool = ztPoolFromMcp(
    {
      date: '2026-12-15',
      sample: [
        { changePercent: 20, continuousBoardCount: 3 },
        { changePercent: 10, continuousBoardCount: 1 },
        { changePercent: 10, continuousBoardCount: 2 },
      ],
    },
    '2026-12-14',
  )
  assert.deepEqual(pool, { up: 3, twenty: 1, multi: 2, streak: 3, date: '2026-12-15', source: 'stock-sdk' })
  assert.equal(ztPoolFromMcp({ sample: [] }, '2026-12-14'), null)
  assert.equal(ztPoolFromMcp({ sample: [{ changePercent: 10 }] }, '2026-12-14').date, '2026-12-14')
})

test('dragonTigerFromMcp maps net buy amounts and sorts by absolute size', () => {
  const value = dragonTigerFromMcp({
    rows: [
      { code: '600000', name: 'A', date: '2026-12-15', netBuyAmount: 100, changePercent: 1 },
      { code: '000063', name: 'B', date: '2026-12-15', netBuyAmount: -900, changePercent: -2, reason: '收盘价跌幅偏离' },
    ],
  })
  assert.equal(value.source, 'stock-sdk')
  assert.equal(value.rows.length, 2)
  assert.equal(value.rows[0].code, '000063')
  assert.equal(value.rows[0].net, -900)
  assert.equal(value.rows[0].changePct, -2)
  assert.equal(dragonTigerFromMcp({ rows: [] }), null)
})

test('chipFromMcp keeps the latest trading day row', () => {
  const chip = chipFromMcp({
    sample: [
      { date: '2026-12-15', profitRatio: 0.63, avgCost: 12.5, cost90Low: 10, cost90High: 15 },
      { date: '2026-12-12', profitRatio: 0.1, avgCost: 13 },
    ],
  })
  assert.equal(chip.date, '2026-12-15')
  assert.equal(chip.profitRatio, 0.63)
  assert.equal(chip.avgCost, 12.5)
  assert.equal(chip.cost90High, 15)
  assert.equal(chipFromMcp({ sample: [] }), null)
})

test('signalsFromMcp labels signal types and sorts newest first', () => {
  const list = signalsFromMcp({
    signals: [
      { type: 'macd_golden_cross', at: Date.UTC(2026, 11, 10), index: 1 },
      { type: 'ma_death_cross', at: '2026-12-15', index: 2, close: 12.3 },
    ],
  })
  assert.equal(list[0].type, 'ma_death_cross')
  assert.equal(list[0].label, 'MA 死叉')
  assert.equal(list[0].date, '2026-12-15')
  assert.equal(list[0].close, 12.3)
  assert.equal(list[1].label, 'MACD 金叉')
  assert.equal(list[1].date, '2026-12-10')
  assert.deepEqual(signalsFromMcp({ signals: [] }), [])
})

test('secid helpers strip market prefixes', () => {
  assert.equal(aShareCodeOf('0.000063'), '000063')
  assert.equal(aShareCodeOf('1.600519'), '600519')
  assert.equal(aShareCodeOf('000063'), '000063')
  assert.equal(aShareCodeOf('116.09988'), null)
  assert.equal(codeOf('116.09988'), '09988')
  assert.equal(codeOf('600519'), '600519')
})

test('sources fall back to stock-sdk MCP for fund flow, limit pool, chip, dragon tiger and signals', async () => {
  const state = {
    sourceHealth: {},
    settings: { sources: { primary: 'eastmoney', enabled: { eastmoney: false, tencent: false }, fallback: [] } },
  }
  const calls = []
  const bridge = {
    has(server, name) {
      return server === 'stock-sdk' && [
        'get_individual_fund_flow',
        'get_chip_distribution',
        'get_zt_pool',
        'get_dragon_tiger_detail',
        'get_kline_signals',
      ].includes(name)
    },
    async call(server, name, args) {
      calls.push({ name, args })
      if (name === 'get_individual_fund_flow') {
        return { sample: [{ date: '2026-12-15', mainNetInflow: 100, mainNetInflowPercent: 1.5 }] }
      }
      if (name === 'get_chip_distribution') {
        return { sample: [{ date: '2026-12-15', profitRatio: 0.5, avgCost: 12 }] }
      }
      if (name === 'get_zt_pool') {
        return { date: '2026-12-15', sample: [{ changePercent: 10, continuousBoardCount: 1 }] }
      }
      if (name === 'get_dragon_tiger_detail') {
        return { rows: [{ code: '600000', name: 'A', date: '2026-12-15', netBuyAmount: 10 }] }
      }
      if (name === 'get_kline_signals') {
        return { signals: [{ type: 'ma_golden_cross', at: '2026-12-15', close: 10 }] }
      }
      return null
    },
  }
  const sources = createSources(() => state, () => {}, { mcp: bridge })

  const flow = await sources.fundFlow('0.000063', 3)
  assert.equal(flow.source, 'stock-sdk')
  assert.equal(flow.flow[0].main, 100)

  const pool = await sources.limitPool()
  assert.equal(pool.source, 'stock-sdk')
  assert.equal(pool.up, 1)

  const chip = await sources.chip('000063')
  assert.equal(chip.source, 'stock-sdk')
  assert.equal(chip.chip.avgCost, 12)

  const dragon = await sources.dragonTiger()
  assert.equal(dragon.rows[0].code, '600000')

  const signals = await sources.klineSignals('000063')
  assert.equal(signals.signals[0].label, 'MA 金叉')
  assert.equal(calls.find((item) => item.name === 'get_individual_fund_flow').args.symbol, '000063')
  assert.equal(calls.find((item) => item.name === 'get_chip_distribution').args.days, 5)
})

test('sources report no flow data when the MCP connector is unavailable', async () => {
  const state = {
    sourceHealth: {},
    settings: { sources: { primary: 'eastmoney', enabled: { eastmoney: false, tencent: false }, fallback: [] } },
  }
  const sources = createSources(() => state, () => {}, {})
  const flow = await sources.fundFlow('0.000063', 3)
  assert.deepEqual(flow, { flow: [], source: null })
  const chip = await sources.chip('000063')
  assert.deepEqual(chip, { chip: null, source: null })
  assert.equal(await sources.limitPool(), null)
  assert.equal(await sources.dragonTiger(), null)
  assert.deepEqual(await sources.klineSignals('000063'), { signals: [], source: null })
})
