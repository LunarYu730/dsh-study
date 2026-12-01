/**
 * 客户端语法门禁：client.js 必须能被 Node 解析，否则宿主只能用旧 bundle。
 * 用法：node scripts/check-client.mjs
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const result = spawnSync(process.execPath, ['--check', path.join(root, 'client.js')], { encoding: 'utf8' })
if (result.status !== 0) {
  console.error('client.js 语法错误：')
  console.error((result.stderr || result.stdout || '').slice(0, 2000))
  process.exit(1)
}
console.log(JSON.stringify({ ok: true, file: 'client.js', check: 'node --check' }))
