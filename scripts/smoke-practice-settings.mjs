/**
 * smoke：练习设置（ROI-5 下半）
 * 用法：node scripts/smoke-practice-settings.mjs <libraryRoot>
 * 覆盖：默认设置 → 保存后读取一致 → 非法 count/kinds 报 bad-practice-settings →
 *       「只抽已审核题」题库池只留可正式组卷的题（关掉恢复全量）→ settings.json 其它配置（words）不被清掉。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'
import { loadSettings } from '../lib/settings.js'
import { configFile } from '../lib/paths.js'

// 安全阀：没显式给 DSH_HOME 时用临时目录，避免把造的数据写进真实档案
if (!process.env.DSH_HOME || process.env.DSH_HOME.trim() === '') {
  process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-study-practice-settings-home-'))
}

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
if (!libraryRoot) throw new Error('缺少 libraryRoot 参数：node scripts/smoke-practice-settings.mjs <libraryRoot>')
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

// 1. 默认设置
const initial = await service.practiceSettings()
assert(initial.ok === true, '默认设置读取失败：' + JSON.stringify(initial))
assert(initial.settings.kinds.join(',') === 'fill,reading', '默认题型不对：' + JSON.stringify(initial.settings.kinds))
assert(initial.settings.count === 10, '默认题量不对：' + initial.settings.count)
assert(Array.isArray(initial.settings.subjects) && initial.settings.subjects.length === 0, '默认科目应为空：' + JSON.stringify(initial.settings.subjects))
assert(initial.settings.onlyAudited === false, '默认不应只抽已审核：' + initial.settings.onlyAudited)

// 2. 先写 words 配置：保存练习设置不能清掉其它配置
await service.updateWordConfig({ dailyLimit: 25, intervalSec: 6 })

// 3. 保存 → 再读一致
const saved = await service.savePracticeSettings({ kinds: ['fill', 'set'], count: 5, subjects: ['cs'], onlyAudited: true })
assert(saved.ok === true, '保存设置失败：' + JSON.stringify(saved))
assert(typeof saved.line === 'string' && saved.line.length > 0, '保存应返回提示语')
const after = await service.practiceSettings()
assert(after.settings.kinds.join(',') === 'fill,set', '保存后题型不一致：' + JSON.stringify(after.settings.kinds))
assert(after.settings.count === 5, '保存后题量不一致：' + after.settings.count)
assert(after.settings.subjects.join(',') === 'cs', '保存后科目不一致：' + JSON.stringify(after.settings.subjects))
assert(after.settings.onlyAudited === true, '保存后 onlyAudited 不一致')
const rawSettings = await loadSettings()
assert(rawSettings.words && rawSettings.words.dailyLimit === 25 && rawSettings.words.intervalSec === 6, '练习设置把 words 配置清掉了：' + JSON.stringify(rawSettings.words))
const onDisk = JSON.parse(fs.readFileSync(configFile(), 'utf8'))
assert(onDisk.words && onDisk.words.dailyLimit === 25, 'settings.json 里 words 丢失：' + JSON.stringify(onDisk.words))
assert(onDisk.practice && onDisk.practice.onlyAudited === true, 'settings.json 里没有 practice 段：' + JSON.stringify(onDisk.practice))

// 4. 非法值：bad-practice-settings，且不破坏已保存设置
await expectError('bad-practice-settings', () => service.savePracticeSettings({ count: 0 }))
await expectError('bad-practice-settings', () => service.savePracticeSettings({ count: 51 }))
await expectError('bad-practice-settings', () => service.savePracticeSettings({ kinds: ['choice'] }))
await expectError('bad-practice-settings', () => service.savePracticeSettings({ kinds: [] }))
const afterBad = await service.practiceSettings()
assert(afterBad.settings.count === 5 && afterBad.settings.kinds.join(',') === 'fill,set', '非法保存改坏了设置：' + JSON.stringify(afterBad.settings))

// 5. 造 2 道填空题：一道保持可练习，一道审核通过 → 可正式组卷
const added = await service.addQuestions({
  subject: 'cs',
  items: [
    { stem: '练习设置测试：1 字节 = ______ 位', kind: 'fill', answer: '8', analysis: '1 字节 8 位。', point: '练习设置' },
    { stem: '练习设置测试：十六进制 A = 十进制 ______', kind: 'fill', answer: '10', analysis: 'A=10。', point: '练习设置' },
  ],
})
const questionIds = added.ids || []
assert(questionIds.length === 2, '造题数量不对：' + JSON.stringify(questionIds))
const eligibleId = questionIds[1]
await service.reviewQuestion({ id: eligibleId, status: 'reviewed' })
const bankView = await service.listQuestions({ limit: 10 })
const eligibleRow = (bankView.items || []).find(item => item.id === eligibleId)
assert(eligibleRow && eligibleRow.lifecycle === 'eligible', '审核后应为可正式组卷：' + JSON.stringify(eligibleRow && eligibleRow.lifecycle))

// 6. 只抽已审核：池里只剩 1 题
const strict = await service.startPractice({ kind: 'fill', count: 10, onlyAudited: true })
assert(strict.session.total === 1, '只抽已审核应只抽到 1 题：' + strict.session.total)
assert(strict.question && strict.question.id === eligibleId, '抽到的不是已审核题：' + JSON.stringify(strict.question && strict.question.id))
const finished = await service.answerPractice({ id: strict.session.id, answer: '10' })
assert(finished.done === true, '单题练习应完成')

// 7. 关闭后恢复全量 2 题
const relaxed = await service.startPractice({ kind: 'fill', count: 10, onlyAudited: false })
assert(relaxed.session.total === 2, '关闭只抽已审核后应抽到 2 题：' + relaxed.session.total)

console.log(JSON.stringify({
  defaults: initial.settings,
  saved: after.settings,
  invalid: { count0: true, count51: true, kindInvalid: true, kindsEmpty: true },
  wordsKept: { dailyLimit: rawSettings.words.dailyLimit, intervalSec: rawSettings.words.intervalSec },
  audited: { eligible: 1, strictTotal: strict.session.total, offTotal: relaxed.session.total },
}, null, 2))
