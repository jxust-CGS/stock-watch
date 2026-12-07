import assert from 'node:assert/strict'
import { normalizeOutputTemplate, templateFitsTask, builtinOutputTemplates, normalizeTaskTypes } from '../../lib/render.js'

let pass = 0
const ok = (name, fn) => {
  fn()
  pass += 1
  console.log('PASS', name)
}

ok('normalizeTaskTypes dedupes and trims', () => {
  assert.deepEqual(normalizeTaskTypes([' flow ', 'flow', '', null, 'llm-watch']), ['flow', 'llm-watch'])
  assert.deepEqual(normalizeTaskTypes('nope'), [])
  assert.deepEqual(normalizeTaskTypes(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u']).length, 20)
})

ok('normalize keeps taskTypes', () => {
  const t = normalizeOutputTemplate({ id: 'x', name: 'X', taskTypes: ['flow', 'flow', 'llm-watch'] })
  assert.deepEqual(t.taskTypes, ['flow', 'llm-watch'])
})

ok('empty taskTypes means all tasks', () => {
  const t = normalizeOutputTemplate({ id: 'x', name: 'X' })
  assert.deepEqual(t.taskTypes, [])
  assert.equal(templateFitsTask(t, 'anything'), true)
})

ok('explicit list restricts', () => {
  const t = normalizeOutputTemplate({ id: 'x', name: 'X', taskTypes: ['pick-screen'] })
  assert.equal(templateFitsTask(t, 'pick-screen'), true)
  assert.equal(templateFitsTask(t, 'flow'), false)
})

ok('builtin defaults', () => {
  const map = new Map(builtinOutputTemplates().map((item) => [item.id, item]))
  assert.deepEqual(map.get('ot-markdown').taskTypes, [])
  assert.deepEqual(map.get('ot-html').taskTypes, [])
  assert.deepEqual(map.get('ot-push').taskTypes, [])
  assert.deepEqual(map.get('ot-review').taskTypes, ['flow', 'llm-watch'])
  assert.deepEqual(map.get('ot-pick').taskTypes, ['pick-screen'])
})

ok('legacy stored builtin without taskTypes falls back', () => {
  const legacy = normalizeOutputTemplate({ id: 'ot-pick', name: '选股报告', scope: 'pick', updatedAt: 1 })
  assert.deepEqual(legacy.taskTypes, ['pick-screen'])
  const legacy2 = normalizeOutputTemplate({ id: 'ot-review', name: '盘后复盘', updatedAt: 1 })
  assert.deepEqual(legacy2.taskTypes, ['flow', 'llm-watch'])
})

ok('builtin keeps code-side classification even when the copy says []', () => {
  // state.json 里可能残留旧副本（把 taskTypes 存成 []），不能让它把内置模板降级成通用
  const t = normalizeOutputTemplate({ id: 'ot-pick', name: '选股报告', builtin: true, taskTypes: [], scope: 'all' })
  assert.deepEqual(t.taskTypes, ['pick-screen'])
  assert.equal(t.scope, 'pick')
  assert.equal(templateFitsTask(t, 'flow'), false)
})

ok('custom template can still be universal', () => {
  const t = normalizeOutputTemplate({ id: 'ot-custom1', name: '自定义', taskTypes: [] })
  assert.deepEqual(t.taskTypes, [])
  assert.equal(templateFitsTask(t, 'flow'), true)
})

ok('pick dropdown filter matches server rule', () => {
  const all = builtinOutputTemplates()
  const allowed = all.filter((item) => item.enabled !== false && templateFitsTask(item, 'pick-screen')).map((item) => item.id)
  assert.deepEqual(allowed, ['ot-markdown', 'ot-html', 'ot-push', 'ot-pick'])
})

console.log(`\n${pass} assertions passed`)
