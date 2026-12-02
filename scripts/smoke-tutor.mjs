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

// 造一条错题 + 题库同知识点题
const profileDir = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author')
fs.mkdirSync(profileDir, { recursive: true })
fs.writeFileSync(path.join(profileDir, 'mistakes.jsonl'), JSON.stringify({
  id: 'm_tutor_1', subject: 'cs', point: '数制转换', stem: '把十进制 25 转成二进制',
  studentAnswer: '11001', rightAnswer: '11001', analysis: '除以 2 取余数', verdict: 'marked-wrong',
  errorReason: 'calc', status: 'done', review: { stage: 0, nextAt: '2026-12-03' },
}) + '\n', 'utf8')
await service.addQuestions({ subject: 'cs', items: [{ stem: '变式：把十进制 13 转成二进制', options: ['1101', '1011'], answer: '1101', analysis: 'x', kind: 'choice', point: '数制转换' }] })

// 1. 三种模式的提示词都注入上下文 + 模式说明 + 闭环要求
const modes = ['explain', 'socratic', 'variant']
const prompts = {}
for (const mode of modes) {
  const built = await service.sessionPrompt({ kind: 'mistakes', id: 'm_tutor_1', mode })
  prompts[mode] = built
  for (const want of ['题干', '我的答案', '正确答案', '知识点：数制转换', '计算出错', '提示阶梯', '已掌握', '仍需帮助', '题库里同知识点的题']) {
    if (!built.prompt.includes(want)) throw new Error(mode + ' 提示词缺少「' + want + '」')
  }
}
if (!prompts.socratic.prompt.includes('不要一上来给答案')) throw new Error('引导模式缺少“不要给答案”约束')
if (!prompts.variant.prompt.includes('先不给答案')) throw new Error('变式模式缺少“先不给答案”约束')
if (!prompts.explain.prompt.includes('讲透')) throw new Error('讲透模式说明缺失')
if (!prompts.socratic.title.includes('（引导）') || !prompts.variant.title.includes('（变式）')) throw new Error('会话标题未带模式后缀')

// 2. 初始没有导师记录
const initial = await service.tutorStatus({ id: 'm_tutor_1' })
if (initial.tutor !== null) throw new Error('初始不应有导师记录：' + JSON.stringify(initial.tutor))

// 3. 已掌握回写：复习 +1 + 事件
const mastered = await service.tutorFeedback({ id: 'm_tutor_1', mode: 'socratic', outcome: 'mastered' })
if (mastered.stage !== 1) throw new Error('已掌握应推进一轮，实际 stage=' + mastered.stage)
const events = (await service.listEvents({ limit: 50 })).items
const resultEvents = events.filter(item => item.action === 'tutor.result')
if (resultEvents.length !== 1 || resultEvents[0].result !== 'socratic/mastered') throw new Error('tutor.result 事件不对：' + JSON.stringify(resultEvents))
if (!events.some(item => item.action === 'review.complete')) throw new Error('已掌握应同时写 review.complete')
const afterMastered = await service.tutorStatus({ id: 'm_tutor_1' })
if (!afterMastered.tutor || afterMastered.tutor.lastMode !== 'socratic' || afterMastered.tutor.lastResult !== 'socratic/mastered') throw new Error('导师记录不对：' + JSON.stringify(afterMastered.tutor))

// 4. 仍需帮助：回到第 1 轮
const needHelp = await service.tutorFeedback({ id: 'm_tutor_1', mode: 'variant', outcome: 'need-help' })
if (needHelp.stage !== 0) throw new Error('仍需帮助应回到第 1 轮，实际 stage=' + needHelp.stage)
const afterHelp = await service.tutorStatus({ id: 'm_tutor_1' })
if (afterHelp.tutor.lastResult !== 'variant/need-help') throw new Error('第二次导师记录不对：' + JSON.stringify(afterHelp.tutor))
if (afterHelp.tutor.history.length < 2) throw new Error('导师历史应至少 2 条')

// 5. 诊断接口带导师记录
const explained = await service.explainMistake({ id: 'm_tutor_1' })
if (!explained.tutor || explained.tutor.lastMode !== 'variant' || !Array.isArray(explained.hints) || explained.hints.length !== 3) throw new Error('explain 未带导师记录或提示阶梯')

// 6. 校验
await expectError('bad-outcome', () => service.tutorFeedback({ id: 'm_tutor_1', outcome: 'unknown' }))
await expectError('missing-id', () => service.tutorFeedback({ outcome: 'mastered' }))
await expectError('not-found', () => service.tutorFeedback({ id: 'm_not_exist', outcome: 'mastered' }))

console.log(JSON.stringify({
  promptModes: modes,
  explainPrompt: { hasHints: prompts.explain.prompt.includes('本地提示阶梯'), title: prompts.explain.title },
  socraticGuard: prompts.socratic.prompt.includes('不要一上来给答案'),
  variantGuard: prompts.variant.prompt.includes('先不给答案'),
  mastered: { stage: mastered.stage, nextAt: mastered.nextAt, line: mastered.line },
  needHelp: { stage: needHelp.stage, nextAt: needHelp.nextAt, line: needHelp.line },
  tutor: { lastMode: afterHelp.tutor.lastMode, lastResult: afterHelp.tutor.lastResult, history: afterHelp.tutor.history.length },
  events: { tutorResult: resultEvents.length, reviewComplete: events.filter(item => item.action === 'review.complete').length },
}, null, 2))
