import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply } from '../index.js'
import { defaultState, listBackups, restoreBackup } from '../lib/store.js'

function fakeRequest(method, url, body) {
  const request = new EventEmitter()
  request.method = method
  request.url = url
  request.headers = { 'x-stock-watch': '1', 'content-type': 'application/json' }
  request.socket = { remoteAddress: '127.0.0.1' }
  if (body !== undefined) {
    const text = JSON.stringify(body)
    // Deliver asynchronously like a real socket so readBody() sees both events.
    queueMicrotask(() => {
      request.emit('data', Buffer.from(text, 'utf8'))
      request.emit('end')
    })
  } else {
    queueMicrotask(() => request.emit('end'))
  }
  return request
}

function fakeResponse() {
  const headers = {}
  let resolve
  const done = new Promise((settle) => {
    resolve = settle
  })
  return {
    statusCode: 0,
    body: '',
    headers,
    done,
    setHeader(name, value) {
      headers[name.toLowerCase()] = value
    },
    end(chunk) {
      this.body = String(chunk || '')
      resolve()
    },
  }
}

function seedState(home) {
  const state = defaultState()
  const now = Date.now()
  state.stocks = [
    { code: '600519', name: '贵州茅台', secid: '1.600519', market: '1', kind: 'astock', addedAt: now - 86_400_000 },
    { code: '09988', name: '阿里巴巴-W', secid: '116.09988', market: '116', kind: 'hk', addedAt: now - 86_400_000 },
  ]
  state.snapshots = {
    '600519': {
      code: '600519',
      name: '贵州茅台',
      secid: '1.600519',
      kind: 'astock',
      scannedAt: now - 60_000,
      quoteAt: now - 60_000,
      source: 'eastmoney',
      quote: { price: 1500, prevClose: 1480, open: 1490, high: 1510, low: 1485, change: 20, changePct: 1.35 },
    },
    '09988': {
      code: '09988',
      name: '阿里巴巴-W',
      secid: '116.09988',
      kind: 'hk',
      scannedAt: now - 60_000,
      quoteAt: now - 60_000,
      source: 'tencent',
      quote: { price: 80, prevClose: 79, open: 79.5, high: 81, low: 78.8, change: 1, changePct: 1.27 },
    },
  }
  state.lastQuoteAt = now
  state.lastScanAt = now - 60_000
  state.sourceHealth = {
    eastmoney: { attempts: 10, successes: 9, consecutiveFailures: 0, recent: [1, 1], lastOkAt: now, lastFailAt: 0, lastError: '', latencyMs: 180, latencyTotal: 1620, latencySamples: 9, switchedTo: '', switchReason: '', switchedAt: 0 },
    tencent: { attempts: 4, successes: 4, consecutiveFailures: 0, recent: [1], lastOkAt: now, lastFailAt: 0, lastError: '', latencyMs: 240, latencyTotal: 960, latencySamples: 4, switchedTo: '', switchReason: '', switchedAt: 0 },
  }
  state.settings.push.enabled = false
  state.tasks = [
    {
      id: 'task-fixture',
      name: '夹具任务',
      type: 'flow',
      enabled: false,
      cron: '0 9 * * 1-5',
      schedule: { mode: 'cron', cron: '0 9 * * 1-5', days: 'weekday' },
      outputs: ['panel'],
      pipeline: {
        collect: { blocks: ['quotes', 'indices'] },
        analyze: { mode: 'rule', ruleSetId: 'rs-intraday', agentId: '' },
        output: { templateId: 'ot-markdown', html: false },
      },
      createdAt: now - 86_400_000,
      lastStatus: 'error',
      lastError: 'fixture failure',
      lastRunAt: now - 3_600_000,
      failStreak: 2,
    },
  ]
  writeFileSync(path.join(home, 'stock-watch', 'state.json'), JSON.stringify(state, null, 2), 'utf8')
}

test('fixture state serves health, state, tasks, report and backups', async () => {
  const tempHome = mkdtempSync(path.join(os.tmpdir(), 'dsh-stock-watch-fixture-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempHome
  // apply() expects the data directory to exist before seeding state.
  const dataDir = path.join(tempHome, 'stock-watch')
  const { mkdirSync } = await import('node:fs')
  mkdirSync(dataDir, { recursive: true })

  const disposers = []
  const routes = []
  const mockCtx = {
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
    provide() {
      return () => {}
    },
    get() {
      return undefined
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    logger: { info() {}, warn() {}, error() {} },
  }

  let shutdown
  try {
    seedState(tempHome)
    shutdown = apply(mockCtx)
    assert.equal(routes.length, 1)

    const call = async (method, url, body) => {
      const response = fakeResponse()
      routes[0].handler(fakeRequest(method, `/stock-watch/api${url}`, body), response)
      let timer
      try {
        await Promise.race([
          response.done,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${method} ${url} did not respond`)), 15_000)
          }),
        ])
      } finally {
        clearTimeout(timer)
      }
      return { status: response.statusCode, json: JSON.parse(response.body || '{}') }
    }

    const health = await call('GET', '/health')
    assert.equal(health.status, 200)
    assert.equal(health.json.data.plugin, 'stock-watch')
    assert.equal(health.json.data.stocks, 2)
    assert.ok(Array.isArray(health.json.data.tasksHealth))
    const fixtureTask = health.json.data.tasksHealth.find((task) => task.id === 'task-fixture')
    assert.ok(fixtureTask, 'fixture task must be listed in health')
    assert.equal(fixtureTask.lastError, 'fixture failure')
    assert.equal(fixtureTask.failStreak, 2)
    assert.ok(health.json.data.sources.health.eastmoney, 'source health must be reported')

    const state = await call('GET', '/state')
    assert.equal(state.status, 200)
    assert.equal(state.json.data.stocks.length, 2)
    assert.ok(state.json.data.stocks.every((stock) => typeof stock.quoteAt === 'number'))

    const tasks = await call('GET', '/tasks')
    assert.equal(tasks.status, 200)
    assert.ok(tasks.json.data.tasks.some((task) => task.id === 'task-fixture'))

    const report = await call('GET', '/report/stats?days=30')
    assert.equal(report.status, 200)
    assert.equal(report.json.ok, true)

    const listBefore = await call('GET', '/backup/list')
    assert.equal(listBefore.status, 200)
    assert.ok(Array.isArray(listBefore.json.data.backups))

    const created = await call('POST', '/backup/create', {})
    assert.equal(created.status, 200)
    assert.match(created.json.data.backup.name, /^state-.+\.json$/)
    assert.ok(created.json.data.backups.length >= 1)

    const name = created.json.data.backup.name
    const restored = await call('POST', '/backup/restore', { name })
    assert.equal(restored.status, 200)
    assert.equal(restored.json.data.restored, name)
    assert.equal(restored.json.data.stocks, 2)

    // Restoring must have left a pre-restore snapshot behind.
    const backups = await listBackups()
    assert.ok(backups.some((item) => item.reason === 'before-restore'))
    const raw = JSON.parse(readFileSync(path.join(dataDir, 'state.json'), 'utf8'))
    assert.equal(raw.stocks.length, 2)
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    if (typeof shutdown === 'function') await shutdown()
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(tempHome, { recursive: true, force: true })
  }
})
