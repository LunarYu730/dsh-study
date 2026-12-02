/**
 * P2-6 LWT 风格上下文查词与词汇回收：
 * - lookupWord：生词本 → 词库 → 今日词本 逐级查义；remember 记录上下文与查词次数
 * - markLexiconWord：new / learning / known 状态与释义
 * - recycleLexiconWords：把生词/在学词回收进今日词本（已会不回收、已在词本跳过）
 */
import fs from 'node:fs/promises'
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

// 词库 + 今日词本各放一个词，验证查词来源
await fs.mkdir(libraryRoot, { recursive: true })
const bankFile = path.join(libraryRoot, 'words.txt')
await fs.writeFile(bankFile, 'meticulous | 一丝不苟的\nserendipity | 意外发现\n', 'utf8')
const imported = await service.importWordBank({ path: bankFile, subject: 'english', source: '测试词库' })
if (imported.added < 2) throw new Error('词库导入失败：' + JSON.stringify(imported))
await service.addWords({ words: [{ word: 'diligent', meaning: '勤勉的', phonetic: '/ˈdɪlɪdʒənt/' }], source: '测试' })

// 1. 查词来源：词库 / 今日词本；remember=false 不写生词本
let hit = await service.lookupWord({ word: 'meticulous' })
if (hit.meaning !== '一丝不苟的') throw new Error('词库查询释义不对：' + JSON.stringify(hit))
if (!hit.sources.includes('词库') || !hit.inBank) throw new Error('应命中词库：' + JSON.stringify(hit.sources))
let list = await service.listLexicon({})
if (list.total !== 0) throw new Error('remember=false 不应写生词本：' + JSON.stringify(list))

hit = await service.lookupWord({ word: 'diligent', remember: true })
if (hit.meaning !== '勤勉的') throw new Error('今日词本查询释义不对：' + JSON.stringify(hit))
if (!hit.inToday || !hit.sources.includes('今日词本')) throw new Error('应命中今日词本：' + JSON.stringify(hit))
if (hit.status !== 'new') throw new Error('首次记录应为生词：' + hit.status)

// 2. 记录查词与上下文（重复上下文去重，查词次数累加）
const context = 'She is diligent enough to review her notes every day.'
hit = await service.lookupWord({ word: 'diligent', context, passageId: 'psg_test_1', remember: true })
if (!hit.contexts || hit.contexts.length !== 1 || hit.contexts[0].text !== context) throw new Error('上下文未记录：' + JSON.stringify(hit.contexts))
hit = await service.lookupWord({ word: 'diligent', context, passageId: 'psg_test_1', remember: true })
if (hit.contexts.length !== 1) throw new Error('重复上下文应去重：' + JSON.stringify(hit.contexts))
list = await service.listLexicon({})
const diligent = list.items.find(item => item.word === 'diligent')
if (!diligent || Number(diligent.lookups) < 3) throw new Error('查词次数未累加：' + JSON.stringify(diligent))

// 3. 标记状态与释义
let marked = await service.markLexiconWord({ word: 'diligent', status: 'learning', meaning: '勤勉的；用功的' })
if (marked.item.status !== 'learning' || marked.item.meaning.indexOf('用功') < 0) throw new Error('标记未生效：' + JSON.stringify(marked.item))
await service.markLexiconWord({ word: 'meticulous', status: 'new', meaning: '一丝不苟的' })
list = await service.listLexicon({})
if (list.counts.learning !== 1 || list.counts.new !== 1) throw new Error('状态计数不对：' + JSON.stringify(list.counts))

// 4. 回收进今日词本：已会不回收、已在词本跳过
await service.markLexiconWord({ word: 'meticulous', status: 'known' })
await service.markLexiconWord({ word: 'serendipity', status: 'learning', meaning: '意外发现' })
let recycled = await service.recycleLexiconWords({ limit: 10 })
if (recycled.added !== 1) throw new Error('应只回收在学词（已会不回收）：' + JSON.stringify(recycled))
const words = await service.listWords({ deck: 'all', limit: 100 })
if (!words.items.some(item => item.word === 'serendipity')) throw new Error('回收后未进今日词本：' + JSON.stringify(words.items.map(item => item.word)))
recycled = await service.recycleLexiconWords({ limit: 10 })
if (recycled.added !== 0 || recycled.skipped < 1) throw new Error('已在词本应跳过：' + JSON.stringify(recycled))

// 5. 单词回收（word 参数）
await service.markLexiconWord({ word: 'quaint', status: 'new', meaning: '古雅的' })
recycled = await service.recycleLexiconWords({ word: 'quaint', limit: 1 })
if (recycled.added !== 1) throw new Error('单词回收失败：' + JSON.stringify(recycled))

// 6. 已会词列表与过滤
list = await service.listLexicon({ status: 'known' })
if (list.items.length !== 1 || list.items[0].word !== 'meticulous') throw new Error('已会过滤不对：' + JSON.stringify(list.items))
if (list.counts.new + list.counts.learning + list.counts.known !== list.total) throw new Error('状态合计不对')

// 7. 非法输入
await expectError('missing-word', () => service.lookupWord({ word: '  ' }))
await expectError('missing-word', () => service.markLexiconWord({ word: '' }))

// 8. 事件留痕
const lexiconEvents = (await service.listEvents({ action: 'word.lexicon', limit: 50 })).items
const recycleEvents = (await service.listEvents({ action: 'word.recycle', limit: 50 })).items
if (lexiconEvents.length < 2) throw new Error('word.lexicon 事件不足：' + lexiconEvents.length)
if (recycleEvents.length < 2) throw new Error('word.recycle 事件不足：' + recycleEvents.length)

console.log(JSON.stringify({
  lookup: { bank: true, today: true, remember: true, contextsDeduped: true },
  mark: { learning: true, known: true, counts: list.counts },
  recycle: { added: 2, skippedExisting: true, knownExcluded: true },
  events: { lexicon: lexiconEvents.length, recycle: recycleEvents.length },
}, null, 2))
