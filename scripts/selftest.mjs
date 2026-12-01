/**
 * 端到端自检：用临时档案把每个接口都走一遍，最后切回原档案并还原库根。
 * 只依赖 fetch，跑在宿主外部（node scripts/selftest.mjs）。
 * 安全门：会在真实运行中的宿主里建临时档案，必须显式 DSH_STUDY_LIVE_SELFTEST=1 才执行。
 */
import path from 'node:path'

// 安全门：selftest 通过 HTTP 调真实宿主并建临时档案，未显式授权直接跳过
if (process.env.DSH_STUDY_LIVE_SELFTEST !== '1') {
  console.log(JSON.stringify({ skipped: true, reason: '需要 DSH_STUDY_LIVE_SELFTEST=1 才允许写真实宿主' }))
  process.exit(0)
}

const PORT = process.env.DSH_WEB_PORT || '58197'
const BASE = 'http://127.0.0.1:' + PORT + '/dsh-study/api'
const results = []

async function call (label, path, method = 'GET', body) {
  try {
    const response = await fetch(BASE + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const text = await response.text()
    let json = null
    try { json = JSON.parse(text) } catch { json = null }
    const ok = response.ok && json && json.ok === true
    results.push({ label, status: response.status, ok, detail: ok ? '' : text.slice(0, 120) })
    return json
  } catch (error) {
    results.push({ label, status: 0, ok: false, detail: String(error.message).slice(0, 120) })
    return null
  }
}

const stamp = String(Date.now()).slice(-6)
const scratchId = 'selftest-' + stamp
const original = await call('GET /profiles (before)', '/profiles')
const originalRoot = original ? original.libraryRoot : ''
const originalActive = original ? original.active : 'author'
// 自检中途失败也要把档案与库根还原，否则会把全局 libraryRoot 留在 .selftest-library
const restoreState = async () => {
  try { await call('POST /profiles/switch restore', '/profiles/switch', 'POST', { id: originalActive }) } catch { /* 忽略 */ }
  if (originalRoot) {
    try { await call('POST /settings restore root', '/settings', 'POST', { libraryRoot: originalRoot }) } catch { /* 忽略 */ }
  }
}
process.on('unhandledRejection', async (error) => {
  await restoreState()
  console.error(error)
  process.exit(1)
})
const repoRoot = path.resolve(import.meta.dirname, '..')
const scratchRoot = path.join(repoRoot, '.selftest-library')

await call('GET /health', '/health')
await call('GET /overview', '/overview')
await call('GET /assessments', '/assessments')
await call('GET /papers', '/papers')
await call('GET /plan', '/plan')
await call('GET /words', '/words')
await call('GET /resources', '/resources')
await call('GET /cards', '/cards')

await call('POST /profiles', '/profiles', 'POST', { id: scratchId, name: '自检档案', template: 'cet4', examDate: '2026-12-15', libraryRoot: scratchRoot })
await call('POST /profiles/switch', '/profiles/switch', 'POST', { id: scratchId })

const assessment = await call('POST /assessments', '/assessments', 'POST', {
  subject: 'listening', kind: 'weekly', date: '2026-11-30',
  items: [{ type: 'choice', score: 40, full: 50 }, { type: 'calc', score: 20, full: 50 }],
})
const report = await call('GET /assessments/report', '/assessments/report')
const paper = await call('POST /papers', '/papers', 'POST', {
  subject: 'listening', kind: 'weekly', title: '自检听力卷', fullScore: 100,
  sections: [{ name: '一、单选', items: [{ no: 1 }, { no: 2 }] }],
})
if (paper && paper.item) {
  await call('POST /papers/status', '/papers/status', 'POST', { id: paper.item.id, status: 'done' })
  await call('POST /papers/grade', '/papers/grade', 'POST', { id: paper.item.id, totalScore: 78, items: [{ type: 'overall', score: 78, full: 100 }] })
}
const plan1 = await call('POST /plan add', '/plan', 'POST', { addTasks: [{ label: '听力精听 20 分钟' }], reason: '自检' })
if (plan1 && plan1.tasks && plan1.tasks.length > 0) {
  await call('POST /plan toggle', '/plan', 'POST', { toggleTasks: [plan1.tasks[0].id] })
}
const words = await call('POST /words', '/words', 'POST', {
  words: [{ word: 'abandon', meaning: '放弃' }, { word: 'bias', meaning: '偏见' }, { word: 'casual', meaning: '随意的' }],
})
if (words && words.items && words.items[0]) {
  await call('POST /words/mark', '/words/mark', 'POST', { id: words.items[0].id, known: true })
}
await call('POST /resources', '/resources', 'POST', { title: '自检资料', file: '资料/demo.pdf', summary: '摘要' })
await call('POST /cards', '/cards', 'POST', { subject: 'listening', point: '同义替换', title: '听到 but 要当心', body: '转折后常是答案' })
const dictation = await call('POST /export/dictation', '/export/dictation', 'POST', { count: 20 })
const overview2 = await call('GET /overview (after)', '/overview')

await call('POST /profiles/switch back', '/profiles/switch', 'POST', { id: originalActive })
if (originalRoot) await call('POST /settings restore root', '/settings', 'POST', { libraryRoot: originalRoot })

// 自检档案用完即删，别在用户档案列表里留垃圾
let cleaned = false
try {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const home = process.env.DSH_HOME || path.join(process.env.USERPROFILE || '', '.dsh')
  fs.rmSync(path.join(home, 'dsh-study', 'profiles', scratchId), { recursive: true, force: true })
  fs.rmSync(scratchRoot, { recursive: true, force: true })
  cleaned = true
} catch {
  cleaned = false
}

console.log(JSON.stringify({
  scratchId,
  cleaned,
  results,
  failures: results.filter(item => !item.ok).map(item => item.label + ' -> ' + item.detail),
  attainment: report ? report.attainment : null,
  gates: report ? report.gates.map(item => item.label + '=' + item.status) : null,
  dictation: dictation ? { file: dictation.file, words: dictation.words, bytes: dictation.bytes } : null,
  countsAfter: overview2 ? overview2.counts : null,
}, null, 2))
