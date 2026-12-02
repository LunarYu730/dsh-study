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

// 1. 词包与三种文本模式
await service.addWords({ words: [
  { word: 'apple', meaning: '苹果', phonetic: '/ˈæpl/', example: 'She ate an apple after lunch.' },
  { word: 'banana', meaning: '香蕉', example: 'Monkeys like banana.' },
  { word: 'cherry', meaning: '樱桃', example: 'The cherry is red.' },
] })
const deck = await service.listWords({})
if (deck.items.length < 3) throw new Error('词包数量不对：' + deck.items.length)
const first = deck.items[0]

const wrongSpell = await service.checkWord({ id: first.id, mode: 'spell', answer: 'appl' })
if (wrongSpell.correct) throw new Error('错误拼写应判错')
if (wrongSpell.item.stats.byMode.spell.wrong !== 1 || wrongSpell.item.stage !== 0) throw new Error('错误成绩未写入 byMode 或阶段未归零：' + JSON.stringify(wrongSpell.item))

const rightSpell = await service.checkWord({ id: first.id, mode: 'spell', answer: '  APPLE ' })
if (!rightSpell.correct) throw new Error('大小写/空格差异应判对')
if (rightSpell.item.stats.byMode.spell.right !== 1 || rightSpell.item.stage !== 1) throw new Error('正确成绩未写入 byMode 或阶段未推进')

const dictation = await service.checkWord({ id: first.id, mode: 'dictation', answer: 'apple' })
if (!dictation.correct || !dictation.item.stats.byMode.dictation) throw new Error('听写模式失败')
const example = await service.checkWord({ id: first.id, mode: 'example', answer: 'apple' })
if (!example.correct || !example.item.stats.byMode.example) throw new Error('例句模式失败')

// 2. 选择模式：只认 correct 布尔
const choiceRight = await service.checkWord({ id: first.id, mode: 'choice', correct: true })
if (!choiceRight.correct || choiceRight.item.stats.byMode.choice.right !== 1) throw new Error('选择模式记分不对')
const choiceWrong = await service.checkWord({ id: first.id, mode: 'choice', correct: false })
if (choiceWrong.correct || choiceWrong.item.stats.byMode.choice.wrong !== 1) throw new Error('选择模式判错不对')

// 3. 汇总：分模式成绩聚合
const deck2 = await service.listWords({})
for (const mode of ['spell', 'dictation', 'example', 'choice']) {
  if (!deck2.modeStats || !deck2.modeStats[mode]) throw new Error('缺少分模式汇总：' + mode)
}
if (deck2.modeStats.spell.right !== 1 || deck2.modeStats.spell.wrong !== 1) throw new Error('拼写汇总不对：' + JSON.stringify(deck2.modeStats.spell))
if (deck2.modeStats.choice.right !== 1 || deck2.modeStats.choice.wrong !== 1) throw new Error('选择汇总不对：' + JSON.stringify(deck2.modeStats.choice))

// 4. 校验
await expectError('missing-id', () => service.checkWord({ mode: 'spell', answer: 'x' }))
await expectError('bad-mode', () => service.checkWord({ id: first.id, mode: 'unknown', answer: 'x' }))
await expectError('missing-answer', () => service.checkWord({ id: first.id, mode: 'spell', answer: '  ' }))
await expectError('missing-correct', () => service.checkWord({ id: first.id, mode: 'choice' }))
await expectError('not-found', () => service.checkWord({ id: 'w_not_exist', mode: 'spell', answer: 'x' }))

// 5. 事件带模式与对错
const events = (await service.listEvents({ action: 'word.review', limit: 20 })).items
const results = events.map(item => item.result)
for (const want of ['spell/correct', 'spell/wrong', 'dictation/correct', 'example/correct', 'choice/correct', 'choice/wrong']) {
  if (!results.includes(want)) throw new Error('缺事件 result ' + want + '，实际：' + results.join(','))
}

console.log(JSON.stringify({
  word: first.word,
  spell: { right: rightSpell.item.stats.byMode.spell.right, wrong: wrongSpell.item.stats.byMode.spell.wrong, stageAfterRight: rightSpell.item.stage },
  modeStats: deck2.modeStats,
  events: results.slice(0, 6),
}, null, 2))
