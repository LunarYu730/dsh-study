import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot: process.argv[2] } })

const ok = await service.completeFocus({ minutes: 25, task: '复习原码/反码/补码' })
if (!ok.ok || ok.minutes !== 25 || !ok.line) throw new Error('专注记录失败：' + JSON.stringify(ok))
const events = await service.listEvents({ days: 1, limit: 20 })
const focus = (events.items || []).find(item => item.action === 'focus.complete')
if (!focus) throw new Error('未写入 focus.complete 事件：' + JSON.stringify(events.items))
if (String(focus.result || '').indexOf('25') < 0) throw new Error('事件结果不带分钟数：' + focus.result)

let code = ''
try { await service.completeFocus({ minutes: 0 }) } catch (error) { code = error && error.code }
if (code !== 'bad-minutes') throw new Error('0 分钟应报 bad-minutes，实际：' + code)

const capped = await service.completeFocus({ minutes: 999 })
if (capped.minutes !== 600) throw new Error('分钟应封顶 600，实际：' + capped.minutes)

console.log(JSON.stringify({ ok: true, minutes: ok.minutes, capped: capped.minutes }))
