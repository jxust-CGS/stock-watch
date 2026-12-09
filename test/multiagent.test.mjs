import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_ROLES,
  normalizeMulti,
  normalizeRoles,
  parseSynthesis,
  runRoles,
  synthesisPrompt,
} from '../lib/multiagent.js'

test('normalizeMulti clamps budget, timeout and roles', () => {
  const cfg = normalizeMulti({ roles: ['technical', 'technical', 'nope'], budgetTokens: 100, timeoutMs: 10 })
  assert.deepEqual(cfg.roles, ['technical'])
  assert.equal(cfg.budgetTokens, 800)
  assert.equal(cfg.timeoutMs, 8000)

  const fallback = normalizeMulti(null)
  assert.deepEqual(fallback.roles, DEFAULT_ROLES)
  assert.equal(fallback.budgetTokens, 16000)
  assert.equal(fallback.timeoutMs, 150000)

  assert.deepEqual(normalizeRoles(['risk', 'sentiment']), ['risk', 'sentiment'])
})

test('runRoles fans out in parallel, splits the budget and tolerates failures', async () => {
  const calls = []
  const llm = {
    async complete(options) {
      calls.push(options)
      if (options.purpose.endsWith(':risk')) throw new Error('风险角色超时')
      return `分析结果:${options.purpose}`
    },
  }
  const result = await runRoles({
    llm,
    provider: 'p',
    model: 'm',
    roles: ['technical', 'fundamental', 'sentiment', 'risk'],
    budgetTokens: 4000,
    timeoutMs: 9000,
  })
  assert.equal(calls.length, 5)
  assert.equal(new Set(calls.slice(0, 4).map((call) => call.maxTokens)).size, 1)
  assert.equal(calls[0].maxTokens, 1000)
  assert.equal(calls[0].timeoutMs, 9000)
  const retry = calls.filter((call) => call.purpose.endsWith(':risk')).pop()
  assert.equal(retry.maxTokens, 1500)
  assert.equal(result.roles.filter((role) => role.ok).length, 3)
  const risk = result.roles.find((role) => role.id === 'risk')
  assert.equal(risk.ok, false)
  assert.match(risk.error, /超时/)
})

test('runRoles retries a truncated role once with a wider cap', async () => {
  const calls = []
  const llm = {
    async complete(options) {
      calls.push(options)
      if (calls.length === 1) {
        const error = new Error('模型输出被截断（达到 maxTokens 上限）')
        error.code = 'truncated'
        throw error
      }
      return '重试后的完整分析'
    },
  }
  const result = await runRoles({
    llm,
    provider: 'p',
    model: 'm',
    roles: ['technical'],
    budgetTokens: 3000,
    timeoutMs: 9000,
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].maxTokens, 3000)
  assert.equal(calls[1].maxTokens, 4000)
  assert.equal(result.roles[0].ok, true)
})

test('parseSynthesis accepts fenced JSON and normalizes unknown actions', () => {
  const parsed = parseSynthesis(
    '```json\n{"action":"sell","price":"12.5","invalidation":"跌破 12 元","reason":"测试","stocks":[{"code":"600519","name":"贵州茅台","action":"hold","price":1400},{"code":"","action":"add"}]}\n```',
  )
  assert.equal(parsed.action, 'watch')
  assert.equal(parsed.price, 12.5)
  assert.equal(parsed.invalidation, '跌破 12 元')
  assert.equal(parsed.stocks.length, 1)
  assert.equal(parsed.stocks[0].code, '600519')
  assert.equal(parsed.stocks[0].action, 'hold')
  assert.equal(parsed.stocks[0].price, 1400)
  assert.throws(() => parseSynthesis('没有 JSON'), /结构化结论/)
  assert.throws(() => parseSynthesis('{bad json}'), /合法 JSON/)
})

test('synthesisPrompt contains every role view and the JSON contract', () => {
  const prompt = synthesisPrompt({
    roleResults: [
      { id: 'technical', label: '技术面', ok: true, text: '均线多头' },
      { id: 'risk', label: '风控', ok: false, error: '超时' },
    ],
    stocks: '贵州茅台 现价 1400',
    indices: '上证 +0.5%',
    market: '偏强',
  })
  assert.match(prompt, /【技术面】均线多头/)
  assert.match(prompt, /【风控】.*超时/)
  assert.match(prompt, /"action":"add\|hold\|watch\|trim\|avoid"/)
})
