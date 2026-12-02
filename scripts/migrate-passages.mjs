import fs from 'node:fs'
import { createStudyService } from '../lib/service.js'

const service = createStudyService({ logger: { info () {}, warn () {} } })
const file = 'C:/Users/a3093/.dsh/dsh-study/profiles/author/questions.jsonl'
const rows = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
const reading = rows.filter(row => row.subject === 'english' && row.kind === 'reading')
console.log('english reading:', reading.length)
const backup = file + '.bak-passage-migrate-' + Date.now()
fs.copyFileSync(file, backup)
console.log('backup:', backup)

const passageTexts = [...new Set(reading.map(row => String(row.passage || '')))].filter(text => text.length > 50)
console.log('distinct passages:', passageTexts.length)

const titles = {
  'Many students spend hours reading textbooks': '阅读文章 1：复习习惯与考试记忆',
  'Online learning has become increasingly popular': '阅读文章 2：在线学习与自律',
  'Many people believe that morning exercise': '阅读文章 3：运动时段与健康习惯',
  'In many countries, bicycles are becoming': '阅读文章 4：城市骑行',
}
const genreOf = key => (key.indexOf('Online') === 0 ? '说明文' : key.indexOf('bicycles') > 0 ? '说明文' : '议论文')

const evidenceMap = [
  // P1 学习习惯
  { stemPrefix: 'What is the main idea of the passage?', passageHead: 'Many students spend hours reading textbooks', quote: 'success in exams depends less on how long you study than on how and when you study', reasoning: '结论句说明成败取决于「怎么学、何时学」而非时长。' },
  { stemPrefix: 'According to the study, when should students review their notes?', passageHead: 'Many students spend hours reading textbooks', quote: 'reviewed their notes within 24 hours of class remembered nearly twice as much', reasoning: '研究数据直接支持 24 小时内复习。' },
  { stemPrefix: 'Why do researchers recommend explaining ideas to a classmate?', passageHead: 'Many students spend hours reading textbooks', quote: 'teaching forces the brain to organize information in a clear way', reasoning: '原文给出解释给同学的原因。' },
  { stemPrefix: 'What problem does studying only before an exam cause?', passageHead: 'Many students spend hours reading textbooks', quote: 'they often forget most of the information a week later', reasoning: '首句说明考前突击会遗忘。' },
  { stemPrefix: 'The phrase "in short"', passageHead: 'Many students spend hours reading textbooks', quote: 'In short, success in exams', reasoning: 'in short 出现在结论句开头。' },
  // P2 在线学习
  { stemPrefix: 'What does the passage mainly discuss?', passageHead: 'Online learning has become increasingly popular', quote: 'It allows students to study at their own pace and to review lessons as many times as they need. However, it also requires strong self-discipline.', reasoning: '两句分别给出优点与挑战。' },
  { stemPrefix: 'What can students do thanks to online learning?', passageHead: 'Online learning has become increasingly popular', quote: 'It allows students to study at their own pace', reasoning: '原文直述自主进度。' },
  { stemPrefix: 'What do successful online learners usually do', passageHead: 'Online learning has become increasingly popular', quote: 'successful online learners usually set clear goals, separate study time from rest time, and ask for help as soon as a problem appears', reasoning: '教师观察的三点做法。' },
  { stemPrefix: 'Why do many learners slowly fall behind?', passageHead: 'Online learning has become increasingly popular', quote: 'Without a fixed timetable, many learners find it hard to keep up with the course and slowly fall behind', reasoning: '原文给出掉队原因。' },
  { stemPrefix: 'The phrase "keep up with"', passageHead: 'Online learning has become increasingly popular', quote: 'many learners find it hard to keep up with the course', reasoning: 'keep up with 语境义为跟上。' },
  // P3 运动健康
  { stemPrefix: 'What is the passage mainly about?', passageHead: 'Many people believe that morning exercise', quote: 'the time of day matters less than doing it at all', reasoning: '首句即中心论点。' },
  { stemPrefix: 'How long did the study last?', passageHead: 'Many people believe that morning exercise', quote: 'followed 3,000 adults for five years', reasoning: '研究持续五年。' },
  { stemPrefix: 'What did the study find about people who exercised regularly?', passageHead: 'Many people believe that morning exercise', quote: 'had a much lower risk of heart disease', reasoning: '研究中规律运动者的结果。' },
  { stemPrefix: 'What may happen if people exercise too hard only at weekends?', passageHead: 'Many people believe that morning exercise', quote: 'may even hurt the body', reasoning: '原文警示周末突击运动可能伤身。' },
  { stemPrefix: 'The phrase "make up for"', passageHead: 'Many people believe that morning exercise', quote: 'exercising too hard at weekends to make up for a week of inactivity', reasoning: 'make up for 语境义为弥补。' },
  // P4 城市骑行
  { stemPrefix: 'What does the passage mainly tell us about cycling in cities?', passageHead: 'In many countries, bicycles are becoming', quote: 'City planners are adding bike lanes, and some companies provide parking and showers for cyclists.', reasoning: '全文讲鼓励骑行的措施与安全前提。' },
  { stemPrefix: 'What do some companies provide for cyclists?', passageHead: 'In many countries, bicycles are becoming', quote: 'some companies provide parking and showers for cyclists', reasoning: '原文直述公司提供停车与淋浴。' },
  { stemPrefix: 'Why is cycling dangerous in some cities?', passageHead: 'In many countries, bicycles are becoming', quote: 'bike lanes are narrow and cars drive too fast', reasoning: '原文给出危险原因。' },
  { stemPrefix: 'What do experts think is necessary for a bicycle-friendly city?', passageHead: 'In many countries, bicycles are becoming', quote: 'safe roads come first', reasoning: '专家认为安全道路优先。' },
  { stemPrefix: 'What does the figure 1.2 tell us about cars?', passageHead: 'In many countries, bicycles are becoming', quote: 'one car carries on average only 1.2 people during rush hours', reasoning: '数据说明汽车载人少、占空间大。' },
]

// 1. 建立文章库
const passages = new Map()
for (const text of passageTexts) {
  const head = Object.keys(titles).find(key => text.indexOf(key) === 0)
  const result = await service.addPassage({
    title: head ? titles[head] : '阅读文章',
    text,
    genre: head ? genreOf(head) : '',
    topic: '英语阅读理解',
    language: 'en',
    sourceMeta: { title: 'AI 原创练习文章（英语阅读替换批次 2026-12-02）', fetchedAt: '2026-12-02' },
  })
  passages.set(text, result.passage)
  console.log('passage:', result.passage.id, result.duplicate ? '(已存在)' : '', result.line)
}

// 2. 逐题挂文章与证据
let migrated = 0
const missing = []
for (const row of reading) {
  const entry = evidenceMap.find(item => row.stem.startsWith(item.stemPrefix) && String(row.passage || '').indexOf(item.passageHead) === 0)
  const passage = passages.get(String(row.passage || ''))
  if (!entry || !passage) { missing.push(row.stem.slice(0, 50)); continue }
  const result = await service.editQuestion({
    id: row.id,
    passageId: passage.id,
    evidence: { paragraph: 1, quote: entry.quote, reasoning: entry.reasoning },
  })
  migrated += 1
  if (migrated <= 3) console.log('edit:', row.id, result.line)
}
console.log('migrated:', migrated, '| missing evidence mapping:', missing.length ? missing : '无')

const after = (await service.listQuestions({})).items.filter(item => item.subject === 'english' && item.kind === 'reading')
console.log('after: reading', after.length, '| with passageId', after.filter(item => item.passageId).length, '| with evidence', after.filter(item => item.evidence && item.evidence.quote).length)
const psgList = await service.listPassages({})
console.log('passages in bank:', psgList.total)
