import fs from 'node:fs'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

// 造数据：总结性低分（门槛未达）+ 12 道到期错题（积压 + 薄弱点）+ 13 项未完成任务（过载）
await service.addAssessment({ subject: 'cs', kind: 'phase', date: '2026-12-01', items: [{ type: 'calc', score: 60, full: 130 }] })
const profileDir = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author')
const mistakes = []
for (let index = 0; index < 12; index += 1) {
  mistakes.push({
    id: 'm_plan_' + index,
    subject: 'cs',
    point: '数制转换',
    stem: '自适应测试题 ' + index,
    verdict: 'marked-wrong',
    errorReason: 'calc',
    status: 'done',
    review: { stage: 0, nextAt: '2026-11-30' },
  })
}
fs.writeFileSync(path.join(profileDir, 'mistakes.jsonl'), mistakes.map(row => JSON.stringify(row)).join('\n') + '\n', 'utf8')
await service.adjustPlan({ addTasks: Array.from({ length: 13 }, (_, index) => ({ label: '过载任务 ' + index, subject: 'cs' })), reason: '准备过载' })

// 1. 生成建议：门槛 / 积压 / 薄弱点 / 事件偏少 / 过载
const view = await service.planAdaptive()
const types = view.suggestions.map(item => item.type)
for (const want of ['gate', 'backlog', 'weak', 'inactive', 'overload']) {
  if (!types.includes(want)) throw new Error('缺少建议类型 ' + want + '，实际：' + types.join(','))
}
if (view.snapshot.dueMistakes !== 12) throw new Error('到期错题数不对：' + view.snapshot.dueMistakes)
if (!view.line.includes('自适应建议')) throw new Error('提示行不对：' + view.line)
for (const item of view.suggestions) {
  if (!item.reason || item.reason.length < 10) throw new Error('建议缺可解释理由：' + JSON.stringify(item))
}

// 2. 接受「门槛」建议：任务 +1，写调整记录与事件
const gateSuggestion = view.suggestions.find(item => item.type === 'gate')
const beforeTasks = (await service.loadPlan()).tasks.length
const applied = await service.applyPlanAdaptive({ id: gateSuggestion.id, accept: true })
if (!applied.applied) throw new Error('接受建议失败：' + JSON.stringify(applied))
const afterPlan = await service.loadPlan()
if (afterPlan.tasks.length !== beforeTasks + 1) throw new Error('接受后任务数未 +1：' + beforeTasks + ' -> ' + afterPlan.tasks.length)
if (!afterPlan.tasks.some(task => task.label.includes(gateSuggestion.title.replace('补门槛：', '')))) throw new Error('未找到新增任务')
if (!afterPlan.adjustments.some(item => String(item.reason).includes('接受自适应建议'))) throw new Error('缺接受调整记录')
const applyEvents = (await service.listEvents({ action: 'plan.adaptive.apply', limit: 5 })).items
if (applyEvents.length !== 1 || applyEvents[0].entityId !== gateSuggestion.id) throw new Error('接受事件未记录')

// 3. 忽略「薄弱点」建议：不新增任务，但留痕
const view2 = await service.planAdaptive()
const weakSuggestion = view2.suggestions.find(item => item.type === 'weak')
const tasksBeforeDismiss = (await service.loadPlan()).tasks.length
const dismissed = await service.applyPlanAdaptive({ id: weakSuggestion.id, accept: false })
if (dismissed.applied) throw new Error('忽略不应 applied')
const planAfterDismiss = await service.loadPlan()
if (planAfterDismiss.tasks.length !== tasksBeforeDismiss) throw new Error('忽略不应改任务数')
const rejected = planAfterDismiss.adjustments.filter(item => item.rejected === weakSuggestion.id)
if (rejected.length !== 1 || !String(rejected[0].reason).includes('忽略自适应建议')) throw new Error('缺忽略留痕：' + JSON.stringify(rejected))
const dismissEvents = (await service.listEvents({ action: 'plan.adaptive.dismiss', limit: 5 })).items
if (dismissEvents.length !== 1) throw new Error('忽略事件未记录')

// 4. 校验：缺 id / 过期建议
await expectError('missing-id', () => service.applyPlanAdaptive({ accept: true }))
await expectError('no-suggestion', () => service.applyPlanAdaptive({ id: 'sug_not_exist', accept: true }))

console.log(JSON.stringify({
  suggestionTypes: types,
  snapshot: view.snapshot,
  accepted: { id: gateSuggestion.id, tasksBefore: beforeTasks, tasksAfter: afterPlan.tasks.length, adjustment: afterPlan.adjustments.filter(item => String(item.reason).includes('接受'))[0].reason },  dismissed: { id: weakSuggestion.id, rejectedRecorded: rejected.length, adjustment: rejected[0].reason },
  events: { apply: applyEvents.length, dismiss: dismissEvents.length },
}, null, 2))
