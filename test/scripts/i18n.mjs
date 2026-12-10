/**
 * Guards the client's inline i18n tables (the big ZH / EN objects at the top of
 * client.js): every key must exist in both locales and every `t('...')` call
 * must resolve, otherwise the panel renders a raw key at runtime.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const file = path.join(here, '..', '..', 'client.js')
const source = readFileSync(file, 'utf8')

// 用花括号配平切块：两个 i18n 对象里都有嵌套对象，按字符串找结尾会切多/切少。
const sliceBlock = (startMarker) => {
  const start = source.indexOf(startMarker)
  if (start < 0) throw new Error(`cannot locate ${startMarker}`)
  let depth = 0
  let index = source.indexOf('{', start)
  for (let i = index; i < source.length; i += 1) {
    const char = source[i]
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return source.slice(index, i + 1)
    }
  }
  throw new Error(`unbalanced block ${startMarker}`)
}

const zhBlock = sliceBlock('const ZH = {')
const enBlock = sliceBlock('const EN = {')
const keysOf = (block) => new Set([...block.matchAll(/'([A-Za-z0-9_.]+)'\s*:/g)].map((m) => m[1]))

const zh = keysOf(zhBlock)
const en = keysOf(enBlock)
const used = new Set([...source.matchAll(/\bt\('([A-Za-z0-9_.]+)'\)/g)].map((m) => m[1]))

const missingZh = [...used].filter((key) => !zh.has(key)).sort()
const missingEn = [...used].filter((key) => !en.has(key)).sort()
const onlyZh = [...zh].filter((key) => !en.has(key)).sort()
const onlyEn = [...en].filter((key) => !zh.has(key)).sort()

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

check(`所有 t() 调用都有中文文案（${used.size} 个键）`, () => {
  assert.deepEqual(missingZh, [], `missing zh: ${missingZh.slice(0, 10).join(', ')}`)
})

check('所有 t() 调用都有英文文案', () => {
  assert.deepEqual(missingEn, [], `missing en: ${missingEn.slice(0, 10).join(', ')}`)
})

check('ZH / EN 键集合一致', () => {
  assert.deepEqual(onlyZh, [], `zh-only: ${onlyZh.slice(0, 10).join(', ')}`)
  assert.deepEqual(onlyEn, [], `en-only: ${onlyEn.slice(0, 10).join(', ')}`)
})

console.log(`\nzh ${zh.size} / en ${en.size} / used ${used.size}`)
console.log(failures ? 'FAIL' : 'ALL PASS')
if (failures) process.exitCode = 1
