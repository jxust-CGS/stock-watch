import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeState } from '../lib/store.js'

function normalized(settings) {
  return normalizeState({ settings }).settings
}

test('explicit news switches win over stale legacy newsEnabled flag', () => {
  const settings = normalized({
    news: { onSchedule: true, scheduleScope: 'all', onPreMarket: true, preMarketScope: 'all' },
    newsEnabled: false,
  })
  assert.equal(settings.news.onSchedule, true)
  assert.equal(settings.news.onPreMarket, true)
  assert.equal('newsEnabled' in settings, false)
  assert.equal('newsEveryMin' in settings, false)
})

test('explicit pre-market switch wins over legacy preMarketScan flag', () => {
  const settings = normalized({
    news: { onSchedule: true, onPreMarket: true },
    preMarketScan: false,
    newsEnabled: false,
  })
  assert.equal(settings.news.onPreMarket, true)
  assert.equal(settings.news.onSchedule, true)
})

test('legacy single switch still applies when no explicit news switches exist', () => {
  const off = normalized({ newsEnabled: false })
  assert.equal(off.news.onSchedule, false)
  assert.equal(off.news.onPreMarket, false)

  const on = normalized({ newsEnabled: true, preMarketScan: false })
  assert.equal(on.news.onSchedule, true)
  assert.equal(on.news.onPreMarket, false)
})

test('saved news switches survive a reload round trip', () => {
  const first = normalizeState({
    settings: { newsEnabled: false, news: { onSchedule: false, onPreMarket: false } },
  })
  // user re-checks both switches and saves through the /settings path model
  first.settings.news = { ...first.settings.news, onSchedule: true, scheduleScope: 'hold', onPreMarket: true }
  const reloaded = normalizeState(JSON.parse(JSON.stringify(first))).settings
  assert.equal(reloaded.news.onSchedule, true)
  assert.equal(reloaded.news.scheduleScope, 'hold')
  assert.equal(reloaded.news.onPreMarket, true)
})
