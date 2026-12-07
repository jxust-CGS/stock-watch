import assert from 'node:assert/strict'
import { resolveDependencies, blocksForRuleSet, blocksForAgent, ruleData } from '../../lib/deps.js'
import { normalizeRule, defaultData, RULE_KINDS } from '../../lib/rulecatalog.js'
import { ruleCatalog } from '../../lib/rules.js'

let passed = 0
function check(name, fn) {
  fn()
  passed += 1
  console.log(`ok ${name}`)
}

const rules = (kinds) => ({
  id: 'rs-test',
  rules: kinds.map((kind, index) => ({ kind, name: `规则${index}`, enabled: true, params: {} })),
})
const agent = (prompt) => ({ id: 'agent-test', system: '', prompt })

check('rule deps: sector-cluster -> boards, limit-breadth -> limits, ma-break -> technical', () => {
  const req = blocksForRuleSet(rules(['sector-cluster', 'limit-breadth', 'ma-break']))
  assert.ok(req.has('boards'))
  assert.ok(req.has('limits'))
  assert.ok(req.has('technical'))
  assert.ok(req.has('quotes'))
})

check('disabled rules are ignored', () => {
  const set = rules(['sector-cluster'])
  set.rules[0].enabled = false
  assert.equal(blocksForRuleSet(set).has('boards'), false)
})

check('prompt deps follow variables', () => {
  const req = blocksForAgent(agent('指数 {{indices}} 板块 {{sector}} 情绪 {{sentiment}} 新闻 {{news}}'))
  assert.ok(req.has('indices'))
  assert.ok(req.has('boards'))
  assert.ok(req.has('breadth'))
  assert.ok(req.has('limits'))
  assert.ok(req.has('news'))
  assert.equal(req.has('fundflow'), false)
})

check('unused variables do not add blocks', () => {
  const req = blocksForAgent(agent('{{date}} {{time}} {{memory}}'))
  assert.equal(req.size, 0)
})

check('resolve: agent mode ignores rule deps', () => {
  const deps = resolveDependencies({
    pipeline: { collect: { blocks: ['quotes'] }, analyze: { mode: 'agent' } },
    ruleSet: rules(['sector-cluster']),
    agent: agent('{{stocks}}'),
    mode: 'agent',
  })
  assert.equal(deps.blocks.includes('boards'), false)
  assert.ok(deps.blocks.includes('quotes'))
})

check('resolve: rule mode ignores prompt deps', () => {
  const deps = resolveDependencies({
    pipeline: { collect: { blocks: ['quotes'] }, analyze: { mode: 'rule' } },
    ruleSet: rules(['price-jump']),
    agent: agent('{{sector}}'),
    mode: 'rule',
  })
  assert.equal(deps.blocks.includes('boards'), false)
})

check('resolve: union keeps manual blocks and adds auto ones', () => {
  const deps = resolveDependencies({
    pipeline: { collect: { blocks: ['quotes', 'news', 'fundflow'] }, analyze: { mode: 'both' } },
    ruleSet: rules(['sector-cluster', 'limit-breadth']),
    agent: agent('{{indices}} {{breadth}}'),
    mode: 'both',
  })
  for (const id of ['quotes', 'news', 'fundflow', 'boards', 'limits', 'indices', 'breadth', 'market']) {
    assert.ok(deps.blocks.includes(id), `missing ${id}`)
  }
  assert.ok(deps.added.includes('boards'))
  assert.equal(deps.added.includes('news'), false) // already manual
  assert.ok(deps.notes.some((note) => note.includes('相关板块')))
})

check('resolve: base blocks always present for analysis', () => {
  const deps = resolveDependencies({
    pipeline: { collect: { blocks: [] }, analyze: { mode: 'rule' } },
    ruleSet: rules(['key-slot']),
    agent: null,
    mode: 'rule',
  })
  for (const id of ['quotes', 'indices', 'breadth', 'market']) assert.ok(deps.blocks.includes(id))
})

check('normalizeRule keeps the rule-bound data list', () => {
  const rule = normalizeRule({ kind: 'price-jump', data: ['quotes', 'news'], params: { jumpPct: 2 } })
  assert.deepEqual(rule.data, ['quotes', 'news'])
  assert.deepEqual(ruleData(rule), ['quotes', 'news'])
})

check('normalizeRule falls back to the kind defaults', () => {
  const rule = normalizeRule({ kind: 'sector-cluster' })
  assert.deepEqual(rule.data, defaultData('sector-cluster'))
  assert.deepEqual(rule.data, ['boards'])
})

check('every rule kind declares a data list', () => {
  for (const kind of RULE_KINDS) assert.ok(Array.isArray(kind.data), `${kind.id} missing data`)
  for (const item of ruleCatalog()) assert.ok(Array.isArray(item.data), `${item.id} missing catalog data`)
})

check('rule-bound data overrides the kind default when evaluating a set', () => {
  const deps = resolveDependencies({
    pipeline: { collect: { blocks: [] }, analyze: { mode: 'rule' } },
    ruleSet: { rules: [{ kind: 'sector-cluster', name: '板块共振', enabled: true, data: ['quotes'] }] },
    agent: null,
    mode: 'rule',
  })
  assert.equal(deps.blocks.includes('boards'), false)
})

console.log(`\nall ${passed} checks passed`)
