const { ruleConflicts, presetById } = await import('../../lib/presets.js')

let passed = 0
let failed = 0
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) passed += 1
  else {
    failed += 1
    console.log('  FAIL', name, '→', JSON.stringify(actual), 'expected', JSON.stringify(expected))
  }
}
const codes = (list) => list.map((item) => `${item.level}:${item.code}`)

const oversold = presetById('oversold')
const breakout = presetById('breakout')
const rotation = presetById('rotation')
const sector = presetById('sector')
const lowvol = presetById('lowvol')

// 弱势行情 + 超跌反弹 = 硬冲突
check(
  'oversold blocked while market is weak',
  codes(ruleConflicts({ presets: [oversold], limit: 8, options: { excludeBearish: true }, market: { score: -45 } })),
  ['error:oversold-bearish'],
)
// 弱势行情但关掉「只留抗跌」→ 不冲突
check(
  'allowed when bearish filter is off',
  codes(ruleConflicts({ presets: [oversold], limit: 8, options: { excludeBearish: false }, market: { score: -45 } })),
  [],
)
// 强势行情 → 不冲突
check(
  'allowed while market is strong',
  codes(ruleConflicts({ presets: [oversold], limit: 8, options: { excludeBearish: true }, market: { score: 47 } })),
  [],
)
// 超跌反弹以外的小池规则不受影响
check(
  'breakout unaffected by bearish filter',
  codes(ruleConflicts({ presets: [breakout, lowvol], limit: 8, options: { excludeBearish: true }, market: { score: -45 } })),
  [],
)
// 规则数 > 数量 → 名额不足提示
check(
  'quota warning when rules outnumber slots',
  codes(ruleConflicts({ presets: [breakout, oversold, rotation], limit: 2, options: { conceptOnly: false }, market: { score: 10 } })),
  ['warn:quota-short'],
)
// 概念门槛叠加
check(
  'concept stack warning',
  codes(ruleConflicts({ presets: [rotation, sector], limit: 8, options: { conceptOnly: true }, market: { score: 10 } })),
  ['warn:concept-stack'],
)
// 关掉「只看热门概念」后不再提示
check(
  'no concept warning when conceptOnly off',
  codes(ruleConflicts({ presets: [rotation, sector], limit: 8, options: { conceptOnly: false }, market: { score: 10 } })),
  [],
)
// 冲突文案里带规则名与原因
const errorText = ruleConflicts({ presets: [oversold], limit: 8, options: { excludeBearish: true }, market: { score: -31 } })[0].text
check('conflict text names the rule', errorText.includes('超跌反弹'), true)
check('conflict text explains why', errorText.includes('-20%'.replace('-', '−')), true)

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
