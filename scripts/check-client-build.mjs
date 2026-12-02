/**
 * 校验已提交的 client.js 与 client-src（boot + parts）一致。
 * 不一致说明改了源片段但没跑 npm run build:client，测试会失败。
 */
import fs from 'node:fs'
import path from 'node:path'
import { generateClient } from './build-client.mjs'

const root = path.resolve(import.meta.dirname, '..')
const outputPath = path.join(root, 'client.js')
const expected = generateClient()
const actual = fs.readFileSync(outputPath, 'utf8')
if (expected === actual) {
  console.log(JSON.stringify({ ok: true, check: 'client.js 与 client-src 一致', bytes: Buffer.byteLength(actual) }))
  process.exit(0)
}
const expectedLines = expected.split('\n')
const actualLines = actual.split('\n')
let line = 0
while (line < expectedLines.length && line < actualLines.length && expectedLines[line] === actualLines[line]) line += 1
console.error(JSON.stringify({
  ok: false,
  reason: 'client.js 过期：先运行 npm run build:client',
  firstDiffLine: line + 1,
  expected: String(expectedLines[line] ?? '').slice(0, 120),
  actual: String(actualLines[line] ?? '').slice(0, 120),
}, null, 1))
process.exit(1)
