import fs from 'node:fs'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

// 隔离测试档案：独立 profile + 独立 libraryRoot，绝不影响 author 真实档案
const home = process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.env.HOME || '', '.dsh')
const libraryRoot = path.join(home, 'dsh-study', 'e2e-r2-library')
const service = createStudyService({ logger: { info () {}, warn () {} }, config: { profileId: 'e2e-r2', libraryRoot } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

const results = {}

// 种子数据（只建一次）
const existing = await service.listQuestions({})
if (existing.total === 0) {
  await service.addQuestions({
    subject: 'english',
    source: { note: 'E2E 测试数据：AI 生成练习（隔离档案）' },
    items: [
      { stem: 'E2E en choice 1', options: ['A', 'B', 'C', 'D'], answer: 'A', analysis: 'x', kind: 'choice', point: 'p' },
      { stem: 'E2E en reading 1', passage: 'E2E passage text for reading.', options: ['A', 'B', 'C', 'D'], answer: 'B', analysis: 'y', kind: 'reading', point: 'p' },
      { stem: 'E2E en translation 1', options: [], answer: '翻译', analysis: 'z', kind: 'translation', point: 'p' },
    ],
  })
  await service.addQuestions({
    subject: 'cs',
    source: { note: 'E2E 测试数据：AI 生成练习（隔离档案）' },
    items: [
      { stem: 'E2E cs choice 1', options: ['A', 'B', 'C', 'D'], answer: 'A', analysis: 'x', kind: 'choice', point: 'p' },
      { stem: 'E2E cs judge 1', options: [], answer: '对', analysis: 'x', kind: 'judge', point: 'p' },
    ],
  })
}

// E04/E05: 伪造官方来源 + 伪造审核字段必须被拒绝/降级；E03: 新题默认值
const forged = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: 'E2E forged official', options: ['A'], answer: 'A', analysis: 'x', kind: 'choice', point: 'p',
    sourceType: 'official_exam',
    sourceMeta: { title: 'E2E 声称官方原件', publisher: 'E2E 机构', url: 'https://example.edu/e2e.pdf', examYear: '2026' },
    audit: { answer: 'reviewed', status: 'reviewed' },
  }],
})
const findRow = async stem => (await service.listQuestions({})).items.find(row => row.stem === stem)
const forgedRow = await findRow('E2E forged official')
results.E03 = { added: forged.added, sourceVerify: forgedRow.sourceVerify.status, audit: forgedRow.audit.status }
results.E04 = { sourceType: forgedRow.sourceType, downgraded: forgedRow.sourceType === 'unknown', note: forgedRow.source.note }
results.E05 = { auditIgnored: forgedRow.audit.status === 'unreviewed' && forgedRow.audit.answer === 'unreviewed' }

// E06: 只审核答案 → 部分审核
await service.reviewQuestion({ id: forgedRow.id, answer: 'reviewed' })
const partialRow = await findRow('E2E forged official')
results.E06 = { status: partialRow.audit.status, answer: partialRow.audit.answer, analysis: partialRow.audit.analysis, partial: partialRow.audit.status !== 'reviewed' }
// E07: 审核解析后再整体已审核
await service.reviewQuestion({ id: forgedRow.id, analysis: 'reviewed' })
await service.reviewQuestion({ id: forgedRow.id, status: 'reviewed' })
const reviewedRow = await findRow('E2E forged official')
results.E07 = { status: reviewedRow.audit.status, answer: reviewedRow.audit.answer, analysis: reviewedRow.audit.analysis }
// 一致性拒绝：status=reviewed 但显式 answer=unreviewed
await expectError('inconsistent-audit', () => service.reviewQuestion({ id: forgedRow.id, status: 'reviewed', answer: 'unreviewed' }))

// E08: 人工来源核验（证据齐全才通过；历史可追溯）
await expectError('evidence-incomplete', () => service.reviewSource({ id: forgedRow.id, status: 'verified', official: true }))
const verified = await service.reviewSource({
  id: forgedRow.id,
  status: 'verified',
  official: true,
  evidence: { institution: 'E2E 考试院', examYear: '2026', title: 'E2E 官方原件', url: 'https://example.edu/e2e.pdf', fetchedAt: '2026-12-02' },
  note: 'E2E 人工核验来源',
})
results.E08 = { status: verified.sourceVerify.status, sourceType: verified.sourceType, by: verified.sourceVerify.by, history: verified.sourceVerify.history.length }

// E10: 严格模式缺口 → 409 且不新增试卷
const papersBefore = (await service.listPapers({})).items.length
try {
  await service.generateExamPaper({ strict: true, title: 'E2E 严格缺口卷' })
  results.E10 = { threw: false }
} catch (error) {
  results.E10 = { threw: true, code: error.code, message: String(error.message).slice(0, 120), papersBefore, papersAfter: (await service.listPapers({})).items.length }
}

// E11: 单科（英语）非严格组卷：不跨科目、题数分值自洽
const english = await service.generateExamPaper({ subject: 'english', title: 'E2E 英语单科卷' })
results.E11 = { itemCount: english.paper.itemCount, gapCount: english.paper.gapCount, realScore: english.paper.realScore, fullScore: english.paper.fullScore, policy: english.paper.auditPolicy, unreviewed: english.paper.unreviewedCount }

// E12: 预览字段完整（含材料、来源核验、内容审核）
const previewHtml = await service.paperPreview({ id: english.paper.id })
results.E12 = {
  stem: previewHtml.includes('E2E en choice 1'),
  passage: previewHtml.includes('E2E passage text'),
  sourceVerifyLabel: previewHtml.includes('来源核验：'),
  contentAuditLabel: previewHtml.includes('内容审核：'),
}

// E13: Word 落盘
const docxPath = path.join(libraryRoot, english.paper.file)
results.E13 = { file: english.paper.file, exists: fs.existsSync(docxPath), bytes: fs.existsSync(docxPath) ? fs.statSync(docxPath).size : 0 }

// E14 + E15: 备份 → 删除（自动备份）→ 隔离恢复；E16: 刷新持久化
const beforeBackup = (await service.listQuestions({})).total
const exported = await service.exportBackup()
const csRow = await findRow('E2E cs choice 1')
const removed = await service.removeQuestion({ id: csRow.id })
const afterRemove = (await service.listQuestions({})).total
await service.restoreBackup({ file: exported.file })
const afterRestore = (await service.listQuestions({})).total
results.E14 = { before: beforeBackup, afterRemove, afterRestore, ok: afterRestore === beforeBackup }
results.E15 = { autoBackup: !!removed.backup, removedId: removed.id }
const persisted = await findRow('E2E forged official')
results.E16 = { total: (await service.listQuestions({})).total, forgedStatus: persisted.audit.status, forgedSourceType: persisted.sourceType }

const report = {
  generatedAt: new Date().toISOString(),
  profile: 'e2e-r2',
  libraryRoot,
  results,
}
const outFile = path.resolve(import.meta.dirname, '..', 'audit', '第二轮E2E-API证据.json')
fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
