/**
 * 一键自检：跑全部离线 smoke（临时 DSH_HOME，不碰真实档案），最后跑 HTTP 端到端自检。
 * 用法：node scripts/test.mjs
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const work = path.join(root, '.testdata')
fs.rmSync(work, { recursive: true, force: true })
fs.mkdirSync(path.join(work, 'src'), { recursive: true })
fs.writeFileSync(path.join(work, 'src', 'demo.pdf'), 'PDF-PLACEHOLDER')
const image = process.env.TEST_IMAGE || ''

const cases = [
  ['smoke 归档+去重+回填', ['scripts/smoke.mjs', path.join(work, 'lib1'), image]],
  ['smoke 裁题+搜索+复习', ['scripts/smoke-split.mjs', path.join(work, 'lib2'), image]],
  ['smoke 编辑+旋转', ['scripts/smoke-edit.mjs', path.join(work, 'lib3'), image]],
  ['smoke 全量数据层', ['scripts/smoke-all.mjs', path.join(work, 'lib4')]],
  ['smoke L2/缩略图', ['scripts/smoke-media.mjs', path.join(work, 'lib5'), image]],
  ['smoke 资料复制', ['scripts/smoke-resource.mjs', path.join(work, 'lib6'), path.join(work, 'src', 'demo.pdf')]],
  ['工具 schema 合法（JSON Schema）', ['scripts/check-schema.mjs']],
  ['selftest HTTP 端到端', ['scripts/selftest.mjs']],
]

const results = []
for (const [label, args] of cases) {
  const needsImage = args.includes(image) && image === ''
  if (needsImage) {
    results.push({ label, ok: null, note: '跳过：未设置 TEST_IMAGE' })
    continue
  }
  // 每个用例独立的 DSH_HOME：共用一个 home 会让索引互相污染（去重命中别的库的文件）
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    env: { ...process.env, DSH_HOME: path.join(work, 'home-' + results.length) },
    encoding: 'utf8',
    timeout: 120000,
  })
  const ok = result.status === 0
  results.push({ label, ok, code: result.status, tail: ok ? '' : (result.stderr || result.stdout || '').split('\n').slice(-3).join(' | ') })
}

fs.rmSync(work, { recursive: true, force: true })
const failed = results.filter(item => item.ok === false)
console.log(JSON.stringify({ results, failed: failed.length }, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
