import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

// 造三类可搜数据：资料 / 知识卡 / 单词
await service.addResource({ title: '计算机应用基础教程', subject: 'cs', summary: '数制转换与补码。', points: ['补码'] })
await service.addCard({ subject: 'cs', point: '补码', title: '补码速记', body: '正数三码相同，负数取反加一。' })
await service.addWords({ words: [{ word: 'complement', meaning: '补码', phonetic: '/ˈkɒmplɪmənt/' }] })

// 1. 聚合搜索：多类型合并、只回摘要
const all = await service.searchAll({ q: '补码' })
if (!all.ok) throw new Error('searchAll 未 ok')
const types = all.groups.map(group => group.type).sort()
for (const wanted of ['cards', 'resources', 'words']) {
  if (!types.includes(wanted)) throw new Error('缺类型 ' + wanted + '：' + JSON.stringify(types))
}
if (all.total > 18) throw new Error('条数超限：' + all.total)
if (typeof all.tookMs !== 'number' || all.tookMs < 0) throw new Error('缺耗时')
for (const group of all.groups) {
  if (!group.label || !group.tab) throw new Error('分组缺 label/tab：' + JSON.stringify(group))
  for (const item of group.items) {
    if (!item.type || !item.id || !item.title) throw new Error('结果缺字段：' + JSON.stringify(item))
    if (String(item.snippet || '').length > 120) throw new Error('摘要过长')
  }
}

// 2. types 过滤
const only = await service.searchAll({ q: '补码', types: 'cards' })
if (only.groups.length !== 1 || only.groups[0].type !== 'cards') throw new Error('types 过滤无效：' + JSON.stringify(only.groups.map(g => g.type)))

// 3. 空查询直接返回空，不扫库
const empty = await service.searchAll({ q: '   ' })
if (empty.total !== 0 || empty.groups.length !== 0) throw new Error('空查询应返回空')

// 4. limit 生效
const limited = await service.searchAll({ q: '补码', limit: 1 })
for (const group of limited.groups) {
  if (group.items.length > 1) throw new Error('limit 未生效：' + group.items.length)
}

// 5. 无结果时返回空分组而不是报错
const miss = await service.searchAll({ q: 'zzz-no-such-token' })
if (!miss.ok || miss.total !== 0) throw new Error('无结果应返回空：' + JSON.stringify(miss))

console.log(JSON.stringify({ ok: true, groups: types, total: all.total, tookMs: all.tookMs }))
