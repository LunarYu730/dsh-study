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

// 1. 登记资料：关联知识点去重/去空白，章节保留
const added = await service.addResource({
  title: '计算机应用基础教程',
  subject: 'cs',
  summary: '第 1 章讲数制转换与编码。原码/反码/补码是计算机表示有符号数的基本方法，正数三码相同，负数需取反加一。',
  tags: ['数制', '编码'],
  points: [' 原码/反码/补码 ', '数制转换', '原码/反码/补码', ''],
  chapter: '第 1 章', page: 12, paragraph: '第 3 段', quote: '正数三码相同，负数取反加一',
})
if (added.item.points.length !== 2) throw new Error('知识点去重/去空白不对：' + JSON.stringify(added.item.points))
if (added.item.chapter !== '第 1 章') throw new Error('章节未保存')
await service.addResource({ title: '英语写作模板', subject: 'english', summary: '作文模板与句型。', points: ['作文模板'], chapter: '写作' })

// 2. 精确命中关联知识点，并给出摘要片段
const exact = await service.traceResources({ point: '原码/反码/补码' })
if (exact.total !== 1 || exact.items[0].matchedBy !== '关联知识点') throw new Error('精确匹配不对：' + JSON.stringify(exact.items))
if (!exact.items[0].snippet.includes('原码/反码/补码')) throw new Error('摘要片段不对：' + exact.items[0].snippet)
if (exact.items[0].page !== 12 || exact.items[0].paragraph !== '第 3 段' || exact.items[0].quote !== '正数三码相同，负数取反加一') throw new Error('页码/段落/摘录未返回：' + JSON.stringify(exact.items[0]))
if (!exact.items[0].file && !exact.items[0].title) throw new Error('命中缺资料标识')

// 3. 部分匹配 / 章节 / 标题 / 标签 / 摘要
const partial = await service.traceResources({ point: '补码' })
if (partial.items[0].matchedBy !== '关联知识点（部分匹配）') throw new Error('部分匹配不对：' + JSON.stringify(partial.items))
const byChapter = await service.traceResources({ point: '第 1 章' })
if (!byChapter.items.some(item => item.matchedBy === '章节')) throw new Error('章节匹配不对')
const byTitle = await service.traceResources({ point: '教程' })
if (!byTitle.items.some(item => item.matchedBy === '标题')) throw new Error('标题匹配不对')
await service.addResource({ title: '错题整理本', subject: 'cs', summary: '按知识点整理错题。', tags: ['高频错题'], points: [] })
const byTag = await service.traceResources({ point: '高频错题' })
if (!byTag.items.some(item => item.matchedBy === '标签')) throw new Error('标签匹配不对：' + JSON.stringify(byTag.items.map(item => item.matchedBy)))
const bySummary = await service.traceResources({ point: '取反加一' })
if (!bySummary.items.some(item => item.matchedBy === '摘要')) throw new Error('摘要匹配不对')

// 4. 科目过滤与无命中
const scoped = await service.traceResources({ point: '原码/反码/补码', subject: 'english' })
if (scoped.total !== 0) throw new Error('科目过滤不对：' + scoped.total)
const none = await service.traceResources({ point: '不存在的知识点' })
if (none.total !== 0 || !none.line.includes('没有匹配')) throw new Error('无命中提示不对：' + none.line)

// 5. 校验
await expectError('missing-point', () => service.traceResources({}))

console.log(JSON.stringify({
  stored: { points: added.item.points, chapter: added.item.chapter },
  exact: { total: exact.total, matchedBy: exact.items[0].matchedBy, snippet: exact.items[0].snippet.slice(0, 40) + '…' },
  partial: partial.items[0].matchedBy,
  chapterHit: byChapter.items.find(item => item.matchedBy === '章节').title,
  titleHit: byTitle.items.find(item => item.matchedBy === '标题').title,
  summaryHit: bySummary.items.find(item => item.matchedBy === '摘要').title,
  scopedTotal: scoped.total,
}, null, 2))
