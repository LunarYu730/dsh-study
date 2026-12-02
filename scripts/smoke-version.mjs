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

const historyFile = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author', 'question_history.jsonl')
function historyEntries () {
  if (!fs.existsSync(historyFile)) return []
  return fs.readFileSync(historyFile, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
}

// 1. 入库新题 = v1，创建留痕
const added = await service.addQuestions({
  subject: 'cs',
  source: { note: '版本化回归' },
  items: [{ stem: 'version 题 1：1KB 等于多少字节？', options: ['100', '1024'], answer: '1024', analysis: '1KB=1024B', kind: 'choice', point: '存储单位' }],
})
const id = added.ids[0]
if (!id) throw new Error('入库没有返回 id')
let rows = (await service.listQuestions({})).items
let row = rows.find(item => item.id === id)
if (row.version !== 1) throw new Error('新题版本应为 1，实际 ' + row.version)
if (historyEntries().filter(entry => entry.action === 'create' && entry.questionId === id).length !== 1) throw new Error('创建历史缺失')

// 2. 审核留痕
await service.reviewQuestion({ id, status: 'reviewed' })
if (!historyEntries().some(entry => entry.action === 'review' && entry.questionId === id)) throw new Error('审核历史缺失')

// 3. 编辑 = 新版本；内容变化 → 审核重置
const edited = await service.editQuestion({ id, stem: 'version 题 1（修订）：1KB 等于多少字节？', answer: '1024' })
if (edited.version !== 2) throw new Error('编辑后版本应为 2，实际 ' + edited.version)
if (edited.auditReset !== true) throw new Error('内容编辑应重置审核')
if (edited.audit.status !== 'unreviewed' || edited.audit.answer !== 'unreviewed') throw new Error('编辑后审核未重置：' + JSON.stringify(edited.audit))
rows = (await service.listQuestions({})).items
row = rows.find(item => item.id === id)
if (row.version !== 2 || !String(row.stem).includes('修订')) throw new Error('列表未显示新版本内容')
const editEntry = historyEntries().filter(entry => entry.action === 'edit' && entry.questionId === id).pop()
if (!editEntry || editEntry.version !== 2 || !editEntry.changed.includes('stem') || editEntry.auditReset !== true) throw new Error('编辑历史不完整：' + JSON.stringify(editEntry))
if (!editEntry.before || !editEntry.after) throw new Error('编辑历史缺少前后值')

// 4. 来源/审核字段不可经编辑修改；无变化/空编辑/不存在 都要拒绝
await expectError('immutable-field', () => service.editQuestion({ id, sourceType: 'official_exam' }))
await expectError('immutable-field', () => service.editQuestion({ id, audit: { status: 'reviewed' } }))
await expectError('no-change', () => service.editQuestion({ id, stem: row.stem }))
await expectError('empty-edit', () => service.editQuestion({ id }))
await expectError('missing-id', () => service.editQuestion({}))
await expectError('not-found', () => service.editQuestion({ id: 'q_不存在', stem: 'x' }))

// 5. 不可变卷快照：题库卷保存题目快照，之后编辑题库不影响历史卷预览
const bank = await service.buildPaperFromBank({ title: '版本快照卷', subject: 'cs', count: 99 })
const paperRow = (await service.listPapers({})).items.find(item => item.id === bank.paper.id)
if (!paperRow || !Array.isArray(paperRow.sections) || paperRow.sections.length === 0) throw new Error('题库卷没有保存 sections 快照')
if (!Array.isArray(paperRow.questionVersions) || paperRow.questionVersions[0].version !== 2) throw new Error('题库卷缺少 questionVersions：' + JSON.stringify(paperRow.questionVersions))
const previewBefore = await service.paperPreview({ id: bank.paper.id })
if (!previewBefore.includes('（修订）')) throw new Error('快照卷预览应包含当前题干')
await service.editQuestion({ id, stem: 'version 题 1（再修订）：KB 换算题' })
const previewAfter = await service.paperPreview({ id: bank.paper.id })
if (previewAfter !== previewBefore) throw new Error('编辑题库后历史卷预览变了（快照不是不可变）')
if (previewAfter.includes('再修订')) throw new Error('历史卷混入了新版本内容')
row = (await service.listQuestions({})).items.find(item => item.id === id)
if (row.version !== 3) throw new Error('第三次编辑后版本应为 3，实际 ' + row.version)

// 6. 蓝图卷也记录 questionVersions
const blueprintPaper = await service.generateExamPaper({ subject: 'cs', title: '版本蓝图卷' })
if (!Array.isArray(blueprintPaper.paper.questionVersions) || blueprintPaper.paper.questionVersions.length !== blueprintPaper.paper.itemCount) {
  throw new Error('蓝图卷 questionVersions 与题数不一致')
}

console.log(JSON.stringify({
  createVersion: 1,
  reviewHistory: true,
  editedVersion: edited.version,
  auditReset: edited.auditReset,
  immutableFields: ['sourceType', 'audit'],
  noChange: true,
  snapshot: { sectionsSaved: true, questionVersion: paperRow.questionVersions[0].version, unchangedAfterEdit: previewAfter === previewBefore },
  latestVersion: row.version,
  blueprintVersions: blueprintPaper.paper.questionVersions.length,
}, null, 2))
