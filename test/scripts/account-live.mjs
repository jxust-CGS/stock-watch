import fs from 'node:fs'
import { fetchEastmoneyAccount } from '../../lib/eastmoney-account.js'

const cookie = fs.readFileSync('E:/harnessWorkSpace/default/.tmp/ck-all.txt', 'utf8')
try {
  const book = await fetchEastmoneyAccount(cookie)
  console.log('groups:', JSON.stringify(book.groups))
  console.log('counts:', JSON.stringify(book.counts))
  console.log('warning:', book.warning || '(none)')
  console.log('self:', book.self.slice(0, 12).map((item) => `${item.code} ${item.name}`).join(' | '))
  console.log('positions:', book.positions.slice(0, 8).map((item) => `${item.code} ${item.name} ${item.shares ?? ''}`).join(' | '))
} catch (error) {
  console.log('ERR', error.message)
}
