import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const root = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot: root } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

// 题库：两道同知识点题
await service.addQuestions({ subject: 'cs', items: [
  { stem: '资料练习测试题：1+1=?', point: '资料点A', answer: '2' },
  { stem: '资料练习测试题：2+2=?', point: '资料点A', answer: '4' },
] })
const resource = await service.addResource({ title: '资料练习讲义', subject: 'cs', summary: '测试用', points: ['资料点A'] })

const result = await service.practiceFromResource({ id: resource.item.id, count: 5 })
if (!result.ok || result.questionCount !== 2) throw new Error('组练习不对：' + JSON.stringify(result))
if (!result.practice || !result.practice.id) throw new Error('缺少练习会话')
const status = await service.practiceStatus({ limit: 5 })
if (!status.active || status.active.id !== result.practice.id) throw new Error('练习未进入进行中：' + JSON.stringify(status.active))
const paper = (await service.listPapers({})).items.find(item => item.id === result.paperId)
if (!paper || !String(paper.title).startsWith('资料专项：')) throw new Error('试卷未登记：' + JSON.stringify(paper))

// 无知识点资料 → 明确错误
const bare = await service.addResource({ title: '没有知识点的资料', subject: 'cs' })
await expectError('no-points', () => service.practiceFromResource({ id: bare.item.id }))

// 缺 id → 参数错误
await expectError('missing-id', () => service.practiceFromResource({}))

console.log(JSON.stringify({ ok: true, questionCount: result.questionCount, practice: result.practice.id, paper: result.paperId }))
