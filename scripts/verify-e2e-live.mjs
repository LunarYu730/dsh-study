#!/usr/bin/env node
/**
 * 验收后自查：只读调用运行中的宿主（默认 127.0.0.1:58197），核对第二轮整改的关键状态。
 * 用法：node scripts/verify-e2e-live.mjs [baseUrl]
 * 只发 GET 请求，不写任何数据；结果同时可作为桌面 E2E 的部分证据。
 */
import fs from 'node:fs'
import path from 'node:path'

const base = (process.argv[2] || process.env.DSH_WEB_URL || 'http://127.0.0.1:58197').replace(/\/$/, '') + '/dsh-study/api'
const home = process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh')

const checks = []
function check (label, ok, detail) {
  checks.push({ label, ok: Boolean(ok), detail })
}

async function get (suffix) {
  const response = await fetch(base + suffix, { headers: { 'cache-control': 'no-store' } })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(suffix + ' HTTP ' + response.status)
  return body
}

const health = await get('/health')
check('版本 1.26.0', health.version === '1.26.0', health.version + ' / ' + health.build)
check('公开抓取已停用', health.features && health.features.publicImport === false, JSON.stringify(health.features))

const questions = await get('/questions?limit=1')
const auditTotal = Object.values(questions.auditCounts || {}).reduce((a, b) => a + b, 0)
const verifyTotal = Object.values(questions.sourceVerifyCounts || {}).reduce((a, b) => a + b, 0)
check('题库计数自洽', auditTotal === questions.total && verifyTotal === questions.total, 'total=' + questions.total + ' audit=' + auditTotal + ' verify=' + verifyTotal)

const risk = await get('/questions?sort=risk&limit=1')
const first = risk.items && risk.items[0]
check('风险排序可用', risk.sort === 'risk' && Boolean(first), first ? first.sourceType + '/' + (first.sourceVerify && first.sourceVerify.status) : '空题库')

const papers = await get('/papers')
check('试卷列表可读', typeof papers.total === 'number', 'papers=' + papers.total)

const e2eProfile = path.join(home, 'dsh-study', 'profiles', 'e2e-r2', 'profile.json')
check('e2e-r2 测试档案存在', fs.existsSync(e2eProfile), e2eProfile)

console.log(JSON.stringify({
  base,
  checkedAt: new Date().toISOString(),
  checks,
  failed: checks.filter(item => !item.ok).length,
}, null, 2))
process.exitCode = checks.every(item => item.ok) ? 0 : 1
