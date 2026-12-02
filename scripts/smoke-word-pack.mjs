import fs from 'node:fs'
import path from 'node:path'
import { buildZip } from '../lib/docx.js'
import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const work = path.join(path.dirname(path.resolve(libraryRoot)), 'wordpack-fixture')
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

function zpk (card, detail, junkLen = 2048) {
  const header = Buffer.concat([Buffer.from('ZPAK0300'), Buffer.alloc(120)])
  const body = Buffer.from(JSON.stringify(card) + JSON.stringify(detail) + '|'.repeat(16), 'utf8')
  return Buffer.concat([header, body, Buffer.alloc(junkLen, 7)])
}

fs.mkdirSync(work, { recursive: true })
const card = { word: 'apple', mean_cn: 'n.苹果', accent: '/ˈæpl/', sentence: 'I ate an apple.', sentence_trans: '我吃了一个苹果。' }
const detail = { word: { word: 'apple' }, cnMean: [{ mean: '苹果' }, { mean: '苹果树' }], sentences: [{ sentenceEn: 'I ate an apple.', translate: '我吃了一个苹果。' }] }
const zpkBuf = zpk(card, detail)
fs.writeFileSync(path.join(work, 'single.zpk'), zpkBuf)
const zipPath = path.join(work, 'pack.zip')
const zipBuf = buildZip([
  { name: 'words.txt', data: Buffer.from('banana | 香蕉\ncherry,樱桃\n', 'utf8') },
  { name: '408/0/zp_1.zpk', data: zpkBuf },
  { name: '408/README.txt', data: Buffer.from('百词斩离线词书备份', 'utf8') },
])
fs.writeFileSync(zipPath, zipBuf)

// 1. zip 包（zpk + txt）导入词库（README 的行会被过滤，parsed 含无效行）
const first = await service.importWordBank({ path: zipPath, source: '百词斩-408' })
if (first.parsed < 3) throw new Error('zip 解析词数不对（至少 3）：' + JSON.stringify(first))
if (first.added !== 3) throw new Error('zip 导入词数不对：' + JSON.stringify(first))
const bank = await service.listWordBank()
if (bank.total !== 3) throw new Error('词库总数不对：' + bank.total)
const rows = await service.listWordBank().then(data => data.items || [])
// 2. 单文件 .zpk 走词库
const second = await service.importWordFile({ path: path.join(work, 'single.zpk') })
if (!second.line.includes('词库') || second.added !== 0) throw new Error('单 zpk 未路由到词库或未去重：' + JSON.stringify(second))
const bank2 = await service.listWordBank()
if (bank2.total !== 3) throw new Error('重复导入未去重：' + bank2.total)

// 3. 取词进今日词本时带音标/释义
const picked = await service.pickFromBank({ count: 10 })
if (picked.picked !== 3) throw new Error('取词数不对：' + picked.picked)
const words = await service.listWords({ deck: 'all' })
const apple = words.items.find(item => item.word === 'apple')
if (!apple || !apple.meaning.includes('苹果')) throw new Error('取词后缺释义：' + JSON.stringify(apple))
if (!apple.phonetic) throw new Error('取词后缺音标：' + JSON.stringify(apple))

// 4. 坏包：无词条 zip（只有二进制文件，被跳过）
const emptyZip = path.join(work, 'empty.zip')
fs.writeFileSync(emptyZip, buildZip([{ name: 'notes.bin', data: Buffer.from([0, 1, 2, 3]) }]))
try {
  await service.importWordBank({ path: emptyZip })
  throw new Error('空包应报错')
} catch (error) {
  if (!error || error.code !== 'empty-pack') throw error
}

// 5. 词库直练：checkWord 支持词库行（b_ id），不写入今日词本
const bankData = await service.listWordBank({ limit: 5 })
const bankRow = bankData.items[0]
const bankCheck = await service.checkWord({ id: bankRow.id, mode: 'spell', answer: bankRow.word })
if (!bankCheck.correct || bankCheck.item.stage !== 1) throw new Error('词库直练失败：' + JSON.stringify(bankCheck.item))
const todayWords = await service.listWords({ deck: 'all' })
if (todayWords.items.some(item => String(item.id).startsWith('b_'))) throw new Error('词库练习不应写入今日词本')

console.log(JSON.stringify({
  zip: { parsed: first.parsed, added: first.added, line: first.line },
  singleZpk: { added: second.added, line: second.line },
  bank: { total: bank2.total, sources: bank2.sources },
  picked: { picked: picked.picked, sample: { word: apple.word, meaning: apple.meaning, phonetic: apple.phonetic } },
  bankPractice: { id: bankRow.id, stage: bankCheck.item.stage, line: bankCheck.line },
}, null, 2))
