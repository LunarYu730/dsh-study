import fs from 'node:fs/promises'
import { createStudyService } from '../lib/service.js'

const quiet = { info() {}, warn() {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot: process.argv[2] } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

// 1. 入库：sourceType 由来源备注推断；audit 默认未审核；难度越界夹到 1..5；points 省略为 null
const added = await service.addQuestions({
  subject: 'cs',
  source: { note: 'AI 生成练习，用于回归' },
  items: [
    { stem: 'schema 题 1：CPU 的中文名称是什么？', options: ['A'], answer: 'A', analysis: 'x', kind: 'choice', difficulty: 9, point: 'p1' },
    { stem: 'schema 题 2：1TB 等于多少 GB？', options: ['B'], answer: 'B', analysis: 'y', kind: 'choice', difficulty: 1, point: 'p1' },
    { stem: '', options: ['C'], answer: 'C', kind: 'choice' }, // 空题干应被跳过
    { stem: 'schema 题 2：1TB 等于多少 GB？', options: ['B'], answer: 'B', analysis: 'y', kind: 'choice', point: 'p1' }, // 同题干重复
  ],
})
if (added.added !== 2 || added.duplicates !== 1 || added.dropped !== 1) throw new Error('入库/去重/跳过数量不对：' + JSON.stringify(added))
const rows = (await service.listQuestions({})).items
const row1 = rows.find(row => row.stem.startsWith('schema 题 1'))
if (row1.sourceType !== 'ai_generated') throw new Error('来源推断失败：' + row1.sourceType)
if (row1.audit.status !== 'unreviewed' || row1.audit.answer !== 'unreviewed') throw new Error('默认审核状态应为未审核')
if (row1.difficulty !== 5) throw new Error('难度 9 应夹到 5，实际 ' + row1.difficulty)
if (row1.points !== null) throw new Error('省略 points 应为 null')
if (row1.sourceMeta.title !== 'AI 生成练习，用于回归') throw new Error('sourceMeta.title 应回填来源备注')
if (!row1.sourceVerify || row1.sourceVerify.status !== 'unverified') throw new Error('新题来源核验默认必须是 unverified')

// 2. 负向：伪造官方来源 / 伪造审核字段必须被服务端拒绝或降级
const explicit = await service.addQuestions({
  subject: 'math',
  source: { note: '某公开讲义' },
  items: [
    { stem: 'schema 题 3：显式官方真题标记', answer: 'A', analysis: 'z', kind: 'fill', point: 'p2', sourceType: 'official_exam', audit: { answer: 'reviewed', status: 'reviewed' }, points: 2.5 },
    { stem: 'schema 题 4：野值来源类型', answer: 'A', analysis: 'z', kind: 'fill', point: 'p2', sourceType: 'bogus' },
  ],
})
const rows2 = (await service.listQuestions({})).items
const row3 = rows2.find(row => row.stem.startsWith('schema 题 3'))
const row4 = rows2.find(row => row.stem.startsWith('schema 题 4'))
if (row3.sourceType === 'official_exam') throw new Error('新题不得凭显式字段成为 official_exam')
if (row3.sourceType !== 'unknown') throw new Error('伪造 official_exam 应降级为 unknown，实际 ' + row3.sourceType)
if (row3.audit.answer !== 'unreviewed' || row3.audit.status !== 'unreviewed') throw new Error('显式 audit 字段必须被忽略，新题一律未审核')
if (!row3.sourceVerify || row3.sourceVerify.status !== 'unverified') throw new Error('伪造记录来源核验也必须保持 unverified')
if (row3.points !== 2.5) throw new Error('points 2.5 应保留')
if (row4.sourceType !== 'public_practice') throw new Error('野值 sourceType 应按备注推断为公开练习：' + row4.sourceType)

// 2.1 备注含「官方真题」不得自动推断为 official_exam
const claim = await service.addQuestions({
  subject: 'cs',
  source: { note: '2026 安徽专升本官方真题（未核验）' },
  items: [{ stem: 'schema 题 6：官方真题标题测试', answer: 'A', analysis: 'z', kind: 'choice', point: 'p3' }],
})
const row6 = (await service.listQuestions({})).items.find(row => row.stem.startsWith('schema 题 6'))
if (row6.sourceType === 'official_exam') throw new Error('备注含「官方真题」不得自动成为 official_exam')
if (row6.sourceType !== 'unknown') throw new Error('备注声称官方的题应为 unknown，实际 ' + row6.sourceType)

// 2.2 显式 official_exam + 完整证据字段，仍不能直接入库为官方真题（必须走人工来源核验）
const evidenceAttempt = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: 'schema 题 7：带证据的官方来源', answer: 'A', analysis: 'z', kind: 'choice', point: 'p3',
    sourceType: 'official_exam',
    sourceMeta: { title: '某考试院真题', publisher: '某省考试院', url: 'https://example.edu/exam.pdf', examYear: '2026' },
  }],
})
const row7 = (await service.listQuestions({})).items.find(row => row.stem.startsWith('schema 题 7'))
if (row7.sourceType === 'official_exam') throw new Error('入库时不得直接成为官方真题，必须走人工来源核验')
if (!row7.sourceMeta || row7.sourceMeta.title !== '某考试院真题' || row7.sourceMeta.url !== 'https://example.edu/exam.pdf') throw new Error('来源元数据应保留（但类型降级）')

// 3.5 近似重复：3-gram Jaccard ≥0.6 只报告不拦截（题干微调仍入库）
const nearDup = await service.addQuestions({
  subject: 'cs',
  items: [{ stem: 'schema 题 1：CPU 的中文名称是', answer: 'A', analysis: 'x', kind: 'choice', point: 'p1' }],
})
if (nearDup.added !== 1) throw new Error('近似重复不应被拦截：' + JSON.stringify(nearDup))
if (!Array.isArray(nearDup.similar) || nearDup.similar.length === 0) throw new Error('近似重复未被报告：' + JSON.stringify(nearDup))
if (nearDup.similar[0].id !== row1.id) throw new Error('近似重复匹配到的不是题 1：' + JSON.stringify(nearDup.similar))

// 3.6 迁移预演/执行：apply 前先备份；不丢题；dry-run 统计官方声明
const dry = await service.migrateQuestions({})
if (dry.dryRun !== true || dry.total !== 7) throw new Error('迁移预演不对：' + JSON.stringify(dry))
if (typeof dry.officialClaimWithoutEvidence !== 'number') throw new Error('迁移预演缺少 officialClaimWithoutEvidence 统计')
const applied = await service.migrateQuestions({ apply: true })
if (!applied.backup) throw new Error('apply 前没有备份')
const stat = await fs.stat(applied.backup).catch(() => null)
if (!stat || !stat.isFile()) throw new Error('备份文件不存在：' + applied.backup)
const after = await service.listQuestions({})
if (after.total !== 7) throw new Error('迁移后题数变化：' + after.total)
if (!after.items.every(row => ['unreviewed', 'reviewed', 'disputed'].includes(row.audit.status))) throw new Error('迁移后 audit 不合法')

// 4.5 同题干不同阅读材料：视为不同题（去重哈希含材料）
const sameStem = await service.addQuestions({
  subject: 'english',
  items: [
    { stem: '同题干不同材料：这篇短文主要讲了什么？', passage: 'Passage A: Online learning requires strong self-discipline.', answer: 'A', analysis: 'x', kind: 'reading', point: '阅读理解' },
    { stem: '同题干不同材料：这篇短文主要讲了什么？', passage: 'Passage B: Bicycles are a cheap and clean way to commute.', answer: 'B', analysis: 'y', kind: 'reading', point: '阅读理解' },
  ],
})
if (sameStem.added !== 2) throw new Error('同题干不同材料应入库 2 题：' + JSON.stringify(sameStem))

// 4.6 人工复核队列：sort=risk 时来源未知/用户上传/待核验排在 AI 原创前
const riskSorted = await service.listQuestions({ sort: 'risk' })
if (riskSorted.sort !== 'risk') throw new Error('风险排序标记缺失')
const aiIndex = riskSorted.items.findIndex(row => row.sourceType === 'ai_generated')
if (aiIndex === -1) throw new Error('风险排序结果缺少 AI 原创题')
if (aiIndex === 0) throw new Error('AI 原创不应排在风险队列最前')
const riskHead = riskSorted.items.slice(0, aiIndex).map(row => row.sourceType)
if (riskHead.includes('ai_generated')) throw new Error('AI 原创不应排在风险队列前面：' + JSON.stringify(riskHead))

// 4. 非法输入分支 + 无来源备注的新题应为 unknown
await expectError('empty', () => service.addQuestions({ subject: 'cs', items: [] }))
const noSource = await service.addQuestions({
  subject: 'cs',
  items: [{ stem: 'schema 题 5：没有任何来源备注的题', answer: 'A', analysis: 'z', kind: 'choice', point: 'p3' }],
})
const row5 = (await service.listQuestions({})).items.find(row => row.stem.startsWith('schema 题 5'))
if (row5.sourceType !== 'unknown') throw new Error('无来源备注应为 unknown：' + row5.sourceType)
if (row5.sourceMeta.title !== null) throw new Error('无来源备注 sourceMeta.title 应为 null')

console.log(JSON.stringify({
  added: added.added,
  duplicates: added.duplicates,
  dropped: added.dropped,
  inferredType: row1.sourceType,
  clampedDifficulty: row1.difficulty,
  forgedOfficialDowngraded: row3.sourceType,
  forgedAuditIgnored: row3.audit,
  claimedByNote: row6.sourceType,
  explicitWithEvidence: row7.sourceType,
  wildTypeFallback: row4.sourceType,
  noSourceType: row5.sourceType,
  sourceVerifyDefault: row1.sourceVerify.status,
  nearDuplicate: { reported: nearDup.similar.length, matchedId: nearDup.similar[0] && nearDup.similar[0].id, notBlocked: nearDup.added === 1 },
  sameStemDifferentPassage: sameStem.added,
  migrate: { dryRun: dry.dryRun, total: dry.total, officialClaimWithoutEvidence: dry.officialClaimWithoutEvidence, backupAfterApply: !!applied.backup },
}, null, 2))
