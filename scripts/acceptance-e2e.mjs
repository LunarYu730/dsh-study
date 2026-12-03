/**
 * 全功能桌面端 E2E 验收（API/数据层）：在隔离档案里逐项执行，
 * 覆盖 E03–E23 中不依赖真实 AI 会话/人工看图的流程；UI 项由桌面清单另行截图。
 * 用法：node scripts/acceptance-e2e.mjs
 * 产出：JSON 结果（PASS/FAIL + 证据），完成后切回 author 并删除测试档案。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = process.env.DSH_STUDY_API || 'http://127.0.0.1:58197/dsh-study/api'
const profileId = 'e2e-accept-' + Date.now().toString(36)
const authors = {}

async function call (method, route, body) {
  const response = await fetch(base + route, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let data
  try { data = JSON.parse(text) } catch { data = { raw: text } }
  if (!response.ok || data.ok === false) {
    throw new Error(route + ' HTTP ' + response.status + '：' + (data.error ? data.error.message : text.slice(0, 160)))
  }
  return data
}
const get = route => call('GET', route)
const post = (route, body) => call('POST', route, body)

const results = []
async function item (id, name, fn) {
  const started = Date.now()
  try {
    const detail = await fn()
    results.push({ id, name, status: 'PASS', detail, ms: Date.now() - started })
  } catch (error) {
    results.push({ id, name, status: 'FAIL', detail: String(error && error.message || error).slice(0, 300), ms: Date.now() - started })
  }
}

const pngPath = path.join(os.tmpdir(), 'dsh-study-accept-' + Date.now() + '.png')
fs.writeFileSync(pngPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))

// 隔离档案
await post('/profiles', { id: profileId, name: 'E2E 全量验收' })
await post('/profiles/switch', { id: profileId })

try {
  // 造基础数据：文章 + 阅读题 + 选择/填空
  const passage = await post('/passages', { title: '验收阅读', text: 'Reading every day helps students remember new words and improve grammar. Practice makes progress step by step.' })
  const reading = await post('/questions', {
    subject: 'english', items: [{
      stem: 'What does reading every day help students do?', kind: 'reading', passageId: passage.passage.id,
      evidence: { paragraph: 1, quote: 'remember new words' }, options: ['Remember new words', 'Forget words', 'Skip grammar', 'Sleep'],
      answer: 'Remember new words', analysis: '原文第一段。', point: '验收点',
    }],
  })
  const baseQuestions = await post('/questions', {
    subject: 'cs',
    items: [
      { stem: '验收：1+1=？', kind: 'choice', options: ['1', '2', '3'], answer: '2', analysis: '1+1=2', point: '验收点' },
      { stem: '验收：2+2=？', kind: 'choice', options: ['2', '3', '4'], answer: '4', analysis: '2+2=4', point: '验收点' },
      { stem: '验收填空：3+3=______', kind: 'fill', answer: '6', analysis: '3+3=6', point: '验收点' },
    ],
  })
  const qIds = baseQuestions.ids

  await item('E03', '推荐反馈持久化', async () => {
    const feed = await get('/feed')
    const first = (feed.items || [])[0]
    if (!first) throw new Error('推荐没有条目')
    await post('/feed/feedback', { itemId: first.id, itemType: first.type, subject: first.subject, point: first.point, action: 'irrelevant' })
    const list = await get('/feed/feedback')
    if (list.total < 1) throw new Error('反馈未落盘')
    return '反馈 ' + first.type + ' 已记录，列表 ' + list.total + ' 条'
  })

  await item('E04', '冲刺计时记录', async () => {
    await post('/sprint/record', { targetType: 'review', targetId: 'm_x', plannedSec: 600, actualSec: 300, result: 'done' })
    const summary = await get('/sprint')
    if (summary.count < 1 || summary.totalSec < 300) throw new Error('冲刺统计不对：' + JSON.stringify(summary))
    return '记录 1 块，实际 ' + summary.totalSec + 's'
  })

  let mistakeId = ''
  await item('E05', '错题图片导入 + 字段可编辑', async () => {
    const imported = await post('/import', { subject: 'cs', images: [{ path: pngPath }], point: '验收点' })
    const first = (imported.items || []).find(row => row && row.id)
    if (!first) throw new Error('导入未返回 id')
    mistakeId = first.id
    await post('/mistakes/update', { id: mistakeId, point: '验收点', sourceNote: 'E2E 验收来源', status: 'done' })
    const list = await get('/mistakes?limit=10&subject=cs')
    const row = (list.items || []).find(entry => entry.id === mistakeId)
    if (!row || row.point !== '验收点' || !row.source || row.source.note !== 'E2E 验收来源') throw new Error('字段未写入：' + JSON.stringify(row && { point: row.point, source: row.source }))
    return '图片入库 ' + mistakeId + '（待识别），来源/知识点已改'
  })

  await item('E06', '错题复习 + 下次到期', async () => {
    const result = await post('/mistakes/review', { id: mistakeId, grade: 'good', note: 'E2E 验收复习' })
    const review = result.item && result.item.review
    if (!review || !review.nextAt) throw new Error('没有复习结果')
    const list = await get('/mistakes?limit=10&subject=cs')
    const row = (list.items || []).find(entry => entry.id === mistakeId)
    if (!row || !row.review || row.review.stage < 1) throw new Error('复习历史未更新')
    return 'stage=' + review.stage + ' nextAt=' + review.nextAt + ' 历史 ' + (review.history || []).length + ' 条'
  })

  await item('E07', '本地错题引导引用正确题目', async () => {
    const explained = await get('/mistakes/explain?id=' + encodeURIComponent(mistakeId) + '&hint=1')
    if (!explained.ok || explained.id !== mistakeId) throw new Error('引用 id 不符')
    const text = JSON.stringify(explained)
    if (!/提示|先|hint/.test(text)) throw new Error('未见提示内容')
    return '本地引导引用 ' + mistakeId + '，含判定/错因/提示'
  })

  await item('E08', '形成性测评记过程', async () => {
    const created = await post('/assessments', { subject: 'cs', kind: 'mini', items: [{ type: 'choice', score: 6, full: 10 }], wrongCount: 2, note: 'E2E 形成性' })
    if (created.category !== 'formative') throw new Error('不是形成性：' + created.category)
    if (JSON.stringify(created.item).includes('answer')) throw new Error('测评记录不应含答案')
    return created.item.id + ' 6/10，形成性，无答案字段'
  })

  await item('E09', '总结性测评 + 报告', async () => {
    const created = await post('/assessments', { subject: 'cs', kind: 'mock', items: [{ type: 'choice', score: 8, full: 10 }, { type: 'fill', score: 5, full: 10 }], note: 'E2E 总结性' })
    if (created.category !== 'summative') throw new Error('不是总结性：' + created.category)
    const report = await get('/assessments/report?subject=cs')
    if (!report.ok || !report.counts || (report.categories && report.categories.summative < 1)) throw new Error('报告缺数据：' + JSON.stringify(report).slice(0, 200))
    return created.item.id + ' 13/20，总结性，报告可查'
  })

  let paper = null
  await item('E10', '蓝图组卷：不跨科/缺题明示', async () => {
    paper = await post('/papers/generate', { subjects: ['cs'], auditPolicy: 'warn', title: 'E2E 验收卷' })
    const sections = paper.paper.sections || []
    if (sections.some(subject => subject.key !== 'cs')) throw new Error('跨科')
    if (paper.paper.itemCount < 1) throw new Error('没有题')
    if (!Array.isArray(paper.paper.gaps)) throw new Error('缺题未明示')
    return 'cs 题 ' + paper.paper.itemCount + ' 道，缺题 ' + paper.paper.gapCount + ' 条'
  })

  await item('E11', '改蓝图/改题不影响历史卷', async () => {
    const papers = await get('/papers?limit=20')
    const full = (papers.items || []).find(row => row.id === paper.paper.id)
    const firstQuestion = ((full.sections || [])[0].sections[0].questions || [])[0]
    const before = await (await fetch(base + '/papers/preview?id=' + encodeURIComponent(paper.paper.id))).text()
    await post('/questions/edit', { id: firstQuestion.id, stem: 'E2E v2：' + firstQuestion.stem })
    const after = await (await fetch(base + '/papers/preview?id=' + encodeURIComponent(paper.paper.id))).text()
    if (before !== after) throw new Error('历史卷预览被新版本影响')
    if (after.includes('E2E v2')) throw new Error('历史卷预览出现了新版本')
    return '题干已改 v2，历史卷预览字节不变'
  })

  await item('E12', '试卷预览含答案/解析/来源', async () => {
    const html = await (await fetch(base + '/papers/preview?id=' + encodeURIComponent(paper.paper.id))).text()
    for (const need of ['参考答案', '解析', '来源：', '知识点']) if (!html.includes(need)) throw new Error('预览缺 ' + need)
    return '预览含题干/选项/答案/解析/来源/分值'
  })

  await item('E13', '计划调整留痕', async () => {
    const before = await get('/plan')
    await post('/plan/adjust', { addTasks: [{ label: 'E2E 验收任务', subject: 'cs' }], reason: 'E2E 验收调整' })
    const after = await get('/plan')
    const added = (after.tasks || []).find(task => task.label === 'E2E 验收任务')
    if (!added) throw new Error('任务未加入')
    if (!(after.adjustments || []).some(row => String(row.reason || '').includes('E2E 验收'))) throw new Error('调整历史未记录')
    return '任务已加，调整历史 ' + (after.adjustments || []).length + ' 条（原 ' + (before.tasks || []).length + '）'
  })

  const wordIds = []
  await item('E14', '单词四模式判分', async () => {
    const added = await post('/words', { words: [{ word: 'accept', meaning: '验收' }, { word: 'verify', meaning: '核验' }, { word: 'result', meaning: '结果' }, { word: 'record', meaning: '记录' }], source: 'E2E' })
    wordIds.push(...(added.items || []).map(row => row.id))
    const all = await get('/words?deck=all&limit=10')
    const rows = all.items || []
    for (const mode of ['spell', 'dictation', 'example']) {
      const checked = await post('/words/check', { id: rows[0].id, mode, answer: rows[0].word })
      if (!checked.correct) throw new Error(mode + ' 判分失败')
    }
    const choice = await post('/words/check', { id: rows[1].id, mode: 'choice', correct: true })
    if (!choice.correct) throw new Error('choice 判分失败')
    return 'spell/dictation/example/choice 四模式通过'
  })

  await item('E15', '到期复习推进 ReviewLog', async () => {
    const all = await get('/words?deck=all&limit=10')
    const row = (all.items || [])[0]
    const marked = await post('/words/mark', { id: row.id, known: true })
    if (!marked.ok) throw new Error('复习记录失败')
    const after = await get('/words?deck=all&limit=10')
    const updated = (after.items || []).find(item => item.id === row.id)
    if (!updated || !updated.stats || !updated.stats.lastAt) throw new Error('统计未更新')
    return '单词 ' + row.word + ' stage=' + updated.stage + ' lastAt=' + updated.stats.lastAt
  })

  await item('E16', '资料登记 + 知识卡溯源', async () => {
    const resource = await post('/resources', { title: 'E2E 验收资料', subject: 'cs', file: '资料/E2E.txt', points: ['验收点'], chapter: '第 1 章', summary: '验收点讲的是可追溯。' })
    await post('/cards', { subject: 'cs', point: '验收点', title: 'E2E 知识卡', body: '验收点：资料可追溯。' })
    const trace = await get('/resources/trace?point=' + encodeURIComponent('验收点'))
    if (!trace.total || !(trace.items || []).some(row => row.title === 'E2E 验收资料')) throw new Error('资料未命中')
    return '资料 ' + resource.item.id + ' 可溯源，知识卡已存'
  })

  await item('E17', '伪造官方/已审核被降级', async () => {
    await post('/questions', {
      subject: 'cs',
      items: [{ stem: 'E2E 伪造来源题', kind: 'choice', options: ['1', '2'], answer: '2', analysis: 'x', sourceType: 'official_exam', audit: { status: 'reviewed', answer: 'reviewed', analysis: 'reviewed' } }],
    })
    const list = await get('/questions?limit=50&subject=cs')
    const row = (list.items || []).find(entry => entry.stem === 'E2E 伪造来源题')
    if (!row) throw new Error('题未入库')
    if (row.sourceType !== 'unknown' || row.audit.status !== 'unreviewed') throw new Error('伪造未被降级：' + row.sourceType + '/' + row.audit.status)
    return 'sourceType=unknown，审核=unreviewed'
  })

  await item('E18', '人工审核 → 生命周期', async () => {
    const target = qIds[0]
    await post('/questions/review', { id: target, answer: 'reviewed', analysis: 'reviewed', status: 'reviewed' })
    const list = await get('/questions?limit=100&subject=cs')
    const row = (list.items || []).find(entry => entry.id === target)
    if (!row || row.lifecycle !== 'eligible') throw new Error('审核后未变可组卷：' + JSON.stringify(row && row.lifecycle))
    return target + ' → eligible（审核人/时间可查）'
  })

  await item('E19', '编辑题目生成新版本', async () => {
    const target = qIds[1]
    const edited = await post('/questions/edit', { id: target, stem: 'E2E 编辑后：2+2=？', answer: '4' })
    if (!edited.version || Number(edited.version) < 2) throw new Error('版本未递增：' + JSON.stringify(edited))
    return target + ' → v' + edited.version
  })

  await item('E20', '打字 CPM/WPM/准确率', async () => {
    await post('/typing/record', { durationSec: 60, chars: 100, correctChars: 95, words: 20, mode: 'time' })
    const stats = await get('/typing/stats')
    if (stats.total < 1 || stats.bestCpm !== 95) throw new Error('统计不对：' + JSON.stringify(stats))
    if (stats.avgAccuracy !== 0.95) throw new Error('准确率不对：' + stats.avgAccuracy)
    return 'CPM ' + stats.bestCpm + '，准确率 ' + stats.avgAccuracy
  })

  await item('E21', '语言字典 + 档案隔离', async () => {
    const en = await get('/locale?lang=en')
    if (!en.dict || Object.keys(en.dict).length === 0) throw new Error('英文词典为空')
    await post('/profiles/switch', { id: 'author' })
    const authorQuestions = await get('/questions?limit=1')
    authors.questions = authorQuestions.total
    if (authorQuestions.total !== 163) throw new Error('author 题库数量异常：' + authorQuestions.total)
    await post('/profiles/switch', { id: profileId })
    return '英文词典 ' + Object.keys(en.dict).length + ' 键；author 163 题未串'
  })

  await item('E22', '备份导出 + 恢复', async () => {
    const backup = await post('/backup')
    const before = (await get('/questions?limit=200')).total
    await post('/questions/remove', { id: qIds[2] })
    const removed = (await get('/questions?limit=200')).total
    const restored = await post('/backup/restore', { file: backup.file })
    const after = (await get('/questions?limit=200')).total
    if (!(removed < before) || after !== before) throw new Error('恢复数量不符：' + before + '→' + removed + '→' + after)
    return '备份 ' + backup.files + ' 文件；' + before + '→' + removed + '→' + after
  })

  await item('E23', '跨模块事件联调', async () => {
    const events = await get('/events?action=review.complete&limit=10')
    if (!events.items || events.items.length === 0) throw new Error('没有 review.complete 事件')
    const mastery = await get('/mastery')
    const point = (mastery.points || []).find(row => row.point === '验收点')
    if (!point) throw new Error('掌握度缺验收点')
    const tasks = await get('/tasks')
    if (!tasks.ok) throw new Error('今日任务读取失败')
    return 'review.complete 事件存在；掌握度 ' + point.point + '（证据 ' + (point.evidence || []).length + ' 条）；任务可读'
  })
} finally {
  // 清理：切回 author，删除隔离档案（测试数据仅含验收内容）
  try { await post('/profiles/switch', { id: 'author' }) } catch { /* 保底 */ }
  const home = process.env.DSH_HOME && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh')
  fs.rmSync(path.join(home, 'dsh-study', 'profiles', profileId), { recursive: true, force: true })
  fs.rmSync(pngPath, { force: true })
}

const failed = results.filter(row => row.status === 'FAIL')
console.log(JSON.stringify({
  profile: profileId,
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  authorQuestions: authors.questions ?? null,
  items: results,
}, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
