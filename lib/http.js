import { gzipSync } from 'node:zlib'
import { StudyError } from './service.js'
import { redactError } from './log.js'

export const API_PREFIX = '/dsh-study/api'

const LOOPBACK_NAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

const GZIP_MIN_BYTES = 2 * 1024

/** ROI-6：解析 accept-encoding，只认 gzip（q=0 视为不接受；其余编码原样下发）。 */
function acceptsGzip (request) {
  const raw = String(request?.headers?.['accept-encoding'] ?? '')
  for (const part of raw.split(',')) {
    const [name, ...params] = part.split(';').map(piece => piece.trim())
    if (name.toLowerCase() !== 'gzip') continue
    const q = params.map(piece => /^q=([\d.]+)$/i.exec(piece)).find(Boolean)
    if (!q || Number(q[1]) > 0) return true
  }
  return false
}

function writeJson (response, status, body) {
  const text = JSON.stringify(body)
  const raw = Buffer.from(text, 'utf8')
  // ROI-6：JSON 超过 2KB 且客户端接受 gzip 时压缩传输；错误响应（4xx/5xx）保持原样
  if (raw.length > GZIP_MIN_BYTES && status < 400 && acceptsGzip(response?.req)) {
    const gzipped = gzipSync(raw)
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-encoding': 'gzip',
      'vary': 'Accept-Encoding',
      'content-length': gzipped.length,
    })
    response.end(gzipped)
    return
  }
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': raw.length,
  })
  response.end(raw)
}

function hostNameOf (request) {
  const raw = String(request?.headers?.host ?? '')
  return raw.replace(/:\d+$/, '').trim().toLowerCase()
}

/**
 * 本地信任围栏：默认接受 loopback。
 * Desktop 壳可能用 dsh-app:// 之类来源，先用 DSH_STUDY_TRUST_ALL=1 兜底，
 * 并把见过的 Host 记进 /health，方便收紧（对照 dsh-shared 的 isTrustedApiRequest）。
 */
function isTrusted (request) {
  if (process.env.DSH_STUDY_TRUST_ALL === '1') return true
  const name = hostNameOf(request)
  if (name === '') return true
  if (LOOPBACK_NAMES.has(name)) return true
  if (name.startsWith('dsh-app') || name === 'dsh.internal') return true
  const extra = String(process.env.DSH_STUDY_TRUSTED_HOSTS ?? '')
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean)
  return extra.includes(name)
}

function readJsonBody (request, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on('data', chunk => {
      size += chunk.length
      if (size > limit) {
        reject(new StudyError(413, 'body-too-large', '请求体过大'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new StudyError(400, 'bad-json', '请求体不是合法 JSON'))
      }
    })
    request.on('error', reject)
  })
}

export function createApiHandler ({ service, logger = console } = {}) {
  return async function handler (request, response) {
    const url = new URL(request.url ?? '/', 'http://dsh-study.local')
    const pathname = url.pathname.replace(/\/+$/, '') || '/'
    const suffix = pathname.startsWith(API_PREFIX) ? pathname.slice(API_PREFIX.length) || '/' : pathname
    const method = String(request.method ?? 'GET').toUpperCase()
    const host = String(request.headers?.host ?? '')

    try {
      if (!isTrusted(request)) {
        writeJson(response, 403, { ok: false, error: { code: 'forbidden', message: `untrusted host: ${host}` } })
        return
      }

      if (method === 'GET' && (suffix === '/' || suffix === '/health')) {
        writeJson(response, 200, await service.health(host))
        return
      }
      if (method === 'GET' && suffix === '/mistakes/search') {
        writeJson(response, 200, await service.searchMistakes({
          q: url.searchParams.get('q') ?? undefined,
          point: url.searchParams.get('point') ?? undefined,
          subject: url.searchParams.get('subject') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
        }))
        return
      }
      if (method === 'GET' && suffix === '/search') {
        writeJson(response, 200, await service.searchAll({
          q: url.searchParams.get('q') ?? undefined,
          types: url.searchParams.get('types') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
        }))
        return
      }
      if (method === 'GET' && suffix === '/assessments') {
        writeJson(response, 200, await service.listAssessments({
          subject: url.searchParams.get('subject') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/assessments') {
        writeJson(response, 200, await service.addAssessment(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/assessments/report') {
        writeJson(response, 200, await service.assessmentReport({ subject: url.searchParams.get('subject') ?? undefined }))
        return
      }
      if (method === 'GET' && suffix === '/blueprints/audit') {
        writeJson(response, 200, await service.blueprintAudit())
        return
      }
      if (method === 'POST' && suffix === '/papers/docx') {
        writeJson(response, 200, await service.exportPaperDocx(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/papers') {
        const paperId = url.searchParams.get('id')
        if (paperId) {
          writeJson(response, 200, await service.getPaper({ id: paperId }))
          return
        }
        writeJson(response, 200, await service.listPapers({
          subject: url.searchParams.get('subject') ?? undefined,
          status: url.searchParams.get('status') ?? undefined,
          summary: url.searchParams.get('summary') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/papers/status') {
        writeJson(response, 200, await service.setPaperStatus(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/papers') {
        writeJson(response, 200, await service.savePaper(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/papers/grade') {
        writeJson(response, 200, await service.gradePaper(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mock/start') {
        writeJson(response, 200, await service.startMock(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mock/submit') {
        writeJson(response, 200, await service.submitMock(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mock/grade') {
        writeJson(response, 200, await service.gradeMock(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mock/abandon') {
        writeJson(response, 200, await service.abandonMock(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/mocks') {
        writeJson(response, 200, await service.listMocks({ limit: url.searchParams.get('limit') ?? undefined }))
        return
      }
      if (method === 'GET' && suffix === '/plan/adaptive') {
        writeJson(response, 200, await service.planAdaptive())
        return
      }
      if (method === 'POST' && suffix === '/plan/adaptive/apply') {
        writeJson(response, 200, await service.applyPlanAdaptive(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/plan') {
        writeJson(response, 200, await service.loadPlan())
        return
      }
      if (method === 'POST' && suffix === '/plan/generate') {
        writeJson(response, 200, await service.generatePlan(await readJsonBody(request)))
        return
      }
      if ((method === 'POST' || method === 'PUT') && (suffix === '/plan' || suffix === '/plan/adjust')) {
        writeJson(response, 200, await service.adjustPlan(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/words/check') {
        writeJson(response, 200, await service.checkWord(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/words') {
        writeJson(response, 200, await service.listWords({
          limit: url.searchParams.get('limit') ?? undefined,
          deck: url.searchParams.get('deck') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/profile/update') {
        writeJson(response, 200, await service.updateProfileSettings(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/words/config') {
        writeJson(response, 200, await service.getWordConfig())
        return
      }
      if (method === 'POST' && suffix === '/words/config') {
        writeJson(response, 200, await service.updateWordConfig(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/settings/network') {
        writeJson(response, 200, await service.updateNetworkSetting(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/words/bank') {
        writeJson(response, 200, await service.listWordBank({ limit: url.searchParams.get('limit') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/words/bank/import') {
        writeJson(response, 200, await service.importWordBank(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/words/bank/pick') {
        writeJson(response, 200, await service.pickFromBank(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/words/groups') {
        writeJson(response, 200, await service.wordGroups())
        return
      }
      if (method === 'POST' && suffix === '/words/group') {
        writeJson(response, 200, await service.groupWords(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/words/deck') {
        writeJson(response, 200, await service.rebuildDeck())
        return
      }
      if (method === 'POST' && (suffix === '/import/preview' || suffix === '/import/apply')) {
        const body = await readJsonBody(request)
        writeJson(response, 200, await service.importCenter({ ...body, apply: suffix === '/import/apply' }))
        return
      }
      if (method === 'POST' && suffix === '/questions/import-public') {
        writeJson(response, 200, await service.importQuestionsFromPublic(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/migrate') {
        writeJson(response, 200, await service.migrateQuestions(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/export/questions') {
        writeJson(response, 200, await service.exportQuestions({ format: url.searchParams.get('format') ?? undefined }))
        return
      }
      if (method === 'GET' && suffix === '/export/papers') {
        writeJson(response, 200, await service.exportPapers({ format: url.searchParams.get('format') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/import/questions') {
        writeJson(response, 200, await service.importQuestions(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/questions') {
        const questionId = url.searchParams.get('id')
        if (questionId) {
          writeJson(response, 200, await service.getQuestion({ id: questionId }))
          return
        }
        writeJson(response, 200, await service.listQuestions({
          subject: url.searchParams.get('subject') ?? undefined,
          point: url.searchParams.get('point') ?? undefined,
          q: url.searchParams.get('q') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
          audit: url.searchParams.get('audit') ?? undefined,
          sourceType: url.searchParams.get('sourceType') ?? undefined,
          verify: url.searchParams.get('verify') ?? undefined,
          sort: url.searchParams.get('sort') ?? undefined,
          compact: url.searchParams.get('compact') ?? undefined,
          fields: url.searchParams.get('fields') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/questions') {
        writeJson(response, 200, await service.addQuestions(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/events') {
        const list = await service.listEvents({
          limit: url.searchParams.get('limit') ?? undefined,
          action: url.searchParams.get('action') ?? undefined,
          category: url.searchParams.get('category') ?? undefined,
          since: url.searchParams.get('since') ?? undefined,
        })
        const summary = await service.eventSummary({ days: url.searchParams.get('days') ?? undefined })
        writeJson(response, 200, { ...list, summary })
        return
      }
      if (method === 'GET' && suffix === '/metrics') {
        writeJson(response, 200, await service.metricsSnapshot({ days: url.searchParams.get('days') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/events') {
        writeJson(response, 200, await service.recordEvent(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/passages') {
        writeJson(response, 200, await service.listPassages({ q: url.searchParams.get('q') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/passages') {
        writeJson(response, 200, await service.addPassage(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/lifecycle') {
        writeJson(response, 200, await service.setQuestionLifecycle(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/quality') {
        writeJson(response, 200, await service.checkQuestionQuality(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/edit') {
        writeJson(response, 200, await service.editQuestion(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/remove') {
        writeJson(response, 200, await service.removeQuestion(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/review') {
        writeJson(response, 200, await service.reviewQuestion(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/verify-source') {
        writeJson(response, 200, await service.reviewSource(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/papers/blueprints') {
        writeJson(response, 200, { ok: true, blueprints: await service.blueprintsList() })
        return
      }
      if (method === 'GET' && suffix === '/papers/blueprint') {
        writeJson(response, 200, await service.blueprintOf())
        return
      }
      if (method === 'POST' && (suffix === '/papers/generate' || suffix === '/papers/blueprint')) {
        writeJson(response, 200, await service.generateExamPaper(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/papers/preview') {
        const html = await service.paperPreview({ id: url.searchParams.get('id') || '' })
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(html) })
        response.end(html)
        return
      }
      if (method === 'POST' && (suffix === '/questions/paper' || suffix === '/paper/from-bank')) {
        writeJson(response, 200, await service.buildPaperFromBank(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/practice') {
        writeJson(response, 200, await service.practiceStatus({ limit: url.searchParams.get('limit') ?? undefined }))
        return
      }
      if (method === 'GET' && suffix === '/lexicon') {
        writeJson(response, 200, await service.listLexicon({
          status: url.searchParams.get('status') ?? undefined,
          q: url.searchParams.get('q') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/lexicon/lookup') {
        writeJson(response, 200, await service.lookupWord(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/lexicon/mark') {
        writeJson(response, 200, await service.markLexiconWord(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/lexicon/recycle') {
        writeJson(response, 200, await service.recycleLexiconWords(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/practice/settings') {
        writeJson(response, 200, await service.practiceSettings())
        return
      }
      if (method === 'POST' && suffix === '/practice/settings') {
        writeJson(response, 200, await service.savePracticeSettings(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/practice/start') {
        writeJson(response, 200, await service.startPractice(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/practice/answer') {
        writeJson(response, 200, await service.answerPractice(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/session/latest') {
        writeJson(response, 200, await service.latestSessionReply({ id: url.searchParams.get('id') ?? '' }))
        return
      }
      if (method === 'GET' && (suffix === '/mistakes/explain' || suffix === '/explain')) {
        writeJson(response, 200, await service.explainMistake({
          id: url.searchParams.get('id') ?? '',
          hint: url.searchParams.get('hint') ?? undefined,
        }))
        return
      }
      if (method === 'GET' && suffix === '/feed/feedback') {
        writeJson(response, 200, await service.listFeedFeedback({ limit: url.searchParams.get('limit') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/feed/feedback') {
        writeJson(response, 200, await service.postFeedFeedback(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/sprint') {
        writeJson(response, 200, await service.sprintSummary({ date: url.searchParams.get('date') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/sprint/record') {
        writeJson(response, 200, await service.recordSprint(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && (suffix === '/feed' || suffix === '/daily')) {
        writeJson(response, 200, await service.dailyFeed({ fresh: url.searchParams.get('fresh') ?? '0' }))
        return
      }
      if (method === 'GET' && (suffix === '/typing' || suffix === '/typing/stats')) {
        writeJson(response, 200, await service.typingStats())
        return
      }
      if (method === 'POST' && (suffix === '/typing' || suffix === '/typing/record')) {
        writeJson(response, 200, await service.recordTyping(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && (suffix === '/locale' || suffix === '/i18n')) {
        writeJson(response, 200, await service.getLocale({ lang: url.searchParams.get('lang') ?? undefined }))
        return
      }
      if (method === 'GET' && (suffix === '/mastery' || suffix === '/points')) {
        writeJson(response, 200, await service.pointMastery())
        return
      }
      if (method === 'GET' && suffix === '/dashboard') {
        writeJson(response, 200, await service.dashboard())
        return
      }
      if (method === 'GET' && suffix === '/today') {
        writeJson(response, 200, await service.todaySnapshot())
        return
      }
      if (method === 'GET' && suffix === '/inbox') {
        writeJson(response, 200, await service.inbox())
        return
      }
      if (method === 'POST' && suffix === '/focus/complete') {
        writeJson(response, 200, await service.completeFocus(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/records/batch') {
        writeJson(response, 200, await service.batchRecords(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/operations') {
        writeJson(response, 200, await service.listOperations({ limit: url.searchParams.get('limit') ?? undefined }))
        return
      }
      if (method === 'POST' && suffix === '/operations/undo') {
        writeJson(response, 200, await service.undoOperation(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/resources/practice') {
        writeJson(response, 200, await service.practiceFromResource(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mistakes/retest/start') {
        writeJson(response, 200, await service.startRetest(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mistakes/retest/grade') {
        writeJson(response, 200, await service.gradeRetest(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/assessments/remediate') {
        writeJson(response, 200, await service.remediateAssessment(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/today/feedback') {
        writeJson(response, 200, await service.recordTodayFeedback(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mistakes/import') {
        writeJson(response, 200, await service.importImages(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/tasks') {
        writeJson(response, 200, await service.todayTasks())
        return
      }
      if (method === 'POST' && suffix === '/words') {
        writeJson(response, 200, await service.addWords(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/words/mark') {
        writeJson(response, 200, await service.markWord(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/resources/trace') {
        writeJson(response, 200, await service.traceResources({
          point: url.searchParams.get('point') ?? undefined,
          subject: url.searchParams.get('subject') ?? undefined,
          q: url.searchParams.get('q') ?? undefined,
        }))
        return
      }
      if (method === 'GET' && suffix === '/resources') {
        writeJson(response, 200, await service.listResources({ subject: url.searchParams.get('subject') ?? undefined }))
        return
      }
      if (suffix === '/study-folder') {
        if (method === 'GET') { writeJson(response, 200, await service.getStudyFolder()); return }
        if (method === 'POST') { writeJson(response, 200, await service.setStudyFolder(await readJsonBody(request))); return }
      }
      if (method === 'POST' && suffix === '/words/import') {
        writeJson(response, 200, await service.importWordFile(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && (suffix === '/resources/folder' || suffix === '/resources/import')) {
        writeJson(response, 200, await service.importResourceFolder(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/resources') {
        writeJson(response, 200, await service.addResource(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/research/status') {
        writeJson(response, 200, await service.researchStatus())
        return
      }
      if (method === 'POST' && suffix === '/research/search') {
        writeJson(response, 200, await service.researchSearch(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/research/extract') {
        writeJson(response, 200, await service.researchExtract(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/research/save') {
        writeJson(response, 200, await service.saveResearchResource(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/parse/upload') {
        writeJson(response, 200, await service.parseUpload(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/resources/upload') {
        writeJson(response, 200, await service.saveUploadedResource(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/parse/preview') {
        writeJson(response, 200, await service.parsePreview(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/questions/verify') {
        writeJson(response, 200, await service.verifyQuestion(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/questions/audit-report') {
        writeJson(response, 200, await service.auditBank({ limit: url.searchParams.get('limit') ?? undefined }))
        return
      }
      if (method === 'GET' && suffix === '/questions/dedupe-report') {
        writeJson(response, 200, await service.dedupeBank())
        return
      }
      if (method === 'GET' && suffix === '/cards') {
        writeJson(response, 200, await service.listCards({
          subject: url.searchParams.get('subject') ?? undefined,
          point: url.searchParams.get('point') ?? undefined,
          q: url.searchParams.get('q') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/cards') {
        writeJson(response, 200, await service.addCard(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/remove') {
        writeJson(response, 200, await service.removeRecord(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/tutor/status') {
        writeJson(response, 200, await service.tutorStatus({ id: url.searchParams.get('id') ?? '' }))
        return
      }
      if (method === 'POST' && suffix === '/tutor/feedback') {
        writeJson(response, 200, await service.tutorFeedback(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/session/prompt') {
        writeJson(response, 200, await service.sessionPrompt({
          kind: url.searchParams.get('kind') ?? 'mistakes',
          id: url.searchParams.get('id') ?? '',
          mode: url.searchParams.get('mode') ?? 'explain',
        }))
        return
      }
      if (method === 'POST' && (suffix === '/session/import' || suffix === '/open')) {
        writeJson(response, 200, await service.openInSession(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/overview') {
        writeJson(response, 200, await service.overview())
        return
      }
      if (method === 'GET' && suffix === '/state') {
        writeJson(response, 200, { ok: true, state: await service.loadState() })
        return
      }
      if ((method === 'POST' || method === 'PUT') && (suffix === '/state' || suffix === '/state/update')) {
        writeJson(response, 200, await service.updateState(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/mistakes') {
        writeJson(response, 200, await service.listMistakes({
          subject: url.searchParams.get('subject') ?? undefined,
          limit: url.searchParams.get('limit') ?? undefined,
          status: url.searchParams.get('status') ?? undefined,
          hideSplit: url.searchParams.get('hideSplit') === '1',
        }))
        return
      }
      if (method === 'POST' && suffix === '/mistakes/split') {
        writeJson(response, 200, await service.splitMistakes(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/mistakes/review') {
        writeJson(response, 200, await service.reviewMistake(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/import') {
        writeJson(response, 200, await service.importImages(await readJsonBody(request)))
        return
      }
      if ((method === 'POST' || method === 'PUT') && (suffix === '/mistakes/update' || suffix === '/mistakes')) {
        writeJson(response, 200, await service.updateMistake(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/grading-summary') {
        writeJson(response, 200, await service.gradingSummary({
          assessmentId: url.searchParams.get('assessmentId') ?? undefined,
        }))
        return
      }
      if (method === 'POST' && suffix === '/media') {
        writeJson(response, 200, await service.saveMediaVariant(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && (suffix === '/export/dictation' || suffix === '/dictation')) {
        writeJson(response, 200, await service.exportDictation(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/export/mistakes') {
        writeJson(response, 200, await service.exportMistakesDocx(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/export/weekly') {
        writeJson(response, 200, await service.exportWeeklyDocx())
        return
      }
      if (method === 'POST' && (suffix === '/export/backup' || suffix === '/backup')) {
        writeJson(response, 200, await service.exportBackup())
        return
      }
      if (method === 'POST' && suffix === '/backup/restore') {
        writeJson(response, 200, await service.restoreBackup(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/profiles') {
        writeJson(response, 200, await service.listProfiles())
        return
      }
      if (method === 'POST' && suffix === '/profiles') {
        writeJson(response, 200, await service.createProfile(await readJsonBody(request)))
        return
      }
      if (method === 'POST' && suffix === '/profiles/switch') {
        writeJson(response, 200, await service.switchProfile(await readJsonBody(request)))
        return
      }
      if (method === 'GET' && suffix === '/media') {
        const file = await service.mediaFile(url.searchParams.get('path'))
        response.writeHead(200, {
          'content-type': file.contentType,
          'cache-control': 'private, max-age=86400',
          'content-length': file.size,
        })
        const { createReadStream } = await import('node:fs')
        createReadStream(file.abs).pipe(response)
        return
      }
      if (method === 'POST' && suffix === '/client/mount') {
        writeJson(response, 200, service.recordClientMount(await readJsonBody(request)))
        return
      }
      if ((method === 'POST' || method === 'PUT') && suffix === '/settings') {
        writeJson(response, 200, await service.updateSettings(await readJsonBody(request)))
        return
      }

      writeJson(response, 404, { ok: false, error: { code: 'not-found', message: `no route ${method} ${pathname}` } })
    } catch (error) {
      const status = error instanceof StudyError ? error.status : (error?.status ?? 500)
      const code = error instanceof StudyError ? error.code : 'internal'
      if (status >= 500) logger.warn?.(`[dsh-study] ${method} ${pathname} failed: ${redactError(error)}`)
      writeJson(response, status, { ok: false, error: { code, message: error?.message ?? 'internal error' } })
    }
  }
}
