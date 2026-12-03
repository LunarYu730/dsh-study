/**
 * P2-1b 写作/翻译评分 rubric：
 * - 题库 rubric 字段（评分点 + 分值 + 说明）登记、列表返回、编辑生成新版本
 * - 缺 rubric / 合计与题目分值不一致 / 评分点太少 → 质量提示（提示级，不阻断 eligible）
 * - 试卷预览按题打印 rubric，供批改按点给分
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

const writingRubric = [
  { point: '内容切题', points: 6, detail: '覆盖题目要求的三项安排' },
  { point: '语言表达', points: 5, detail: '时态一致、用词准确' },
  { point: '结构连贯', points: 4, detail: '开头点题、中间分点、结尾总结' },
]
const writing = await service.addQuestions({
  subject: 'english',
  items: [{
    stem: '写作：以 My Study Plan 为题写一篇约 100 词的短文，说明你的复习安排。',
    kind: 'writing',
    points: 15,
    answer: '略（按 rubric 评分）',
    analysis: '开头点题、中间分点、结尾总结。',
    rubric: writingRubric,
  }],
})
const writingId = writing.ids[0]
let view = await service.listQuestions({ limit: 100 })
let row = view.items.find(item => item.id === writingId)
if (!row || !Array.isArray(row.rubric) || row.rubric.length !== 3) throw new Error('rubric 未保存：' + JSON.stringify(row && row.rubric))
if (row.rubric[0].point !== '内容切题' || row.rubric[0].points !== 6 || !row.rubric[0].detail) throw new Error('rubric 字段不完整：' + JSON.stringify(row.rubric[0]))
if (!row.quality || row.quality.checked !== true || !row.quality.ok) throw new Error('带 rubric 的写作题应通过质量校验：' + JSON.stringify(row.quality))
if ((row.quality.warnings || []).length !== 0) throw new Error('rubric 齐全不应有提示：' + JSON.stringify(row.quality.warnings))
// 写作 rubric 预览：此时库里只有带 rubric 的写作题（无 rubric 的题后加），组卷必抽到它
const writingPaper = await service.generateExamPaper({ subjects: ['english'] })
const writingPreview = await service.paperPreview({ id: writingPaper.paper.id })
if (!writingPreview.includes('评分 rubric（合计 15 分）')) throw new Error('试卷预览缺少 rubric 合计：' + writingPreview.slice(0, 200))
if (!writingPreview.includes('内容切题 6 分')) throw new Error('试卷预览缺少 rubric 评分点')

// 1. 缺 rubric：提示级（不阻断 eligible，但会明确标出）
const noRubric = await service.addQuestions({
  subject: 'english',
  items: [{ stem: '写作：以 The Person I Admire Most 为题写一篇短文。', kind: 'writing', analysis: '三段式。', answer: '略' }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noRubric.ids[0])
if (!row.quality.warnings.some(warning => warning.code === 'rubric-missing')) {
  throw new Error('缺 rubric 应提示：' + JSON.stringify(row.quality))
}
await service.reviewQuestion({ id: noRubric.ids[0], status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noRubric.ids[0])
if (row.lifecycle !== 'eligible') throw new Error('rubric 提示不应阻断 eligible：' + row.lifecycle)

// 2. 合计与题目分值不一致 + 评分点太少
const mismatch = await service.addQuestions({
  subject: 'english',
  items: [{
    stem: '翻译：他每天花一小时学习英语。',
    kind: 'translation',
    points: 15,
    answer: 'He spends an hour learning English every day.',
    analysis: 'spend time doing 结构。',
    rubric: [{ point: '句式结构', points: 10 }],
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === mismatch.ids[0])
const codes = row.quality.warnings.map(warning => warning.code)
if (!codes.includes('rubric-points-mismatch')) throw new Error('分值和题目分值不一致应提示：' + JSON.stringify(row.quality.warnings))
if (!codes.includes('rubric-too-few')) throw new Error('评分点太少应提示：' + JSON.stringify(row.quality.warnings))

// 3. 非法 rubric 条目被丢弃；全非法时不写 rubric
const invalid = await service.addQuestions({
  subject: 'english',
  items: [{
    stem: '翻译：这所大学的图书馆每天开放十二个小时。',
    kind: 'translation',
    answer: 'The library of this university is open for twelve hours every day.',
    analysis: 'open for + 时长。',
    rubric: [{ point: '', points: 5 }, { point: '有效点', points: 0 }, { point: '有效点', points: 3 }],
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === invalid.ids[0])
if (!Array.isArray(row.rubric) || row.rubric.length !== 1 || row.rubric[0].point !== '有效点') {
  throw new Error('非法 rubric 条目应被丢弃：' + JSON.stringify(row.rubric))
}

// 4. 编辑 rubric：生成新版本 + 审核打回
const beforeVersion = Number(row.version || 1)
const edited = await service.editQuestion({
  id: invalid.ids[0],
  rubric: [
    { point: '关键结构', points: 2, detail: 'open for + 时长' },
    { point: '整句通顺', points: 1 },
  ],
})
if (edited.version !== beforeVersion + 1) throw new Error('编辑 rubric 应生成新版本：' + edited.version)
if (edited.auditReset !== true) throw new Error('改 rubric 应重置内容审核')
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === invalid.ids[0])
if (row.rubric.length !== 2 || row.rubric[0].points !== 2) throw new Error('rubric 编辑未生效：' + JSON.stringify(row.rubric))

// 5. 单题质量接口返回 rubric 与提示
const checked = await service.checkQuestionQuality({ id: mismatch.ids[0] })
if (!checked.checked || checked.rubricTotal !== 10 || checked.warnings.length === 0) {
  throw new Error('质量接口应返回 rubric 合计与提示：' + JSON.stringify(checked))
}

// 6. 试卷预览按题打印 rubric（组卷已随机化，先取翻译 rubric，再单独取写作 rubric）
const translationPaper = await service.generateExamPaper({ subjects: ['english'] })
const translationPreview = await service.paperPreview({ id: translationPaper.paper.id })
if (!translationPreview.includes('关键结构 2 分')) throw new Error('试卷预览缺少翻译 rubric')

// 7. 清空 rubric（显式空数组）
const cleared = await service.editQuestion({ id: invalid.ids[0], rubric: [] })
if (cleared.changed.indexOf('rubric') < 0) throw new Error('清空 rubric 应记录变更：' + JSON.stringify(cleared))
const clearedRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === invalid.ids[0])
if (clearedRow.rubric !== undefined && clearedRow.rubric !== null) throw new Error('rubric 未清空：' + JSON.stringify(clearedRow.rubric))
if (!clearedRow.quality.warnings.some(warning => warning.code === 'rubric-missing')) throw new Error('清空后应提示缺 rubric')

console.log(JSON.stringify({
  writing: { rubricItems: writingRubric.length, checked: true },
  advisory: { noRubricLifecycle: 'eligible', warnings: ['rubric-missing'] },
  warnings: { mismatch: codes, tooFew: 'rubric-too-few' },
  edit: { version: edited.version, auditReset: edited.auditReset, cleared: cleared.changed },
  preview: { rubricTotalLine: true, rubricPoints: true },
}, null, 2))
