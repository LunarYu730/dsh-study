/**
 * P2-3 计算机版本敏感知识：
 * - 题干明确写到具体版本/标准（Excel 2016 / UTF-8 / HTTP/1.1…）必须 tech{product,version,basis}
 * - 只提到平台/协议（Windows / TCP\/IP）为提示补齐；依据超过 2 年提示过时
 * - 未绑定明确版本 → 拒绝标已审核；展示与试卷打印适用版本/依据
 */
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

// 1. 明确版本未绑定：阻断审核
const unbound = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: '在 Excel 2016 中，函数 SUM 的作用是（ ）',
    kind: 'choice',
    options: ['求和', '求平均', '计数', '最大值'],
    answer: '求和',
    analysis: 'SUM 对单元格区域求和。',
  }],
})
const unboundId = unbound.ids[0]
let view = await service.listQuestions({ limit: 100 })
let row = view.items.find(item => item.id === unboundId)
if (!row.quality.checked || row.quality.ok) throw new Error('明确版本未绑定应判未过：' + JSON.stringify(row.quality))
if (!row.quality.issues.some(issue => issue.code === 'tech-version-unbound')) throw new Error('应报 tech-version-unbound：' + JSON.stringify(row.quality))
await expectError('tech-quality', () => service.reviewQuestion({ id: unboundId, status: 'reviewed' }))

// 2. 绑定完整：通过并显示适用版本/依据
const bound = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: '在 Excel 2016 中，函数 AVERAGE 的作用是（ ）',
    kind: 'choice',
    options: ['求和', '求平均', '计数', '最大值'],
    answer: '求平均',
    analysis: 'AVERAGE 对单元格区域求平均。',
    tech: { product: 'Excel', version: '2016', basis: '《大学计算机基础》第 4 章 · Office 应用', asOf: '2026-09-01' },
  }],
})
const boundId = bound.ids[0]
view = await service.listQuestions({ limit: 100 })
row = view.items.find(item => item.id === boundId)
if (!row.tech || row.tech.version !== '2016') throw new Error('tech 未保存：' + JSON.stringify(row.tech))
if (!row.quality.ok || row.quality.warnings.length !== 0) throw new Error('完整绑定应通过且无提示：' + JSON.stringify(row.quality))
if (!row.quality.tech || row.quality.tech.basis.indexOf('第 4 章') < 0) throw new Error('quality.tech 未返回依据：' + JSON.stringify(row.quality.tech))
await service.reviewQuestion({ id: boundId, status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === boundId)
if (row.lifecycle !== 'eligible') throw new Error('绑定完整的计算机题审核后应可正式组卷：' + row.lifecycle)

// 3. 只提到平台：提示级（不阻断）
const platform = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: '在 Windows 中，复制文件的快捷键是（ ）',
    kind: 'choice',
    options: ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z'],
    answer: 'Ctrl+C',
    analysis: 'Ctrl+C 复制。',
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === platform.ids[0])
if (!row.quality.warnings.some(warning => warning.code === 'tech-binding-missing')) throw new Error('平台题应提示补版本/依据：' + JSON.stringify(row.quality))
await service.reviewQuestion({ id: platform.ids[0], status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === platform.ids[0])
if (row.lifecycle !== 'eligible') throw new Error('提示级不应阻断 eligible：' + row.lifecycle)

// 4. 依据过旧 → 提示；缺依据/版本 → 提示
const stale = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: 'IPv4 地址由多少位二进制组成？',
    kind: 'choice',
    options: ['16', '32', '64', '128'],
    answer: '32',
    analysis: 'IPv4 为 32 位。',
    tech: { product: 'IPv4', version: 'RFC 791', basis: '教材网络章节', asOf: '2023-01-01' },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === stale.ids[0])
if (!row.quality.warnings.some(warning => warning.code === 'tech-stale')) throw new Error('依据超过 2 年应提示过时：' + JSON.stringify(row.quality))
if (!row.quality.ok) throw new Error('过旧只是提示，不应判未过：' + JSON.stringify(row.quality))

const partial = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: '衡量计算机存储容量的基本单位是字节。',
    kind: 'judge',
    answer: '对',
    analysis: '字节是基本单位。',
    tech: { basis: '' },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === partial.ids[0])
if (row.tech !== undefined && row.tech !== null) throw new Error('空 tech 不应写入：' + JSON.stringify(row.tech))

// 5. 质量接口返回 tech / techText
const checked = await service.checkQuestionQuality({ id: boundId })
if (!checked.tech || !checked.techText || checked.techText.indexOf('Excel 2016') < 0) throw new Error('质量接口应返回适用版本：' + JSON.stringify(checked))

// 6. 试卷预览打印适用版本/依据（新档案里只有本用例的题）
const paper = await service.generateExamPaper({ subjects: ['cs'] })
const previewHtml = await service.paperPreview({ id: paper.paper.id })
if (!previewHtml.includes('适用版本/依据：适用 Excel 2016 · 依据')) throw new Error('试卷预览缺少适用版本/依据：' + previewHtml.slice(0, 400))

// 7. 编辑 tech：生成新版本 + 审核打回；清空后明确版本题重新被阻断
const before = Number(row.version || 1)
const edited = await service.editQuestion({
  id: boundId,
  tech: { product: 'Excel', version: '2016', basis: '《大学计算机基础》（第 5 版）第 4 章', asOf: '2026-10-01' },
})
if (edited.version !== before + 1 || edited.auditReset !== true) throw new Error('改 tech 应生成新版本并重置审核：' + JSON.stringify(edited))
const cleared = await service.editQuestion({ id: boundId, tech: null })
const clearedRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === boundId)
if (clearedRow.tech !== undefined && clearedRow.tech !== null) throw new Error('tech 未清空：' + JSON.stringify(clearedRow.tech))
if (!clearedRow.quality.issues.some(issue => issue.code === 'tech-version-unbound')) throw new Error('清空后明确版本题应重新阻断：' + JSON.stringify(clearedRow.quality))

console.log(JSON.stringify({
  unbound: { issue: 'tech-version-unbound', review: 'tech-quality' },
  bound: { lifecycle: 'eligible', tech: 'Excel 2016 · 依据第 4 章' },
  platform: { warning: 'tech-binding-missing', lifecycle: 'eligible' },
  stale: { warning: 'tech-stale', ok: true },
  empty: { ignored: true },
  preview: { techLine: true },
  edit: { version: edited.version, cleared: cleared.changed },
}, null, 2))
