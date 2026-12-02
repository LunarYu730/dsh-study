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

// 1. 造数据：测评（低分知识点）+ 单词 + 题库题
await service.addAssessment({ subject: 'cs', kind: 'mini', knowledge: [{ point: '反馈测试点', score: 3, full: 10 }], items: [{ type: 'choice', score: 3, full: 10 }] })
await service.addWords({ words: [{ word: 'feedback', meaning: '反馈' }] })
await service.addQuestions({ subject: 'cs', items: [{ stem: '反馈测试题：1+1 等于几？', options: ['1', '2'], answer: '2', analysis: '2', kind: 'choice', point: '反馈测试点' }] })

// 2. 每条学习推荐都带理由
const feed = await service.dailyFeed({})
const point = feed.items.find(item => item.type === 'point')
if (!point) throw new Error('缺少知识点推荐：' + JSON.stringify(feed.items.map(item => item.type)))
if (!point.reason || !point.reason.includes('掌握度')) throw new Error('知识点推荐缺理由：' + JSON.stringify(point))
if (!point.why || point.why.basis !== 'mastery-gap') throw new Error('知识点推荐缺可解释依据')
const words = feed.items.find(item => item.type === 'words')
if (!words || !words.reason) throw new Error('单词推荐缺理由')
const question = feed.items.find(item => item.type === 'question')
if (!question || !question.reason) throw new Error('今日一题缺理由')

// 3. 反馈 → 影响排序（已掌握 30 天不推荐该知识点）
const fb = await service.postFeedFeedback({ itemId: point.id, itemType: 'point', subject: point.subject, point: point.title, action: 'mastered' })
if (!fb.ok || !fb.feedback.id.startsWith('ff_')) throw new Error('反馈未记录')
const feed2 = await service.dailyFeed({})
const point2 = feed2.items.find(item => item.type === 'point' && item.subject === 'cs')
if (point2) throw new Error('已掌握的知识点仍被推荐')
if (!(feed2.suppressed >= 1)) throw new Error('响应缺少 suppressed 计数')
if (!feed2.line.includes('跳过')) throw new Error('提示行缺少跳过说明：' + feed2.line)

// 4. 稍后（1 天）/ 不相关（7 天）同样生效
await service.postFeedFeedback({ itemId: 'words', itemType: 'words', subject: '', point: '', action: 'later' })
const feed3 = await service.dailyFeed({})
if (feed3.items.some(item => item.type === 'words')) throw new Error('稍后反馈后单词仍在推荐')
await service.postFeedFeedback({ itemId: 'question', itemType: 'question', action: 'irrelevant' })
const feed4 = await service.dailyFeed({})
if (feed4.items.some(item => item.type === 'question')) throw new Error('不相关反馈后题目仍在推荐')

// 5. 校验与列表
await expectError('missing-item', () => service.postFeedFeedback({ action: 'later' }))
await expectError('bad-action', () => service.postFeedFeedback({ itemId: 'x', action: 'unknown' }))
const list = await service.listFeedFeedback({})
if (list.total !== 3) throw new Error('反馈数量不对：' + list.total)

// 6. 反馈落盘
const file = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author', 'feed_feedback.jsonl')
if (!fs.existsSync(file)) throw new Error('反馈文件未落盘')
const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
if (rows.length !== 3 || !rows[0].at) throw new Error('反馈落盘内容不对')

console.log(JSON.stringify({
  firstFeed: { types: feed.items.map(item => item.type), pointReason: point.reason, wordsReason: words.reason, questionReason: question.reason },
  suppressedAfterMastered: feed2.suppressed,
  afterLater: { wordsRemoved: !feed3.items.some(item => item.type === 'words') },
  afterIrrelevant: { questionRemoved: !feed4.items.some(item => item.type === 'question') },
  feedbackRows: rows.length,
}, null, 2))
