import fs from 'node:fs'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

const profileDir = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author')
fs.mkdirSync(profileDir, { recursive: true })
const mistakes = [
  { id: 'm_test_1', subject: 'cs', point: '原码/反码/补码', stem: '写出 -52 的补码（8 位）', studentAnswer: '11010100', rightAnswer: '11001100', verdict: 'marked-wrong', errorReason: 'calc', status: 'done', createdAt: '2026-12-02T00:00:00.000Z', review: { stage: 0, nextAt: '2026-12-03' } },
]
for (const reason of ['concept', 'reading', 'method', 'careless', 'memorize', 'expression', 'uncertain']) {
  mistakes.push({ id: 'm_' + reason, subject: 'cs', point: '存储单位', stem: '错因测试 ' + reason, studentAnswer: 'x', rightAnswer: 'y', verdict: 'marked-wrong', errorReason: reason, status: 'done' })
}
fs.writeFileSync(path.join(profileDir, 'mistakes.jsonl'), mistakes.map(row => JSON.stringify(row)).join('\n') + '\n', 'utf8')

// 1. 八类错因都有本地解释（诊断）
const reasons = {}
for (const mistake of mistakes) {
  const result = await service.explainMistake({ id: mistake.id })
  if (!result.reason) throw new Error('错因缺少解释：' + mistake.errorReason)
  reasons[mistake.errorReason] = result.reason
}
if (Object.keys(reasons).length !== 8) throw new Error('错因数不对：' + Object.keys(reasons).length)

// 2. 提示阶梯：三条提示，默认不泄露答案细节
const explained = await service.explainMistake({ id: 'm_test_1' })
if (!Array.isArray(explained.hints) || explained.hints.length !== 3) throw new Error('提示阶梯数量不对')
if (!explained.hints[0].includes('原码/反码/补码')) throw new Error('提示 1 未指向知识点：' + explained.hints[0])
if (!explained.hints[1].includes('两步')) throw new Error('提示 2 未按错因给方法：' + explained.hints[1])
if (!explained.hints[2].includes('11001100')) throw new Error('提示 3 未对照参考答案：' + explained.hints[2])

// 3. 变式题：同科目同知识点的题库题
await service.addQuestions({
  subject: 'cs',
  items: [
    { stem: '补码变式 1：写出 +52 的补码', options: ['1', '2'], answer: '1', analysis: 'x', kind: 'choice', point: '原码/反码/补码' },
    { stem: '补码变式 2：补码 11111111 真值是多少？', options: ['-1', '255'], answer: '-1', analysis: 'y', kind: 'choice', point: '原码/反码/补码' },
  ],
})
const withVariants = await service.explainMistake({ id: 'm_test_1' })
if (!Array.isArray(withVariants.variants) || withVariants.variants.length !== 2) throw new Error('变式题数量不对：' + JSON.stringify(withVariants.variants))

// 4. 提示查看写事件（hint.view）
const before = (await service.listEvents({ limit: 100 })).items.filter(item => item.action === 'hint.view').length
const hinted = await service.explainMistake({ id: 'm_test_1', hint: 2 })
if (hinted.hintLevel !== 2) throw new Error('hintLevel 不对：' + hinted.hintLevel)
const after = (await service.listEvents({ limit: 100 })).items.filter(item => item.action === 'hint.view')
if (after.length !== before + 1) throw new Error('提示查看事件未记录')
if (after[0].result !== 'hint-2') throw new Error('hint 事件结果不对：' + after[0].result)

console.log(JSON.stringify({
  reasons: Object.keys(reasons),
  hints: explained.hints.length,
  variants: withVariants.variants.length,
  hintEvent: { result: after[0].result, count: after.length },
}, null, 2))
