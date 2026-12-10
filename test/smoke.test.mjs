import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply, inject, normalizeQuote } from '../index.js'
import { isUsMarketOpen, isUsTradingDay } from '../lib/calendar.js'
import { parseCron, cronMatches, minuteKey } from '../lib/cron.js'
import { resolveDependencies } from '../lib/deps.js'
import { inferKind, KINDS } from '../lib/discovery.js'
import { extractCodes } from '../lib/importer.js'
import { computeTrend, scoreBand } from '../lib/market.js'
import { builtinOutputTemplates, previewTemplate } from '../lib/render.js'
import { inferSecid, parseDecisions } from '../lib/report.js'
import { reviewRecords } from '../lib/review.js'
import { builtinRuleSets, evaluateRuleSet, normalizeRuleSet } from '../lib/rules.js'
import { buildSchedule, describeSchedule, normalizeSchedule } from '../lib/schedule.js'
import { isUsSecid, tencentSymbol, tencentUsKlineSymbol } from '../lib/sources.js'
import { defaultState } from '../lib/store.js'

test('cron parser matches expected minutes and builds minuteKey', () => {
  const parsed = parseCron('*/10 9-11,13-14 * * 1-5')
  assert.ok(parsed)
  // 2026-06-01 is a Monday
  const matched = new Date(2026, 5, 1, 9, 30, 0)
  const missedMin = new Date(2026, 5, 1, 9, 31, 0)
  const weekend = new Date(2026, 5, 6, 9, 30, 0) // Saturday
  assert.equal(cronMatches(parsed, matched), true)
  assert.equal(cronMatches(parsed, missedMin), false)
  assert.equal(cronMatches(parsed, weekend), false)
  assert.equal(minuteKey(matched), '202606010930')
  assert.equal(parseCron('invalid cron'), null)
})

test('schedule normalization and description support cron, interval, and times', () => {
  const timesSchedule = normalizeSchedule({ mode: 'times', times: ['09:40', '14:30'], days: 'trading' })
  assert.equal(timesSchedule.mode, 'times')
  assert.deepEqual(timesSchedule.times, ['09:40', '14:30'])
  assert.ok(describeSchedule(timesSchedule).length > 0)

  const intervalSchedule = buildSchedule({ mode: 'interval', start: '09:30', end: '15:00', every: 15, days: 'weekday' })
  assert.equal(intervalSchedule.mode, 'interval')
  assert.ok(describeSchedule(intervalSchedule).length > 0)
})

test('dependency resolution auto-adds required data blocks for rules and prompts', () => {
  const ruleSets = builtinRuleSets()
  assert.ok(ruleSets.length >= 1)
  const ruleSet = normalizeRuleSet(ruleSets[0])
  const deps = resolveDependencies({
    pipeline: { collect: { blocks: ['quotes'] } },
    ruleSet,
    agent: { prompt: '结合 {{news}} 和 {{sentiment}} 分析 {{stocks}}' },
    mode: 'both',
  })
  assert.ok(deps.blocks.includes('quotes'))
  assert.ok(deps.blocks.includes('news'))
  assert.ok(deps.blocks.includes('breadth'))
  assert.ok(deps.blocks.includes('limits'))
  assert.ok(deps.added.includes('news'))
})

test('rule evaluation and output template preview work offline', () => {
  const ruleSet = builtinRuleSets()[0]
  const evaluated = evaluateRuleSet(ruleSet, {
    stocks: [],
    indices: [],
    boards: [],
    hh: '09:40',
  })
  assert.ok(evaluated && typeof evaluated === 'object')

  const templates = builtinOutputTemplates()
  assert.ok(templates.length >= 1)
  const preview = previewTemplate(templates[0])
  assert.ok(preview && typeof preview.output === 'string' && preview.output.length > 0)
  assert.ok(typeof preview.pushText === 'string' && preview.pushText.length > 0)
  assert.ok(typeof preview.html === 'string' && preview.html.includes('<!doctype html>'))
})

test('score bands map to the seven-level Chinese conclusion ladder', () => {
  assert.equal(scoreBand(95).id, 'strong-bull')
  assert.equal(scoreBand(95).action, 'add')
  assert.equal(scoreBand(40).id, 'bull')
  assert.equal(scoreBand(17).id, 'lean-bull')
  assert.equal(scoreBand(17).zh, '观望偏多')
  assert.equal(scoreBand(6).id, 'lean-bull')
  assert.equal(scoreBand(5).id, 'flat')
  assert.equal(scoreBand(0).action, 'flat')
  assert.equal(scoreBand(-5).id, 'flat')
  assert.equal(scoreBand(-12).id, 'lean-bear')
  assert.equal(scoreBand(-40).id, 'bear')
  assert.equal(scoreBand(-60).id, 'strong-bear')
  assert.equal(scoreBand(-95).zh, '强烈看空')
  assert.equal(scoreBand(120).id, 'strong-bull')
})

test('computeTrend calculates indicators from deterministic bars', () => {
  const bars = Array.from({ length: 30 }, (_, idx) => {
    const close = 10 + idx * 0.2
    return {
      date: `2026-01-${String(idx + 1).padStart(2, '0')}`,
      open: close - 0.1,
      high: close + 0.3,
      low: close - 0.3,
      close,
      volume: 1000 + idx * 10,
      changePct: 1.5,
    }
  })
  const trend = computeTrend(bars)
  assert.ok(trend)
  assert.equal(trend.bars, 30)
  assert.ok(trend.ma5 > trend.ma20)
  assert.ok(trend.rsi14 > 50)
  assert.equal(computeTrend(bars.slice(0, 5)), null)
})

test('normalizeQuote handles live, preopen, and suspended states', () => {
  const live = normalizeQuote({ price: 12.34, prevClose: 12.0, changePct: 2.83 }, 'astock')
  assert.equal(live.state, 'live')
  assert.equal(live.price, 12.34)

  const tradingTime = new Date(2026, 5, 1, 10, 0, 0) // Monday 10:00
  const suspended = normalizeQuote({ price: null, prevClose: 12.0 }, 'astock', tradingTime)
  assert.equal(suspended.state, 'suspended')
  assert.equal(suspended.price, 12.0)

  const preOpenTime = new Date(2026, 5, 1, 8, 30, 0) // Monday 08:30
  const preopen = normalizeQuote({ price: null, prevClose: 12.0 }, 'astock', preOpenTime)
  assert.equal(preopen.state, 'preopen')
  assert.equal(preopen.price, 12.0)
})

test('defaultState initializes expected collections', () => {
  const state = defaultState()
  assert.equal(state.version, 2)
  assert.ok(Array.isArray(state.stocks))
  assert.ok(Array.isArray(state.ruleSets) && state.ruleSets.length > 0)
  assert.ok(Array.isArray(state.agents) && state.agents.length > 0)
  assert.ok(Array.isArray(state.outputTemplates) && state.outputTemplates.length > 0)
})

test('US stock kind, symbol mapping, calendar, OCR extraction and review benchmark work offline', () => {
  assert.equal(KINDS.us.t0, true)
  assert.equal(inferKind({ secid: '105.AAPL' }), 'us')
  assert.equal(inferKind({ secid: '106.BRK_B' }), 'us')
  assert.equal(inferKind({ secid: '107.SPY' }), 'us')

  assert.equal(isUsSecid('105.AAPL'), true)
  assert.equal(isUsSecid('100.IXIC'), true)
  assert.equal(isUsSecid('116.00700'), false)
  assert.equal(tencentSymbol('105.AAPL'), 'usAAPL')
  assert.equal(tencentSymbol('106.BRK_B'), 'usBRK.B')
  assert.equal(tencentSymbol('100.IXIC'), 'us.IXIC')
  assert.equal(tencentSymbol('100.SPX'), 'us.INX')
  assert.equal(tencentUsKlineSymbol('105.AAPL'), 'usAAPL.OQ')
  assert.equal(tencentUsKlineSymbol('106.BRK_B'), 'usBRK.B.N')
  assert.equal(tencentUsKlineSymbol('107.SPY'), 'usSPY.AM')

  // 2026-07-06 14:30 UTC = 10:30 EDT (Monday, US market open)
  assert.equal(isUsTradingDay(new Date('2026-07-06T14:30:00Z')), true)
  assert.equal(isUsMarketOpen(new Date('2026-07-06T14:30:00Z')), true)
  // 2026-07-03 14:30 UTC = US Independence Day observed holiday
  assert.equal(isUsTradingDay(new Date('2026-07-03T14:30:00Z')), false)
  assert.equal(isUsMarketOpen(new Date('2026-07-03T14:30:00Z')), false)
  // 2026-07-06 11:00 UTC = 07:00 EDT (pre-open)
  assert.equal(isUsMarketOpen(new Date('2026-07-06T11:00:00Z')), false)

  const codes = extractCodes('自选 600519 00700 AAPL NVDA BRK.B USD ETF PE')
  assert.ok(codes.includes('600519'))
  assert.ok(codes.includes('00700'))
  assert.ok(codes.includes('AAPL'))
  assert.ok(codes.includes('NVDA'))
  assert.ok(codes.includes('BRK.B'))
  assert.ok(!codes.includes('USD'))
  assert.ok(!codes.includes('ETF'))

  assert.equal(inferSecid('AAPL', 'us'), '105.AAPL')
  const parsed = parseDecisions('🟢 苹果 AAPL 230.50 +1.80% · 加仓')
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].code, 'AAPL')
  assert.equal(parsed[0].action, 'add')

  // US review uses bench.us
  const reviewed = reviewRecords({
    records: [
      { at: Date.parse('2026-06-01T15:00:00Z'), date: '2026-06-01', code: 'AAPL', secid: '105.AAPL', name: '苹果', kind: 'us', action: 'add', price: 100, bench: 20000 },
    ],
    barsByCode: new Map([
      ['105.AAPL', [{ date: '2026-06-01', close: 100 }, { date: '2026-06-02', close: 105 }]],
    ]),
    bench: {
      astock: [],
      hk: [],
      us: [{ date: '2026-06-01', close: 20000 }, { date: '2026-06-02', close: 20200 }],
    },
    windows: [1],
  })
  assert.equal(reviewed.windows[1].judged, 1)
  assert.equal(reviewed.windows[1].hit, 1)
  assert.equal(reviewed.records[0].outcomes[1].excess, 4)
})

test('Host plugin apply() mounts routes, service, agent tool, and cleans up cleanly', async () => {
  assert.ok(inject.includes('webServer'))

  const tempHome = mkdtempSync(path.join(os.tmpdir(), 'dsh-stock-watch-test-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempHome

  const disposers = []
  const routes = []
  const provided = {}
  const tools = []

  const mockCtx = {
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
    provide(name, value) {
      provided[name] = value
      return () => {
        delete provided[name]
      }
    },
    get(name) {
      if (name === 'tools') {
        return {
          register(def) {
            tools.push(def)
            return () => {}
          },
        }
      }
      return undefined
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    logger: {
      info() {},
      warn() {},
      error() {},
    },
  }

  let shutdown
  try {
    shutdown = apply(mockCtx)
    assert.equal(routes.length, 1, 'should register webServer route handler')
    assert.ok(provided.stockTasks, 'should provide stockTasks service')
    assert.equal(tools.length, 1, 'should register agent tool')

    // Smoke-test GET /stock-watch/api/health
    const headers = {}
    let body = ''
    const req = {
      method: 'GET',
      url: '/stock-watch/api/health',
      headers: { 'x-stock-watch': '1' },
      socket: { remoteAddress: '127.0.0.1' },
    }
    const res = {
      statusCode: 0,
      setHeader(name, value) {
        headers[name.toLowerCase()] = value
      },
      end(chunk) {
        body = String(chunk || '')
      },
    }
    await routes[0].handler(req, res)
    assert.equal(res.statusCode, 200)
    assert.match(headers['content-type'] || '', /application\/json/)
    const health = JSON.parse(body)
    assert.equal(health.ok, true)
    assert.equal(health.data?.plugin, 'stock-watch')
    assert.equal(typeof health.data?.stocks, 'number')
    assert.equal(health.data?.stateVersion, 2)
  } finally {
    for (const dispose of disposers.reverse()) {
      await dispose()
    }
    if (typeof shutdown === 'function') await shutdown()
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(tempHome, { recursive: true, force: true })
  }
})
