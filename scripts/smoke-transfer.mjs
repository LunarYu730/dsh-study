/**
 * P3-2 题目/试卷 JSON/CSV 导入导出：
 * - 导出保留来源/审核/rubric/数学/计算机/C 语言字段；CSV 带 BOM、可被再导入
 * - 导入默认预演（不写）；apply=true 才写入；去重、错误行、官方真题降级、审核重置
 */
import fs from 'node:fs/promises'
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

// 1. 导出：JSON 保留 rubric / math 等字段
await service.addQuestions({
  subject: 'cs',
  items: [
    { stem: '导出测试：1+1 等于（ ）', kind: 'choice', options: ['1', '2', '3'], answer: '2', analysis: '1+1=2。', point: '测试', sourceType: 'ai_generated' },
    { stem: '导出测试：2+2 等于（ ）', kind: 'choice', options: ['2', '3', '4'], answer: '4', analysis: '2+2=4。', point: '测试' },
  ],
})
await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '导出测试：求 f(x)=2x-1 在 x=2 的值。',
    kind: 'calc',
    answer: '3',
    analysis: '2*2-1=3。',
    math: { answerExpr: '2x-1', samples: [{ x: 2, expected: 3 }] },
    rubric: [{ point: '结果正确', points: 2 }],
  }],
})
const exportedJson = await service.exportQuestions({ format: 'json' })
if (!exportedJson.file.endsWith('.json')) throw new Error('JSON 导出文件名不对：' + exportedJson.file)
const jsonFile = path.join(libraryRoot, exportedJson.file)
const exportedRows = JSON.parse(await fs.readFile(jsonFile, 'utf8'))
if (!Array.isArray(exportedRows) || exportedRows.length !== 3) throw new Error('JSON 导出数量不对：' + exportedRows.length)
const mathRow = exportedRows.find(row => row.subject === 'math')
if (!mathRow || !mathRow.math || !mathRow.rubric) throw new Error('JSON 导出丢了 math/rubric 字段：' + JSON.stringify(mathRow))

// 2. CSV 导出：带 BOM/表头，含结构化字段
const exportedCsv = await service.exportQuestions({ format: 'csv' })
const csvText = await fs.readFile(path.join(libraryRoot, exportedCsv.file), 'utf8')
if (!csvText.startsWith('\ufeff')) throw new Error('CSV 缺少 UTF-8 BOM')
if (!csvText.includes('stem') || !csvText.includes('rubric') || !csvText.includes('math')) throw new Error('CSV 表头缺字段')

// 3. 导入预演：重复 + 可导入（官方真题降级）+ 错误行
const importPayload = [
  { subject: 'cs', kind: 'choice', stem: '导出测试：1+1 等于（ ）', options: ['1', '2', '3'], answer: '2', analysis: '1+1=2。' },
  { subject: 'cs', kind: 'choice', stem: '导入测试：3+3 等于（ ）', options: ['5', '6', '7'], answer: '6', analysis: '3+3=6。', sourceType: 'official_exam', rubric: [{ point: '答案', points: 1 }] },
  { subject: 'cs', kind: 'choice', stem: '', options: [], answer: '1' },
]
let dry = await service.importQuestions({ format: 'json', text: JSON.stringify(importPayload), apply: false })
if (dry.parsed !== 3 || dry.valid !== 1 || dry.duplicates !== 1 || dry.invalid !== 1 || dry.added !== 0) {
  throw new Error('预演统计不对：' + JSON.stringify(dry))
}
if (dry.officialDemoted !== 1) throw new Error('官方真题应提示降级：' + dry.officialDemoted)
const bankAfterDry = await service.listQuestions({ limit: 100 })
if (bankAfterDry.total !== 3) throw new Error('预演不应写题库：' + bankAfterDry.total)

// 4. 导入写入：审核重置、官方降级、rubric 保留
const applied = await service.importQuestions({ format: 'json', text: JSON.stringify(importPayload), apply: true })
if (applied.added !== 1) throw new Error('导入写入数量不对：' + JSON.stringify(applied))
const bank = await service.listQuestions({ limit: 100 })
const importedRow = bank.items.find(item => item.stem === '导入测试：3+3 等于（ ）')
if (!importedRow) throw new Error('导入的题不在题库')
if (importedRow.sourceType !== 'unknown' || importedRow.audit.status !== 'unreviewed') throw new Error('导入未重置来源/审核：' + JSON.stringify({ sourceType: importedRow.sourceType, audit: importedRow.audit }))
if (!importedRow.rubric || importedRow.rubric.length !== 1) throw new Error('导入丢了 rubric：' + JSON.stringify(importedRow.rubric))

// 5. CSV 导入：带逗号/引号的题干，写入成功
const csvImport = [
  'subject,kind,stem,options,answer,analysis,point',
  'cs,choice,"CSV 导入：""1+1"" 等于？","[""1"",""2"",""3""]",2,"1+1=2。",CSV',
].join('\r\n')
const csvApplied = await service.importQuestions({ format: 'csv', text: csvImport, apply: true })
if (csvApplied.added !== 1) throw new Error('CSV 导入失败：' + JSON.stringify(csvApplied))
const csvRow = (await service.listQuestions({ limit: 200 })).items.find(item => item.stem.includes('CSV 导入'))
if (!csvRow || csvRow.options.length !== 3 || csvRow.answer !== '2') throw new Error('CSV 导入字段不对：' + JSON.stringify(csvRow))

// 6. 试卷导出 JSON / CSV
const paper = await service.generateExamPaper({ subjects: ['cs'] })
const papersJson = await service.exportPapers({ format: 'json' })
const paperRows = JSON.parse(await fs.readFile(path.join(libraryRoot, papersJson.file), 'utf8'))
if (!Array.isArray(paperRows) || paperRows.length !== 1 || paperRows[0].id !== paper.paper.id) throw new Error('试卷 JSON 导出不对')
const papersCsv = await service.exportPapers({ format: 'csv' })
const paperCsvText = await fs.readFile(path.join(libraryRoot, papersCsv.file), 'utf8')
if (!paperCsvText.includes('itemCount') || !paperCsvText.includes(paper.paper.id)) throw new Error('试卷 CSV 导出不对')

// 7. 错误输入
await expectError('empty-import', () => service.importQuestions({ format: 'json', text: '[]' }))
await expectError('bad-json', () => service.importQuestions({ format: 'json', text: '{bad' }))
await expectError('empty-import', () => service.importQuestions({ format: 'json', text: '   ' }))

console.log(JSON.stringify({
  export: { json: exportedRows.length, csv: csvText.length, papersJson: paperRows.length },
  dryRun: { parsed: dry.parsed, valid: dry.valid, duplicates: dry.duplicates, invalid: dry.invalid, added: dry.added },
  import: { added: applied.added, officialDemoted: applied.officialDemoted, auditReset: true, rubricKept: true },
  csvImport: { added: csvApplied.added },
}, null, 2))
