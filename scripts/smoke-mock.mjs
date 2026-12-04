/**
 * smoke：模考严格模式（ROI 5 · 第一步）
 * 用法：node scripts/smoke-mock.mjs <libraryRoot>
 * 覆盖：savePaper 造卷 → startMock 拍平/不下发答案/题量/满分沿用试卷限时 →
 *       submitMock 本地判分（全角括号字母、全角数字、多答案）+ manualQuestions →
 *       gradeMock 主观题人工评分（越界 400、空评分 0 分、改分、总分=auto+manual、graded 落盘）→
 *       重复交卷 mock-closed → abandon 另一场 → listMocks 倒序摘要（带 graded）；
 *       HTTP POST /mock/grade 路由透传评分（200/400）；另检 paper-not-found / paper-empty。
 */
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'
import { createApiHandler } from '../lib/http.js'
import { readJsonl } from '../lib/store.js'
import { mocksFileOf } from '../lib/service-files.js'

// 安全阀：没显式给 DSH_HOME 时用临时目录，避免把造的数据写进真实档案
if (!process.env.DSH_HOME || process.env.DSH_HOME.trim() === '') {
  process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-study-mock-home-'))
}

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
if (!libraryRoot) throw new Error('缺少 libraryRoot 参数：node scripts/smoke-mock.mjs <libraryRoot>')
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

const assert = (condition, message) => { if (!condition) throw new Error(message) }

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

// 1) 造一张 4 题 / 满分 50 的卷：单选 2×10 + 填空 1×10 + 写作 1×20
const saved = await service.savePaper({
  subject: 'cs',
  kind: 'mock',
  title: 'ROI-5 模考回归卷',
  durationMin: 45,
  fullScore: 50,
  sections: [
    {
      key: 'cs', name: '计算机基础', full: 50,
      sections: [
        {
          name: '单选题', planned: 2, points: 10, gap: 0,
          questions: [
            { id: 'mk_q1', kind: 'choice', stem: '单选 1：1+1 等于几？', options: ['1', '2', '3', '4'], answer: 'B', analysis: '1+1=2。' },
            { id: 'mk_q2', kind: 'choice', stem: '单选 2：下列哪个是编程语言？', options: ['HTML', 'Python', 'HTTP', 'JSON'], answer: 'Python', analysis: 'Python 是编程语言。' },
          ],
        },
        {
          name: '填空题', planned: 1, points: 10, gap: 0,
          questions: [
            { id: 'mk_q3', kind: 'fill', stem: '填空 1：1KB 等于多少 Byte？', options: [], answer: '1024', analysis: '1KB = 1024B。' },
          ],
        },
        {
          name: '写作题', planned: 1, points: 20, gap: 0,
          questions: [
            { id: 'mk_q4', kind: 'writing', stem: '写作 1：写一段 100 词的学习计划。', options: [], answer: '', analysis: '按 rubric 人工批改。' },
          ],
        },
      ],
    },
  ],
})
const paperId = saved.item.id

// 2) 开考：拍平 4 题、答案不下发、满分由小节分值累计、限时沿用试卷
const started = await service.startMock({ paperId })
assert(started.ok === true, 'startMock 未 ok')
assert(started.itemCount === 4, '题量应为 4，实际 ' + started.itemCount)
assert(started.durationMin === 45, 'durationMin 应沿用试卷的 45，实际 ' + started.durationMin)
assert(started.id.indexOf('mk_') === 0, '模考 id 应以 mk_ 开头：' + started.id)
for (const question of started.questions) {
  assert(!Object.prototype.hasOwnProperty.call(question, 'answer'), 'startMock 下发了答案：' + question.id)
  assert(typeof question.no === 'number' && question.no > 0, '题目缺 no：' + question.id)
  assert(question.section, '题目缺所在小节：' + question.id)
}
const startedFullScore = started.questions.reduce((sum, question) => sum + question.points, 0)
assert(startedFullScore === 50, '按小节分值累计满分应为 50，实际 ' + startedFullScore)
assert(started.questions.map(question => question.no).join(',') === '1,2,3,4', '题号顺序不对：' + started.questions.map(question => question.no).join(','))

// 3) 交卷：1 对（全角括号字母）+ 1 错 + 1 填空对（全角数字）→ 20/50，主观 1 道待人工
const submitted = await service.submitMock({
  id: started.id,
  answers: { mk_q1: '（B）', mk_q2: 'HTML', mk_q3: ' １０２４ ', mk_q4: '我的学习计划是这样的……' },
})
assert(submitted.ok === true, 'submitMock 未 ok')
assert(submitted.totalScore === 20, '自动分应为 20，实际 ' + submitted.totalScore)
assert(submitted.fullScore === 50, '满分应为 50，实际 ' + submitted.fullScore)
assert(submitted.autoFullScore === 30, '自动判分满分应为 30，实际 ' + submitted.autoFullScore)
assert(submitted.correctCount === 2, '答对题数应为 2，实际 ' + submitted.correctCount)
assert(submitted.wrongCount === 1, '答错题数应为 1，实际 ' + submitted.wrongCount)
assert(submitted.manualIds.length === 1 && submitted.manualIds[0] === 'mk_q4', 'manual 应含写作题：' + JSON.stringify(submitted.manualIds))
assert(submitted.line === '自动判分 20/30，主观题 1 道待人工', 'line 不对：' + submitted.line)
assert(submitted.autoScore === 20 && submitted.manualScore === 0 && submitted.graded === false, '交卷应带 autoScore/manualScore/graded：' + JSON.stringify({ autoScore: submitted.autoScore, manualScore: submitted.manualScore, graded: submitted.graded }))
assert(Array.isArray(submitted.manualQuestions) && submitted.manualQuestions.length === 1, '交卷应回传人工题清单：' + JSON.stringify(submitted.manualQuestions))
const manualQ = submitted.manualQuestions[0]
assert(manualQ.id === 'mk_q4' && manualQ.no === 4 && manualQ.points === 20, '人工题清单应有 mk_q4/题号 4/20 分：' + JSON.stringify(manualQ))
assert(manualQ.expected === '' && manualQ.analysis === '按 rubric 人工批改。', '人工题清单应带参考答案/解析：' + JSON.stringify(manualQ))
assert(typeof manualQ.stem === 'string' && manualQ.stem.indexOf('写一段 100 词') >= 0, '人工题清单应带题干：' + manualQ.stem)
const wrongRow = submitted.wrong[0]
assert(wrongRow.id === 'mk_q2', '错题应是 mk_q2：' + wrongRow.id)
assert(wrongRow.given === 'HTML' && wrongRow.expected === 'Python', '错题应带你的答案与正确答案：' + JSON.stringify(wrongRow))
assert(wrongRow.analysis === 'Python 是编程语言。', '错题应带解析：' + wrongRow.analysis)
const profileId = (await service.health()).profileId
const mockRow = (await readJsonl(mocksFileOf(profileId))).find(row => row.id === started.id)
assert(mockRow && mockRow.status === 'submitted', 'mocks.jsonl 状态应为 submitted：' + JSON.stringify(mockRow && mockRow.status))
assert(mockRow.submittedAt && mockRow.answers && mockRow.result && Array.isArray(mockRow.result.wrong), 'mocks.jsonl 缺交卷字段')

// 4) 重复交卷 → 409 mock-closed
await expectError('mock-closed', () => service.submitMock({ id: started.id, answers: {} }))

// 5) 主观题人工评分：越界 400 → 空评分 0 分 → 15 分 → 改 8 分；总分 = auto + manual，graded 落盘
await expectError('bad-score', () => service.gradeMock({ id: started.id, scores: { mk_q4: 21 } }))
await expectError('bad-score', () => service.gradeMock({ id: started.id, scores: { mk_q4: -1 } }))
await expectError('bad-score', () => service.gradeMock({ id: started.id, scores: { mk_q4: 'abc' } }))
const zeroGraded = await service.gradeMock({ id: started.id, scores: {} })
assert(zeroGraded.ok === true && zeroGraded.totalScore === 20 && zeroGraded.autoScore === 20 && zeroGraded.manualScore === 0, '空评分应按 0 分：' + JSON.stringify(zeroGraded))
const graded = await service.gradeMock({ id: started.id, scores: { mk_q4: 15 } })
assert(graded.ok === true && graded.totalScore === 35 && graded.fullScore === 50, '主观 15 分后总分应为 35/50：' + JSON.stringify(graded))
assert(graded.autoScore === 20 && graded.manualScore === 15 && graded.manualCount === 1, '人工评分返回字段不对：' + JSON.stringify(graded))
assert(graded.line === '人工评分已保存：主观题 15/20 分，总分 35/50', '人工评分 line 不对：' + graded.line)
const gradedRow = (await readJsonl(mocksFileOf(profileId))).find(row => row.id === started.id)
assert(gradedRow && gradedRow.status === 'submitted' && gradedRow.graded === true, '评分后应仍 submitted 且 graded=true：' + JSON.stringify({ status: gradedRow && gradedRow.status, graded: gradedRow && gradedRow.graded }))
assert(gradedRow.manualScores && gradedRow.manualScores.mk_q4 === 15 && gradedRow.totalScore === 35 && Boolean(gradedRow.gradedAt), '评分应落盘 manualScores/总分/gradedAt：' + JSON.stringify(gradedRow && { manualScores: gradedRow.manualScores, totalScore: gradedRow.totalScore, gradedAt: gradedRow.gradedAt }))
const regraded = await service.gradeMock({ id: started.id, scores: { mk_q4: 8 } })
assert(regraded.totalScore === 28 && regraded.manualScore === 8, '允许改分，总分应为 28：' + JSON.stringify(regraded))
await expectError('mock-not-found', () => service.gradeMock({ id: 'mk_不存在', scores: {} }))

// 6) 另一场直接放弃 → abandoned；放弃后不能再交卷，也不能人工评分
const second = await service.startMock({ paperId })
const abandoned = await service.abandonMock({ id: second.id })
assert(abandoned.ok === true && abandoned.status === 'abandoned', 'abandonMock 未返回 abandoned：' + JSON.stringify(abandoned))
await expectError('mock-closed', () => service.submitMock({ id: second.id, answers: {} }))
await expectError('mock-not-submitted', () => service.gradeMock({ id: second.id, scores: {} }))

// 7) 列表：倒序、只回摘要（不带 questions/answers 全文），带 graded
const listed = await service.listMocks({ limit: 20 })
assert(listed.total === 2 && listed.items.length === 2, '应有 2 场记录：' + listed.total)
assert(listed.items[0].id === second.id && listed.items[1].id === started.id, '列表应倒序：' + JSON.stringify(listed.items.map(item => item.id)))
for (const item of listed.items) {
  assert(!Object.prototype.hasOwnProperty.call(item, 'questions'), '列表不应带 questions：' + item.id)
  assert(!Object.prototype.hasOwnProperty.call(item, 'answers'), '列表不应带 answers：' + item.id)
  assert(item.itemCount === 4, '摘要 itemCount 应为 4：' + item.id)
}
assert(listed.items[0].status === 'abandoned' && listed.items[0].totalScore === null && listed.items[0].graded === false, '放弃场次摘要不对：' + JSON.stringify(listed.items[0]))
assert(listed.items[1].status === 'submitted' && listed.items[1].totalScore === 28 && listed.items[1].fullScore === 50, '已交卷场次摘要不对：' + JSON.stringify(listed.items[1]))
assert(listed.items[1].graded === true, '已评分场次摘要应带 graded=true：' + JSON.stringify(listed.items[1]))

// 7) 边界：不存在的试卷 404、没有题面的试卷 400
await expectError('paper-not-found', () => service.startMock({ paperId: 'p_不存在' }))
const emptyPaper = await service.savePaper({ subject: 'cs', kind: 'mock', title: '空卷', sections: [] })
await expectError('paper-empty', () => service.startMock({ paperId: emptyPaper.item.id }))

// 8) HTTP 路由：POST /mock/grade 透传评分，越界 400
const server = http.createServer(createApiHandler({ service, logger: quiet }))
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const base = 'http://127.0.0.1:' + server.address().port
const postJson = (pathname, payload) => new Promise((resolve, reject) => {
  const body = JSON.stringify(payload)
  const request = http.request(base + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
  }, response => {
    const chunks = []
    response.on('data', chunk => chunks.push(chunk))
    response.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      let parsed = null
      try { parsed = JSON.parse(text) } catch { parsed = null }
      resolve({ status: response.statusCode, body: parsed })
    })
  })
  request.on('error', reject)
  request.write(body)
  request.end()
})
let httpGraded = null
let httpBad = null
try {
  httpGraded = await postJson('/dsh-study/api/mock/grade', { id: started.id, scores: { mk_q4: 18 } })
  assert(httpGraded.status === 200 && httpGraded.body.totalScore === 38 && httpGraded.body.manualScore === 18, 'HTTP /mock/grade 应更新总分：' + JSON.stringify(httpGraded))
  httpBad = await postJson('/dsh-study/api/mock/grade', { id: started.id, scores: { mk_q4: 99 } })
  assert(httpBad.status === 400 && httpBad.body && httpBad.body.ok === false, 'HTTP /mock/grade 越界应 400：' + JSON.stringify(httpBad))
} finally {
  await new Promise(resolve => server.close(resolve))
}

console.log(JSON.stringify({
  ok: true,
  paper: { id: paperId, itemCount: started.itemCount, fullScore: startedFullScore },
  submitted: {
    totalScore: submitted.totalScore, fullScore: submitted.fullScore, autoFullScore: submitted.autoFullScore,
    autoScore: submitted.autoScore, manualScore: submitted.manualScore,
    correct: submitted.correctCount, wrong: submitted.wrongCount, manual: submitted.manualIds,
    manualQuestions: submitted.manualQuestions, graded: submitted.graded, line: submitted.line,
  },
  graded: { totalScore: graded.totalScore, autoScore: graded.autoScore, manualScore: graded.manualScore, regraded: regraded.totalScore },
  http: { graded: httpGraded && httpGraded.body.totalScore, badStatus: httpBad && httpBad.status },
  repeated: 'mock-closed',
  abandoned: abandoned.status,
  list: listed.items.map(item => ({ id: item.id, status: item.status, score: item.totalScore, graded: item.graded })),
}, null, 2))
