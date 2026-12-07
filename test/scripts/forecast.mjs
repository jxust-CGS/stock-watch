import { computeForecast } from '../../lib/forecast.js'

let passed = 0
let failed = 0
function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log('ok ' + name)
  } catch (error) {
    failed += 1
    console.log('FAIL ' + name + ' :: ' + error.message)
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
function near(a, b, tol, msg) {
  if (Math.abs(a - b) > tol) throw new Error(`${msg}: ${a} vs ${b}`)
}

const bars = []
let price = 10
for (let index = 0; index < 80; index += 1) {
  price *= index < 40 ? 1.004 : 1.006
  bars.push({
    date: `2026-0${1 + (index % 9)}-${String(1 + (index % 27)).padStart(2, '0')}`,
    open: price * 0.995,
    high: price * 1.012,
    low: price * 0.988,
    close: price,
    volume: 1e6 * (1 + (index % 5) * 0.1),
  })
}

const quote = { price: bars.at(-1).close, prevClose: bars.at(-2).close, open: bars.at(-1).open, high: bars.at(-1).high, low: bars.at(-1).low, state: 'live' }
const trend = {
  ma5: bars.at(-1).close * 0.99,
  ma10: bars.at(-1).close * 0.975,
  ma20: bars.at(-1).close * 0.95,
  ma60: bars.at(-1).close * 0.9,
  ma20Slope: 1.2,
  rsi14: 62,
  volRatio: 1.6,
  fiveDayPct: 3.1,
  twentyDayPct: 12.4,
  low20: bars.at(-20).low,
  high20: Math.max(...bars.slice(-20).map((bar) => bar.high)),
  bars: bars.length,
  ...{},
}

const forecast = computeForecast({ bars, quote, trend, boards: [{ name: '半导体', changePct: 3.2 }], news: { score: 1, items: [{ title: '测试利好' }] }, market: { regime: 'bull' }, advice: { score: 46 } })

check('returns a forecast for valid input', () => assert(forecast && forecast.price > 0, 'no forecast'))
check('score is copied from advice and clamped', () => assert(forecast.score === 46, 'score ' + forecast.score))
check('bias follows score', () => assert(forecast.bias === 'long', 'bias ' + forecast.bias))
check('intraday plan brackets the price', () => {
  const plan = forecast.intraday
  assert(plan.longTrigger > plan.pivot, 'long trigger above pivot')
  assert(plan.shortTarget < plan.pivot, 'short target below pivot')
  assert(plan.stop < plan.pivot, 'stop below pivot')
  assert(plan.longTarget > plan.longTrigger, 'target above trigger')
})
check('levels are sorted by distance and typed', () => {
  assert(forecast.levels.length > 0, 'no levels')
  for (const level of forecast.levels) {
    assert(level.kind === 'support' || level.kind === 'resistance', 'kind ' + level.kind)
    assert(['strong', 'medium', 'weak'].includes(level.strength), 'strength ' + level.strength)
    assert(Number.isFinite(level.distancePct), 'distance')
  }
  const distances = forecast.levels.map((level) => Math.abs(level.distancePct))
  for (let index = 1; index < distances.length; index += 1) assert(distances[index - 1] <= distances[index], 'sorted')
})
check('uptrend gives positive 5d and 30d expectations', () => {
  const [five, thirty] = forecast.horizons
  assert(five.days === 5 && thirty.days === 30, 'days')
  assert(five.pct > 0 && thirty.pct > 0, 'pct ' + five.pct + '/' + thirty.pct)
  assert(five.low < five.target && five.target < five.high, 'range order')
  assert(['high', 'medium', 'low'].includes(five.confidence), 'confidence')
  near(five.target, forecast.price * (1 + five.pct / 100), 0.01, 'target math')
})
check('reasons cover both sides with details', () => {
  assert(forecast.reasons.bull.length > 0, 'no bull reasons')
  assert(forecast.reasons.bull.every((item) => item.title && item.detail), 'missing detail')
  assert(forecast.reasons.bear.length > 0, 'no bear reasons')
})
check('downtrend flips bias and forecast', () => {
  const down = computeForecast({ bars, quote, trend: { ...trend, ma5: quote.price * 1.02, ma10: quote.price * 1.05, ma20: quote.price * 1.1, ma20Slope: -1.4, rsi14: 32, fiveDayPct: -4, twentyDayPct: -9 }, advice: { score: -58 } })
  assert(down.bias === 'short', 'bias ' + down.bias)
  assert(down.horizons[0].pct < 0 && down.horizons[1].pct < 0, 'pct should be negative')
})
check('preopen note mentions prevClose', () => {
  const pre = computeForecast({ bars, quote: { ...quote, state: 'preopen' }, trend, advice: { score: 0 } })
  assert(pre.intraday.note.includes('未开盘'), 'note ' + pre.intraday.note)
  assert(pre.bias === 'neutral', 'bias ' + pre.bias)
})
check('no price returns null', () => assert(computeForecast({ bars: [], quote: null }) === null, 'expected null'))
check('short history still yields a forecast', () => {
  const short = computeForecast({ bars: bars.slice(-25), quote, trend, advice: { score: 10 } })
  assert(short && short.horizons.length === 2, 'short history')
  assert(short.horizons[1].confidence === 'low', 'long horizon should be low confidence')
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
