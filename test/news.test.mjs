import test from 'node:test'
import assert from 'node:assert/strict'

import { createSources } from '../lib/sources.js'
import { defaultState } from '../lib/store.js'

function jsonp(payload) {
  return {
    ok: true,
    status: 200,
    text: async () => `cb(${JSON.stringify(payload)})`,
  }
}

// The provider indexes renamed stocks under the old name, and the code query
// still works. A lookup by the new name alone returns unrelated articles.
function rowsFor(keyword) {
  const table = {
    恒力重工: [{ title: '年内202家公司实施定增', date: '2026-12-11 11:57:00', url: 'u1' }],
    松发股份: [
      { title: '松发股份：证券简称将变更为“恒力重工”', date: '2026-12-07 21:18:00', url: 'u2' },
      { title: '松发股份证券简称12月11日起变更为恒力重工', date: '2026-12-07 20:14:40', url: 'u3' },
    ],
    '603268': [
      { title: '603268，拟170亿元加码海工项目', date: '2026-11-29 08:37:00', url: 'u4' },
      { title: '松发股份：证券简称将变更为“恒力重工”', date: '2026-12-07 21:18:00', url: 'u2' },
    ],
  }
  return (table[keyword] || []).map((row) => ({ ...row, content: '', mediaName: 'eastmoney' }))
}

test('news merges current name, former names and code without duplicates', async () => {
  const state = defaultState()
  state.settings.sources.enabled = { eastmoney: true, tencent: true }
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url))
    const param = JSON.parse(parsed.searchParams.get('param') || '{}')
    return jsonp({ code: 0, result: { cmsArticleWebOld: rowsFor(param.keyword) } })
  }
  try {
    const sources = createSources(() => state, () => {})
    const { news } = await sources.news(['恒力重工', '松发股份', '603268'], 6)
    assert.ok(news, 'news should not be empty after the merge')
    assert.equal(news.items.length, 4, 'duplicate url must be dropped')
    const titles = news.items.map((item) => item.title)
    assert.ok(titles.some((title) => title.includes('变更为')), 'old-name articles must survive')
    assert.ok(titles.some((title) => title.includes('603268')), 'code articles must survive')
    assert.equal(news.items[0].date, '2026-12-11 11:57:00', 'items sort newest first')
    assert.equal(news.items.at(-1).date, '2026-11-29 08:37:00')
  } finally {
    globalThis.fetch = original
  }
})

test('news stays empty when every keyword misses', async () => {
  const state = defaultState()
  state.settings.sources.enabled = { eastmoney: true, tencent: true }
  const original = globalThis.fetch
  globalThis.fetch = async () => jsonp({ code: 0, result: { cmsArticleWebOld: [] } })
  try {
    const sources = createSources(() => state, () => {})
    const { news } = await sources.news('不存在的名字', 6)
    assert.equal(news, null)
  } finally {
    globalThis.fetch = original
  }
})
