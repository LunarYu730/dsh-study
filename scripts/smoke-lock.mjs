import { createStudyService } from '../lib/service.js'
import path from 'node:path'

const service = createStudyService({ logger: { info() {}, warn() {} }, config: { libraryRoot: process.argv[2] } })

// 12 个并发写词 + 8 个并发写测评：有单写队列时应当一条不丢、id 不撞
const wordTasks = []
for (let i = 0; i < 12; i += 1) wordTasks.push(service.addWords({ words: [{ word: 'word' + i, meaning: 'm' + i }] }))
const assessmentTasks = []
for (let i = 0; i < 8; i += 1) assessmentTasks.push(service.addAssessment({ subject: 'cs', kind: 'mini', items: [{ type: 'choice', score: i, full: 10 }] }))
const mixed = await Promise.all([...wordTasks, ...assessmentTasks])

const words = await service.listWords({})
const assessments = await service.listAssessments({ limit: 100 })
const ids = assessments.items.map(item => item.id)
const uniqueIds = new Set(ids)
console.log(JSON.stringify({
  wordsExpected: 12, wordsGot: words.total,
  assessmentsExpected: 8, assessmentsGot: assessments.items.length,
  idsUnique: ids.length === uniqueIds.size,
  wordsOk: words.total === 12,
  assessmentsOk: assessments.items.length === 8 && ids.length === uniqueIds.size,
  errors: mixed.filter(item => item && item.ok === false).length,
}, null, 2))
