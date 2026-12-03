/**
 * smoke：统一收件箱（ROI 4 · P1 轻量版）
 * 用法：node scripts/smoke-inbox.mjs <libraryRoot>
 * 覆盖：空档案 empty===true；造 5 类待办后类型/计数/total/line/samples 正确；
 *       收件箱只读（连续读两次结果一致，且不写 config.json）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'
import { readJsonl, writeJsonl } from '../lib/store.js'
import { wordsFileOf } from '../lib/service-files.js'
import { isoDay } from '../lib/records.js'
import { configFile } from '../lib/paths.js'

// 安全阀：没显式给 DSH_HOME 时用临时目录，避免把造的数据写进真实档案
if (!process.env.DSH_HOME || process.env.DSH_HOME.trim() === '') {
  process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-study-inbox-home-'))
}

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
if (!libraryRoot) throw new Error('缺少 libraryRoot 参数：node scripts/smoke-inbox.mjs <libraryRoot>')
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

const assert = (condition, message) => { if (!condition) throw new Error(message) }

// 1) 空档案：收件箱应为空
const empty = await service.inbox()
assert(empty.ok === true, 'inbox 未 ok')
assert(empty.empty === true, '空档案应为 empty：' + JSON.stringify(empty.items))
assert(empty.items.length === 0 && empty.total === 0, '空档案 items/total 应为 0')
assert(empty.line === '收件箱清空，按计划推进即可', '空档案 line 不对：' + empty.line)
assert(/^\d{4}-\d{2}-\d{2}$/.test(empty.date), 'date 格式不对：' + empty.date)

// 2) 造数据：待确认错题（pending）+ 到期单词 + 逾期计划任务 + 新资料 + 未达门槛
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const imagePath = path.join(os.tmpdir(), 'dsh-study-inbox-' + process.pid + '.png')
fs.writeFileSync(imagePath, PNG_1X1)
const imported = await service.importImages({ subject: 'cs', images: [{ path: imagePath }] })
fs.rmSync(imagePath, { force: true })
assert(imported.wrote === 1, '错题图未归档：' + JSON.stringify(imported))

const added = await service.addWords({ words: [{ word: 'inbox', meaning: '收件箱' }] })
assert(added.added === 1, '单词未写入：' + JSON.stringify(added))
// addWords 默认 nextAt=明天；改成今天，验证「到期单词」口径
const health = await service.health()
const wordFile = wordsFileOf(health.profileId)
const wordRows = await readJsonl(wordFile)
const today = isoDay(0)
await writeJsonl(wordFile, wordRows.map(row => ({ ...row, nextAt: today, stage: 0 })))

const plan = await service.adjustPlan({ addTasks: [{ label: '收件箱逾期任务', date: '2020-01-01' }], reason: 'smoke' })
assert(Array.isArray(plan.tasks) && plan.tasks.length === 1, '计划任务未写入：' + JSON.stringify(plan))
await service.addResource({ title: '收件箱新资料', subject: 'cs', summary: 'smoke' })
await service.addAssessment({ subject: 'cs', kind: 'phase', items: [{ type: 'choice', score: 30, full: 100 }], totalScore: 30, fullScore: 100 })

// 3) 聚合结果
const view = await service.inbox()
const byType = new Map(view.items.map(item => [item.type, item]))
for (const [type, count] of [['mistakes', 1], ['words', 1], ['plan', 1], ['resources', 1], ['assessments', 1]]) {
  const item = byType.get(type)
  assert(item, '缺待办类型：' + type + '，实际：' + view.items.map(i => i.type).join(','))
  assert(item.count === count, type + ' 计数不对：' + item.count)
  assert(item.tab && item.action && item.title && item.detail, type + ' 缺字段：' + JSON.stringify(item))
}
assert(!byType.has('review'), '不该出现到期错题（新错题复习在明天）')
assert(view.items.every(item => item.count > 0), '不应返回 0 计数类别')
assert(view.total === view.items.reduce((sum, item) => sum + item.count, 0), 'total 不等于各项和')
assert(view.empty === false, '有数据时 empty 应为 false')
assert(view.line === '5 类待处理，共 5 项', 'line 不对：' + view.line)

// samples：最多 3 条，字段按类型
const pendingItem = byType.get('mistakes')
assert(Array.isArray(pendingItem.samples) && pendingItem.samples.length === 1 && pendingItem.samples[0].id, '待确认错题缺 samples')
const planItem = byType.get('plan')
assert(planItem.samples.length === 1 && planItem.samples[0].label === '收件箱逾期任务', '计划 samples 不对')
const resourceItem = byType.get('resources')
assert(resourceItem.samples.length === 1 && resourceItem.samples[0].title === '收件箱新资料', '资料 samples 不对')

// 4) 只读：连读两次结果一致，且不写 config.json
const cfgBefore = fs.existsSync(configFile()) ? fs.readFileSync(configFile(), 'utf8') : null
const again = await service.inbox()
const cfgAfter = fs.existsSync(configFile()) ? fs.readFileSync(configFile(), 'utf8') : null
assert(JSON.stringify(again.items) === JSON.stringify(view.items), 'inbox 两次结果不一致')
assert(again.total === view.total, 'inbox 两次 total 不一致')
assert(cfgBefore === cfgAfter, 'inbox 不应写 config.json')

console.log(JSON.stringify({
  ok: true,
  empty: empty.empty,
  items: view.items.map(item => item.type + ':' + item.count),
  total: view.total,
  line: view.line,
  samples: { mistakes: pendingItem.samples.length, plan: planItem.samples.length, resources: resourceItem.samples.length },
}))
