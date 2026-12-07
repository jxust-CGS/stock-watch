import { seedRules, editRule, restoreRuleVersion, setRuleEnabled, createRule, ruleList, normalizeSelection, sameRule } from '../../lib/presets.js'

let pass = 0
let fail = 0
function ok(name, condition, extra) {
  if (condition) {
    pass += 1
    console.log('PASS', name)
  } else {
    fail += 1
    console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra))
  }
}

const seeded = seedRules(1_700_000_000_000)
ok('seed returns eight rules', seeded.length === 8, seeded.length)
ok('seed version is 1', seeded.every((rule) => rule.version === 1), seeded.map((rule) => rule.version))
ok('seed enabled by default', seeded.every((rule) => rule.enabled === true))
ok('seed history empty', seeded.every((rule) => Array.isArray(rule.history) && rule.history.length === 0))

const base = seeded[0]
const edited = editRule(base, { filter: { change: [3, 9] }, name: '强势突破' }, { now: 1_700_000_100_000, note: '收紧涨幅' })
ok('edit bumps version', edited.changed === true && edited.rule.version === 2, edited.rule.version)
ok('edit keeps history snapshot', edited.rule.history.length === 1 && edited.rule.history[0].version === 1, edited.rule.history)
ok('history stores old values', JSON.stringify(edited.rule.history[0].filter.change) === '[2,7]', edited.rule.history[0].filter.change)
ok('edit applies new values', JSON.stringify(edited.rule.filter.change) === '[3,9]', edited.rule.filter.change)

const again = editRule(edited.rule, { filter: { change: [3, 9] } })
ok('identical edit does not bump', again.changed === false && again.rule.version === 2, again.rule.version)

const weightEdit = editRule(edited.rule, { weight: { trend: 2, volume: 1, capital: 1 } })
ok('weights normalize to 1', Math.abs(weightEdit.rule.weight.trend - 0.5) < 1e-6 && Math.abs(weightEdit.rule.weight.volume - 0.25) < 1e-6, weightEdit.rule.weight)

const swapped = editRule(edited.rule, { filter: { change: [9, 3] } })
ok('range order is fixed', JSON.stringify(swapped.rule.filter.change) === '[3,9]', swapped.rule.filter.change)

const restored = restoreRuleVersion(edited.rule, 1, { now: 1_700_000_200_000 })
ok('restore creates new version', restored.changed === true && restored.rule.version === 3, restored.rule.version)
ok('restore brings back old values', JSON.stringify(restored.rule.filter.change) === '[2,7]', restored.rule.filter.change)
ok('restore keeps history', restored.rule.history.length === 2, restored.rule.history.length)

const off = setRuleEnabled(edited.rule, false)
ok('toggle keeps version', off.version === 2 && off.enabled === false, off.version)

const created = createRule({ name: '自定义', filter: { change: [1, 4] }, weight: { trend: 1, volume: 0, capital: 0 } }, { now: 1_700_000_300_000, order: 6 })
ok('create starts at v1', created.version === 1 && created.enabled === true, created.version)
ok('create normalizes filter', JSON.stringify(created.filter.change) === '[1,4]', created.filter.change)
ok('unknown filter keys ignored', !('bogus' in createRule({ filter: { bogus: 1 } }).filter))

const list = ruleList([off, created])
ok('ruleList exposes enabled flag', list.some((item) => item.enabled === false))
ok('ruleList exposes history summary', Array.isArray(list.find((item) => item.id === edited.rule.id).history))

const enabledOnly = normalizeSelection({ presetIds: ['breakout', 'dip'] }, [seeded[0], { ...seeded[1], enabled: false }])
ok('disabled rule dropped from selection', enabledOnly.presets.map((item) => item.id).join(',') === 'breakout', enabledOnly.presets.map((item) => item.id))
let threw = ''
try {
  normalizeSelection({ presetIds: ['dip'] }, [{ ...seeded[1], enabled: false }])
} catch (error) {
  threw = error.message
}
ok('all-disabled selection throws', threw.includes('已启用'), threw)

const fallback = normalizeSelection({}, [{ ...seeded[0], enabled: false }, seeded[2]])
ok('empty selection falls back to enabled', fallback.presets.map((item) => item.id).join(',') === seeded[2].id, fallback.presets.map((item) => item.id))

ok('sameRule ignores version', sameRule(base, { ...base, version: 9 }) === true)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
