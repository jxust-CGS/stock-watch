import test from 'node:test'
import assert from 'node:assert/strict'
import { createMcpBridge, breadthFromIndustry, breadthFromNorthbound, mcpBreadth } from '../lib/mcp.js'

function fakeTools(map) {
  return {
    get(name) {
      return map[name] ? { name } : undefined
    },
    async execute(call) {
      return map[call.name](call.arguments)
    },
  }
}

test('mcp bridge resolves tool names and parses text content', async () => {
  const bridge = createMcpBridge(() =>
    fakeTools({
      'mcp__stock-sdk__echo': () => ({ content: [{ type: 'text', text: '{"up":1,"down":2}' }] }),
    }),
  )
  assert.equal(bridge.has('stock-sdk', 'echo'), true)
  assert.equal(bridge.has('stock-sdk', 'missing'), false)
  assert.deepEqual(await bridge.call('stock-sdk', 'echo'), { up: 1, down: 2 })
  await assert.rejects(() => bridge.call('stock-sdk', 'missing'), /MCP 工具未启用/)
})

test('mcp bridge throws on error results and prefers structuredContent', async () => {
  const bridge = createMcpBridge(() =>
    fakeTools({
      'mcp__stock-sdk__bad': () => ({ isError: true, error: { message: 'token invalid' } }),
      'mcp__stock-sdk__structured': () => ({ value: { structuredContent: { ok: true } } }),
    }),
  )
  await assert.rejects(() => bridge.call('stock-sdk', 'bad'), /token invalid/)
  assert.deepEqual(await bridge.call('stock-sdk', 'structured'), { ok: true })
})

test('mcp bridge reports a missing tools service', async () => {
  const bridge = createMcpBridge(() => null)
  await assert.rejects(() => bridge.call('stock-sdk', 'echo'), /未提供 tools 服务/)
  assert.equal(bridge.has('stock-sdk', 'echo'), false)
})

test('breadthFromIndustry sums non-overlapping industry boards', () => {
  const value = breadthFromIndustry({
    sample: [
      { code: 'BK1', riseCount: 1000, fallCount: 800 },
      { code: 'BK2', riseCount: 300, fallCount: 200 },
    ],
  })
  assert.deepEqual(value, { up: 1300, down: 1000, flat: 0, total: 2300, source: 'stock-sdk', scope: 'industry' })
  assert.equal(breadthFromIndustry({ sample: [{ riseCount: 1, fallCount: 2 }] }), null)
})

test('breadthFromNorthbound counts only 沪股通/深股通 rows of the northbound direction', () => {
  const value = breadthFromNorthbound({
    rows: [
      { type: '001', boardName: '沪股通', direction: '北向', upCount: 325, flatCount: 34, downCount: 1292 },
      { type: '003', boardName: '深股通', direction: '北向', upCount: 316, flatCount: 37, downCount: 1542 },
      { type: '002', boardName: '港股通(沪)', direction: '南向', upCount: 300, flatCount: 12, downCount: 400 },
    ],
  })
  assert.deepEqual(value, {
    up: 641,
    down: 2834,
    flat: 71,
    total: 3546,
    source: 'stock-sdk',
    scope: 'northbound',
  })
  assert.equal(breadthFromNorthbound({ rows: [] }), null)
})

test('mcpBreadth falls back to northbound when industry boards fail', async () => {
  const calls = []
  const bridge = {
    has(server, name) {
      return ['get_industry_list', 'get_northbound_flow_summary'].includes(name)
    },
    async call(server, name) {
      calls.push(name)
      if (name === 'get_industry_list') throw new Error('fetch failed')
      return [
        { boardName: '沪股通', direction: '北向', upCount: 800, downCount: 700, flatCount: 20 },
        { boardName: '深股通', direction: '北向', upCount: 900, downCount: 900, flatCount: 30 },
      ]
    },
  }
  const value = await mcpBreadth(bridge)
  assert.equal(value.scope, 'northbound')
  assert.equal(value.total, 3350)
  assert.deepEqual(calls, ['get_industry_list', 'get_northbound_flow_summary'])
})
