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

// 2. 显式 sourceType 尊重白名单；野值回退推断
const explicit = await service.addQuestions({
  subject: 'math',
  source: { note: '某公开讲义' },
  items: [
    { stem: 'schema 题 3：显式官方真题标记', answer: 'A', analysis: 'z', kind: 'fill', point: 'p2', sourceType: 'official_exam', audit: { answer: 'reviewed' }, points: 2.5 },
    { stem: 'schema 题 4：野值来源类型', answer: 'A', analysis: 'z', kind: 'fill', point: 'p2', sourceType: 'bogus' },
  ],
})
const rows2 = (await service.listQuestions({})).items
const row3 = rows2.find(row => row.stem.startsWith('schema 题 3'))
const row4 = rows2.find(row => row.stem.startsWith('schema 题 4'))
if (row3.sourceType !== 'official_exam') throw new Error('显式白名单来源类型被覆盖')
if (row3.audit.answer !== 'reviewed' || row3.audit.status !== 'unreviewed') throw new Error('显式 audit 字段应保留')
if (row3.points !== 2.5) throw new Error('points 2.5 应保留')
if (row4.sourceType !== 'public_practice') throw new Error('野值 sourceType 应按备注推断为公开练习：' + row4.sourceType)

// 3.5 近似重复：3-gram Jaccard ≥0.6 只报告不拦截（题干微调仍入库）
const nearDup = await service.addQuestions({
  subject: 'cs',
  items: [{ stem: 'schema 题 1：CPU 的中文名称是', answer: 'A', analysis: 'x', kind: 'choice', point: 'p1' }],
})
if (nearDup.added !== 1) throw new Error('近似重复不应被拦截：' + JSON.stringify(nearDup))
if (!Array.isArray(nearDup.similar) || nearDup.similar.length === 0) throw new Error('近似重复未被报告：' + JSON.stringify(nearDup))
if (nearDup.similar[0].id !== row1.id) throw new Error('近似重复匹配到的不是题 1：' + JSON.stringify(nearDup.similar))

// 3.6 迁移预演/执行：apply 前先备份；不丢题
const dry = await service.migrateQuestions({})
if (dry.dryRun !== true || dry.total !== 5) throw new Error('迁移预演不对：' + JSON.stringify(dry))
const applied = await service.migrateQuestions({ apply: true })
if (!applied.backup) throw new Error('apply 前没有备份')
const stat = await fs.stat(applied.backup).catch(() => null)
if (!stat || !stat.isFile()) throw new Error('备份文件不存在：' + applied.backup)
const after = await service.listQuestions({})
if (after.total !== 5) throw new Error('迁移后题数变化：' + after.total)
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
  explicitType: row3.sourceType,
  wildTypeFallback: row4.sourceType,
  noSourceType: row5.sourceType,
  nearDuplicate: { reported: nearDup.similar.length, matchedId: nearDup.similar[0] && nearDup.similar[0].id, notBlocked: nearDup.added === 1 },
  sameStemDifferentPassage: sameStem.added,
  migrate: { dryRun: dry.dryRun, total: dry.total, backupAfterApply: !!applied.backup },
}, null, 2))
