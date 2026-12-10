/**
 * Guards the two locale tables against drift: a key present in one file but not
 * the other renders as a raw `settings.scoringOpen` string in the UI.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const dir = path.join(here, '..', '..', 'locale')
const zh = JSON.parse(readFileSync(path.join(dir, 'zh.json'), 'utf8'))
const en = JSON.parse(readFileSync(path.join(dir, 'en.json'), 'utf8'))

const flatten = (value, prefix = '', out = {}) => {
  for (const [key, item] of Object.entries(value)) {
    const next = prefix ? `${prefix}.${key}` : key
    if (item && typeof item === 'object' && !Array.isArray(item)) flatten(item, next, out)
    else out[next] = item
  }
  return out
}

const zhFlat = flatten(zh)
const enFlat = flatten(en)
const onlyZh = Object.keys(zhFlat).filter((key) => !(key in enFlat))
const onlyEn = Object.keys(enFlat).filter((key) => !(key in zhFlat))

let failures = 0
const check = (label, fn) => {
  try {
    fn()
    console.log(`PASS ${label}`)
  } catch (error) {
    failures += 1
    console.log(`FAIL ${label}: ${error.message}`)
  }
}

check('两个语种的键完全一致', () => {
  assert.deepEqual(onlyZh, [], `zh-only keys: ${onlyZh.slice(0, 8).join(', ')}`)
  assert.deepEqual(onlyEn, [], `en-only keys: ${onlyEn.slice(0, 8).join(', ')}`)
})

check('没有空文案', () => {
  const empty = [...Object.entries(zhFlat), ...Object.entries(enFlat)].filter(
    ([, value]) => typeof value !== 'string' || value.trim() === '',
  )
  assert.deepEqual(empty.map(([key]) => key), [])
})

check('占位符成对出现（{cost}/{noise}/{track}/{count}）', () => {
  const holders = ['{cost}', '{noise}', '{track}', '{count}']
  for (const holder of holders) {
    const inZh = Object.keys(zhFlat).filter((key) => String(zhFlat[key]).includes(holder))
    const inEn = Object.keys(enFlat).filter((key) => String(enFlat[key]).includes(holder))
    assert.deepEqual(inEn, inZh, `${holder} mismatch`)
  }
})

console.log(`\n${failures ? 'FAIL' : 'ALL PASS'}`)
if (failures) process.exitCode = 1
