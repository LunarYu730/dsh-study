import { createStudyService } from '../lib/service.js'

const P3 = 'Many people believe that morning exercise is the best way to stay healthy, but recent research suggests the time of day matters less than doing it at all. Scientists at a university followed 3,000 adults for five years and found that those who exercised for about thirty minutes five times a week had a much lower risk of heart disease, whether they exercised in the morning or after work. What really mattered was whether the exercise became a regular habit. The scientists also warned that exercising too hard at weekends to make up for a week of inactivity does not work well and may even hurt the body. A little exercise every day is better than a lot once a week.'
const P4 = 'In many countries, bicycles are becoming a popular way to commute. City planners are adding bike lanes, and some companies provide parking and showers for cyclists. The main reason is that cycling is cheap, healthy and causes no air pollution. In some cities, however, cycling is still dangerous because bike lanes are narrow and cars drive too fast. Experts suggest that a city can only become bicycle-friendly if safe roads come first. They also argue that encouraging cycling helps reduce traffic jams, because one car carries on average only 1.2 people during rush hours, while a bicycle takes up far less space.'

const service = createStudyService({ logger: { info () {}, warn () {} } })
const result = await service.addQuestions({
  subject: 'english',
  source: { note: '英语阅读替换批次 2026-12-02：AI 原创练习（补回 2 道主旨题），未审核' },
  items: [
    { subject: 'english', kind: 'reading', point: '阅读理解', sourceType: 'ai_generated', stem: 'What is the passage mainly about?', passage: P3,
      options: ['Morning exercise is the best way to stay healthy.', 'Regular exercise matters more than the time of day.', 'Thirty minutes of exercise is too little.', 'Heart disease cannot be prevented.'],
      answer: 'Regular exercise matters more than the time of day.', analysis: '研究结论：运动是否规律比运动时段更重要。' },
    { subject: 'english', kind: 'reading', point: '阅读理解', sourceType: 'ai_generated', stem: 'What does the passage mainly tell us about cycling in cities?', passage: P4,
      options: ['Bicycles are replacing cars completely.', 'Why cities encourage cycling and what they need to do first.', 'Cycling is too expensive for most people.', 'Bike lanes are always wide enough.'],
      answer: 'Why cities encourage cycling and what they need to do first.', analysis: '文章讲鼓励骑行（便宜、健康、环保）与安全前提（安全道路优先）。' },
  ],
})
console.log(JSON.stringify(result, null, 2))
const after = await service.listQuestions({})
const reading = after.items.filter(row => row.subject === 'english' && row.kind === 'reading')
console.log('english reading now:', reading.length, '| with passage:', reading.filter(row => row.passage && row.passage.length > 50).length)
