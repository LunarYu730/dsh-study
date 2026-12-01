import fs from 'node:fs'
import { createStudyService } from '../lib/service.js'

const file = 'C:/Users/a3093/.dsh/dsh-study/profiles/author/questions.jsonl'
const rows = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
const oldReading = rows.filter(row => row.subject === 'english' && row.kind === 'reading')
console.log('old english reading:', oldReading.length)

// 先备份整库，再移除旧的「一句话 Reading」题
const backup = file + '.bak-reading-replace-' + Date.now()
fs.copyFileSync(file, backup)
const kept = rows.filter(row => !(row.subject === 'english' && row.kind === 'reading'))
fs.writeFileSync(file, kept.map(row => JSON.stringify(row)).join('\n') + '\n')
console.log('backup:', backup, '| kept:', kept.length)

const P1 = 'Many students spend hours reading textbooks the night before an exam, yet they often forget most of the information a week later. A study of 500 college students found that those who reviewed their notes within 24 hours of class remembered nearly twice as much as those who waited a week. The researchers suggest that short, frequent reviews are far more effective than long study sessions right before an exam. They also recommend explaining ideas to a classmate, because teaching forces the brain to organize information in a clear way. In short, success in exams depends less on how long you study than on how and when you study.'
const P2 = 'Online learning has become increasingly popular in recent years. It allows students to study at their own pace and to review lessons as many times as they need. However, it also requires strong self-discipline. Without a fixed timetable, many learners find it hard to keep up with the course and slowly fall behind. Teachers point out that successful online learners usually set clear goals, separate study time from rest time, and ask for help as soon as a problem appears. Technology can bring knowledge to anyone with an Internet connection, but whether real learning happens still depends on the learner himself.'
const P3 = 'Many people believe that morning exercise is the best way to stay healthy, but recent research suggests the time of day matters less than doing it at all. Scientists at a university followed 3,000 adults for five years and found that those who exercised for about thirty minutes five times a week had a much lower risk of heart disease, whether they exercised in the morning or after work. What really mattered was whether the exercise became a regular habit. The scientists also warned that exercising too hard at weekends to make up for a week of inactivity does not work well and may even hurt the body. A little exercise every day is better than a lot once a week.'
const P4 = 'In many countries, bicycles are becoming a popular way to commute. City planners are adding bike lanes, and some companies provide parking and showers for cyclists. The main reason is that cycling is cheap, healthy and causes no air pollution. In some cities, however, cycling is still dangerous because bike lanes are narrow and cars drive too fast. Experts suggest that a city can only become bicycle-friendly if safe roads come first. They also argue that encouraging cycling helps reduce traffic jams, because one car carries on average only 1.2 people during rush hours, while a bicycle takes up far less space.'

const q = (passage, stem, options, answer, analysis) => ({
  subject: 'english', kind: 'reading', point: '阅读理解', sourceType: 'ai_generated',
  stem, passage, options, answer, analysis, difficulty: 3,
})

const items = [
  // Passage 1
  q(P1, 'What is the main idea of the passage?', ['Students should study longer hours.', 'How and when to study matters most.', 'Exams are too difficult for college students.', 'Textbooks are useless for revision.'], 'How and when to study matters most.', '全文结论：成功与「学多久」相比更取决于「怎么学、何时学」。'),
  q(P1, 'According to the study, when should students review their notes?', ['Within 24 hours of class.', 'Within a week.', 'Only the night before the exam.', 'After the exam.'], 'Within 24 hours of class.', '原文：reviewed their notes within 24 hours of class remembered nearly twice as much。'),
  q(P1, 'Why do researchers recommend explaining ideas to a classmate?', ['It helps the brain organize information clearly.', 'It saves time before the exam.', 'It makes classmates happy.', 'It replaces reading textbooks.'], 'It helps the brain organize information clearly.', '原文：teaching forces the brain to organize information in a clear way。'),
  q(P1, 'What problem does studying only before an exam cause?', ['It costs too much money.', 'Information is easily forgotten.', 'It makes students nervous.', 'It is not allowed by teachers.'], 'Information is easily forgotten.', '首句：考前长时间看书，一周后忘掉大部分信息。'),
  q(P1, 'The phrase "in short" in the last sentence is closest in meaning to ______.', ['in a few words', 'after a while', 'at the end', 'in the near future'], 'in a few words', 'in short 意为「简而言之、总之」。'),
  // Passage 2
  q(P2, 'What does the passage mainly discuss?', ['The popularity of the Internet.', 'The advantages of online learning and its challenge.', 'How to find a good online course.', 'Why teachers dislike online learning.'], 'The advantages of online learning and its challenge.', '文章讲在线学习的优点（自主进度、可回看）与挑战（自律）。'),
  q(P2, 'What can students do thanks to online learning?', ['Study at their own pace.', 'Take exams without teachers.', 'Get free textbooks.', 'Avoid doing homework.'], 'Study at their own pace.', '原文：It allows students to study at their own pace。'),
  q(P2, 'What do successful online learners usually do according to teachers?', ['Set clear goals and ask for help early.', 'Study only at weekends.', 'Take as many courses as possible.', 'Copy notes from classmates.'], 'Set clear goals and ask for help early.', '原文：set clear goals, separate study time from rest time, and ask for help as soon as a problem appears。'),
  q(P2, 'Why do many learners slowly fall behind?', ['Their computers are too slow.', 'They lack a fixed timetable and self-discipline.', 'The courses are too expensive.', 'Teachers do not answer questions.'], 'They lack a fixed timetable and self-discipline.', '原文：Without a fixed timetable, many learners find it hard to keep up。'),
  q(P2, 'The phrase "keep up with" in the passage probably means ______.', ['follow the progress of', 'give up', 'make friends with', 'slow down'], 'follow the progress of', 'keep up with 意为「跟上」。'),
  // Passage 3
  q(P3, 'What is the main idea of the passage?', ['Morning exercise is the best way to stay healthy.', 'Regular exercise matters more than the time of day.', 'Thirty minutes of exercise is too little.', 'Heart disease cannot be prevented.'], 'Regular exercise matters more than the time of day.', '研究结论：运动是否规律比运动时段更重要。'),
  q(P3, 'How long did the study last?', ['Five years.', 'Five weeks.', 'Five months.', 'Thirty years.'], 'Five years.', '原文：followed 3,000 adults for five years。'),
  q(P3, 'What did the study find about people who exercised regularly?', ['They had a lower risk of heart disease.', 'They slept better.', 'They ate more.', 'They worked harder.'], 'They had a lower risk of heart disease.', '原文：had a much lower risk of heart disease。'),
  q(P3, 'What may happen if people exercise too hard only at weekends?', ['They may hurt their body.', 'They will become stronger.', 'They will save time.', 'They will lose weight quickly.'], 'They may hurt their body.', '原文：exercising too hard at weekends ... may even hurt the body。'),
  q(P3, 'The phrase "make up for" in the passage means ______.', ['compensate for', 'give away', 'put off', 'look for'], 'compensate for', 'make up for 意为「弥补」。'),
  // Passage 4
  q(P4, 'What is the main idea of the passage?', ['Bicycles are replacing cars completely.', 'Why cities encourage cycling and what they need to do first.', 'Cycling is too expensive for most people.', 'Bike lanes are always wide enough.'], 'Why cities encourage cycling and what they need to do first.', '文章讲鼓励骑行（便宜、健康、环保）与安全前提（安全道路优先）。'),
  q(P4, 'What do some companies provide for cyclists?', ['Parking and showers.', 'Free bicycles.', 'New bikes.', 'Travel money.'], 'Parking and showers.', '原文：some companies provide parking and showers for cyclists。'),
  q(P4, 'Why is cycling dangerous in some cities?', ['Bike lanes are narrow and cars run too fast.', 'Bicycles are easy to break.', 'The weather is bad.', 'There are too few cyclists.'], 'Bike lanes are narrow and cars run too fast.', '原文：bike lanes are narrow and cars drive too fast。'),
  q(P4, 'What do experts think is necessary for a bicycle-friendly city?', ['Safe roads come first.', 'More highways.', 'Cheaper cars.', 'Longer working hours.'], 'Safe roads come first.', '原文：a city can only become bicycle-friendly if safe roads come first。'),
  q(P4, 'What does the figure 1.2 tell us about cars?', ['Cars carry few people and take more space.', 'Cars are fast in rush hours.', 'Cars are safer than bicycles.', 'Cars cause few traffic jams.'], 'Cars carry few people and take more space.', '原文对比：一辆车高峰期平均只坐 1.2 人，而自行车占空间小得多。'),
]

const service = createStudyService({ logger: { info () {}, warn () {} } })
const result = await service.addQuestions({
  subject: 'english',
  source: { note: '英语阅读替换批次 2026-12-02：AI 原创练习（4 篇 × 5 题，含阅读材料），未审核' },
  items,
})
console.log(JSON.stringify(result, null, 2))

const after = await service.listQuestions({})
const reading = after.items.filter(row => row.subject === 'english' && row.kind === 'reading')
console.log('english reading now:', reading.length, '| with passage:', reading.filter(row => row.passage && row.passage.length > 50).length)
