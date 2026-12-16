import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply } from '../index.js'
import { defaultState } from '../lib/store.js'

function fakeRequest(method, url) {
  const request = new EventEmitter()
  request.method = method
  request.url = url
  request.headers = { 'x-stock-watch': '1', 'content-type': 'application/json' }
  request.socket = { remoteAddress: '127.0.0.1' }
  queueMicrotask(() => request.emit('end'))
  return request
}

function fakeResponse() {
  let resolve
  const done = new Promise((settle) => {
    resolve = settle
  })
  return {
    statusCode: 0,
    body: '',
    done,
    setHeader() {},
    end(chunk) {
      this.body = String(chunk || '')
      resolve()
    },
  }
}

function seedState(home) {
  const state = defaultState()
  const now = Date.now()
  // Disable every market source so this test never touches the network; the
  // detail-extras route must still answer with empty sections.
  state.settings.sources.enabled = { eastmoney: false, tencent: false }
  state.settings.autoScan = false
  state.stocks = [
    { code: '600519', name: '贵州茅台', secid: '1.600519', market: '1', kind: 'astock', addedAt: now - 86_400_000 },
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
  }
  state.lastQuoteAt = now
  state.lastScanAt = now - 60_000
  writeFileSync(path.join(home, 'stock-watch', 'state.json'), JSON.stringify(state, null, 2), 'utf8')
}

test('detail extras route returns empty sections when sources are off', async () => {
  const tempHome = mkdtempSync(path.join(os.tmpdir(), 'dsh-stock-watch-extras-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempHome
  mkdirSync(path.join(tempHome, 'stock-watch'), { recursive: true })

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
    const call = async (url) => {
      const response = fakeResponse()
      routes[0].handler(fakeRequest('GET', `/stock-watch/api${url}`), response)
      let timer
      try {
        await Promise.race([
          response.done,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('extras route did not respond')), 15_000)
          }),
        ])
      } finally {
        clearTimeout(timer)
      }
      return { status: response.statusCode, json: JSON.parse(response.body || '{}') }
    }

    const extras = await call('/extras?code=600519')
    assert.equal(extras.status, 200)
    assert.equal(extras.json.ok, true)
    assert.equal(extras.json.data.code, '600519')
    assert.equal(extras.json.data.name, '贵州茅台')
    assert.equal(extras.json.data.chip, null)
    assert.deepEqual(extras.json.data.fundFlow, [])
    assert.deepEqual(extras.json.data.signals, [])
    assert.equal(typeof extras.json.data.updatedAt, 'number')

    const missing = await call('/extras?code=000001')
    assert.equal(missing.status, 404)
    assert.equal(missing.json.ok, false)
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    if (typeof shutdown === 'function') await shutdown()
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(tempHome, { recursive: true, force: true })
  }
})
