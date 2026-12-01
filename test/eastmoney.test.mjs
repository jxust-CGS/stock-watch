import test from 'node:test'
import assert from 'node:assert/strict'

import { parseCookie, fetchEastmoneyAccount } from '../lib/eastmoney-account.js'

test('parseCookie accepts a bare ut token', () => {
  const parsed = parseCookie('abc123456')
  assert.equal(parsed.ut, 'abc123456')
  assert.equal(parsed.cookie, 'ut=abc123456')
})

test('parseCookie keeps the raw cookie header', () => {
  const parsed = parseCookie('ut=abc123; ct=xyz; qgqp_b_id=1')
  assert.equal(parsed.ut, 'abc123')
  assert.match(parsed.cookie, /ct=xyz/)
})

test('parseCookie strips a Cookie: prefix', () => {
  const parsed = parseCookie('Cookie: ut=hello123; ct=world')
  assert.equal(parsed.ut, 'hello123')
})

test('parseCookie rejects empty input', () => {
  assert.throws(() => parseCookie('   '), /请粘贴东财 Cookie/)
})

test('parseCookie rejects a cookie without ut', () => {
  assert.throws(() => parseCookie('ct=onlyct'), /缺少 ut/)
})

function jsonp(json) {
  return {
    ok: true,
    status: 200,
    text: async () => `cb(${JSON.stringify(json)})`,
  }
}

test('fetchEastmoneyAccount maps groups, A/HK codes and holdings', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (String(url).includes('ggdefstkindexinfos')) {
      return jsonp({ state: 0, data: { ginfolist: [{ gid: '1', gname: '自选股' }, { gid: '9', gname: '持仓' }] } })
    }
    if (String(url).includes('g=9')) {
      return jsonp({
        state: 0,
        data: { stkinfolist: [{ security: '1$600519', sname: '贵州茅台' }, { security: '116$09988', sname: '阿里巴巴-W' }] },
      })
    }
    return jsonp({
      state: 0,
      data: {
        stkinfolist: [
          { security: '0$000063', sname: '中兴通讯' },
          { security: '0$002354$35878112735722', sname: '天娱数科' },
          { security: '1$588200', sname: '科创芯片ETF' },
          { security: '105$NVDA', sname: '英伟达' },
        ],
      },
    })
  }
  try {
    const account = await fetchEastmoneyAccount('ut=abc123; ct=x')
    assert.deepEqual(
      account.self.map((item) => [item.code, item.kind, item.secid]),
      [
        ['000063', 'astock', '0.000063'],
        ['002354', 'astock', '0.002354'],
        ['588200', 'etf', '1.588200'],
      ],
    )
    assert.deepEqual(
      account.positions.map((item) => [item.code, item.kind]),
      [
        ['600519', 'astock'],
        ['09988', 'hk'],
      ],
    )
    assert.equal(account.counts.self, 3)
    assert.equal(account.counts.positions, 2)
  } finally {
    globalThis.fetch = original
  }
})

test('fetchEastmoneyAccount surfaces an expired cookie', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => jsonp({ state: -2, message: 'CUToken 为空' })
  try {
    await assert.rejects(() => fetchEastmoneyAccount('ut=abc123'), /Cookie 校验失败/)
  } finally {
    globalThis.fetch = original
  }
})
