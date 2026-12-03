/**
 * P2-2 数学独立校验：
 * - answerExpr + 抽样点（可带参数）数值复核，定义域/边界/未定义点检查
 * - 推导步骤里可数值复核的等式（左边=右边）在多点上验证
 * - 未过不能标已审核；缺 math 元数据是提示级（不阻断），但不声称「已校验」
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

// 1. 合规：切线题，answerExpr 与 3 个抽样点一致，推导等式可复核
const good = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '求曲线 y=x² 在点 (1,1) 处的切线方程。',
    kind: 'calc',
    answer: 'y=2x-1',
    analysis: "y'=2x，x=1 处斜率为 2。",
    math: {
      answerExpr: '2x-1',
      variable: 'x',
      domain: { min: 0, max: 3 },
      samples: [{ x: 0, expected: -1 }, { x: 1, expected: 1 }, { x: 2, expected: 3 }],
      steps: ['x^2-1=(x-1)(x+1)'],
    },
  }],
})
const goodId = good.ids[0]
let view = await service.listQuestions({ limit: 100 })
let row = view.items.find(item => item.id === goodId)
if (!row.math || row.math.answerExpr !== '2x-1' || row.math.samples.length !== 3) throw new Error('math 元数据未保存：' + JSON.stringify(row.math))
if (!row.quality.checked || !row.quality.ok) throw new Error('合规数学题应通过校验：' + JSON.stringify(row.quality))
if (row.quality.math.passed !== 3 || row.quality.math.samples !== 3) throw new Error('抽样统计不对：' + JSON.stringify(row.quality.math))
if (row.quality.math.checkedSteps !== 1) throw new Error('推导等式未复核：' + JSON.stringify(row.quality.math))
await service.reviewQuestion({ id: goodId, status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === goodId)
if (row.lifecycle !== 'eligible') throw new Error('通过校验的数学题审核后应可正式组卷：' + row.lifecycle)

// 2. 参数化题：samples 带参数 a
const param = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '参数题：f(x)=ax+1，求 f(1)（a 为参数）。',
    kind: 'calc',
    answer: 'a+1',
    analysis: '代入 x=1。',
    math: {
      answerExpr: 'a*x+1',
      variable: 'x',
      samples: [{ x: 1, a: 2, expected: 3 }, { x: 2, a: -1, expected: -1 }],
      steps: ['a*x+1=a*x+1'],
    },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === param.ids[0])
if (!row.quality.ok || row.quality.math.passed !== 2) throw new Error('参数化抽样未通过：' + JSON.stringify(row.quality))

// 3. 抽样不一致：阻止审核
const wrong = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '抽样不一致测试：f(x)=2x-1，求 f(1)。',
    kind: 'calc',
    answer: '1',
    analysis: '2*1-1=1。',
    math: { answerExpr: '2x-1', samples: [{ x: 1, expected: 99 }] },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === wrong.ids[0])
if (!row.quality.issues.some(issue => issue.code === 'math-sample-mismatch')) throw new Error('应报抽样不一致：' + JSON.stringify(row.quality))
await expectError('math-quality', () => service.reviewQuestion({ id: wrong.ids[0], status: 'reviewed' }))

// 4. 未定义点 / 定义域排除
const undefinedPoint = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '定义域测试：f(x)=1/x，求 f(0)。',
    kind: 'calc',
    answer: '不存在',
    analysis: 'x=0 处无定义。',
    math: { answerExpr: '1/x', domain: { min: -1, max: 1, exclude: [0] }, samples: [{ x: 0, expected: 1 }] },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === undefinedPoint.ids[0])
const undefinedCodes = row.quality.issues.map(issue => issue.code)
if (!undefinedCodes.includes('math-undefined') && !undefinedCodes.includes('math-sample-excluded')) {
  throw new Error('应报未定义/排除点：' + JSON.stringify(row.quality.issues))
}

// 5. 边界未抽样：提示
const boundary = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '边界测试：f(x)=sqrt(x)，求 f(4)。',
    kind: 'calc',
    answer: '2',
    analysis: 'sqrt(4)=2。',
    math: { answerExpr: 'sqrt(x)', domain: { min: 0, max: 4 }, samples: [{ x: 4, expected: 2 }] },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === boundary.ids[0])
if (!row.quality.warnings.some(warning => warning.code === 'math-boundary-unsampled')) {
  throw new Error('应在定义域端点未抽样时提示：' + JSON.stringify(row.quality.warnings))
}

// 6. 推导等式不成立：阻止审核
const badStep = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '推导测试：解方程 x+1=x-1。',
    kind: 'calc',
    answer: '无解',
    analysis: '矛盾。',
    math: { answerExpr: 'x+1-(x-1)', samples: [{ x: 1, expected: 2 }], steps: ['x+1=x-1'] },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === badStep.ids[0])
if (!row.quality.issues.some(issue => issue.code === 'math-step-mismatch')) throw new Error('应报推导等式不成立：' + JSON.stringify(row.quality))

// 7. 答案数值与 answerExpr 不一致
const answerMismatch = await service.addQuestions({
  subject: 'math',
  items: [{
    stem: '答案一致性测试：3 的平方。',
    kind: 'calc',
    answer: '8',
    analysis: '3²=9。',
    math: { answerExpr: '9', samples: [{ expected: 9 }] },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === answerMismatch.ids[0])
if (!row.quality.issues.some(issue => issue.code === 'math-answer-mismatch')) throw new Error('应报答案与表达式不一致：' + JSON.stringify(row.quality))

// 8. 缺 math 元数据：提示级（不阻断 eligible）
const noMath = await service.addQuestions({
  subject: 'math',
  items: [{ stem: '未带独立校验的数学题：1+1=？', kind: 'calc', answer: '2', analysis: '1+1=2。' }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noMath.ids[0])
if (!row.quality.warnings.some(warning => warning.code === 'math-check-missing')) throw new Error('缺 math 元数据应提示：' + JSON.stringify(row.quality))
await service.reviewQuestion({ id: noMath.ids[0], status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noMath.ids[0])
if (row.lifecycle !== 'eligible') throw new Error('提示级不应阻断 eligible：' + row.lifecycle)

// 9. 质量接口返回 math 统计
const checked = await service.checkQuestionQuality({ id: goodId })
if (!checked.math || checked.math.passed !== 3 || checked.math.samples !== 3) throw new Error('质量接口应返回 math 抽样统计：' + JSON.stringify(checked))

// 10. 试卷预览打印推导步骤（组卷已随机化：多试几次直到抽到该题，避免偶发漏抽导致抖动）
let previewHtml = ''
let hasSteps = false
for (let attempt = 0; attempt < 30 && !hasSteps; attempt += 1) {
  const paper = await service.generateExamPaper({ subjects: ['math'] })
  previewHtml = await service.paperPreview({ id: paper.paper.id })
  hasSteps = previewHtml.includes('推导步骤：1) x^2-1=(x-1)(x+1)')
}
if (!hasSteps) throw new Error('试卷预览缺少推导步骤（重试 30 次仍未抽到该题）：' + previewHtml.slice(0, 300))

// 11. 编辑 math 元数据：生成新版本 + 审核打回；可清空
const before = Number(row.version || 1)
const edited = await service.editQuestion({
  id: boundary.ids[0],
  math: { answerExpr: 'sqrt(x)', domain: { min: 0, max: 4 }, samples: [{ x: 0, expected: 0 }, { x: 4, expected: 2 }] },
})
if (edited.version !== before + 1 || edited.auditReset !== true) throw new Error('改 math 应生成新版本并重置审核：' + JSON.stringify(edited))
const editedRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === boundary.ids[0])
if (editedRow.math.samples.length !== 2) throw new Error('math 编辑未生效：' + JSON.stringify(editedRow.math))
if (!editedRow.quality.ok) throw new Error('补上边界抽样后应通过：' + JSON.stringify(editedRow.quality))
const cleared = await service.editQuestion({ id: boundary.ids[0], math: null })
const clearedRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === boundary.ids[0])
if (clearedRow.math !== undefined && clearedRow.math !== null) throw new Error('math 未清空：' + JSON.stringify(clearedRow.math))
if (!clearedRow.quality.warnings.some(warning => warning.code === 'math-check-missing')) throw new Error('清空后应提示缺 math 元数据')

console.log(JSON.stringify({
  good: { passed: 3, samples: 3, checkedSteps: 1, lifecycle: 'eligible' },
  param: { passed: 2 },
  blocked: { sampleMismatch: 'math-quality', undefined: undefinedCodes, step: 'math-step-mismatch', answer: 'math-answer-mismatch' },
  warnings: { boundary: 'math-boundary-unsampled', missing: 'math-check-missing' },
  edit: { version: edited.version, cleared: cleared.changed },
  preview: { steps: true },
}, null, 2))
