/** 19：章节 dry-run —— 只生成建议，不写题库。 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const profile = process.env.DSH_STUDY_PROFILE || 'author'
const file = path.join(home, 'dsh-study', 'profiles', profile, 'questions.jsonl')
const rows = (await fs.readFile(file, 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)
const rules = {
  cs: [
    ['计算机基础', ['硬件','CPU','存储器','存储单位','输入输出','软件分类','程序设计语言','计算机基础','多媒体','进制','原码','反码','补码']],
    ['操作系统', ['操作系统','Windows']],
    ['Office 2010', ['Office','Word','Excel','PPT']],
    ['网络与安全', ['网络','IP','域名','信息安全','网络安全','安全']],
    ['数据库', ['数据库']],
  ],
  c: [
    ['基础语法', ['标识符','数据类型','运算符','算术','自增','条件运算','基本语法']],
    ['流程控制', ['流程控制','分支','循环']],
    ['函数', ['函数']],
    ['数组与字符串', ['数组','字符串','字符']],
    ['指针', ['指针']],
    ['结构体与文件', ['结构体','文件']],
    ['编程综合', ['编程']],
  ],
  math: [
    ['函数与极限', ['函数','极限','连续','间断','等价无穷小','零点']],
    ['导数与微分', ['导数','求导','偏导数','单调','极值']],
    ['积分学', ['积分','旋转体','二重']],
    ['微分方程', ['微分方程']],
    ['线性代数', ['矩阵','行列式','线性方程组']],
    ['概率统计', ['概率','正态','分布函数']],
  ],
  english: [
    ['完形填空', ['完形']],
    ['阅读理解', ['阅读']],
    ['翻译', ['翻译']],
    ['写作', ['写作']],
    ['词汇与语法', []]
  ],
}
const propose = (q) => {
  const subject = String(q.subject || '')
  const point = String(q.point || '')
  const kind = String(q.kind || '')
  const list = rules[subject] || []
  for (const [chapter, words] of list) {
    if (words.length === 0) continue
    if (words.some(word => point.indexOf(word) >= 0)) return chapter
  }
  if (subject === 'english') return '词汇与语法'
  return '未分章'
}
const proposed = rows.map(q => ({ id: q.id, subject: q.subject, point: q.point, kind: q.kind, proposedChapter: propose(q), oldChapter: q.chapter || null }))
const bySubject = {}
for (const item of proposed) {
  const subject = String(item.subject || '未标注')
  bySubject[subject] = bySubject[subject] || { total: 0, chapters: {}, unmatched: 0 }
  bySubject[subject].total += 1
  bySubject[subject].chapters[item.proposedChapter] = (bySubject[subject].chapters[item.proposedChapter] || 0) + 1
  if (item.proposedChapter === '未分章') bySubject[subject].unmatched += 1
}
const unmatched = proposed.filter(item => item.proposedChapter === '未分章')
const report = { total: rows.length, mapped: rows.length - unmatched.length, unmatched: unmatched.length, bySubject, unmatchedSamples: unmatched.slice(0, 40) }
const apply = process.argv.includes('--apply')
if (apply) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backup = file + '.bak-chapter-' + stamp
  await fs.copyFile(file, backup)
  const byId = new Map(proposed.map(item => [item.id, item.proposedChapter]))
  const next = rows.map(row => ({ ...row, chapter: byId.get(row.id) || row.chapter || null }))
  await fs.writeFile(file, next.map(row => JSON.stringify(row)).join('\n') + '\n', 'utf8')
  report.applied = true
  report.backup = backup
}
await fs.mkdir('C:/Users/a3093/Desktop/edu/dsh-study/doc/审计数据', { recursive: true })
await fs.writeFile('C:/Users/a3093/Desktop/edu/dsh-study/doc/审计数据/chapter-proposal-v1.88.json', JSON.stringify({ generatedAt: new Date().toISOString(), report, proposed }, null, 2), 'utf8')
console.log(JSON.stringify(report, null, 1).slice(0, 8000))