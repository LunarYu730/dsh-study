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

// 1. 新题默认「可练习」
const added = await service.addQuestions({ subject: 'cs', items: [{ stem: '生命周期测试：1+1 等于几？', options: ['1', '2'], answer: '2', analysis: '1+1=2', kind: 'choice', point: '生命周期测试' }] })
const qid = added.ids[0]
let view = await service.listQuestions({ limit: 10 })
let row = view.items.find(item => item.id === qid)
if (!row || row.lifecycle !== 'practice') throw new Error('新题默认应为可练习：' + JSON.stringify(row && row.lifecycle))
if (view.lifecycleCounts.practice !== 1) throw new Error('生命周期计数不对：' + JSON.stringify(view.lifecycleCounts))

// 2. 停用：生命周期 disabled，正式/练习组卷都不抽
await service.setQuestionLifecycle({ id: qid, status: 'disabled' })
view = await service.listQuestions({ limit: 10 })
row = view.items.find(item => item.id === qid)
if (row.lifecycle !== 'disabled') throw new Error('停用未生效：' + row.lifecycle)
const warnPaper = await service.generateExamPaper({ subjects: ['cs'], auditPolicy: 'warn' })
if (warnPaper.paper.itemCount !== 0) throw new Error('停用题仍被 warn 组卷抽到：' + warnPaper.paper.itemCount)
if (!(warnPaper.paper.disabledCount >= 1)) throw new Error('disabledCount 未统计：' + JSON.stringify({ disabledCount: warnPaper.paper.disabledCount }))

// 3. 待审核：不进入正式卷（verified-only），可回到可练习
await service.setQuestionLifecycle({ id: qid, status: 'pending' })
view = await service.listQuestions({ limit: 10 })
row = view.items.find(item => item.id === qid)
if (row.lifecycle !== 'pending') throw new Error('待审核未生效：' + row.lifecycle)
const strictPaper = await service.generateExamPaper({ subjects: ['cs'], auditPolicy: 'verified-only' })
if (strictPaper.paper.itemCount !== 0) throw new Error('待审核题进入正式卷：' + strictPaper.paper.itemCount)
await service.setQuestionLifecycle({ id: qid, status: 'practice' })

// 4. 内容审核通过（AI 原创，无需来源核验）→ 自动可正式组卷
await service.reviewQuestion({ id: qid, status: 'reviewed' })
view = await service.listQuestions({ limit: 10 })
row = view.items.find(item => item.id === qid)
if (row.lifecycle !== 'eligible') throw new Error('审核后应为可正式组卷：' + row.lifecycle)
const eligiblePaper = await service.generateExamPaper({ subjects: ['cs'], auditPolicy: 'verified-only' })
if (eligiblePaper.paper.itemCount !== 1) throw new Error('正式卷应抽到可正式组卷题：' + eligiblePaper.paper.itemCount)
if (eligiblePaper.paper.disabledCount !== 0) throw new Error('无停用题时 disabledCount 应为 0：' + eligiblePaper.paper.disabledCount)

// 5. 手工不能升到 eligible；未知 id / 非法状态报错
await expectError('bad-lifecycle', () => service.setQuestionLifecycle({ id: qid, status: 'eligible' }))
await expectError('not-found', () => service.setQuestionLifecycle({ id: 'q_not_exist', status: 'disabled' }))
await expectError('missing-id', () => service.setQuestionLifecycle({ status: 'disabled' }))

// 6. 事件留痕
const events = (await service.listEvents({ action: 'question.lifecycle', limit: 10 })).items
if (events.length < 3) throw new Error('生命周期事件不足：' + events.length)

console.log(JSON.stringify({
  defaultLifecycle: 'practice',
  disabled: { lifecycle: row.lifecycle, warnItemCount: warnPaper.paper.itemCount, disabledCount: warnPaper.paper.disabledCount },
  pending: { strictItemCount: strictPaper.paper.itemCount },
  eligible: { lifecycle: 'eligible', strictItemCount: eligiblePaper.paper.itemCount, disabledCount: eligiblePaper.paper.disabledCount },
  lifecycleCounts: view.lifecycleCounts,
  events: events.length,
}, null, 2))
