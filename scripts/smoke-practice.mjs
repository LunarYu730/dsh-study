/**
 * P2-5 互动练习：填空 / 阅读理解 / 题组
 * - 本地判分（选项字母/原文、填空归一化/数值等价），作答前不返回答案
 * - 完成记录写 practice.* 事件；同类型未完成会话可续学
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

// 题库：3 道填空 + 1 道阅读 + 1 道计算机选择题（供题组）
await service.addQuestions({
  subject: 'cs',
  items: [
    { stem: '填空：二进制 1010 转十进制 = ______', kind: 'fill', answer: '10', analysis: '8+2=10。', point: '数制转换' },
    { stem: '填空：1 字节 = ______ 位', kind: 'fill', answer: '8', analysis: '1 字节 8 位。', point: '存储单位' },
    { stem: '填空：十六进制 A 对应十进制 ______', kind: 'fill', answer: '10', analysis: 'A=10。', point: '数制转换' },
    { stem: '题组测试：1+1 等于（ ）', kind: 'choice', options: ['1', '2', '3', '4'], answer: '2', analysis: '1+1=2。', point: '测试' },
  ],
})
const passage = await service.addPassage({
  title: '互动阅读测试',
  text: 'Online learning has become more popular in recent years. Students can review lessons at their own pace and discuss questions with teachers online.',
})
await service.addQuestions({
  subject: 'english',
  items: [{
    stem: 'What can students do according to the passage?',
    kind: 'reading',
    passageId: passage.passage.id,
    evidence: { paragraph: 1, quote: 'review lessons at their own pace', reasoning: '原文直接支持。' },
    options: ['Review lessons at their own pace', 'Never ask teachers', 'Skip all lessons', 'Study only at night'],
    answer: 'Review lessons at their own pace',
    analysis: '原文第一段。',
    point: '阅读理解',
  }],
})

// 1. 填空题：开始 → 作答前不返回答案 → 判分 → 完成记录
let started = await service.startPractice({ kind: 'fill', subject: 'cs', count: 2 })
if (!started.session || !started.question) throw new Error('填空练习未开始：' + JSON.stringify(started))
if (started.question.answer !== undefined || started.question.analysis !== undefined) throw new Error('作答前不应返回答案/解析：' + JSON.stringify(started.question))
if (!started.question.stem.includes('______')) throw new Error('题目内容不对：' + started.question.stem)
const sessionId = started.session.id
const firstAnswer = await service.answerPractice({ id: sessionId, answer: (started.question.stem.includes('1010') || started.question.stem.includes('十六进制')) ? '10' : '8' })
if (!firstAnswer.correct) throw new Error('正确答案应判对：' + JSON.stringify(firstAnswer))
if (firstAnswer.expected === undefined) throw new Error('判分后应返回参考答案')
if (firstAnswer.done) throw new Error('第 1/2 题不应完成')
if (!firstAnswer.nextQuestion || firstAnswer.nextQuestion.answer !== undefined) throw new Error('下一题不应带答案')

// 2. 续学：同类型未完成练习再次开始 → resumed
started = await service.startPractice({ kind: 'fill', subject: 'cs', count: 2 })
if (!started.resumed || started.session.id !== sessionId) throw new Error('未完成练习应续学：' + JSON.stringify(started))
if (started.session.index !== 1) throw new Error('续学位置不对：' + started.session.index)
const secondAnswer = await service.answerPractice({ id: sessionId, answer: 'definitely-wrong' })
if (secondAnswer.done !== true) throw new Error('最后一题应完成')
if (!secondAnswer.session || secondAnswer.session.status !== 'done') throw new Error('会话未标记完成：' + JSON.stringify(secondAnswer.session))
if (secondAnswer.session.correct !== 1 || secondAnswer.session.answered !== 2) throw new Error('统计异常：' + JSON.stringify(secondAnswer.session))
await expectError('practice-done', () => service.answerPractice({ id: sessionId, answer: 'x' }))

// 3. 阅读理解：文章随题返回，字母作答映射到选项
started = await service.startPractice({ kind: 'reading', subject: 'english', count: 1 })
if (!started.question || !started.question.passage || started.question.passage.length < 20) throw new Error('阅读题应带文章：' + JSON.stringify(started.question))
const readingAnswer = await service.answerPractice({ id: started.session.id, answer: 'A' })
if (!readingAnswer.correct) throw new Error('选项字母 A 应判对：' + JSON.stringify(readingAnswer))
if (readingAnswer.done !== true) throw new Error('单题阅读应完成')
if (readingAnswer.session.accuracy !== 100) throw new Error('正确率不对：' + readingAnswer.session.accuracy)

// 4. 题组：从试卷开始，题目来自试卷快照
const paper = await service.generateExamPaper({ subjects: ['cs'] })
started = await service.startPractice({ kind: 'set', paperId: paper.paper.id })
if (!started.session.paperId || started.session.total < 1) throw new Error('题组未从试卷取题：' + JSON.stringify(started.session))
const setAnswer = await service.answerPractice({ id: started.session.id, answer: 'A' })
if (setAnswer.questionId === undefined) throw new Error('题组判分异常：' + JSON.stringify(setAnswer))

// 5. 状态：最近记录 + 事件
const status = await service.practiceStatus({ limit: 20 })
if (!Array.isArray(status.sessions) || status.sessions.length < 3) throw new Error('练习记录不足：' + JSON.stringify(status.sessions))
const doneRecords = status.sessions.filter(item => item.status === 'done')
if (doneRecords.length < 2) throw new Error('完成记录不足：' + doneRecords.length)
const answerEvents = (await service.listEvents({ action: 'practice.answer', limit: 50 })).items
const completeEvents = (await service.listEvents({ action: 'practice.complete', limit: 50 })).items
if (answerEvents.length < 4) throw new Error('practice.answer 事件不足：' + answerEvents.length)
if (completeEvents.length < 2) throw new Error('practice.complete 事件不足：' + completeEvents.length)

// 6. 空题库：明确报错
await expectError('empty-practice', () => service.startPractice({ kind: 'fill', subject: 'nope', count: 3 }))

console.log(JSON.stringify({
  fill: { total: 2, correctFirst: true, resumed: true, done: true },
  reading: { withPassage: true, letterAnswer: true, accuracy: 100 },
  set: { paperId: paper.paper.id, total: started.session.total },
  records: { sessions: status.sessions.length, done: doneRecords.length },
  events: { answer: answerEvents.length, complete: completeEvents.length },
}, null, 2))
