import assert from 'node:assert/strict'
import test from 'node:test'

import { createTaskEngine } from '../lib/tasks.js'

function makeEngine(deliverSink) {
  const state = {
    settings: { push: { enabled: true } },
    tasks: [],
    taskRuns: [],
    taskReports: [],
    taskMemory: {},
    history: [],
  }
  const engine = createTaskEngine({
    getState: () => state,
    persist() {},
    sources: {},
    scanAll: async () => {},
    getStocks: () => [],
    refreshMarket: async () => {},
    deliver: async (message) => {
      deliverSink.push(message)
    },
  })
  return { engine, state }
}

test('retryable failure retries once immediately with trigger 失败重试', async () => {
  const delivered = []
  const { engine, state } = makeEngine(delivered)
  let attempts = 0
  engine.registerType({
    id: 'flaky',
    label: 'Flaky',
    description: '',
    params: [],
    async run() {
      attempts += 1
      if (attempts === 1) throw new Error('fetch failed')
      return { title: 'ok', summary: 'recovered', sections: [] }
    },
  })
  const task = engine.normalizeTask({ id: 't-flaky', name: 'Flaky', type: 'flaky', outputs: ['panel'], enabled: true })
  const outcome = await engine.runTask(task, { manual: true })
  assert.equal(attempts, 2)
  assert.equal(outcome.ok, true)
  assert.equal(outcome.run.trigger, '失败重试')
  assert.equal(outcome.run.status, 'ok')
  assert.equal(state.tasks.length + state.taskRuns.length >= 1, true)
  assert.equal(state.taskRuns[0].trigger, '失败重试')
  assert.equal(state.taskRuns[0].failStreak, 0)
  assert.equal(delivered.length, 0)
})

test('non-retryable failure is recorded once and counts the streak', async () => {
  const delivered = []
  const { engine, state } = makeEngine(delivered)
  let attempts = 0
  engine.registerType({
    id: 'broken',
    label: 'Broken',
    description: '',
    params: [],
    async run() {
      attempts += 1
      throw new Error('输出模板不存在')
    },
  })
  const task = engine.normalizeTask({ id: 't-broken', name: 'Broken', type: 'broken', outputs: ['panel'], enabled: true })
  state.tasks.push(task)
  const outcome = await engine.runTask(task, { manual: true })
  assert.equal(attempts, 1)
  assert.equal(outcome.ok, false)
  assert.equal(state.taskRuns[0].status, 'error')
  assert.equal(state.taskRuns[0].failStreak, 1)
})

test('third consecutive failure raises one alert only', async () => {
  const delivered = []
  const { engine, state } = makeEngine(delivered)
  engine.registerType({
    id: 'down',
    label: 'Down',
    description: '',
    params: [],
    async run() {
      throw new Error('ECONNRESET')
    },
  })
  const task = engine.normalizeTask({ id: 't-down', name: 'Down', type: 'down', outputs: ['panel'], enabled: true })
  state.tasks.push(task)
  // 1st + 2nd failure: immediate retry exhausts, streak grows but no alert yet.
  await engine.runTask(state.tasks[0], { manual: true })
  await engine.runTask(state.tasks[0], { manual: true })
  assert.equal(state.tasks[0].failStreak, 2)
  assert.equal(delivered.filter((item) => /连续失败/.test(item.title)).length, 0)
  await engine.runTask(state.tasks[0], { manual: true })
  assert.equal(state.tasks[0].failStreak, 3)
  const alerts = delivered.filter((item) => /连续失败/.test(item.title))
  assert.equal(alerts.length, 1)
  assert.match(alerts[0].text, /Down/)
  // A fourth failure must not alert again.
  await engine.runTask(state.tasks[0], { manual: true })
  assert.equal(delivered.filter((item) => /连续失败/.test(item.title)).length, 1)
})
