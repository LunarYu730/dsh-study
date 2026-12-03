#!/usr/bin/env node
/**
 * Phase 5 验收脚本：对运行中的插件做只读回归（不改任何数据）。
 * 用法：node scripts/acceptance.mjs [baseUrl]
 * 默认 http://127.0.0.1:55319
 */
import { readFileSync } from 'node:fs'

const BASE = (process.argv[2] || process.env.DSH_STUDY_BASE || 'http://127.0.0.1:55319').replace(/\/$/, '')
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const checks = [
  ['健康检查', '/dsh-study/api/health', (body) => body.ok === true && typeof body.version === 'string'],
  ['档案列表', '/dsh-study/api/profiles', (body) => body.ok === true && Array.isArray(body.items || body.profiles || []) !== false],
  ['总览', '/dsh-study/api/overview', (body) => body.ok === true],
  ['今天', '/dsh-study/api/today', (body) => body.ok === true && Array.isArray(body.tasks)],
  ['全局搜索', '/dsh-study/api/search?q=' + encodeURIComponent('补码'), (body) => body.ok === true && Array.isArray(body.groups)],
  ['计划', '/dsh-study/api/plan', (body) => body.ok === true],
  ['计划自适应', '/dsh-study/api/plan/adaptive', (body) => body.ok === true],
  ['冲刺', '/dsh-study/api/sprint', (body) => body.ok === true],
  ['单词', '/dsh-study/api/words?limit=1', (body) => body.ok === true],
  ['单词配置', '/dsh-study/api/words/config', (body) => body.ok === true],
  ['练习', '/dsh-study/api/practice', (body) => body.ok === true],
  ['错题', '/dsh-study/api/mistakes?limit=1', (body) => body.ok === true],
  ['题库', '/dsh-study/api/questions?limit=1', (body) => body.ok === true && typeof body.total === 'number'],
  ['资料', '/dsh-study/api/resources', (body) => body.ok === true],
  ['知识卡', '/dsh-study/api/cards?limit=1', (body) => body.ok === true],
  ['测评列表', '/dsh-study/api/assessments?limit=1', (body) => body.ok === true],
  ['测评报告', '/dsh-study/api/assessments/report', (body) => body.ok === true],
  ['试卷', '/dsh-study/api/papers', (body) => body.ok === true],
  ['学习事件', '/dsh-study/api/events?days=7&limit=3', (body) => body.ok === true],
  ['学习指标', '/dsh-study/api/metrics?days=7', (body) => body.ok === true],
  ['生词本', '/dsh-study/api/lexicon', (body) => body.ok === true],
  ['待确认任务', '/dsh-study/api/tasks', (body) => body.ok === true],
]

const results = []
for (const [name, pathname, validate] of checks) {
  const started = Date.now()
  try {
    const response = await fetch(BASE + pathname, { headers: { accept: 'application/json' } })
    const text = await response.text()
    let body = null
    try { body = JSON.parse(text) } catch { body = null }
    const ms = Date.now() - started
    if (!response.ok) throw new Error('HTTP ' + response.status)
    if (body === null) throw new Error('不是 JSON')
    if (!validate(body)) throw new Error('返回结构不符')
    results.push({ name, pathname, ok: true, ms, note: body.line || (body.version ? 'v' + body.version : '') })
  } catch (error) {
    results.push({ name, pathname, ok: false, ms: Date.now() - started, note: error && error.message ? error.message : String(error) })
  }
}

const failed = results.filter(item => !item.ok)
for (const item of results) {
  console.log((item.ok ? 'PASS' : 'FAIL') + '  ' + String(item.ms).padStart(5) + 'ms  ' + item.name + (item.note ? '  · ' + String(item.note).slice(0, 60) : ''))
}
console.log('')
console.log('通过 ' + (results.length - failed.length) + '/' + results.length + ' · 版本 ' + pkg.version + ' · 基址 ' + BASE)
if (failed.length > 0) {
  console.log('失败项：' + failed.map(item => item.name + '（' + item.note + '）').join('；'))
  process.exit(1)
}
