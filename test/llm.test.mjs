import test from 'node:test'
import assert from 'node:assert/strict'
import { createLlmRunner } from '../lib/llm.js'

function runnerWith(handler, records) {
  const ctx = {
    get(name) {
      if (name !== 'llm') return null
      return {
        stream(options) {
          return handler(options)
        },
      }
    },
  }
  const runner = createLlmRunner(ctx, {
    record: (entry) => records.push(entry),
    prices: () => ({}),
  })
  return runner
}

async function* textStream(text, usage = { inputTokens: 100, outputTokens: 60 }) {
  yield { type: 'text-delta', text }
  yield { type: 'usage', usage }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

async function* truncatedStream() {
  yield { type: 'text-delta', text: '半截' }
  yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 1600 } }
  yield { type: 'finish', reason: { kind: 'max-tokens' } }
}

test('truncated output retries with a larger budget', async () => {
  const records = []
  const budgets = []
  const runner = runnerWith((options) => {
    budgets.push(options.maxTokens)
    return budgets.length === 1 ? truncatedStream() : textStream('完整结论')
  }, records)
  const text = await runner.complete({ provider: 'p', model: 'deepseek-flash', prompt: 'x', maxTokens: 1600 })
  assert.equal(text, '完整结论')
  assert.deepEqual(budgets, [1600, 2560])
  assert.equal(records.length, 1)
  assert.equal(records[0].ok, true)
  assert.equal(records[0].attempts, 2)
  assert.equal(records[0].usage.outputTokens, 60)
})

test('empty output retries and reports the final failure once', async () => {
  const records = []
  let calls = 0
  const runner = runnerWith(() => {
    calls += 1
    return (async function* () {
      yield { type: 'finish', reason: { kind: 'stop' } }
    })()
  }, records)
  await assert.rejects(
    runner.complete({ provider: 'p', model: 'deepseek-flash', prompt: 'x', maxTokens: 1600, retries: 1 }),
    /模型没有返回内容/,
  )
  assert.equal(calls, 2)
  assert.equal(records.length, 1)
  assert.equal(records[0].ok, false)
  assert.equal(records[0].attempts, 2)
})

test('non-retriable failures are not retried', async () => {
  const records = []
  let calls = 0
  const runner = runnerWith(() => {
    calls += 1
    return (async function* () {
      yield { type: 'finish', reason: { kind: 'error', failure: { message: '401 unauthorized' } } }
    })()
  }, records)
  await assert.rejects(runner.complete({ provider: 'p', model: 'm', prompt: 'x' }), /401 unauthorized/)
  assert.equal(calls, 1)
  assert.equal(records.length, 1)
  assert.equal(records[0].ok, false)
})
