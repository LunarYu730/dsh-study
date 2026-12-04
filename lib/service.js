import fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
import os from 'node:os'
import { profileDir, profileRoot } from './paths.js'
import { AUTHOR_PROFILE, TEMPLATES, ensureStudyHome, loadProfile, loadSettings, saveSettings } from './settings.js'
import { ensureDir, readJson, readJsonl, writeJson, writeJsonl } from './store.js'
import { addRow, isoDay, listRows, makeId, numberOr, patchRow, pick } from './records.js'
import { attainmentOf, categoryOf, evaluateGates, itemTypeRate, mockAverage, mockFloor, trendOf } from './metrics.js'
import { buildBlocksDocx, buildPaperDocx, buildDictationDocx, buildZip, readZip, PAPER_LAYOUTS } from './docx.js'
import { withLock } from './lock.js'
import { EXAM_BLUEPRINTS, DEFAULT_BLUEPRINT_ID, auditBlueprint } from './blueprints.js'
import { loadLocale, supportedLocales } from './i18n.js'
import { mmddOf, scheduleReview, wordConfig, WORD_STAGES } from './schedule.js'
import { PRACTICE_KINDS, practiceQuestionShape, sanitizePracticeQuestion, practiceShuffle, normalizePracticeAnswer, optionTextOfLetter, gradePracticeQuestion, practiceSummary, practiceStartLine } from './practice.js'
import { WORD_MODES, WORD_MODE_TEXT, normalizeWordAnswer, normalizeLexiconWord, lexiconContextEntry, appendLexiconContext } from './words.js'
import { EVENT_CATALOG, normalizeEventAction, eventCategoryOf, eventLabelOf, shapeEvent } from './events.js'
import { redactPath } from './log.js'
import { TRANSFER_FORMATS, csvEscape, parseCsvTable, QUESTION_CSV_HEADERS, STRUCTURED_QUESTION_FIELDS, questionsCsv, papersCsv } from './transfer.js'
import { parseFile, parsePastedText, ParseError } from './parse.js'
import { researchStatus, searchWeb, extractPages, ResearchError, toPublicError } from './research.js'
import { runBankAudit, dedupeReport, classifyDuplicate, auditQuestion } from './question-audit.js'
import { SOURCE_TYPES, SOURCE_VERIFY_STATUS, inferSourceType, normalizeSourceEvidence, missingSourceEvidence, shapeSourceVerify, shapeSourceMeta, shapeAudit, rubricTotal, rubricText, normalizeWhitespace, parseMathNumber, sameMathValue, techText, codeEnvText, questionShape, evaluateQuestionQuality, buildQualityMap, summarizeQuality } from './question-quality.js'
import {
  assessmentFileOf, cardsFileOf, eventsFileOf, feedFeedbackFileOf, lexiconFileOf, mistakesFile,
  mocksFileOf, operationsFileOf, paperFileOf, passagesFileOf, plansFileOf, practiceFileOf, questionHistoryFileOf, questionsFileOf,
  resourcesFileOf, sprintFileOf, stateFile, wordbankFileOf, wordsFileOf,
} from './service-files.js'
import {
  contentTypeOf, dayParts, exifOrientation, imageSize, nextSequence, readSourceImage,
  resolveInLibrary, sha256, sniffImage, toPosix,
} from './library.js'

const VERSION = '1.88.0'
const BUILD = 'v1.88.0-2026-12-05'

/** 带 HTTP 状态码的错误，路由层直接转成响应。 */
export class StudyError extends Error {
  constructor (status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function findSubject (profile, key) {
  const wanted = String(key ?? '').trim()
  if (wanted === '') throw new StudyError(400, 'bad-subject', '缺少科目：传 subject（如 cs / math / english / c）')
  const subjects = Array.isArray(profile.subjects) ? profile.subjects : []
  const hit = subjects.find(item => item.key === wanted || item.name === wanted || item.dir === wanted)
  if (!hit) {
    throw new StudyError(400, 'unknown-subject', `未知科目 ${wanted}；可用：${subjects.map(s => `${s.key}(${s.dir})`).join('、')}`)
  }
  return hit
}

const SUBJECT_STATUS = ['not-started', 'learning', 'done']
const ASSESSMENT_KINDS = ['diagnostic', 'phase', 'weekly', 'mock', 'mini']
const PAPER_KINDS = ['weekly', 'chapter', 'mock', 'special', 'variant']
const PAPER_STATUS = ['todo', 'done', 'graded']

// ROI-5 下半：练习设置（题型 / 默认题量 / 来源科目 / 是否只抽已审核题），存 settings.json 的 practice 段
const PRACTICE_SETTINGS_DEFAULTS = { kinds: ['fill', 'reading'], count: 10, subjects: [], onlyAudited: false }
const PRACTICE_SETTING_KIND_TEXT = { fill: '填空', reading: '阅读理解', set: '题组' }

/** 合法化 settings.practice：缺省或脏数据都收敛到默认值。 */
function normalizePracticeSettings (raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const kinds = Array.isArray(source.kinds)
    ? [...new Set(source.kinds.map(item => String(item === undefined || item === null ? '' : item).trim()).filter(item => PRACTICE_KINDS.includes(item)))]
    : []
  const countNumber = Math.floor(Number(source.count))
  const count = Number.isFinite(countNumber) && countNumber >= 1 && countNumber <= 50 ? countNumber : PRACTICE_SETTINGS_DEFAULTS.count
  const subjects = Array.isArray(source.subjects)
    ? [...new Set(source.subjects.map(item => String(item === undefined || item === null ? '' : item).trim()).filter(Boolean))]
    : []
  return {
    kinds: kinds.length > 0 ? kinds : PRACTICE_SETTINGS_DEFAULTS.kinds.slice(),
    count,
    subjects,
    onlyAudited: source.onlyAudited === true,
  }
}

function practiceSettingsLine (settings) {
  return '练习设置：题型 ' + settings.kinds.map(kind => PRACTICE_SETTING_KIND_TEXT[kind] || kind).join(' / ')
    + ' · 默认题量 ' + settings.count
    + ' · 来源 ' + (settings.subjects.length > 0 ? settings.subjects.join(' / ') : '全部科目')
    + (settings.onlyAudited ? ' · 只抽已审核题' : '')
}

export function createStudyService ({ logger = console, config = {}, importToSession = null, runtimeProbe = null } = {}) {
  let cached = null
  let readyPromise = null
  const mounts = { count: 0, lastAt: null, lastSlot: null, lastUserAgent: null, lastHost: null }
  const toolReports = []
  const hostsSeen = new Set()

  /** P3-5 隐私：离线模式（settings.network=false 或 DSH_STUDY_OFFLINE=1）时禁止联网抓取。 */
  async function networkEnabled () {
    if (process.env.DSH_STUDY_OFFLINE === '1') return false
    try {
      const settings = await loadSettings()
      return settings.network !== false
    } catch {
      return true
    }
  }

  async function assertNetwork (what) {
    if (!(await networkEnabled())) throw new StudyError(403, 'offline', '离线模式已开启：' + what + '需要联网，可在设置页开启联网')
  }

  async function updateNetworkSetting ({ enabled } = {}) {
    const ctx = await ready()
    const settings = await loadSettings()
    const network = enabled !== false
    await saveSettings({ ...settings, network })
    return { ok: true, network, line: network ? '已开启联网（快讯/文章摘要/词表链接）' : '已关闭联网：只读本地数据' }
  }

  async function ready () {
    if (cached) return cached
    if (!readyPromise) {
      readyPromise = (async () => {
        await ensureStudyHome()
        const settings = await loadSettings()
        const profileId = typeof config.profileId === 'string' && config.profileId !== ''
          ? config.profileId
          : settings.activeProfile
        const { profile, created } = await loadProfile(profileId)
        await ensureDir(profileDir(profileId))
        const libraryRoot = typeof config.libraryRoot === 'string' && config.libraryRoot !== ''
          ? config.libraryRoot
          : settings.libraryRoot
        cached = { settings, profileId, profile, libraryRoot, profileCreated: created }
        logger.info?.(`[dsh-study] profile=${profileId} (${profile.name}) library=${redactPath(libraryRoot)}`)
        return cached
      })()
    }
    return readyPromise
  }

  async function libraryExists (root) {
    try {
      const stat = await fs.stat(root)
      return stat.isDirectory()
    } catch {
      return false
    }
  }

  async function health (host) {
    const ctx = await ready()
    if (typeof host === 'string' && host !== '') {
      hostsSeen.add(host)
      mounts.lastHost = host
    }
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const bySubject = {}
    const byStatus = {}
    const today = new Date().toISOString().slice(0, 10)
    const dueReviewCount = rows.filter(row => row.review && typeof row.review.nextAt === 'string' && row.review.nextAt !== '' && row.review.nextAt <= today).length
    for (const row of rows) {
      bySubject[row.subject] = (bySubject[row.subject] ?? 0) + 1
      byStatus[row.status] = (byStatus[row.status] ?? 0) + 1
    }
    return {
      ok: true,
      name: 'dsh-study',
      version: VERSION,
      build: BUILD,
      profileId: ctx.profileId,
      profileName: ctx.profile.name,
      profileCreated: ctx.profileCreated,
    runtime: typeof runtimeProbe === 'function' ? (() => { try { return runtimeProbe() } catch (error) { return { error: String(error) } } })() : null,
      libraryRoot: ctx.libraryRoot,
      libraryExists: await libraryExists(ctx.libraryRoot),
      subjects: (ctx.profile.subjects ?? []).map(s => ({ key: s.key, name: s.name, dir: s.dir })),
      mistakes: { total: rows.length, bySubject, byStatus, dueReview: dueReviewCount },
      network: await networkEnabled(),
      client: { ...mounts },
      tools: toolReports,
      hostsSeen: [...hostsSeen],
      features: { publicImport: ctx.settings && ctx.settings.allowPublicImport === true },
      now: new Date().toISOString(),
    }
  }

  async function listMistakes ({ subject, limit = 100, hideSplit = false, status } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    let filtered = subject ? rows.filter(row => row.subject === subject) : rows
    if (status) filtered = filtered.filter(row => row.status === status)
    // 拆过题的页面记录不再单独出镜：它的内容都在逐题记录里
    if (hideSplit) filtered = filtered.filter(row => !row.splitAt)
    const max = Math.max(1, Math.min(Number(limit) || 100, 1000))
    return {
      ok: true,
      total: rows.length,
      returned: Math.min(filtered.length, max),
      items: filtered.slice(-max).reverse(),
    }
  }

  async function importImages ({ subject, images, date, point } = {}) {
    const ctx = await ready()
    const subjectDef = findSubject(ctx.profile, subject)
    if (!Array.isArray(images) || images.length === 0) {
      throw new StudyError(400, 'no-images', 'images 不能为空')
    }
    const stamp = date ? new Date(date) : new Date()
    if (Number.isNaN(stamp.getTime())) throw new StudyError(400, 'bad-date', 'date 不是合法日期')
    const parts = dayParts(stamp)
    const dir = path.join(ctx.libraryRoot, subjectDef.dir, parts.yyyymm)
    await ensureDir(dir)

    const file = mistakesFile(ctx.profileId)
    const rows = await readJsonl(file)
    const bySha = new Map(rows.filter(row => typeof row.sha256 === 'string').map(row => [row.sha256, row]))
    let dayCounter = rows.filter(row => typeof row.id === 'string' && row.id.startsWith(`m_${parts.yyyymmdd.replace(/-/g, '')}_`)).length

    const results = []
    for (const image of images) {
      try {
        const { buffer, origin, attachmentId, sourceFile } = await readSourceImage(image)
        const digest = sha256(buffer)
        const duplicate = bySha.get(digest)
        if (duplicate) {
          // 索引里有这条，但文件不一定还在「当前库根」下——换过库根或迁移过目录就会指向旧路径。
          // 这种情况按「重新归档到当前库根」处理：复制文件并更新记录，而不是直接报重复。
          const existingAbs = path.join(ctx.libraryRoot, duplicate.file)
          const existingExists = await fs.access(existingAbs).then(() => true, () => false)
          if (existingExists) {
            results.push({
              ok: true, duplicate: true, id: duplicate.id, file: duplicate.file,
              sha256: digest, bytes: duplicate.bytes,
            })
            continue
          }
          const { ext } = sniffImage(buffer)
          const prefix = parts.yyyymmdd + '-'
          const seq = await nextSequence(dir, prefix)
          const name = prefix + String(seq).padStart(3, '0') + '.' + ext
          const absRelink = path.join(dir, name)
          await fs.writeFile(absRelink, buffer, { flag: 'wx' })
          const relink = toPosix(path.relative(ctx.libraryRoot, absRelink))
          const index = rows.findIndex(row => row.id === duplicate.id)
          if (index >= 0) {
            rows[index] = {
              ...rows[index], file: relink, bytes: buffer.length,
              updatedAt: new Date().toISOString(),
            }
            bySha.set(digest, rows[index])
          }
          results.push({
            ok: true, duplicate: false, relinked: true, id: duplicate.id, file: relink,
            sha256: digest, bytes: buffer.length, abs: absRelink,
          })
          continue
        }
        const { ext, mediaType } = sniffImage(buffer)
        const size = imageSize(buffer)
        const prefix = `${parts.yyyymmdd}-`
        const seq = await nextSequence(dir, prefix)
        const name = `${prefix}${String(seq).padStart(3, '0')}.${ext}`
        const abs = path.join(dir, name)
        await fs.writeFile(abs, buffer, { flag: 'wx' })
        dayCounter += 1
        const id = `m_${parts.yyyymmdd.replace(/-/g, '')}_${String(dayCounter).padStart(3, '0')}`
        const now = new Date().toISOString()
        const record = {
          id,
          subject: subjectDef.key,
          subjectName: subjectDef.name,
          file: toPosix(path.relative(ctx.libraryRoot, abs)),
          thumb: null,
          sha256: digest,
          bytes: buffer.length,
          mediaType,
          width: size.width,
          height: size.height,
          crop: null,
          orientation: exifOrientation(buffer),
          point: typeof point === 'string' ? point : null,
          type: null,
          verdict: 'uncertain',
          gradedBy: null,
          studentAnswer: '',
          errorReason: null,
          subtype: null,
          stem: '',
          myAnswer: '',
          rightAnswer: '',
          analysis: '',
          source: { kind: 'photo', assessmentId: null, paperId: null, attachmentId, origin, sourceFile: origin === 'path' ? sourceFile : null },
          confidence: null,
          status: 'pending',
          review: { stage: 0, nextAt: dayParts(new Date(Date.now() + 86400000)).yyyymmdd, history: [] },
          createdAt: now,
          updatedAt: now,
        }
        rows.push(record)
        bySha.set(digest, record)
        results.push({ ok: true, duplicate: false, id, file: record.file, sha256: digest, bytes: buffer.length, abs })
      } catch (error) {
        results.push({
          ok: false,
          error: { code: error.code ?? 'read-failed', message: error.message },
          source: image ?? null,
        })
      }
    }

    await writeJsonl(file, rows)
    return {
      ok: true,
      subject: subjectDef.key,
      subjectDir: subjectDef.dir,
      month: parts.yyyymm,
      wrote: results.filter(item => item.ok && !item.duplicate).length,
      duplicates: results.filter(item => item.duplicate).length,
      failed: results.filter(item => !item.ok).length,
      items: results,
    }
  }

  const EDITABLE = [
    'stem', 'myAnswer', 'rightAnswer', 'analysis', 'point', 'type', 'confidence', 'status',
    // SPEC 8.2 批改式识别
    'verdict', 'gradedBy', 'studentAnswer', 'errorReason', 'subtype',
    // 页面内可修：横拍/倒拍旋转，以及裁框微调
    'rotation', 'crop',
  ]

  // 状态只在显式传 status 时改变：改题干/旋转/裁框不该把已确认的记录打回 pending。
  // SPEC 8.2 的「回显确认后才置 done」由调用方显式传 status=done 完成。

  async function updateMistake (patch = {}) {
    const ctx = await ready()
    const id = String(patch.id ?? '').trim()
    if (id === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const file = mistakesFile(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row.id === id)
    if (index < 0) throw new StudyError(404, 'not-found', `没有这条错题：${id}`)
    const next = { ...rows[index] }
    for (const key of EDITABLE) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) next[key] = patch[key]
    }
    // 来源说明可改（来源类型/附件来源仍由导入决定，避免伪造官方来源）
    if (typeof patch.sourceNote === 'string') {
      next.source = { ...(next.source && typeof next.source === 'object' ? next.source : {}), note: patch.sourceNote.slice(0, 200) }
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'rotation')) {
      const value = Number(patch.rotation)
      next.rotation = Number.isFinite(value) ? (((Math.round(value / 90) * 90) % 360) + 360) % 360 : 0
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'crop')) {
      next.crop = patch.crop === null ? null : (normalizeCrop(patch.crop) ?? next.crop ?? null)
    }
    next.updatedAt = new Date().toISOString()
    const explicitStatus = Object.prototype.hasOwnProperty.call(patch, 'status') ? patch.status : undefined
    next.status = typeof explicitStatus === 'string' && explicitStatus !== ''
      ? explicitStatus
      : (typeof next.status === 'string' && next.status !== '' ? next.status : 'pending')
    rows[index] = next
    await writeJsonl(file, rows)
    return { ok: true, item: next }
  }

  async function mediaFile (relPath) {
    const ctx = await ready()
    if (typeof relPath !== 'string' || relPath.trim() === '') {
      throw new StudyError(400, 'missing-path', '缺少 path')
    }
    const abs = resolveInLibrary(ctx.libraryRoot, relPath)
    const stat = await fs.stat(abs)
    if (!stat.isFile()) throw new StudyError(404, 'not-a-file', '不是文件')
    return { abs, contentType: contentTypeOf(abs), size: stat.size }
  }

  /** 归一化裁题框：x,y,w,h ∈ (0,1]，且不越出页面图。 */
  function normalizeCrop (crop) {
    if (!crop || typeof crop !== 'object') return null
    const num = (value, fallback) => {
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : fallback
    }
    const x = Math.min(Math.max(num(crop.x, 0), 0), 0.999)
    const y = Math.min(Math.max(num(crop.y, 0), 0), 0.999)
    const w = Math.min(Math.max(num(crop.w, 0.01), 0.01), 1 - x)
    const h = Math.min(Math.max(num(crop.h, 0.01), 0.01), 1 - y)
    return {
      x: Number(x.toFixed(4)), y: Number(y.toFixed(4)),
      w: Number(w.toFixed(4)), h: Number(h.toFixed(4)),
    }
  }

  /** 题干 3-gram 集合（SPEC 8.10 相似题）。 */
  function trigramSet (text) {
    const clean = String(text ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
    const set = new Set()
    for (let i = 0; i + 3 <= clean.length; i += 1) set.add(clean.slice(i, i + 3))
    return set
  }

  function jaccard (a, b) {
    if (a.size === 0 || b.size === 0) return 0
    let shared = 0
    for (const gram of a) if (b.has(gram)) shared += 1
    return shared / (a.size + b.size - shared)
  }

  /**
   * 裁题区：把一页拆成逐题记录。
   * 每道题共用同一张页面图，各自带 crop（归一化裁框），所以不产生第二份图片字节。
   */
  async function splitMistakes ({ file, subject, items, date } = {}) {
    const ctx = await ready()
    const relative = String(file ?? '').trim()
    if (relative === '') throw new StudyError(400, 'missing-file', '缺少 file（页面图库内相对路径）')
    if (!Array.isArray(items) || items.length === 0) throw new StudyError(400, 'no-items', 'items 不能为空')
    const abs = resolveInLibrary(ctx.libraryRoot, relative)
    let pageBuffer
    try {
      pageBuffer = await fs.readFile(abs)
    } catch (error) {
      throw new StudyError(404, 'page-missing', '页面图不在当前库根下：' + relative + '（换过库根的话，先重新归档这一页）')
    }
    const size = imageSize(pageBuffer)
    const subjectDef = findSubject(ctx.profile, subject)
    const storePath = mistakesFile(ctx.profileId)
    const rows = await readJsonl(storePath)
    const pageRel = toPosix(relative)
    const parent = rows.find(row => row.file === pageRel) ?? null
    const stamp = date ? new Date(date) : new Date()
    const parts = dayParts(stamp)
    const dayPrefix = `m_${parts.yyyymmdd.replace(/-/g, '')}_`
    let counter = rows.filter(row => typeof row.id === 'string' && row.id.startsWith(dayPrefix)).length

    const created = []
    for (const item of items) {
      counter += 1
      const now = new Date().toISOString()
      const record = {
        id: `${dayPrefix}${String(counter).padStart(3, '0')}`,
        subject: subjectDef.key,
        subjectName: subjectDef.name,
        file: pageRel,
        pageFile: pageRel,
        crop: normalizeCrop(item.crop),
        thumb: null,
        sha256: parent ? parent.sha256 : sha256(pageBuffer),
        bytes: parent ? parent.bytes : pageBuffer.length,
        mediaType: parent ? parent.mediaType : 'image/jpeg',
        width: size.width,
        height: size.height,
        orientation: parent ? parent.orientation : 1,
        point: typeof item.point === 'string' ? item.point : null,
        type: typeof item.type === 'string' ? item.type : null,
        verdict: typeof item.verdict === 'string' ? item.verdict : 'uncertain',
        gradedBy: typeof item.gradedBy === 'string' ? item.gradedBy : 'ai',
        studentAnswer: typeof item.studentAnswer === 'string' ? item.studentAnswer : '',
        errorReason: typeof item.errorReason === 'string' ? item.errorReason : null,
        subtype: typeof item.subtype === 'string' ? item.subtype : null,
        stem: typeof item.stem === 'string' ? item.stem : '',
        myAnswer: typeof item.myAnswer === 'string' ? item.myAnswer : (typeof item.studentAnswer === 'string' ? item.studentAnswer : ''),
        rightAnswer: typeof item.rightAnswer === 'string' ? item.rightAnswer : '',
        analysis: typeof item.analysis === 'string' ? item.analysis : '',
        source: {
          kind: 'crop',
          pageFile: pageRel,
          parentId: parent ? parent.id : null,
          assessmentId: null,
          paperId: null,
        },
        confidence: typeof item.confidence === 'number' ? item.confidence : null,
        status: typeof item.status === 'string' ? item.status : 'pending',
        review: { stage: 0, nextAt: dayParts(new Date(Date.now() + 86400000)).yyyymmdd, history: [] },
        createdAt: now,
        updatedAt: now,
      }
      rows.push(record)
      created.push(record)
    }

    if (parent) {
      parent.splitAt = new Date().toISOString()
      parent.splitCount = (parent.splitCount ?? 0) + created.length
      parent.updatedAt = parent.splitAt
    }
    await writeJsonl(storePath, rows)
    return { ok: true, file: pageRel, pageSize: size, created: created.length, ids: created.map(row => row.id), items: created }
  }

  /** SPEC 8.10：知识点精确 + 题干 3-gram Jaccard。 */
  async function searchMistakes ({ q, point, subject, limit = 5 } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const scoped = subject ? rows.filter(row => row.subject === subject) : rows
    const query = typeof q === 'string' ? q.trim() : ''
    const wantedPoint = typeof point === 'string' ? point.trim() : ''
    const max = Math.max(1, Math.min(Number(limit) || 5, 50))
    if (query === '' && wantedPoint === '') {
      return { ok: true, query: null, point: null, items: scoped.slice(-max).map(row => ({ ...row, similarity: 0 })) }
    }
    const queryGrams = trigramSet(query)
    const needle = query.toLowerCase()
    const scored = []
    for (const row of scoped) {
      const pointHit = wantedPoint !== '' && row.point === wantedPoint ? 1 : 0
      const haystack = `${row.stem ?? ''} ${row.point ?? ''} ${row.studentAnswer ?? ''} ${row.analysis ?? ''}`.toLowerCase()
      // 中文两字词（「正数」「总线」）凑不出 3-gram，必须靠子串命中兜底
      const includesHit = needle !== '' && haystack.includes(needle) ? 1 : 0
      const similarity = jaccard(queryGrams, trigramSet(`${row.stem ?? ''} ${row.point ?? ''}`))
      const score = pointHit * 1 + includesHit * 0.8 + similarity * 0.9
      if (pointHit === 1 || includesHit === 1 || similarity >= 0.1) scored.push({ row, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return {
      ok: true,
      query: query === '' ? null : query,
      point: wantedPoint === '' ? null : wantedPoint,
      items: scored.slice(0, max).map(hit => ({ ...hit.row, similarity: Number(hit.score.toFixed(3)) })),
    }
  }

  /**
   * 全局搜索（Phase 1B C-02）：一次查错题/题库/资料/知识卡/试卷/单词。
   * 每类限条数、只回摘要；单个类型失败不影响其它类型。
   */
  async function searchAll ({ q, types, limit = 5 } = {}) {
    const query = String(q ?? '').trim()
    const startedAt = Date.now()
    const max = Math.max(1, Math.min(Number(limit) || 5, 10))
    const requested = String(types ?? '').split(',').map(item => item.trim()).filter(Boolean)
    const wanted = requested.length > 0 ? requested : ['mistakes', 'questions', 'resources', 'cards', 'papers', 'words']
    const groups = []
    const clip = (text) => {
      const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
      return flat.length <= 96 ? flat : flat.slice(0, 96) + '…'
    }
    const fail = (type) => (error) => logger.warn?.('[search] ' + type + ' 失败：' + (error && error.message ? error.message : String(error)))
    if (query === '') return { ok: true, q: '', groups, total: 0, tookMs: 0, limit: max }
    if (wanted.includes('mistakes')) {
      try {
        const found = await searchMistakes({ q: query, limit: max })
        const items = (found.items ?? []).filter(row => !row.splitAt).slice(0, max).map(row => ({
          type: 'mistakes', id: row.id, title: row.stem || '（只有题图）', subject: row.subject,
          meta: [row.point, row.verdict].filter(Boolean).join(' · '), snippet: clip(row.analysis),
        }))
        groups.push({ type: 'mistakes', label: '错题', tab: 'mistakes', items })
      } catch (error) { fail('mistakes')(error) }
    }
    if (wanted.includes('questions')) {
      try {
        const found = await listQuestions({ q: query, limit: max })
        const items = (found.items ?? []).slice(0, max).map(row => ({
          type: 'questions', id: row.id, title: row.stem || '（无题干）', subject: row.subject,
          meta: row.point || '', snippet: clip(row.answer),
        }))
        groups.push({ type: 'questions', label: '题库', tab: 'bank', items })
      } catch (error) { fail('questions')(error) }
    }
    if (wanted.includes('resources')) {
      try {
        const needle = query.toLowerCase()
        const found = await listResources({})
        const items = (found.items ?? []).filter(row => {
          const hay = [row.title, row.summary, row.chapter, (row.tags || []).join(' '), (row.points || []).join(' ')].join(' ').toLowerCase()
          return hay.includes(needle)
        }).slice(0, max).map(row => ({
          type: 'resources', id: row.id, title: row.title || row.file || '资料', subject: row.subject,
          meta: row.chapter || '', snippet: clip(row.summary),
        }))
        groups.push({ type: 'resources', label: '资料', tab: 'resources', items })
      } catch (error) { fail('resources')(error) }
    }
    if (wanted.includes('cards')) {
      try {
        const found = await listCards({ q: query })
        const items = (found.items ?? []).slice(0, max).map(row => ({
          type: 'cards', id: row.id, title: row.title || row.point || '知识卡', subject: row.subject,
          meta: row.point || '', snippet: clip(row.body),
        }))
        groups.push({ type: 'cards', label: '知识点', tab: 'mistakes', items })
      } catch (error) { fail('cards')(error) }
    }
    if (wanted.includes('papers')) {
      try {
        const needle = query.toLowerCase()
        const found = await listPapers({})
        const items = (found.items ?? []).filter(row => String(row.title || '').toLowerCase().includes(needle)).slice(0, max).map(row => ({
          type: 'papers', id: row.id, title: row.title || '未命名试卷', subject: row.subject,
          meta: [row.kind, row.fullScore ? row.fullScore + ' 分' : ''].filter(Boolean).join(' · '), snippet: '',
        }))
        groups.push({ type: 'papers', label: '试卷', tab: 'papers', items })
      } catch (error) { fail('papers')(error) }
    }
    if (wanted.includes('words')) {
      try {
        const needle = query.toLowerCase()
        const found = await listWords({ limit: 500 })
        const items = (found.items ?? []).filter(row => (String(row.word || '') + ' ' + String(row.meaning || '')).toLowerCase().includes(needle)).slice(0, max).map(row => ({
          type: 'words', id: row.id, title: row.word, subject: 'english',
          meta: row.pos || '', snippet: clip(row.meaning),
        }))
        groups.push({ type: 'words', label: '单词', tab: 'words', items })
      } catch (error) { fail('words')(error) }
    }
    const visible = groups.filter(group => group.items.length > 0)
    return { ok: true, q: query, groups: visible, total: visible.reduce((sum, group) => sum + group.items.length, 0), tookMs: Date.now() - startedAt, limit: max }
  }

  /** 复习推进：间隔 1 / 3 / 7 / 15 天（SPEC 附录 C）；reset=true 归零。 */
  async function reviewMistake ({ id, note, reset, grade } = {}) {
    const ctx = await ready()
    const wanted = String(id ?? '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const storePath = mistakesFile(ctx.profileId)
    const rows = await readJsonl(storePath)
    const index = rows.findIndex(row => row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', `没有这条错题：${wanted}`)
    const intervals = [1, 3, 7, 15]
    const row = { ...rows[index] }
    const previous = row.review && typeof row.review === 'object' ? row.review : {}
    const history = Array.isArray(previous.history) ? previous.history : []
    const at = new Date().toISOString()

    // 误触归零：回到第 0 轮、明天到期，历史里留一条 reset 记录
    if (reset === true) {
      const nextAtReset = dayParts(new Date(Date.now() + intervals[0] * 86400000)).yyyymmdd
      row.review = {
        stage: 0,
        nextAt: nextAtReset,
        stability: 1,
        difficulty: 5,
        lapses: 0,
        history: [...history, { at, stage: 0, intervalDays: intervals[0], note: 'reset' }],
      }
      row.updatedAt = at
      rows[index] = row
      await writeJsonl(storePath, rows)
      return { ok: true, item: row, stage: 0, nextAt: nextAtReset, reset: true }
    }

    // FSRS 简化版：grade 决定间隔增长；again 会缩 stability 并记一次 lapse
    const schedule = scheduleReview(previous, typeof grade === 'string' ? grade : 'good')
    const stage = Math.min((Number(previous.stage) || 0) + 1, intervals.length - 1)
    row.review = {
      stage,
      nextAt: schedule.nextAt,
      stability: schedule.stability,
      difficulty: schedule.difficulty,
      lapses: schedule.lapses,
      history: [...history, {
        at, stage, grade: typeof grade === 'string' ? grade : 'good',
        intervalDays: schedule.interval, stability: schedule.stability,
        note: typeof note === 'string' ? note : '',
      }],
    }
    const nextAt = schedule.nextAt
    row.updatedAt = at
    rows[index] = row
    await writeJsonl(storePath, rows)
    await logEvent('review.complete', {
      subject: row.subject, point: row.point, entityType: 'mistake', entityId: wanted,
      result: typeof grade === 'string' ? grade : 'good', source: 'review',
    })
    return { ok: true, item: row, stage, nextAt }
  }

  /**
   * SPEC 8.2 本页批改统计：做错 / 空白分开算，空白再分不会、没时间、跳过。
   * 对应 study_grading_summary({ assessmentId? })。
   */
  async function gradingSummary ({ assessmentId } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const scoped = assessmentId
      ? rows.filter(row => row.source && row.source.assessmentId === assessmentId)
      : rows
    const byVerdict = {}
    const blank = { unknown: 0, time: 0, skip: 0 }
    for (const row of scoped) {
      const verdict = typeof row.verdict === 'string' && row.verdict !== '' ? row.verdict : 'uncertain'
      byVerdict[verdict] = (byVerdict[verdict] ?? 0) + 1
      if (verdict === 'blank-unknown' && typeof row.subtype === 'string' && blank[row.subtype] !== undefined) {
        blank[row.subtype] += 1
      }
    }
    const wrong = (byVerdict['marked-wrong'] ?? 0) + (byVerdict['ai-wrong'] ?? 0)
    const blankTotal = blank.unknown + blank.time + blank.skip
    return {
      ok: true,
      assessmentId: assessmentId ?? null,
      total: scoped.length,
      byVerdict,
      wrong,
      correct: byVerdict.correct ?? 0,
      uncertain: byVerdict.uncertain ?? 0,
      blank: { total: blankTotal, ...blank },
      line: `做错 ${wrong} 道 / 空白 ${blankTotal} 道（不会 ${blank.unknown} · 没时间 ${blank.time}${blank.skip > 0 ? ' · 跳过 ' + blank.skip : ''}）`,
    }
  }

  /** 记录 study_* 工具注册结果，从 /health 就能看出成没成。 */
  function recordToolReport (entry) {
    toolReports.push({ ...entry, at: new Date().toISOString() })
    return toolReports[toolReports.length - 1]
  }

  /** 学习状态 state.json：四科各在哪一章、状态、集数、自评。 */
  async function loadState () {
    const ctx = await ready()
    const raw = await readJson(stateFile(ctx.profileId), null)
    const subjects = {}
    for (const subject of ctx.profile.subjects ?? []) {
      const row = raw && raw.subjects ? raw.subjects[subject.key] : null
      subjects[subject.key] = {
        chapter: row && typeof row.chapter === 'string' ? row.chapter : null,
        status: row && SUBJECT_STATUS.includes(row.status) ? row.status : 'not-started',
        episodes: row && typeof row.episodes === 'number' ? row.episodes : 0,
        selfRating: row && typeof row.selfRating === 'number' ? row.selfRating : null,
      }
    }
    return {
      updatedAt: raw && typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
      startLevel: raw && typeof raw.startLevel === 'string' ? raw.startLevel : null,
      subjects,
      history: raw && Array.isArray(raw.history) ? raw.history : [],
    }
  }

  /** 会话口述或页面编辑都走这里；SPEC 6.4：会话写入必须带 raw 原话。 */
  async function updateState (patch = {}) {
    const ctx = await ready()
    const subjectDef = findSubject(ctx.profile, patch.subject)
    const state = await loadState()
    const previous = state.subjects[subjectDef.key] ?? { chapter: null, status: 'not-started', episodes: 0, selfRating: null }
    const next = { ...previous }
    if (typeof patch.chapter === 'string' && patch.chapter.trim() !== '') next.chapter = patch.chapter.trim()
    if (typeof patch.status === 'string' && patch.status !== '') {
      if (!SUBJECT_STATUS.includes(patch.status)) {
        throw new StudyError(400, 'bad-status', 'status 只能是 not-started / learning / done')
      }
      next.status = patch.status
    }
    if (patch.episodes !== undefined) next.episodes = Math.max(0, Number(patch.episodes) || 0)
    if (patch.selfRating !== undefined) {
      const rating = Number(patch.selfRating)
      next.selfRating = Number.isFinite(rating) ? Math.min(Math.max(Math.round(rating), 1), 5) : null
    }
    state.subjects[subjectDef.key] = next

    const at = new Date().toISOString()
    const raw = typeof patch.raw === 'string' ? patch.raw : ''
    const change = subjectDef.name + ' → ' + (next.chapter ?? '—') + '（' + next.status + '）'
    const entry = {
      at,
      source: patch.source === 'page' ? 'page' : 'chat',
      raw,
      subject: subjectDef.key,
      changes: [change],
    }
    const history = [...state.history, entry].slice(-200)
    await writeJson(stateFile(ctx.profileId), {
      updatedAt: at,
      startLevel: state.startLevel,
      subjects: state.subjects,
      history,
    })
    return { ok: true, subject: subjectDef.key, state: next, entry, line: change }
  }

  /** 总览聚合（SPEC 5.1）：倒计时、阶段、四科进度与目标、门槛、今日到期、最近动态。 */
  async function overview () {
    const ctx = await ready()
    const state = await loadState()
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const now = new Date()
    const todayIso = dayParts(now).yyyymmdd
    // 考试日可被计划覆盖（plans.json 的 examDate），默认才用档案里的
    const planRaw = await readJson(plansFileOf(ctx.profileId), null)
    const examDate = (planRaw && typeof planRaw.examDate === 'string' && planRaw.examDate !== '')
      ? planRaw.examDate
      : (ctx.profile.exam && typeof ctx.profile.exam.date === 'string' ? ctx.profile.exam.date : null)
    let daysLeft = null
    if (examDate) {
      const target = new Date(examDate + 'T00:00:00')
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      daysLeft = Math.ceil((target.getTime() - midnight.getTime()) / 86400000)
    }
    const phases = ctx.profile.phases ?? []
    const phase = phases.find(item => todayIso >= item.start && todayIso <= item.end) ?? null
    const nextPhase = phase ? (phases.find(item => item.id === phase.id + 1) ?? null) : (phases[0] ?? null)

    const assessments = await listRows(assessmentFileOf(ctx.profileId))
    const rates = attainmentOf(ctx.profile, assessments)
    const wordRows = await listRows(wordsFileOf(ctx.profileId))
    const paperRows = await listRows(paperFileOf(ctx.profileId))
    const resourceRows = await listRows(resourcesFileOf(ctx.profileId))
    const cardRows = await listRows(cardsFileOf(ctx.profileId))
    const wordsDue = wordRows.filter(item => typeof item.nextAt === 'string' && item.nextAt !== '' && item.nextAt <= todayIso).length

    const subjects = (ctx.profile.subjects ?? []).map(subject => {
      const row = state.subjects[subject.key] ?? {}
      return {
        key: subject.key,
        name: subject.name,
        full: subject.full,
        target: subject.target,
        floor: subject.floor,
        dir: subject.dir,
        chapter: row.chapter ?? null,
        status: row.status ?? 'not-started',
        episodes: row.episodes ?? 0,
        selfRating: row.selfRating ?? null,
        wrong: rows.filter(item => item.subject === subject.key).length,
        attainment: rates[subject.key] ? rates[subject.key].rate : null,
        attainmentDate: rates[subject.key] ? rates[subject.key].date : null,
      }
    })

    const dueMistakes = rows.filter(item => item.review && typeof item.review.nextAt === 'string'
      && item.review.nextAt !== '' && item.review.nextAt <= todayIso).length

    const recentMistakes = rows.slice(-3).reverse().map(item => ({
      at: item.updatedAt ?? item.createdAt ?? null,
      kind: 'mistake',
      text: '错题 ' + item.id + '：' + String(item.stem || item.point || '（题图）').slice(0, 24),
    }))
    const recentState = state.history.slice(-3).reverse().map(item => ({
      at: item.at,
      kind: 'state',
      text: item.source === 'page' ? '页面编辑：' : '会话口述：' + (item.changes && item.changes[0] ? item.changes[0] : ''),
    }))
    const recent = [...recentMistakes, ...recentState]
      .filter(item => typeof item.at === 'string' && item.at !== '')
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 5)

    const gates = evaluateGates(ctx.profile, assessments)
    // P1：指标口径可解释 + 统一事件趋势（近 7 天）
    const eventStats = await eventSummary({ days: 7 })
    // P1：掌握度趋势（最近 6 次测评达成率）+ 最弱知识点及证据
    const masteryView = await pointMastery()
    const targetOf = new Map((ctx.profile.subjects || []).map(item => [item.key, Number(item.target) || Number(item.full) || 150]))
    const masteryTrend = assessments.slice(-6).map(row => {
      const target = targetOf.get(row.subject) || 150
      return {
        date: row.date,
        subject: row.subject,
        kind: row.kind,
        score: Number(row.totalScore) || 0,
        full: Number(row.fullScore) || 0,
        target,
        rate: Number(((Number(row.totalScore) || 0) / target).toFixed(3)),
      }
    })
    const weakestPoints = (masteryView.points || [])
      .filter(item => item.mastery !== null)
      .sort((left, right) => left.mastery - right.mastery)
      .slice(0, 5)
      .map(item => ({
        subject: item.subject,
        point: item.point,
        mastery: item.mastery,
        level: item.level,
        wrong: item.wrong,
        evidence: item.evidence,
        lastAt: item.lastAt,
      }))

    return {
      ok: true,
      examDate,
      daysLeft,
      phase: phase ? { id: phase.id, name: phase.name, start: phase.start, end: phase.end } : null,
      nextPhase: nextPhase ? { id: nextPhase.id, name: nextPhase.name, start: nextPhase.start, end: nextPhase.end } : null,
      stateUpdatedAt: state.updatedAt,
      startLevel: state.startLevel,
      subjects,
      gates,
      dueToday: { mistakes: dueMistakes, words: wordsDue },
      counts: {
        mistakes: rows.length,
        pending: rows.filter(item => item.status === 'pending').length,
        assessments: assessments.length,
        papers: paperRows.length,
        words: wordRows.length,
        resources: resourceRows.length,
        cards: cardRows.length,
      },
      recent,
      attainment: rates,
      metrics: {
        mastery: {
          definition: '知识点掌握度（0–1，越高越稳）',
          formula: 'clamp(0..1, 基准分 − 错误惩罚 + 复习奖励)；基准分 = 测评知识点得分率（无测评时 0.55）；错误惩罚 = min(0.4, 错题×0.12 + 空白×0.04)；复习奖励 = min(0.25, 平均稳定性/24)',
          sample: '该知识点的全部错题 + 测评 knowledge 记录',
          window: '全部历史；最近更新见每条 lastAt',
          levels: '≥0.7 稳 / 0.5–0.7 不稳 / <0.5 薄弱 / 无数据 未测',
        },
        attainment: {
          definition: '科目达成率 = 最近一次「总结性」测评总分 ÷ 目标分（形成性小测/周测只记过程，不参与）',
          formula: 'latest(summative.totalScore) ÷ profile.subjects[].target',
          sample: '每科最近一条总结性测评（诊断/阶段/模考）',
          window: '每次更新为该科最新总结性测评',
        },
        due: {
          definition: '今日到期 = 复习 nextAt ≤ 今天 的错题数 + 单词数',
          formula: 'count(nextAt ≤ today)',
          sample: '错题全表 / 单词全表',
          window: '今天',
        },
        events: {
          definition: '学习事件 = 复习/背词/打字/测评/计划/资料等动作的统一留痕',
          formula: 'StudyEvent 按 action 计数（events.jsonl）',
          sample: '事件中心全部事件',
          window: '近 7 天',
        },
      },
      events: eventStats,
      masteryTrend,
      weakestPoints,
      line: daysLeft === null ? '考试日未设置' : ('D-' + daysLeft + (phase ? ' · ' + phase.name : '')),
    }
  }

  /**
   * P1：统一学习事件（StudyEvent 最小模型）。
   * 一条事件 = 谁在什么对象上做了什么、何时、耗时、结果、来源。写入 events.jsonl。
   */
  async function recordEvent (input = {}) {
    const ctx = await ready()
    if (typeof input.action !== 'string' || input.action.trim() === '') throw new StudyError(400, 'missing-action', '事件需要 action')
    const action = normalizeEventAction(input.action)
    if (action === '') throw new StudyError(400, 'bad-action', '事件 action 需为 domain.verb 形式，如 review.complete')
    const row = shapeEvent({ ...input, action })
    const file = eventsFileOf(ctx.profileId)
    await ensureDir(path.dirname(file))
    await fs.appendFile(file, JSON.stringify(row) + '\n', 'utf8')
    return { ok: true, event: row, known: Boolean(EVENT_CATALOG[action]), line: '已记录事件 ' + action }
  }

  /** 事件失败不影响主流程（学习动作已成功落盘才是重点）。 */
  async function logEvent (action, fields = {}) {
    try {
      await recordEvent({ action, ...fields })
    } catch {
      /* 忽略事件写入失败 */
    }
  }

  async function listEvents ({ limit = 100, action, category, since } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(eventsFileOf(ctx.profileId))
    const filtered = rows.filter(row => {
      if (action && row.action !== action) return false
      if (category && eventCategoryOf(row.action) !== category) return false
      if (since && String(row.occurredAt || '') < since) return false
      return true
    })
    const max = Math.max(1, Math.min(Number(limit) || 100, 1000))
    return { ok: true, total: rows.length, shown: Math.min(filtered.length, max), items: filtered.slice(-max).reverse() }
  }

  async function eventSummary ({ days = 7 } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(eventsFileOf(ctx.profileId))
    const span = Math.max(1, Math.min(Number(days) || 7, 90))
    const byAction = {}
    const byCategory = {}
    const byDay = {}
    const unknown = new Set()
    let lastAt = null
    for (let offset = span - 1; offset >= 0; offset -= 1) {
      byDay[new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)] = 0
    }
    const since = Object.keys(byDay)[0] || new Date().toISOString().slice(0, 10)
    let total = 0
    for (const row of rows) {
      const day = String(row.occurredAt || '').slice(0, 10)
      if (day < since) continue
      total += 1
      const action = normalizeEventAction(row.action) || String(row.action || '')
      const category = eventCategoryOf(action)
      byAction[action] = (byAction[action] || 0) + 1
      byCategory[category] = (byCategory[category] || 0) + 1
      if (byDay[day] !== undefined) byDay[day] += 1
      if (!EVENT_CATALOG[action]) unknown.add(action)
      if (!lastAt || String(row.occurredAt || '') > lastAt) lastAt = String(row.occurredAt || '') || lastAt
    }
    const topActions = Object.entries(byAction)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, 12)
      .map(([action, count]) => ({ action, count, category: eventCategoryOf(action), label: eventLabelOf(action) }))
    return {
      days: span,
      since,
      total,
      byAction,
      byCategory,
      byDay,
      topActions,
      unknownActions: [...unknown].sort(),
      knownActions: Object.keys(EVENT_CATALOG).length,
      lastAt,
    }
  }

  /** P3-4 运行指标：事件 + 数据规模 + 练习/题库状态，供设置页和工具快速体检。 */
  async function metricsSnapshot ({ days = 7 } = {}) {
    const ctx = await ready()
    const [events, mistakes, questions, words, papers, assessments, practices] = await Promise.all([
      eventSummary({ days }),
      readJsonl(mistakesFile(ctx.profileId)),
      readJsonl(questionsFileOf(ctx.profileId)),
      readJsonl(wordsFileOf(ctx.profileId)),
      readJsonl(paperFileOf(ctx.profileId)),
      readJsonl(assessmentFileOf(ctx.profileId)),
      readJsonl(practiceFileOf(ctx.profileId)),
    ])
    const today = isoDay(0)
    const lifecycle = { practice: 0, pending: 0, eligible: 0, disabled: 0 }
    for (const row of questions) {
      const key = row && row.lifecycle && lifecycle[row.lifecycle] !== undefined ? row.lifecycle : 'practice'
      lifecycle[key] += 1
    }
    const activePractice = practices.filter(row => row && row.status === 'active').length
    const donePractice = practices.filter(row => row && row.status === 'done').length
    const dueWords = words.filter(row => row && typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today).length
    return {
      ok: true,
      days: events.days,
      events,
      data: {
        mistakes: mistakes.length,
        questions: { total: questions.length, lifecycle },
        words: { total: words.length, due: dueWords },
        papers: papers.length,
        assessments: assessments.length,
        practice: { total: practices.length, active: activePractice, done: donePractice },
      },
      line: '近 ' + events.days + ' 天 ' + events.total + ' 个事件（' + Object.keys(events.byCategory).length + ' 类）；题库 ' + questions.length + ' 题 · 错题 ' + mistakes.length + ' · 单词 ' + words.length + ' · 试卷 ' + papers.length,
    }
  }

  // ── L2 题图 / 缩略图（由页面画布生成，不引图像库）────────────────────
  async function saveMediaVariant ({ id, kind, dataUrl } = {}) {
    const ctx = await ready()
    const wanted = String(id ?? '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const which = kind === 'thumb' ? 'thumb' : 'l2'
    if (typeof dataUrl !== 'string') throw new StudyError(400, 'bad-data', '需要 dataURL')
    const match = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl)
    if (!match) throw new StudyError(400, 'bad-data', 'dataURL 解析失败')
    const rawExt = match[1].toLowerCase()
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt
    const buffer = Buffer.from(match[2], 'base64')
    if (buffer.length === 0) throw new StudyError(400, 'bad-data', '图片为空')

    const file = mistakesFile(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', '没有这条错题：' + wanted)
    const row = rows[index]
    const subjectDef = (ctx.profile.subjects ?? []).find(item => item.key === row.subject)
    const dirName = subjectDef ? subjectDef.dir : (row.subject || 'misc')
    const month = String(row.createdAt || '').slice(0, 7) || dayParts(new Date()).yyyymm
    const dir = path.join(ctx.libraryRoot, dirName, month)
    await ensureDir(dir)
    const abs = path.join(dir, wanted + '-' + which + '.' + ext)
    await fs.writeFile(abs, buffer)
    const rel = toPosix(path.relative(ctx.libraryRoot, abs))
    rows[index] = which === 'thumb'
      ? { ...row, thumb: rel, updatedAt: new Date().toISOString() }
      : { ...row, l2: rel, l2Bytes: buffer.length, updatedAt: new Date().toISOString() }
    await writeJsonl(file, rows)
    return { ok: true, id: wanted, kind: which, file: rel, bytes: buffer.length }
  }

  // ── 听写纸导出（自己写的 DOCX 生成器）────────────────────────────────
  async function exportDictation ({ title, count } = {}) {
    const ctx = await ready()
    const file = wordsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    if (rows.length === 0) throw new StudyError(400, 'no-words', '词表是空的，先加单词')
    const limit = Math.max(1, Math.min(Number(count) || 20, 200))
    const picked = rows.slice(0, limit)
    const day = dayParts(new Date()).yyyymmdd
    const buffer = buildDictationDocx({
      title: typeof title === 'string' && title !== '' ? title : '英语单词听写纸',
      subtitle: ctx.profile.name + ' · ' + day + ' · ' + picked.length + ' 词',
      words: picked.map(item => ({ word: item.word, meaning: item.meaning || '' })),
    })
    const dir = path.join(ctx.libraryRoot, '出卷')
    await ensureDir(dir)
    const name = '听写纸-' + day + '-' + String(Date.now()).slice(-5) + '.docx'
    const abs = path.join(dir, name)
    await fs.writeFile(abs, buffer)
    return {
      ok: true,
      file: toPosix(path.relative(ctx.libraryRoot, abs)),
      abs,
      words: picked.length,
      bytes: buffer.length,
      line: '已导出听写纸：' + name + '（' + picked.length + ' 词）',
    }
  }

  /** 备份：把当前档案的全部索引打成 zip，落到 <库根>/备份/，附 manifest 清单。 */
  async function exportBackup () {
    const ctx = await ready()
    const dir = profileDir(ctx.profileId)
    const names = ['profile.json', 'state.json', 'plans.json', 'mistakes.jsonl', 'assessments.jsonl', 'papers.jsonl', 'words.jsonl', 'wordbank.jsonl', 'resources.jsonl', 'cards.jsonl', 'questions.jsonl', 'typing.jsonl']
    const files = []
    for (const name of names) {
      try {
        const buffer = await fs.readFile(path.join(dir, name))
        files.push({ name: 'dsh-study/' + name, data: buffer })
      } catch {
        // 没这个文件就跳过
      }
    }
    const manifest = {
      profile: ctx.profileId,
      profileName: ctx.profile.name,
      libraryRoot: ctx.libraryRoot,
      exportedAt: new Date().toISOString(),
      files: files.map(item => item.name),
      note: '索引在此；题图与出卷文件在原库根目录下，卸载插件不会删除',
    }
    files.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) })
    const zip = buildZip(files)
    const outDir = path.join(ctx.libraryRoot, '备份')
    await ensureDir(outDir)
    const day = dayParts(new Date()).yyyymmdd
    const abs = path.join(outDir, 'dsh-study-backup-' + day + '-' + String(Date.now()).slice(-5) + '.zip')
    await fs.writeFile(abs, zip)
    return { ok: true, file: toPosix(path.relative(ctx.libraryRoot, abs)), abs, bytes: zip.length, files: files.length, line: '已导出备份：' + toPosix(path.relative(ctx.libraryRoot, abs)) }
  }

  /** 从 exportBackup 的 zip 恢复档案数据（只覆盖白名单文件；用于演练与回滚）。 */
  const RESTORE_FILES = new Set(['profile.json', 'state.json', 'plans.json', 'mistakes.jsonl', 'assessments.jsonl', 'papers.jsonl', 'words.jsonl', 'wordbank.jsonl', 'resources.jsonl', 'cards.jsonl', 'questions.jsonl', 'typing.jsonl'])

  async function restoreBackup ({ file } = {}) {
    const ctx = await ready()
    const wanted = String(file || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-file', '给一个备份文件路径（库根内相对路径或绝对路径）')
    const root = path.resolve(ctx.libraryRoot)
    const abs = path.resolve(wanted.startsWith(root + path.sep) || path.isAbsolute(wanted) ? wanted : path.join(root, wanted))
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new StudyError(400, 'outside-library', '备份必须在库根内：' + root)
    if (!/^dsh-study-backup-.*\.zip$/.test(path.basename(abs))) throw new StudyError(400, 'not-a-backup', '文件名不是 dsh-study-backup-*.zip')
    const buffer = await fs.readFile(abs).catch(() => null)
    if (!buffer) throw new StudyError(404, 'no-file', '读不到备份文件：' + abs)
    let entries
    try {
      entries = readZip(buffer)
    } catch (error) {
      throw new StudyError(400, 'bad-zip', '备份 zip 解析失败：' + String(error && error.message ? error.message : error))
    }
    if (!entries.some(entry => entry.name === 'manifest.json')) throw new StudyError(400, 'not-a-backup', 'zip 里没有 manifest.json，不是 dsh-study 备份')
    const dir = profileDir(ctx.profileId)
    await ensureDir(dir)
    const restored = []
    const skipped = []
    for (const entry of entries) {
      if (entry.name === 'manifest.json') continue
      if (!entry.name.startsWith('dsh-study/')) { skipped.push(entry.name); continue }
      const name = entry.name.slice('dsh-study/'.length)
      if (!RESTORE_FILES.has(name)) { skipped.push(entry.name); continue }
      await fs.writeFile(path.join(dir, name), entry.data)
      restored.push(name)
    }
    return { ok: true, restored: restored.length, files: restored, skipped, line: '已从备份恢复 ' + restored.length + ' 个文件' + (skipped.length > 0 ? '（跳过 ' + skipped.length + ' 个）' : '') }
  }

  // ── 多档案 ──────────────────────────────────────────────────────────
  async function listProfiles () {
    const settings = await loadSettings()
    let dirs = []
    try {
      dirs = await fs.readdir(profileRoot())
    } catch {
      dirs = []
    }
    const items = []
    for (const dir of dirs) {
      const profile = await readJson(path.join(profileRoot(), dir, 'profile.json'), null)
      if (!profile) continue
      items.push({
        id: dir,
        name: profile.name,
        template: profile.template ?? null,
        examDate: profile.exam ? profile.exam.date : null,
        subjects: Array.isArray(profile.subjects) ? profile.subjects.map(item => item.key) : [],
        active: dir === settings.activeProfile,
      })
    }
    return { ok: true, active: settings.activeProfile, libraryRoot: settings.libraryRoot, items }
  }

  async function createProfile (input = {}) {
    const id = String(input.id ?? '').trim()
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(id)) {
      throw new StudyError(400, 'bad-id', '档案 id 只能用小写字母、数字、连字符')
    }
    const existing = await readJson(path.join(profileRoot(), id, 'profile.json'), null)
    if (existing) throw new StudyError(409, 'exists', '档案已存在：' + id)
    const template = TEMPLATES[input.template] ?? TEMPLATES['zhuan-sheng-ben-anhui-cs']
    const subjects = Array.isArray(input.subjects) && input.subjects.length > 0
      ? input.subjects.map((item, index) => ({
        key: String(item.key || 's' + (index + 1)),
        name: String(item.name || item.key || '科目' + (index + 1)),
        dir: String(item.dir || item.name || item.key || '科目' + (index + 1)),
        full: numberOr(item.full, 150),
        target: numberOr(item.target, Math.round(numberOr(item.full, 150) * 0.6)),
        floor: numberOr(item.floor, Math.round(numberOr(item.full, 150) * 0.4)),
      }))
      : template.subjects
    const profile = {
      id,
      name: String(input.name || template.label || id),
      template: template.id,
      exam: {
        type: template.exam.type,
        region: template.exam.region,
        date: typeof input.examDate === 'string' ? input.examDate : template.exam.date,
        publicLine: template.exam.publicLine,
      },
      subjects,
      phases: input.phases ?? AUTHOR_PROFILE.phases,
      gates: input.gates ?? AUTHOR_PROFILE.gates,
      storage: AUTHOR_PROFILE.storage,
    }
    await writeJson(path.join(profileRoot(), id, 'profile.json'), profile)
    await ensureDir(profileDir(id))
    if (typeof input.libraryRoot === 'string' && input.libraryRoot !== '') {
      await saveSettings({ ...(await loadSettings()), libraryRoot: input.libraryRoot })
    }
    cached = null
    readyPromise = null
    return { ok: true, profile, line: '已创建档案：' + profile.name }
  }

  async function switchProfile (input = {}) {
    const id = String(input.id ?? '').trim()
    if (id === '') throw new StudyError(400, 'missing-id', '缺少档案 id')
    const profile = await readJson(path.join(profileRoot(), id, 'profile.json'), null)
    if (!profile) throw new StudyError(404, 'not-found', '没有这个档案：' + id)
    const settings = await loadSettings()
    await saveSettings({ ...settings, activeProfile: id })
    cached = null
    readyPromise = null
    return { ok: true, active: id, profile, line: '已切换到档案：' + profile.name }
  }

  // ── 测评 ────────────────────────────────────────────────────────────────
  async function listAssessments ({ subject, limit = 50 } = {}) {
    const ctx = await ready()
    const rows = await listRows(assessmentFileOf(ctx.profileId))
    const scoped = subject ? rows.filter(row => row.subject === subject) : rows
    const sorted = [...scoped].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    return { ok: true, total: rows.length, items: sorted.slice(-Math.max(1, Math.min(Number(limit) || 50, 500))).reverse() }
  }

  async function addAssessment (input = {}) {
    const ctx = await ready()
    const subjectDef = findSubject(ctx.profile, input.subject)
    const kind = ASSESSMENT_KINDS.includes(input.kind) ? input.kind : 'mini'
    const items = Array.isArray(input.items)
      ? input.items.map(item => ({
        type: typeof item.type === 'string' ? item.type : 'other',
        score: numberOr(item.score, 0),
        full: numberOr(item.full, 0),
      }))
      : []
    const knowledge = Array.isArray(input.knowledge)
      ? input.knowledge.map(item => ({ point: String(item.point || ''), score: numberOr(item.score, 0), full: numberOr(item.full, 0) }))
      : []
    const totalScore = input.totalScore !== undefined
      ? numberOr(input.totalScore, 0)
      : items.reduce((acc, item) => acc + item.score, 0)
    const fullScore = input.fullScore !== undefined
      ? numberOr(input.fullScore, 0)
      : (items.length > 0 ? items.reduce((acc, item) => acc + item.full, 0) : (subjectDef.full || 150))

    const rows = await listRows(assessmentFileOf(ctx.profileId))
    const record = {
      id: makeId('a', rows),
      date: typeof input.date === 'string' && input.date !== '' ? input.date : isoDay(0),
      subject: subjectDef.key,
      kind,
      phase: typeof input.phase === 'number' ? input.phase : (ctx.profile.phases ?? []).find(item => isoDay(0) >= item.start && isoDay(0) <= item.end)?.id ?? null,
      durationMin: numberOr(input.durationMin, 0),
      totalScore,
      fullScore,
      items,
      knowledge,
      wrongCount: numberOr(input.wrongCount, 0),
      note: typeof input.note === 'string' ? input.note : '',
      category: categoryOf(kind),
      source: typeof input.source === 'string' ? input.source : 'page',
      createdAt: new Date().toISOString(),
    }
    await addRow(assessmentFileOf(ctx.profileId), record)
    await logEvent('assessment.add', {
      subject: record.subject, entityType: 'assessment', entityId: record.id,
      result: totalScore + '/' + fullScore + ' · ' + (record.category === 'summative' ? '总结性' : '形成性'), source: 'page',
    })
    const attainment = attainmentOf(ctx.profile, [...rows, record])[subjectDef.key]
    const categoryText = record.category === 'summative' ? '总结性（参与达成率/门槛）' : '形成性（只记过程，不参与门槛）'
    return { ok: true, item: record, category: record.category, attainment, line: subjectDef.name + ' ' + record.date + ' ' + totalScore + '/' + fullScore + '，' + categoryText + '，达成率 ' + (attainment && attainment.rate !== null ? Math.round(attainment.rate * 100) + '%' : '未测') }
  }

  async function assessmentReport ({ subject } = {}) {
    const ctx = await ready()
    const rows = await listRows(assessmentFileOf(ctx.profileId))
    const scoped = subject ? rows.filter(row => row.subject === subject) : rows
    const rates = attainmentOf(ctx.profile, rows)
    return {
      ok: true,
      subject: subject ?? null,
      counts: { total: rows.length, scoped: scoped.length },
      categories: {
        formative: rows.filter(row => categoryOf(row.kind) === 'formative').length,
        summative: rows.filter(row => categoryOf(row.kind) === 'summative').length,
      },
      attainmentBasis: 'summative-only',
      attainment: rates,
      gates: evaluateGates(ctx.profile, rows),
      trend: subject ? trendOf(rows, subject) : [],
      calcRate: subject ? itemTypeRate(rows, subject, 'calc') : null,
      mockAvg: mockAverage(rows),
      mockFloor: mockFloor(rows),
    }
  }

  // ── 试卷 ────────────────────────────────────────────────────────────────
  /** ROI-6：查询开关（true / 1 / '1' / 'true' 都算开启），summary 与 compact 共用。 */
  function flagOn (value) {
    return value === true || value === 1 || value === '1' || value === 'true'
  }

  /** ROI-6：summary=true/1 时列表不带 sections 快照（列表只渲染标题/科目/题数/状态等）。 */
  async function listPapers ({ subject, status, summary } = {}) {
    const ctx = await ready()
    const rows = await listRows(paperFileOf(ctx.profileId))
    let scoped = subject ? rows.filter(row => row.subject === subject) : rows
    if (status) scoped = scoped.filter(row => row.status === status)
    const items = [...scoped].reverse()
    if (!flagOn(summary)) return { ok: true, total: rows.length, items }
    // 摘要：显式剔除 sections 快照，其余列表字段（含 fullScore/itemCount/durationMin/blueprint 等）保持原义
    return {
      ok: true,
      total: rows.length,
      summary: true,
      items: items.map(row => {
        const { sections, ...rest } = row
        return { ...rest, hasSections: Array.isArray(sections) && sections.length > 0 }
      }),
    }
  }

  /** ROI-6：GET /papers?id= 按需取单张完整卷（含 sections），供录分/预览；不存在 404。 */
  async function getPaper ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id ?? '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少试卷 id')
    const rows = await listRows(paperFileOf(ctx.profileId))
    const row = rows.find(item => item && item.id === wanted)
    if (!row) throw new StudyError(404, 'not-found', '没有这张卷：' + wanted)
    return { ok: true, item: row }
  }

  async function savePaper (input = {}) {
    const ctx = await ready()
    const subjectDef = findSubject(ctx.profile, input.subject)
    const sections = Array.isArray(input.sections) ? input.sections : []
    const itemCount = sections.reduce((acc, section) => acc + (Array.isArray(section.items) ? section.items.length : 0), 0)
    const rows = await listRows(paperFileOf(ctx.profileId))
    const record = {
      id: makeId('p', rows),
      subject: subjectDef.key,
      kind: PAPER_KINDS.includes(input.kind) ? input.kind : 'chapter',
      title: String(input.title || (subjectDef.name + ' 自编卷')),
      range: input.range && typeof input.range === 'object' ? input.range : { chapters: [], points: [] },
      durationMin: numberOr(input.durationMin, 0),
      fullScore: numberOr(input.fullScore, subjectDef.full || 150),
      itemCount,
      sections,
      quality: input.quality && typeof input.quality === 'object' ? input.quality : {},
      file: input.file && typeof input.file === 'object' ? input.file : {},
      status: PAPER_STATUS.includes(input.status) ? input.status : 'todo',
      assessmentId: null,
      createdAt: new Date().toISOString(),
    }
    await addRow(paperFileOf(ctx.profileId), record)
    return { ok: true, item: record, line: '已存试卷 ' + record.id + '：' + record.title + '（' + itemCount + ' 题）' }
  }

  async function setPaperStatus (input = {}) {
    const ctx = await ready()
    const id = String(input.id ?? '').trim()
    if (id === '') throw new StudyError(400, 'missing-id', '缺少试卷 id')
    if (!PAPER_STATUS.includes(input.status)) throw new StudyError(400, 'bad-status', 'status 只能是 todo/done/graded')
    const next = await patchRow(paperFileOf(ctx.profileId), id, { status: input.status })
    if (!next) throw new StudyError(404, 'not-found', '没有这张卷：' + id)
    return { ok: true, item: next, line: '已把 ' + id + ' 标为 ' + input.status }
  }

  async function gradePaper (input = {}) {
    const ctx = await ready()
    const id = String(input.id ?? '').trim()
    if (id === '') throw new StudyError(400, 'missing-id', '缺少试卷 id')
    const rows = await listRows(paperFileOf(ctx.profileId))
    const paper = rows.find(row => row.id === id)
    if (!paper) throw new StudyError(404, 'not-found', '没有这张卷：' + id)
    const assessment = await addAssessment({
      subject: paper.subject,
      kind: paper.kind === 'mock' ? 'mock' : 'weekly',
      items: input.items,
      totalScore: input.totalScore,
      fullScore: paper.fullScore,
      durationMin: input.durationMin,
      date: input.date,
      note: input.note || ('试卷 ' + id),
      source: 'paper',
    })
    await patchRow(paperFileOf(ctx.profileId), id, { status: 'graded', assessmentId: assessment.item.id, gradedAt: new Date().toISOString() })
    await logEvent('assessment.grade', {
      subject: paper.subject, entityType: 'paper', entityId: id,
      result: assessment.item.id, source: 'page',
    })
    return { ok: true, paperId: id, assessment: assessment.item, attainment: assessment.attainment, line: '已批改 ' + id + '，生成测评 ' + assessment.item.id }
  }

  // ── ROI-5 模考严格模式：只基于已存试卷快照计时作答，交卷在本地自动判分 ─────
  // 数据只写 mocks.jsonl：不改试卷快照、不写 mistakes/assessments；答案不下发页面。
  const MOCK_AUTO_KINDS = ['choice', 'judge', 'fill', 'cloze', 'read']
  const MOCK_TRUE_WORDS = ['正确', '对', '是', '真', 'true', 't', 'yes', 'y', '√', '✓']
  const MOCK_FALSE_WORDS = ['错误', '错', '否', '假', 'false', 'f', 'no', 'n', '×', '✗', 'x', '不对']

  /** 全角 → 半角、去空白、小写、去句末标点：choice/fill/cloze/read 的比对底座。 */
  function normalizeMockText (value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/\u3000/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[。．.，,；;、！!？?]/g, '')
  }

  /** 选项字母（A/B/C/D，容忍全角括号、A.、a）→ 下标；不是字母返回 -1。 */
  function mockChoiceIndex (text) {
    const match = /^[（(【\[]?\s*([A-Za-z])\s*[)）】\]]?\s*[.．。、,，]?$/.exec(String(text === undefined || text === null ? '' : text).trim())
    return match ? match[1].toUpperCase().charCodeAt(0) - 65 : -1
  }

  /** 选择题：字母 ↔ 选项文本互相容错（字母按 options 下标换算）。 */
  function mockChoiceVerdict (options, expected, given) {
    const pool = Array.isArray(options) ? options.map(option => String(option)) : []
    const expectedIndex = mockChoiceIndex(expected)
    const givenIndex = mockChoiceIndex(given)
    const expectedText = expectedIndex >= 0 && expectedIndex < pool.length ? pool[expectedIndex] : String(expected === undefined || expected === null ? '' : expected)
    if (givenIndex >= 0) {
      if (expectedIndex >= 0) return givenIndex === expectedIndex
      return givenIndex < pool.length && normalizeMockText(pool[givenIndex]) === normalizeMockText(expectedText)
    }
    return normalizeMockText(given) === normalizeMockText(expectedText)
  }

  /** 判断题：正确/错误、对/错、true/false、T/F、√/× 都认。 */
  function mockJudgeValue (text) {
    const value = normalizeMockText(text)
    if (value === '') return null
    if (MOCK_TRUE_WORDS.includes(value)) return true
    if (MOCK_FALSE_WORDS.includes(value)) return false
    return null
  }

  function mockJudgeVerdict (question, given) {
    const options = Array.isArray(question.options) ? question.options : []
    const expected = String(question.answer === undefined || question.answer === null ? '' : question.answer)
    const expectedValue = mockJudgeValue(expected)
    const givenValue = mockJudgeValue(given)
    if (expectedValue !== null && givenValue !== null) return expectedValue === givenValue
    if (options.length > 0) return mockChoiceVerdict(options, expected, given)
    return normalizeMockText(given) === normalizeMockText(expected)
  }

  /** 「甲|乙」「甲/乙」：多答案/多可选答案任一对上即可。 */
  function mockAlternatives (text) {
    return String(text === undefined || text === null ? '' : text)
      .split(/[|｜/／\n]/)
      .map(item => item.trim())
      .filter(item => item !== '')
  }

  /** 填空/完形/阅读：选项字母容错 + 去空白/大小写/全角归一 + 多答案 + 数值等价。 */
  function mockFillVerdict (question, given) {
    const options = Array.isArray(question.options) ? question.options : []
    const expected = String(question.answer === undefined || question.answer === null ? '' : question.answer)
    if (options.length > 0 && mockChoiceVerdict(options, expected, given)) return true
    const givenList = mockAlternatives(given)
    const expectedList = mockAlternatives(expected)
    if (givenList.length === 0 || expectedList.length === 0) return normalizeMockText(given) === normalizeMockText(expected)
    for (const mine of givenList) {
      for (const want of expectedList) {
        if (normalizeMockText(mine) === normalizeMockText(want)) return true
        const mineNumber = parseMathNumber(mine)
        const wantNumber = parseMathNumber(want)
        if (mineNumber !== null && wantNumber !== null && sameMathValue(mineNumber, wantNumber)) return true
      }
    }
    return false
  }

  /** 自动判分入口：非自动题型返回 null（交卷时记 manual 等人工）。 */
  function mockAutoVerdict (question, given) {
    const kind = String(question.kind || '')
    if (kind === 'choice') return mockChoiceVerdict(question.options, question.answer, given)
    if (kind === 'judge') return mockJudgeVerdict(question, given)
    if (kind === 'fill' || kind === 'cloze' || kind === 'read') return mockFillVerdict(question, given)
    return null
  }

  /** 试卷快照（sections → subject.sections → questions）拍平成模考题；points 取所在小节分值。 */
  function mockQuestionsOf (paper) {
    const groups = []
    for (const entry of (Array.isArray(paper.sections) ? paper.sections : [])) {
      if (!entry || typeof entry !== 'object') continue
      if (Array.isArray(entry.sections)) {
        for (const section of entry.sections) {
          if (section && typeof section === 'object') groups.push({ subject: String(entry.key || entry.name || paper.subject || ''), section })
        }
        continue
      }
      // 兼容「小节数组直接挂在 paper.sections」的登记卷
      if (Array.isArray(entry.questions) || Array.isArray(entry.items)) groups.push({ subject: String(paper.subject || ''), section: entry })
    }
    const questions = []
    let no = 0
    for (const group of groups) {
      const section = group.section
      const points = numberOr(section.points, 0)
      const list = Array.isArray(section.questions) ? section.questions : (Array.isArray(section.items) ? section.items : [])
      for (const question of list) {
        if (!question || typeof question !== 'object') continue
        no += 1
        questions.push({
          id: String(question.id || ('mkq_' + no)),
          no,
          kind: String(question.kind || ''),
          stem: String(question.stem || ''),
          options: Array.isArray(question.options) ? question.options.map(option => String(option)) : [],
          answer: String(question.answer === undefined || question.answer === null ? '' : question.answer),
          analysis: String(question.analysis || ''),
          passage: String(question.passage || ''),
          points,
          subject: group.subject,
          section: String(section.name || ''),
        })
      }
    }
    return questions
  }

  /** 下发给页面的题目：去掉 answer（答案不能下发），保留题面/选项/阅读材料。 */
  function mockPublicQuestions (questions) {
    return questions.map(question => ({
      id: question.id, no: question.no, kind: question.kind, stem: question.stem,
      options: question.options, passage: question.passage,
      points: question.points, subject: question.subject, section: question.section,
    }))
  }

  /** 开一场模考：拍平试卷快照、生成场次（status=active）追加进 mocks.jsonl。 */
  async function startMock ({ paperId, durationMin } = {}) {
    const ctx = await ready()
    const wanted = String(paperId === undefined || paperId === null ? '' : paperId).trim()
    if (wanted === '') throw new StudyError(400, 'missing-paper-id', '缺少试卷 id：先选一张试卷再开模考')
    const papers = await listRows(paperFileOf(ctx.profileId))
    const paper = papers.find(row => row && String(row.id) === wanted)
    if (!paper) throw new StudyError(404, 'paper-not-found', '没有这张试卷：' + wanted)
    const questions = mockQuestionsOf(paper)
    if (questions.length === 0) throw new StudyError(400, 'paper-empty', '这张试卷没有可考的题：' + wanted + '（先重新生成/登记带题面的试卷）')
    const minutes = Math.max(1, Math.min(numberOr(durationMin, numberOr(paper.durationMin, 120)), 600))
    const rows = await listRows(mocksFileOf(ctx.profileId))
    const base = 'mk_' + Date.now().toString(36)
    let id = base
    let suffix = 1
    while (rows.some(row => row && String(row.id) === id)) { suffix += 1; id = base + '-' + suffix }
    const now = new Date().toISOString()
    const session = {
      id,
      paperId: wanted,
      title: String(paper.title || ('试卷 ' + wanted)),
      durationMin: minutes,
      createdAt: now,
      startedAt: now,
      status: 'active',
      questions,
      answers: {},
    }
    await writeJsonl(mocksFileOf(ctx.profileId), [...rows, session])
    return { ok: true, id, title: session.title, durationMin: minutes, itemCount: questions.length, questions: mockPublicQuestions(questions) }
  }

  /** 交卷：自动判分 choice/judge/fill/cloze/read，其余（calc/proof/program/translation/writing/short）记 manual。 */
  async function submitMock ({ id, answers } = {}) {
    const ctx = await ready()
    const wanted = String(id === undefined || id === null ? '' : id).trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少模考 id')
    const rows = await listRows(mocksFileOf(ctx.profileId))
    const index = rows.findIndex(row => row && String(row.id) === wanted)
    if (index < 0) throw new StudyError(404, 'mock-not-found', '没有这场模考：' + wanted)
    const session = rows[index]
    if (session.status !== 'active') throw new StudyError(409, 'mock-closed', '这场模考已经交卷或作废，不能重复提交')
    const given = answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {}
    const questions = Array.isArray(session.questions) ? session.questions : []
    const correct = []
    const wrong = []
    const manualIds = []
    // 人工题交卷时把题干/参考答案/解析随响应回传，供客户端评分面板直接展示
    const manualQuestions = []
    let totalScore = 0
    let fullScore = 0
    let autoFullScore = 0
    for (const question of questions) {
      const points = numberOr(question.points, 0)
      fullScore += points
      const expected = String(question.answer === undefined || question.answer === null ? '' : question.answer)
      if (!MOCK_AUTO_KINDS.includes(String(question.kind || '')) || expected === '') {
        manualIds.push(question.id)
        manualQuestions.push({
          id: question.id,
          no: question.no,
          stem: String(question.stem || ''),
          expected,
          analysis: String(question.analysis || ''),
          points,
        })
        continue
      }
      autoFullScore += points
      const mine = given[question.id]
      const entry = {
        id: question.id,
        no: question.no,
        kind: question.kind,
        stem: question.stem,
        points,
        given: mine === undefined || mine === null ? '' : String(mine),
        expected,
      }
      if (mockAutoVerdict(question, mine) === true) {
        totalScore += points
        correct.push(entry)
      } else {
        wrong.push({ ...entry, analysis: String(question.analysis || '') })
      }
    }
    const submittedAt = new Date().toISOString()
    const result = { correct, wrong, manualIds, autoFullScore, autoScore: totalScore }
    const next = {
      ...session,
      status: 'submitted',
      submittedAt,
      updatedAt: submittedAt,
      totalScore,
      autoScore: totalScore,
      manualScore: 0,
      manualScores: {},
      graded: false,
      fullScore,
      answers: given,
      result,
    }
    rows[index] = next
    await writeJsonl(mocksFileOf(ctx.profileId), rows)
    return {
      ok: true,
      id: session.id,
      title: session.title,
      status: 'submitted',
      submittedAt,
      totalScore,
      fullScore,
      autoScore: totalScore,
      manualScore: 0,
      autoFullScore,
      correctCount: correct.length,
      wrongCount: wrong.length,
      manualCount: manualIds.length,
      manualIds,
      manualQuestions,
      graded: false,
      correct,
      wrong,
      line: '自动判分 ' + totalScore + '/' + autoFullScore + '，主观题 ' + manualIds.length + ' 道待人工',
    }
  }

  /**
   * 主观题人工评分：只允许已交卷（status==='submitted'）的模考。
   * scores = { questionId: number }，按 0..该题 points 校验（越界 400）；
   * 保存 manualScores/manualScore，总分 = 交卷时记录的 autoScore + manualScore，满分不变。
   */
  async function gradeMock ({ id, scores } = {}) {
    const ctx = await ready()
    const wanted = String(id === undefined || id === null ? '' : id).trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少模考 id')
    const rows = await listRows(mocksFileOf(ctx.profileId))
    const index = rows.findIndex(row => row && String(row.id) === wanted)
    if (index < 0) throw new StudyError(404, 'mock-not-found', '没有这场模考：' + wanted)
    const session = rows[index]
    if (session.status !== 'submitted') throw new StudyError(409, 'mock-not-submitted', '这场模考还没交卷，不能人工评分')
    const manualIds = session.result && Array.isArray(session.result.manualIds) ? session.result.manualIds : []
    const questions = Array.isArray(session.questions) ? session.questions : []
    const byId = new Map(questions.filter(question => question && question.id).map(question => [question.id, question]))
    const given = scores && typeof scores === 'object' && !Array.isArray(scores) ? scores : {}
    const manualScores = {}
    let manualScore = 0
    let manualFullScore = 0
    for (const questionId of manualIds) {
      const question = byId.get(questionId)
      if (!question) continue
      const points = numberOr(question.points, 0)
      manualFullScore += points
      const raw = given[questionId]
      let value = 0
      if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
        value = Number(raw)
        if (!Number.isFinite(value) || value < 0 || value > points) {
          throw new StudyError(400, 'bad-score', '第 ' + String(question.no) + ' 题主观分需在 0..' + points + ' 之间')
        }
      }
      manualScores[questionId] = value
      manualScore += value
    }
    const autoScore = numberOr(
      session.autoScore !== undefined
        ? session.autoScore
        : (session.result && session.result.autoScore !== undefined ? session.result.autoScore : session.totalScore),
      0,
    )
    const totalScore = autoScore + manualScore
    const fullScore = numberOr(session.fullScore, 0)
    const gradedAt = new Date().toISOString()
    rows[index] = {
      ...session,
      autoScore,
      manualScore,
      manualScores,
      totalScore,
      graded: true,
      gradedAt,
      updatedAt: gradedAt,
    }
    await writeJsonl(mocksFileOf(ctx.profileId), rows)
    return {
      ok: true,
      id: wanted,
      totalScore,
      fullScore,
      autoScore,
      manualScore,
      manualCount: Object.keys(manualScores).length,
      line: '人工评分已保存：主观题 ' + manualScore + '/' + manualFullScore + ' 分，总分 ' + totalScore + '/' + fullScore,
    }
  }

  /** 放弃模考（关窗口时作废，不计成绩）。 */
  async function abandonMock ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id === undefined || id === null ? '' : id).trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少模考 id')
    const rows = await listRows(mocksFileOf(ctx.profileId))
    const index = rows.findIndex(row => row && String(row.id) === wanted)
    if (index < 0) throw new StudyError(404, 'mock-not-found', '没有这场模考：' + wanted)
    if (rows[index].status !== 'active') throw new StudyError(409, 'mock-closed', '这场模考已经交卷或作废，不能重复作废')
    const now = new Date().toISOString()
    rows[index] = { ...rows[index], status: 'abandoned', abandonedAt: now, updatedAt: now }
    await writeJsonl(mocksFileOf(ctx.profileId), rows)
    return { ok: true, id: wanted, status: 'abandoned', line: '已作废这场模考：' + wanted }
  }

  /** 最近模考记录：倒序摘要，不带 questions/answers 全文。 */
  async function listMocks ({ limit = 20 } = {}) {
    const ctx = await ready()
    const rows = await listRows(mocksFileOf(ctx.profileId))
    const max = Math.max(1, Math.min(numberOr(limit, 20), 100))
    const items = rows.slice().reverse().slice(0, max).map(row => ({
      id: String(row.id || ''),
      title: String(row.title || ''),
      status: String(row.status || ''),
      createdAt: row.createdAt || null,
      totalScore: row.totalScore === undefined ? null : row.totalScore,
      fullScore: row.fullScore === undefined ? null : row.fullScore,
      graded: Boolean(row.graded),
      itemCount: Array.isArray(row.questions) ? row.questions.length : 0,
    }))
    return { ok: true, total: rows.length, items }
  }

  // ── P2-5 互动练习（填空 / 阅读理解 / 题组）：本地判分、完成记录与续学 ──────
  // 练习纯逻辑见 lib/practice.js（判分/摘要/脱敏）
  /** ROI-5 练习设置：题型 / 默认题量 / 来源科目 / 是否只抽已审核题。 */
  async function practiceSettings () {
    const settings = await loadSettings()
    return { ok: true, settings: normalizePracticeSettings(settings.practice) }
  }

  /** 保存练习设置：只合并 practice 段，words / deck / studyFolder 等其它配置原样保留。 */
  async function savePracticeSettings ({ kinds, count, subjects, onlyAudited } = {}) {
    const current = await loadSettings()
    const next = { ...normalizePracticeSettings(current.practice) }
    if (kinds !== undefined) {
      if (!Array.isArray(kinds)) throw new StudyError(400, 'bad-practice-settings', 'kinds 必须是数组：fill / reading / set')
      const picked = []
      for (const item of kinds) {
        const value = String(item === undefined || item === null ? '' : item).trim()
        if (!PRACTICE_KINDS.includes(value)) throw new StudyError(400, 'bad-practice-settings', 'kinds 里有不支持的题型「' + (value || '空') + '」：只能是 fill / reading / set')
        if (!picked.includes(value)) picked.push(value)
      }
      if (picked.length === 0) throw new StudyError(400, 'bad-practice-settings', 'kinds 至少选一个题型：fill / reading / set')
      next.kinds = picked
    }
    if (count !== undefined) {
      const number = Number(count)
      if (!Number.isInteger(number) || number < 1 || number > 50) throw new StudyError(400, 'bad-practice-settings', 'count 必须是 1-50 的整数（当前 ' + JSON.stringify(count === undefined ? null : count) + '）')
      next.count = number
    }
    if (subjects !== undefined) {
      if (!Array.isArray(subjects)) throw new StudyError(400, 'bad-practice-settings', 'subjects 必须是数组（空数组 = 全部科目）')
      const picked = []
      for (const item of subjects) {
        const value = String(item === undefined || item === null ? '' : item).trim()
        if (value !== '' && !picked.includes(value)) picked.push(value)
      }
      next.subjects = picked
    }
    if (onlyAudited !== undefined) {
      if (typeof onlyAudited !== 'boolean') throw new StudyError(400, 'bad-practice-settings', 'onlyAudited 必须是布尔值')
      next.onlyAudited = onlyAudited
    }
    const saved = await saveSettings({ ...current, practice: next })
    const settings = normalizePracticeSettings(saved.practice)
    return { ok: true, settings, line: practiceSettingsLine(settings) + '（已保存）' }
  }

  /** 开始一组练习；同类型（且同一试卷）有未完成会话时直接续学。未显式传 kind/count/subject 时用练习设置。 */
  async function startPractice ({ kind, subject, count, paperId, onlyAudited } = {}) {
    const ctx = await ready()
    const savedSettings = normalizePracticeSettings((await loadSettings()).practice)
    const defaultKind = savedSettings.kinds[0] || 'fill'
    const wanted = PRACTICE_KINDS.includes(String(kind)) ? String(kind) : defaultKind
    const auditedOnly = onlyAudited === undefined ? savedSettings.onlyAudited === true : onlyAudited === true
    const sessions = await listRows(practiceFileOf(ctx.profileId))
    const active = sessions
      .filter(item => item.status === 'active' && item.kind === wanted && (!paperId || item.paperId === String(paperId)))
      .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))[0]
    if (active) {
      const current = active.questions[active.index] || null
      return {
        ok: true,
        resumed: true,
        done: false,
        session: practiceSummary(active),
        question: sanitizePracticeQuestion(current),
        line: practiceStartLine(active, true),
      }
    }
    const settingsSubjects = savedSettings.subjects
    const chosenSubject = String(subject || '').trim() || (settingsSubjects.length === 1 ? settingsSubjects[0] : '')
    let rows = []
    let title = ''
    let paperSource = null
    if (wanted === 'set') {
      const papers = await listRows(paperFileOf(ctx.profileId))
      const wantedPaperId = String(paperId || '').trim()
      const paper = wantedPaperId
        ? papers.find(item => item.id === wantedPaperId)
        : papers.slice().reverse().find(item => Array.isArray(item.sections) && item.sections.length > 0)
      if (!paper) throw new StudyError(404, 'no-paper', '没有可练的试卷：先在「试卷」页生成或登记一张')
      rows = (paper.sections || []).flatMap(subject => (subject.sections || []).flatMap(section => section.questions || [])).filter(question => question && question.stem)
      // 只抽已审核：试卷快照里只看内容审核状态（快照没有 audit 视为未审核）
      if (auditedOnly) rows = rows.filter(question => question.audit && question.audit.status === 'reviewed')
      title = '题组：' + (paper.title || paper.id) + (auditedOnly ? ' · 只抽已审核' : '')
      paperSource = paper.id
    } else {
      const bank = await readJsonl(questionsFileOf(ctx.profileId))
      const wantedKinds = wanted === 'reading' ? ['reading'] : ['fill']
      const qualityMap = auditedOnly ? buildQualityMap(bank, await readJsonl(passagesFileOf(ctx.profileId))) : null
      const pool = bank.filter(row => {
        if (!row) return false
        if (!wantedKinds.includes(String(row.kind || ''))) return false
        if (chosenSubject !== '') {
          if (row.subject !== chosenSubject) return false
        } else if (settingsSubjects.length > 0 && !settingsSubjects.includes(String(row.subject || ''))) {
          return false
        }
        if (!auditedOnly) return row.lifecycle !== 'disabled'
        // 题库行只在人工改状态时持久化 lifecycle（pending / disabled）；已审核题按与正式组卷同一套闸门现算
        return row.lifecycle === 'eligible' || questionLifecycle(row, qualityMap.get(row.id)) === 'eligible'
      })
      if (pool.length === 0) {
        if (auditedOnly) throw new StudyError(400, 'empty-practice-audited', '只抽已审核题时没有可用题目：先在题库审核通过一些题，或关闭该设置')
        throw new StudyError(400, 'empty-practice', '题库里没有可练的' + (wanted === 'reading' ? '阅读题（需要 kind=reading）' : '填空题（需要 kind=fill）'))
      }
      const limitSource = count === undefined || count === null || count === '' ? savedSettings.count : count
      const limit = Math.max(1, Math.min(Number(limitSource) || savedSettings.count, 50))
      rows = practiceShuffle(pool).slice(0, Math.min(limit, pool.length))
      title = (wanted === 'reading' ? '阅读理解' : '填空') + '练习 · ' + rows.length + ' 题' + (chosenSubject ? '（' + chosenSubject + '）' : '') + (auditedOnly ? ' · 只抽已审核' : '')
    }
    if (rows.length === 0) {
      if (auditedOnly) throw new StudyError(400, 'empty-practice-audited', '只抽已审核题时没有可用题目：先在题库审核通过一些题，或关闭该设置')
      throw new StudyError(400, 'empty-practice', '这组练习没有可用的题目')
    }
    const at = new Date().toISOString()
    const session = {
      id: 'pr_' + Date.now().toString(36) + '_' + String(Math.floor(Math.random() * 1000)).padStart(3, '0'),
      kind: wanted,
      title,
      subject: chosenSubject,
      paperId: paperSource,
      questions: rows.map(practiceQuestionShape),
      index: 0,
      answers: [],
      status: 'active',
      createdAt: at,
      updatedAt: at,
    }
    await addRow(practiceFileOf(ctx.profileId), session)
    await logEvent('practice.start', {
      subject: chosenSubject || undefined,
      entityType: 'practice', entityId: session.id,
      result: wanted + ' · ' + rows.length + ' 题', source: 'practice',
    })
    return {
      ok: true,
      resumed: false,
      done: false,
      session: practiceSummary(session),
      question: sanitizePracticeQuestion(session.questions[0]),
      line: practiceStartLine(session, false),
    }
  }

  async function answerPractice ({ id, answer } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少练习 id')
    const file = practiceFileOf(ctx.profileId)
    const sessions = await listRows(file)
    const session = sessions.find(item => item.id === wanted)
    if (!session) throw new StudyError(404, 'not-found', '没有这组练习：' + wanted)
    if (session.status !== 'active') throw new StudyError(409, 'practice-done', '这组练习已完成，不能再作答')
    const question = (session.questions || [])[session.index]
    if (!question) throw new StudyError(409, 'practice-done', '这组练习没有待答题')
    const graded = gradePracticeQuestion(question, answer)
    const at = new Date().toISOString()
    const answers = [...(Array.isArray(session.answers) ? session.answers : []), {
      questionId: question.id,
      answer: String(answer === undefined || answer === null ? '' : answer).slice(0, 500),
      correct: graded.correct,
      at,
    }]
    const index = Number(session.index) + 1
    const done = index >= (session.questions || []).length
    const patch = {
      answers,
      index,
      updatedAt: at,
      ...(done ? { status: 'done', completedAt: at } : {}),
    }
    await patchRow(file, wanted, patch)
    const merged = { ...session, ...patch }
    const summary = practiceSummary(merged)
    await logEvent('practice.answer', {
      subject: question.subject || session.subject || undefined,
      point: question.point || undefined,
      entityType: 'practice', entityId: wanted,
      result: graded.correct ? 'correct' : (graded.reason === 'blank' ? 'blank' : 'wrong'),
      source: 'practice',
    })
    if (done) {
      await logEvent('practice.complete', {
        subject: session.subject || undefined,
        entityType: 'practice', entityId: wanted,
        result: summary.correct + '/' + summary.total + '（' + (summary.accuracy ?? 0) + '%）',
        source: 'practice',
      })
    }
    return {
      ok: true,
      correct: graded.correct,
      reason: graded.reason,
      expected: question.answer,
      analysis: question.analysis || '',
      questionId: question.id,
      done,
      session: summary,
      nextQuestion: done ? null : sanitizePracticeQuestion(session.questions[index]),
      line: graded.correct ? '答对了' : '答错了（正确答案：' + (question.answer || '—') + '）',
    }
  }

  /** 当前可续学练习 + 最近完成记录。 */
  async function practiceStatus ({ limit = 10 } = {}) {
    const ctx = await ready()
    const sessions = await listRows(practiceFileOf(ctx.profileId))
    const max = Math.max(1, Math.min(Number(limit) || 10, 50))
    const active = sessions
      .filter(item => item.status === 'active')
      .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))[0] || null
    const recent = sessions.slice().sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || ''))).slice(0, max)
    return {
      ok: true,
      active: active ? practiceSummary(active) : null,
      activeQuestion: active ? sanitizePracticeQuestion(active.questions[active.index]) : null,
      sessions: recent.map(practiceSummary),
      line: active
        ? '有未完成的练习《' + active.title + '》：第 ' + (active.index + 1) + ' / ' + active.questions.length + ' 题'
        : '当前没有未完成的练习（最近 ' + recent.length + ' 组记录）',
    }
  }

  // ── 计划 ────────────────────────────────────────────────────────────────
  async function loadPlan () {
    const ctx = await ready()
    const raw = await readJson(plansFileOf(ctx.profileId), null)
    const overrides = raw && Array.isArray(raw.phases) ? raw.phases : []
    // 阶段日期可以被用户改：档案里的是模板默认值，plans.json 里的是覆盖值
    const phases = (ctx.profile.phases ?? []).map(phase => {
      const override = overrides.find(item => Number(item.id) === Number(phase.id))
      return override
        ? { ...phase, start: override.start || phase.start, end: override.end || phase.end, adjusted: true }
        : phase
    })
    const examDateDefault = (ctx.profile.exam && ctx.profile.exam.date) || ''
    return {
      ok: true,
      tasks: raw && Array.isArray(raw.tasks) ? raw.tasks : [],
      adjustments: raw && Array.isArray(raw.adjustments) ? raw.adjustments : [],
      phases,
      phaseOverrides: overrides,
      examDate: raw && typeof raw.examDate === 'string' && raw.examDate !== '' ? raw.examDate : examDateDefault,
      examDateDefault,
    }
  }

  /** 设置页：改档案考试日与各科目标分（只动当前档案的 profile.json）。 */
  async function updateProfileSettings (input = {}) {
    const ctx = await ready()
    const file = path.join(profileDir(ctx.profileId), 'profile.json')
    const profile = (await readJson(file, null)) || (await loadProfile(ctx.profileId))
    const next = { ...profile }
    if (typeof input.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.examDate)) {
      next.exam = { ...(next.exam || {}), date: input.examDate }
    }
    if (typeof input.blueprintId === 'string' && input.blueprintId !== '') {
      if (!EXAM_BLUEPRINTS[input.blueprintId]) throw new StudyError(400, 'unknown-blueprint', '蓝图不存在：' + input.blueprintId)
      next.exam = { ...(next.exam || {}), blueprintId: input.blueprintId }
    }
    if (Array.isArray(input.subjects) && input.subjects.length > 0) {
      const patches = new Map(input.subjects.filter(Boolean).map(item => [String(item.key), item]))
      const known = new Set((next.subjects || []).map(subject => subject.key))
      next.subjects = (next.subjects || []).map(subject => {
        const patch = patches.get(subject.key)
        if (!patch) return subject
        const merged = { ...subject }
        for (const field of ['name', 'full', 'target', 'floor']) {
          if (patch[field] === undefined || patch[field] === '') continue
          merged[field] = field === 'name' ? String(patch[field]) : Number(patch[field])
        }
        return merged
      })
      // 向导里新增的科目（key 不在档案里）直接补进去
      for (const [key, patch] of patches) {
        if (known.has(key) || !key) continue
        next.subjects.push({
          key,
          name: String(patch.name || key),
          dir: String(patch.name || key),
          full: Number(patch.full) || 150,
          target: Number(patch.target) || Number(patch.full) * 0.6 || 90,
          floor: Number(patch.floor) || 0,
        })
      }
    }
    await writeJson(file, next)
    const examDate = next.exam && next.exam.date ? next.exam.date : null
    return { ok: true, examDate, subjects: next.subjects || [], line: '档案已更新' + (examDate ? ' · 考试日 ' + examDate : '') }
  }

  /** 设置页读当前词包配置。 */
  async function getWordConfig () {
    const settings = await loadSettings()
    return { ok: true, config: wordConfig(settings) }
  }

  /** 设置页：每日词包数量与播放间隔（写全局 config.json 的 words 段）。 */
  async function updateWordConfig (input = {}) {
    const settings = await loadSettings()
    const current = wordConfig(settings)
    const dailyLimit = input.dailyLimit === undefined ? current.dailyLimit : Math.max(1, Math.min(Number(input.dailyLimit) || 20, 200))
    const intervalSec = input.intervalSec === undefined ? current.intervalSec : Math.max(2, Math.min(Number(input.intervalSec) || 4, 15))
    await saveSettings({ ...settings, words: { ...(settings.words || {}), dailyLimit, intervalSec } })
    return { ok: true, config: { dailyLimit, intervalSec }, line: '每日 ' + dailyLimit + ' 词 / 播放间隔 ' + intervalSec + ' 秒' }
  }

  /** 计划向导：给考试日 / 每天分钟 / 每科书与进度，按 4 阶段切周生成任务（纯规则，可再让会话细化）。 */
  async function generatePlan (input = {}) {
    const ctx = await ready()
    const today = isoDay(0)
    const examDate = String(input.examDate || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) throw new StudyError(400, 'bad-date', '考试日要给 YYYY-MM-DD')
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(input.startDate || '')) ? String(input.startDate) : today
    const dailyMinutes = Math.max(20, Math.min(Number(input.dailyMinutes) || 120, 720))
    const exam = new Date(examDate + 'T00:00:00')
    const start = new Date(startDate + 'T00:00:00')
    const days = Math.max(7, Math.round((exam.getTime() - start.getTime()) / 86400000))
    const weeks = Math.max(1, Math.ceil(days / 7))
    const phasePlans = [
      { name: '基础', ratio: 0.4, hint: '过书/视频，当天内容当天做 5 题' },
      { name: '强化', ratio: 0.3, hint: '专题训练 + 错题重做' },
      { name: '真题', ratio: 0.2, hint: '整卷限时，一周一套' },
      { name: '冲刺', ratio: 0.1, hint: '只刷错题与高频考点' },
    ]
    const rawSubjects = Array.isArray(input.subjects) && input.subjects.length > 0
      ? input.subjects
      : (ctx.profile.subjects || []).map(item => ({ key: item.key, book: item.name }))
    const subjects = rawSubjects
      .map(item => ({ key: String(item.key || ''), book: String(item.book || item.name || item.key || ''), progress: String(item.progress || ''), state: String(item.state || '') }))
      .filter(item => item.book !== '')
    if (subjects.length === 0) throw new StudyError(400, 'no-subjects', '至少要有一科')

    const perSubjectMinutes = Math.max(15, Math.round(dailyMinutes / subjects.length))
    const tasks = []
    const pushTask = (label, subjectKey, phaseIndex, date) => {
      tasks.push({ id: 'g' + (tasks.length + 1), label, subject: subjectKey || null, phase: phaseIndex, date, done: false, createdAt: new Date().toISOString() })
    }
    const dateOfWeek = (index) => {
      const date = new Date(start)
      date.setDate(date.getDate() + index * 7)
      return date.toISOString().slice(0, 10)
    }
    const phaseSpans = []
    let week = 0
    for (let phaseIndex = 0; phaseIndex < phasePlans.length; phaseIndex += 1) {
      const span = Math.max(1, Math.round(weeks * phasePlans[phaseIndex].ratio))
      phaseSpans.push(span)
      for (let i = 0; i < span && week < weeks; i += 1, week += 1) {
        const date = dateOfWeek(week)
        for (const subject of subjects) {
          const stateText = subject.progress ? '（当前：' + subject.progress + '）' : (subject.state ? '（' + subject.state + '）' : '')
          pushTask('《' + subject.book + '》' + phasePlans[phaseIndex].name + '推进 · 每天 ' + perSubjectMinutes + ' 分钟' + stateText, subject.key, phaseIndex, date)
        }
        if (phasePlans[phaseIndex].name === '真题') pushTask('限时整卷 1 套 + 复盘', null, phaseIndex, date)
        if (phasePlans[phaseIndex].name === '基础' && week % 4 === 3) pushTask('周末自测：本周知识点各 3 题', null, phaseIndex, date)
      }
    }
    const preview = {
      weeks,
      days,
      startDate,
      examDate,
      dailyMinutes,
      perSubjectMinutes,
      taskCount: tasks.length,
      subjects: subjects.map(item => item.book),
      phases: phasePlans.map((phase, index) => ({ name: phase.name, hint: phase.hint, weeks: phaseSpans[index] })),
    }
    if (input.apply === true) {
      const current = (await readJson(plansFileOf(ctx.profileId), null)) || {}
      const beforeCount = Array.isArray(current.tasks) ? current.tasks.length : 0
      await writeJson(plansFileOf(ctx.profileId), {
        ...current,
        examDate,
        tasks,
        adjustments: [
          ...(current.adjustments || []),
          { at: new Date().toISOString(), reason: '计划向导生成：' + subjects.length + ' 科 / ' + weeks + ' 周 / 每天 ' + dailyMinutes + ' 分钟', before: beforeCount + ' 项任务', after: tasks.length + ' 项任务' },
        ],
      })
      return { ok: true, applied: true, ...preview, line: '已生成 ' + tasks.length + ' 项任务（' + weeks + ' 周，考试日 ' + examDate + '）' }
    }
    return { ok: true, applied: false, ...preview, tasks: tasks.slice(0, 12), line: '预览：' + tasks.length + ' 项任务 / ' + weeks + ' 周' }
  }

  async function adjustPlan (input = {}) {
    const ctx = await ready()
    const current = await loadPlan()
    const raw = (await readJson(plansFileOf(ctx.profileId), null)) || {}
    let tasks = current.tasks
    if (Array.isArray(input.addTasks) && input.addTasks.length > 0) {
      const next = input.addTasks.map((task, index) => ({
        id: 't_' + Date.now() + '_' + index,
        label: String(task.label || ''),
        subject: typeof task.subject === 'string' ? task.subject : null,
        phase: typeof task.phase === 'number' ? task.phase : null,
        // 任务可以有具体日期；空表示「随时」
        date: typeof task.date === 'string' && task.date !== '' ? task.date : null,
        done: task.done === true,
        createdAt: new Date().toISOString(),
      }))
      tasks = [...tasks, ...next]
    }
    if (Array.isArray(input.toggleTasks) && input.toggleTasks.length > 0) {
      const wanted = new Set(input.toggleTasks)
      tasks = tasks.map(task => (wanted.has(task.id) ? { ...task, done: !task.done } : task))
    }
    // 改期 / 改名 / 直接勾选
    if (Array.isArray(input.updateTasks) && input.updateTasks.length > 0) {
      const patches = new Map(input.updateTasks.filter(Boolean).map(item => [String(item.id), item]))
      tasks = tasks.map(task => {
        const patch = patches.get(task.id)
        if (!patch) return task
        const next = { ...task }
        if (typeof patch.label === 'string' && patch.label.trim() !== '') next.label = patch.label.trim()
        if (typeof patch.date === 'string') next.date = patch.date === '' ? null : patch.date
        if (typeof patch.done === 'boolean') next.done = patch.done
        return next
      })
    }
    if (Array.isArray(input.removeTasks) && input.removeTasks.length > 0) {
      const drop = new Set(input.removeTasks.map(String))
      tasks = tasks.filter(task => !drop.has(task.id))
    }
    // 阶段改期
    let phaseOverrides = current.phaseOverrides
    if (Array.isArray(input.phases) && input.phases.length > 0) {
      phaseOverrides = input.phases
        .filter(item => item && Number.isFinite(Number(item.id)))
        .map(item => ({ id: Number(item.id), start: String(item.start || ''), end: String(item.end || '') }))
    }
    if (input.resetPhases === true) phaseOverrides = []
    // 考试日也可以改（不影响档案模板，只影响本档案的计划）
    let examDate = typeof input.examDate === 'string' && input.examDate !== '' ? input.examDate : (raw.examDate ?? null)
    if (input.resetExam === true) examDate = null
    const reason = typeof input.reason === 'string' && input.reason !== '' ? input.reason : ''
    const adjustments = reason === ''
      ? current.adjustments
      : [...current.adjustments, {
        at: new Date().toISOString(),
        reason,
        before: current.tasks.length + ' 项任务 / 考试日 ' + (current.examDate || '—'),
        after: tasks.length + ' 项任务 / 考试日 ' + (examDate || '—'),
      }]
    await writeJson(plansFileOf(ctx.profileId), { tasks, adjustments, phases: phaseOverrides, examDate })
    if (Array.isArray(input.toggleTasks) && input.toggleTasks.length > 0) {
      for (const taskId of input.toggleTasks) {
        const task = tasks.find(item => item.id === taskId)
        if (task) {
          await logEvent(task.done ? 'plan.task.complete' : 'plan.task.reopen', {
            subject: task.subject || undefined, entityType: 'plan-task', entityId: task.id,
            result: task.label, source: 'page',
          })
        }
      }
    }
    return {
      ok: true,
      tasks,
      adjustments,
      phases: phaseOverrides,
      examDate,
      line: reason === '' ? '计划已更新' : '已记录调整：' + reason,
    }
  }

  /**
   * P1：计划自适应建议（本地规则，可解释）：门槛未达 / 到期错题积压 / 薄弱点 / 事件偏少 / 计划过载。
   * 每条建议都带理由与要加的（或要砍的）任务，接受后写进计划并留调整记录。
   */
  async function planAdaptive () {
    const ctx = await ready()
    const today = isoDay(0)
    const assessments = await listRows(assessmentFileOf(ctx.profileId))
    const mistakes = await readJsonl(mistakesFile(ctx.profileId))
    const due = mistakes.filter(row => row.review && typeof row.review.nextAt === 'string' && row.review.nextAt !== '' && row.review.nextAt <= today).length
    const mastery = await pointMastery()
    const gates = evaluateGates(ctx.profile, assessments).filter(gate => gate.status === '未达')
    const events = await eventSummary({ days: 7 })
    const plan = await loadPlan()
    const openTasks = (plan.tasks || []).filter(task => task.done !== true).length
    const suggestions = []

    for (const gate of gates.slice(0, 2)) {
      const target = gate.unit === 'rate' ? Math.round(gate.target * 100) + '%' : gate.target
      const current = gate.unit === 'rate' ? Math.round(gate.current * 100) + '%' : gate.current
      suggestions.push({
        id: 'sug_gate_' + gate.label,
        type: 'gate',
        title: '补门槛：' + gate.label,
        reason: '门槛未达（当前 ' + current + '，目标 ' + target + '）：先加「错题复习 + 知识点补漏」，别急着开新章节。',
        addTasks: [{ label: '补门槛：' + gate.label + '（错题复习 + 知识点补漏）', subject: null }],
      })
    }

    if (due >= 10) {
      suggestions.push({
        id: 'sug_backlog',
        type: 'backlog',
        title: '清到期错题',
        reason: '到期错题积压 ' + due + ' 道（阈值 10）：先清到期，再开新题。',
        addTasks: [{ label: '清到期错题（' + due + ' 道）', subject: null }],
      })
    }

    const weak = (mastery.points || [])
      .filter(item => item.mastery !== null && item.mastery < 0.5)
      .sort((left, right) => left.mastery - right.mastery)
      .slice(0, 2)
    for (const item of weak) {
      suggestions.push({
        id: 'sug_weak_' + item.subject + '_' + item.point,
        type: 'weak',
        subject: item.subject,
        point: item.point,
        title: '补薄弱点：' + item.point,
        reason: '掌握度 ' + Math.round(item.mastery * 100) + '%（低于 50%）：加 15 分钟专项（知识卡 + 3 道同类题）。',
        addTasks: [{ label: '专项：' + item.point + '（15 分钟）', subject: item.subject }],
      })
    }

    if (events.total < 3 && openTasks > 0) {
      suggestions.push({
        id: 'sug_inactive',
        type: 'inactive',
        title: '从 15 分钟冲刺开始',
        reason: '近 7 天学习事件 ' + events.total + ' 个（偏少）：每天先做 1 个 15 分钟冲刺块，启动比完美计划重要。',
        addTasks: [{ label: '冲刺 15 分钟（冲刺页计时块）', subject: null }],
      })
    }

    if (openTasks > 12) {
      suggestions.push({
        id: 'sug_overload',
        type: 'overload',
        title: '计划过载：砍掉一半新任务',
        reason: '未完成计划任务 ' + openTasks + ' 项（超过 12）：建议删/延后一半「新章节」类任务，只保留复习与真题。',
        addTasks: [],
      })
    }

    return {
      ok: true,
      suggestions,
      snapshot: { gatesUnmet: gates.length, dueMistakes: due, openTasks, events7d: events.total, weakPoints: weak.length },
      line: suggestions.length === 0 ? '计划健康，没有需要调整的地方' : '有 ' + suggestions.length + ' 条自适应建议',
    }
  }

  /** 接受 / 忽略一条自适应建议；两种都留痕（计划调整记录 + 学习事件）。 */
  async function applyPlanAdaptive ({ id, accept } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少建议 id')
    const view = await planAdaptive()
    const suggestion = view.suggestions.find(item => item.id === wanted)
    if (!suggestion) throw new StudyError(404, 'no-suggestion', '建议已过期（条件变了）：' + wanted)
    if (accept !== true) {
      const raw = (await readJson(plansFileOf(ctx.profileId), null)) || {}
      const adjustments = [...(Array.isArray(raw.adjustments) ? raw.adjustments : []), {
        at: new Date().toISOString(),
        reason: '忽略自适应建议：' + suggestion.title,
        before: '—',
        after: '—',
        rejected: wanted,
      }]
      await writeJson(plansFileOf(ctx.profileId), { ...raw, tasks: raw.tasks || [], adjustments })
      await logEvent('plan.adaptive.dismiss', { entityType: 'plan-suggestion', entityId: wanted, result: suggestion.title, source: 'plan' })
      return { ok: true, applied: false, line: '已忽略：' + suggestion.title }
    }
    const result = await adjustPlan({ addTasks: suggestion.addTasks, reason: '接受自适应建议：' + suggestion.title })
    await logEvent('plan.adaptive.apply', { entityType: 'plan-suggestion', entityId: wanted, result: suggestion.title, source: 'plan' })
    return { ok: true, applied: true, tasks: result.tasks, line: '已加入计划：' + suggestion.title }
  }

  // ── 单词 ────────────────────────────────────────────────────────────────
  /**
   * 每日词包：按「到期 + 新词」挑一包，存进 settings 里，
   * 这样词表再大，一天也只播这一包（默认 20 个），不会越到后期越听不完。
   */
  async function ensureDailyDeck () {
    const ctx = await ready()
    const today = isoDay(0)
    const settings = await loadSettings()
    const config = wordConfig(settings)
    const rows = await readJsonl(wordsFileOf(ctx.profileId))
    const byId = new Map(rows.map(row => [row.id, row]))

    if (config.deck && config.deck.date === today && Array.isArray(config.deck.ids)) {
      const alive = config.deck.ids.filter(id => byId.has(id))
      if (alive.length > 0) {
        return { ids: alive, config, rows }
      }
    }

    const due = rows.filter(row => typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today)
    const fresh = rows.filter(row => (Number(row.stage) || 0) === 0 && !due.includes(row))
    const picked = [...due, ...fresh].slice(0, config.dailyLimit)
    const ids = picked.map(row => row.id)
    await saveSettings({ ...settings, words: { ...config, deck: { date: today, ids } } })
    return { ids, config, rows }
  }

  async function listWords ({ limit = 500, deck = 'today' } = {}) {
    const ctx = await ready()
    const today = isoDay(0)
    if (deck === 'all') {
      const rows = await listRows(wordsFileOf(ctx.profileId))
      const due = rows.filter(row => typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today).length
      return { ok: true, total: rows.length, due, deckSize: rows.length, dailyLimit: null, rest: 0, items: rows.slice(0, Math.max(1, Math.min(Number(limit) || 500, 2000))) }
    }
    const daily = await ensureDailyDeck()
    const byId = new Map(daily.rows.map(row => [row.id, row]))
    const items = daily.ids.map(id => byId.get(id)).filter(Boolean)
    const due = daily.rows.filter(row => typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today).length
    const modeStats = {}
    for (const mode of WORD_MODES) modeStats[mode] = { right: 0, wrong: 0 }
    for (const row of daily.rows) {
      const byMode = row.stats && row.stats.byMode && typeof row.stats.byMode === 'object' ? row.stats.byMode : {}
      for (const mode of WORD_MODES) {
        const bucket = byMode[mode]
        if (!bucket) continue
        modeStats[mode].right += Number(bucket.right) || 0
        modeStats[mode].wrong += Number(bucket.wrong) || 0
      }
    }
    return {
      ok: true,
      total: daily.rows.length,
      due,
      deckSize: items.length,
      dailyLimit: daily.config.dailyLimit,
      intervalSec: daily.config.intervalSec,
      rest: Math.max(0, daily.rows.length - items.length),
      deckDate: today,
      modeStats,
      items,
    }
  }

  /** 今天的词包听完了？换下一包（同样是当天、按到期优先）。 */
  async function rebuildDeck () {
    const ctx = await ready()
    const today = isoDay(0)
    const settings = await loadSettings()
    const config = wordConfig(settings)
    const rows = await readJsonl(wordsFileOf(ctx.profileId))
    const current = config.deck && config.deck.date === today && Array.isArray(config.deck.ids) ? config.deck.ids : []
    const currentSet = new Set(current)
    const due = rows.filter(row => typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today && !currentSet.has(row.id))
    const fresh = rows.filter(row => (Number(row.stage) || 0) === 0 && !currentSet.has(row.id) && !due.includes(row))
    const picked = [...due, ...fresh].slice(0, config.dailyLimit)
    await saveSettings({ ...settings, words: { ...config, deck: { date: today, ids: picked.map(row => row.id) } } })
    return { ok: true, deckSize: picked.length, ids: picked.map(row => row.id), line: picked.length === 0 ? '今天已经没有到期或新词了' : '换了一组：' + picked.length + ' 个词' }
  }

  /** 今日任务（规则引擎，不调模型）：到期复习、待确认、听写、薄弱知识点、门槛缺口。 */
  async function todayTasks () {
    const ctx = await ready()
    const today = isoDay(0)
    const mistakes = await readJsonl(mistakesFile(ctx.profileId))
    const words = await readJsonl(wordsFileOf(ctx.profileId))
    const assessments = await listRows(assessmentFileOf(ctx.profileId))
    const tasks = []

    const dueMistakes = mistakes.filter(row => row.review && typeof row.review.nextAt === 'string' && row.review.nextAt !== '' && row.review.nextAt <= today)
    if (dueMistakes.length > 0) {
      tasks.push({ id: 'review', kind: 'review', title: '复习到期错题 ' + dueMistakes.length + ' 道', detail: '按知识点过一遍，答完点「复习一轮」', count: dueMistakes.length, tab: 'mistakes' })
    }
    const pending = mistakes.filter(row => row.status === 'pending')
    if (pending.length > 0) {
      tasks.push({ id: 'confirm', kind: 'confirm', title: '确认待入库 ' + pending.length + ' 条', detail: '回显过的题确认后置 done', count: pending.length, tab: 'mistakes' })
    }
    const dueWords = words.filter(row => typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today)
    if (dueWords.length > 0) {
      const config = wordConfig(await loadSettings())
      tasks.push({ id: 'words', kind: 'words', title: '听写 ' + Math.min(dueWords.length, config.dailyLimit) + ' 词', detail: '今日词包，播放时不显示拼写', count: dueWords.length, tab: 'words' })
    }

    const pointStats = new Map()
    for (const assessment of assessments) {
      for (const item of assessment.knowledge ?? []) {
        const key = assessment.subject + '|' + (item.point || '')
        const row = pointStats.get(key) ?? { subject: assessment.subject, point: item.point, score: 0, full: 0 }
        row.score += Number(item.score) || 0
        row.full += Number(item.full) || 0
        pointStats.set(key, row)
      }
    }
    const mastery = await pointMastery()
    const weakestPoint = mastery.weak[0] || null
    const weakest = weakestPoint
      ? { point: weakestPoint.point, rate: weakestPoint.mastery }
      : [...pointStats.values()]
        .filter(row => row.full > 0)
        .map(row => ({ ...row, rate: row.score / row.full }))
        .sort((a, b) => a.rate - b.rate)[0]
    if (weakest && weakest.rate < 0.7) {
      tasks.push({
        id: 'weak', kind: 'weak',
        title: '补强「' + (weakest.point || '薄弱点') + '」',
        detail: '掌握度 ' + Math.round(weakest.rate * 100) + '%（错 ' + (weakestPoint ? weakestPoint.wrong : 0) + ' 道），建议 10 道专项',
        count: null, tab: 'assessments',
      })
    }

    const gates = evaluateGates(ctx.profile, assessments).filter(gate => gate.status !== '通过')
    if (gates.length > 0) {
      const target = gates[0]
      tasks.push({
        id: 'gate', kind: 'gate',
        title: '门槛：' + target.label,
        detail: '当前 ' + target.status + (target.current === null ? '' : '（' + (target.unit === 'rate' ? Math.round(target.current * 100) + '%' : target.current) + '）'),
        count: null, tab: 'assessments',
      })
    }

    return { ok: true, date: today, tasks: tasks.slice(0, 5), line: tasks.length === 0 ? '今天没有硬任务，按计划推进即可' : tasks.length + ' 件事' }
  }

  /** 今天页反馈：稍后 → 追加一条今日计划任务；跳过 → 记原因并当天不再提示。 */
  async function recordTodayFeedback ({ id, mode, reason, subject } = {}) {
    const ctx = await ready()
    const today = isoDay(0)
    const wanted = String(id || '').trim()
    const action = mode === 'skip' ? 'skip' : 'later'
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少任务 id')
    const base = await todayTasks()
    const task = (base.tasks || []).find(item => item.id === wanted)
    if (!task) throw new StudyError(404, 'not-found', '今天的任务里没有：' + wanted)
    const raw = (await readJson(plansFileOf(ctx.profileId), null)) || {}
    const tasks = Array.isArray(raw.tasks) ? raw.tasks.slice() : []
    const adjustments = Array.isArray(raw.adjustments) ? raw.adjustments.slice() : []
    const at = new Date().toISOString()
    const skips = (raw.todaySkips && typeof raw.todaySkips === 'object') ? { ...raw.todaySkips } : {}
    if (action === 'skip') {
      const label = String(reason || '').trim() || '原因未填'
      const list = Array.isArray(skips[today]) ? skips[today].slice() : []
      if (!list.includes(wanted)) list.push(wanted)
      skips[today] = list
      adjustments.push({ at, reason: '今天跳过：' + task.title + '（' + label + '）', before: task.title, after: '今天不再提示', source: 'today' })
    } else {
      const label = '稍后：' + task.title
      tasks.push({ id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label, subject: subject || null, phase: null, date: today, done: false, createdAt: at })
      adjustments.push({ at, reason: '今天稍后：' + task.title, before: task.title, after: label, source: 'today' })
    }
    await writeJson(plansFileOf(ctx.profileId), { ...raw, tasks, adjustments, todaySkips: skips })
    return { ok: true, mode: action, id: wanted, line: action === 'skip' ? '已跳过，今天不再提示' : '已加入今天的计划（稍后做）' }
  }

  /** Phase 4 专注模式：记录一次专注（只写学习事件，不改其它数据）。 */
  async function completeFocus ({ minutes, task } = {}) {
    const ctx = await ready()
    const raw = Number(minutes)
    if (!Number.isFinite(raw) || raw <= 0) throw new StudyError(400, 'bad-minutes', '缺少专注时长（分钟）')
    const value = Math.max(1, Math.min(Math.round(raw), 600))
    const label = String(task || '').trim().slice(0, 60)
    await logEvent('focus.complete', { entityType: 'focus', result: value + ' 分钟' + (label ? ' · ' + label : ''), source: 'focus' })
    return { ok: true, minutes: value, task: label, line: '已记录专注 ' + value + ' 分钟' + (label ? ' · ' + label : '') }
  }

  /** Phase 4 批量操作：错题 / 题库 / 资料的多选删除、标记、导出。 */
  async function batchRecords ({ kind, ids, action, status } = {}) {
    const ctx = await ready()
    const wantedKind = String(kind || '')
    const wantedAction = String(action || '')
    const list = Array.isArray(ids) ? Array.from(new Set(ids.map(id => String(id || '').trim()).filter(Boolean))) : []
    if (!['mistakes', 'questions', 'resources'].includes(wantedKind)) throw new StudyError(400, 'bad-kind', 'kind 只能是 mistakes/questions/resources')
    if (!['delete', 'mark', 'status', 'export'].includes(wantedAction)) throw new StudyError(400, 'bad-action', 'action 只能是 delete/mark/status/export')
    if (list.length === 0) throw new StudyError(400, 'no-ids', '没有选中任何记录')
    if (list.length > 100) throw new StudyError(400, 'too-many', '一次最多 100 条')
    const rows = wantedKind === 'mistakes'
      ? await readJsonl(mistakesFile(ctx.profileId))
      : (wantedKind === 'questions' ? await readJsonl(questionsFileOf(ctx.profileId)) : await listRows(resourcesFileOf(ctx.profileId)))
    const selected = rows.filter(row => row && list.includes(String(row.id)))
    if (selected.length === 0) throw new StudyError(404, 'not-found', '选中的记录都不存在（可能已被删除）')
    if (wantedAction === 'export') {
      return { ok: true, action: 'export', kind: wantedKind, count: selected.length, items: selected, line: '已导出 ' + selected.length + ' 条' }
    }
    if (wantedAction === 'delete') {
      let removed = 0
      const failed = []
      const affected = []
      for (const row of selected) {
        try {
          if (wantedKind === 'questions') await removeQuestion({ id: row.id })
          else await removeRecord({ kind: wantedKind, id: row.id })
          removed += 1
          affected.push(row)
        } catch (error) {
          failed.push({ id: row.id, error: error && error.message ? error.message : String(error) })
        }
      }
      const operationId = await recordOperation({ kind: wantedKind, action: 'delete', ids: affected.map(row => String(row.id)), before: affected, after: { removed, failed } })
      const result = { ok: true, action: 'delete', kind: wantedKind, removed, failed, line: '已删除 ' + removed + ' 条' + (failed.length > 0 ? '，失败 ' + failed.length : '') }
      return operationId ? { ...result, operationId } : result
    }
    if (wantedKind === 'questions') {
      if (!['practice', 'pending', 'disabled'].includes(String(status))) throw new StudyError(400, 'bad-status', '题库批量状态只能是 practice/pending/disabled')
      let changed = 0
      const failed = []
      const affected = []
      for (const row of selected) {
        try { await setQuestionLifecycle({ id: row.id, status }); changed += 1; affected.push(row) } catch (error) { failed.push({ id: row.id, error: error && error.message ? error.message : String(error) }) }
      }
      const operationId = await recordOperation({ kind: wantedKind, action: 'status', status, ids: affected.map(row => String(row.id)), before: affected, after: { changed, failed } })
      const result = { ok: true, action: 'status', kind: wantedKind, status, changed, failed, line: '已更新 ' + changed + ' 条为 ' + status }
      return operationId ? { ...result, operationId } : result
    }
    if (wantedKind === 'mistakes') {
      const file = mistakesFile(ctx.profileId)
      const at = new Date().toISOString()
      const affected = rows.filter(row => row && list.includes(String(row.id)))
      const updated = rows.map(row => (row && list.includes(String(row.id))) ? { ...row, status: 'done', updatedAt: at } : row)
      await writeJsonl(file, updated)
      const operationId = await recordOperation({ kind: wantedKind, action: 'mark', ids: affected.map(row => String(row.id)), before: affected, after: { changed: selected.length, failed: [] } })
      const result = { ok: true, action: 'mark', kind: wantedKind, changed: selected.length, line: '已标记 ' + selected.length + ' 条为已入库' }
      return operationId ? { ...result, operationId } : result
    }
    throw new StudyError(400, 'bad-action', '资料只支持批量删除或导出')
  }

  // ── 操作记录 / 撤销（UX13/UX18）──────────────────────────────────────
  const OPERATION_KIND_TEXT = { mistakes: '错题', questions: '题目', resources: '资料' }
  const OPERATION_ACTION_TEXT = { delete: '删除', mark: '标记已入库', status: '生命周期调整' }
  /** kind → 数据文件（撤销时按这个写回）。 */
  const OPERATION_FILE = { mistakes: mistakesFile, questions: questionsFileOf, resources: resourcesFileOf }
  /** 可撤销的字段：批量标记 / 改状态只动这几列，撤销就按快照复原。 */
  const OPERATION_RESTORE_FIELDS = { status: ['lifecycle', 'status'], mark: ['status', 'updatedAt'] }

  /**
   * 批量操作留痕：一条操作 = operations.jsonl 里一行，含被操作行的完整快照。
   * 返回操作 id；写入失败只告警（不影响主操作），返回 null。
   */
  async function recordOperation ({ kind, action, status, ids, before, after } = {}) {
    const ctx = await ready()
    const file = operationsFileOf(ctx.profileId)
    try {
      const rows = await readJsonl(file)
      const base = 'op_' + Date.now()
      let id = base
      let suffix = 1
      while (rows.some(row => row && row.id === id)) {
        suffix += 1
        id = base + '_' + suffix
      }
      const record = {
        id,
        kind: String(kind || ''),
        action: String(action || ''),
        ids: Array.isArray(ids) ? ids.map(item => String(item)) : [],
        at: new Date().toISOString(),
        before: Array.isArray(before) ? before : [],
        after: after && typeof after === 'object' ? after : {},
      }
      if (status !== undefined && status !== null && String(status) !== '') record.status = String(status)
      rows.push(record)
      await writeJsonl(file, rows)
      return id
    } catch (error) {
      logger.warn?.('[dsh-study] 操作记录写入失败：' + (error && error.message ? error.message : String(error)))
      return null
    }
  }

  /** 操作记录：最近 limit 条（倒序），只出列表需要的字段。 */
  async function listOperations ({ limit = 20 } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(operationsFileOf(ctx.profileId))
    const max = Math.max(1, Math.min(Number(limit) || 20, 200))
    const items = rows.slice().reverse().slice(0, max).map(row => ({
      id: row.id,
      kind: row.kind,
      action: row.action,
      status: row.status || null,
      count: Array.isArray(row.before) ? row.before.length : 0,
      at: row.at || '',
      undone: row.undone === true,
      undoneAt: row.undoneAt || null,
    }))
    return { ok: true, total: rows.length, items }
  }

  /**
   * 撤销一次批量操作：按 before 快照反做（删除的追加回去、改过的字段改回来），
   * 成功后把操作标记 undone / undoneAt。已撤销或不存在都抛 StudyError。
   */
  async function undoOperation ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少操作 id')
    const file = operationsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row && row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', '没有这条操作记录：' + wanted)
    const operation = rows[index]
    if (operation.undone === true) throw new StudyError(400, 'already-undone', '这条操作已经撤销过了：' + wanted)
    const kind = String(operation.kind || '')
    const action = String(operation.action || '')
    const snapshot = Array.isArray(operation.before)
      ? operation.before.filter(row => row && typeof row === 'object' && String(row.id || '') !== '')
      : []
    if (snapshot.length === 0) throw new StudyError(400, 'nothing-to-undo', '这条操作没有可恢复的快照')
    const fileOf = OPERATION_FILE[kind]
    if (!fileOf) throw new StudyError(400, 'bad-kind', '这种记录不支持撤销：' + kind)
    const target = fileOf(ctx.profileId)
    const current = await readJsonl(target)
    let restored = 0
    if (action === 'delete') {
      // 删掉的整行原样追加回去：保留原 id / version，不触发 hash 重算；按 id 去重
      const seen = new Set(current.map(row => String(row && row.id)))
      const append = []
      for (const row of snapshot) {
        const rowId = String(row.id)
        if (seen.has(rowId)) continue
        seen.add(rowId)
        append.push(row)
        restored += 1
      }
      if (append.length > 0) await writeJsonl(target, [...current, ...append])
    } else if (action === 'status' || action === 'mark') {
      // 改过的字段按快照改回来（题库 status 顺带刷新 updatedAt，标记类恢复原 updatedAt）
      const fields = OPERATION_RESTORE_FIELDS[action] || []
      const at = new Date().toISOString()
      const byId = new Map(current.map(row => [String(row && row.id), row]))
      for (const row of snapshot) {
        const currentRow = byId.get(String(row.id))
        if (!currentRow) continue
        const next = { ...currentRow }
        for (const field of fields) {
          if (Object.prototype.hasOwnProperty.call(row, field)) next[field] = row[field]
          else if (operation.status !== undefined && next[field] === operation.status) delete next[field]
        }
        if (action === 'status') next.updatedAt = at
        byId.set(String(row.id), next)
        restored += 1
      }
      if (restored > 0) await writeJsonl(target, current.map(row => byId.get(String(row && row.id)) || row))
    } else {
      throw new StudyError(400, 'not-undoable', '这种操作不支持撤销：' + kind + '/' + action)
    }
    const undoneAt = new Date().toISOString()
    rows[index] = { ...operation, undone: true, undoneAt }
    await writeJsonl(file, rows)
    return {
      ok: true,
      id: wanted,
      kind,
      action,
      restored,
      line: '已撤销批量' + (OPERATION_KIND_TEXT[kind] || kind) + (OPERATION_ACTION_TEXT[action] || action) + '，恢复 ' + restored + ' 条',
    }
  }

  /** Phase 3 闭环：错题复测抽题（优先到期 / 多次遗忘）。 */
  async function startRetest ({ subject, point, count = 5 } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const today = isoDay(0)
    const wantedCount = Math.max(1, Math.min(Number(count) || 5, 20))
    const scoped = rows.filter(row => row && typeof row.stem === 'string' && row.stem.trim() !== ''
      && row.status !== 'pending'
      && (!subject || row.subject === subject)
      && (!point || row.point === point))
    const rank = (row) => {
      const review = row.review && typeof row.review === 'object' ? row.review : {}
      const due = typeof review.nextAt === 'string' && review.nextAt !== '' && review.nextAt <= today ? 100 : 0
      const lapses = Number(review.lapses) || 0
      const stability = Number(review.stability) || 1
      return due + lapses * 10 + Math.max(0, 30 - stability)
    }
    const items = scoped.slice().sort((left, right) => rank(right) - rank(left)).slice(0, wantedCount).map(row => ({
      id: row.id,
      subject: row.subject || '',
      point: row.point || '',
      stem: row.stem,
      answer: row.answer || row.rightAnswer || '',
      analysis: row.analysis || '',
      crop: row.crop || null,
      file: row.file || null,
    }))
    if (items.length === 0) throw new StudyError(404, 'no-items', '没有可复测的错题（先确认入库，或换科目/知识点）')
    return { ok: true, total: scoped.length, count: items.length, items, line: '抽到 ' + items.length + ' 道' }
  }

  /** 复测判定：答对 good（推进），答错 again（更早复习）。 */
  async function gradeRetest ({ id, correct } = {}) {
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const result = await reviewMistake({ id: wanted, grade: correct === true ? 'good' : 'again', note: '错题复测' })
    return {
      ok: true, id: wanted, correct: correct === true, stage: result.stage, nextAt: result.nextAt,
      line: correct === true ? '答对，已推进到第 ' + result.stage + ' 轮（下次 ' + result.nextAt + '）' : '记为不熟，下次更早复习（' + result.nextAt + '）',
    }
  }

  /** Phase 3 闭环：测评补救——把最薄弱点变成两条今日计划任务。 */
  async function remediateAssessment ({ subject, point } = {}) {
    const ctx = await ready()
    const mastery = await pointMastery()
    const weak = (mastery.weak || []).filter(item => !subject || item.subject === subject)
    const target = point
      ? { subject: subject || (weak[0] && weak[0].subject) || null, point: String(point), wrong: 0, mastery: null }
      : (weak[0] || null)
    if (!target || !target.point) throw new StudyError(404, 'no-weak-point', '还没有可补救的薄弱点（先录一次测评，或指定知识点）')
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const mistakeCount = rows.filter(row => row.point === target.point).length
    const questions = await readJsonl(questionsFileOf(ctx.profileId))
    const questionCount = questions.filter(row => row.point === target.point).length
    const planFile = plansFileOf(ctx.profileId)
    const raw = (await readJson(planFile, null)) || {}
    const tasks = Array.isArray(raw.tasks) ? raw.tasks.slice() : []
    const adjustments = Array.isArray(raw.adjustments) ? raw.adjustments.slice() : []
    const at = new Date().toISOString()
    const today = isoDay(0)
    const created = []
    const push = (label) => {
      const task = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label, subject: target.subject || null, phase: null, date: today, done: false, createdAt: at }
      tasks.push(task)
      created.push(task)
    }
    push('补救：复习「' + target.point + '」相关错题 ' + Math.max(1, mistakeCount) + ' 道')
    push('补救：「' + target.point + '」专项练习 ' + (questionCount > 0 ? Math.min(10, Math.max(5, questionCount)) : 10) + ' 题')
    adjustments.push({ at, reason: '测评补救：' + target.point, before: '—', after: created.length + ' 项任务', source: 'remediate' })
    await writeJson(planFile, { ...raw, tasks, adjustments })
    return {
      ok: true,
      point: target.point,
      subject: target.subject || null,
      mistakeCount,
      questionCount,
      tasks: created,
      line: '已为「' + target.point + '」生成 ' + created.length + ' 条今日补救任务（错题 ' + mistakeCount + ' 道 · 题库 ' + questionCount + ' 题）',
    }
  }

  /**
   * Phase 2「今天」聚合：一次返回日期/D-N/任务/到期/计划/最近/建议/快捷动作。
   * 只读，复用 overview/todayTasks/loadPlan/listEvents，不改现有接口。
   */
  async function todaySnapshot () {
    const ctx = await ready()
    const today = isoDay(0)
    const view = await overview()
    const base = await todayTasks()
    const plan = await loadPlan()
    const events = await listEvents({ limit: 60 })
    const todaysEvents = events.items.filter(row => String(row.occurredAt || '').startsWith(today))
    const planTasks = (plan.tasks || [])
      .filter(task => task.done !== true && (!task.date || task.date <= today))
      .slice(0, 3)
      .map(task => ({ id: task.id, label: task.label, subject: task.subject, date: task.date, overdue: Boolean(task.date && task.date < today) }))
    const estimateOf = (task) => {
      if (task.kind === 'review') return Math.min(30, Math.max(5, 2 * (task.count || 1)))
      if (task.kind === 'confirm') return Math.min(10, Math.max(2, task.count || 1))
      if (task.kind === 'words') return Math.min(20, Math.max(5, Math.ceil((task.count || 1) / 2)))
      return 12
    }
    const reasonOf = (task) => ({
      review: '按 1/3/7/15 天间隔到期',
      confirm: '回显过但还没确认入库',
      words: '今天到期，按每日上限出词',
      weak: '掌握度低于 70%',
      gate: '阶段门槛未通过',
    })[task.kind] || '今日待办'
    const finishOf = (task) => ({
      review: '把到期的题各过一遍，答对后点「复习一轮」',
      confirm: '逐条确认或改判，确认后置为已入库',
      words: '听完或拼写今日词包',
      weak: '做 10 道同知识点题，并在错题本复盘',
      gate: '按门槛缺口补一次测评或专项',
    })[task.kind] || '完成后在对应页留记录'
    const rawPlan = await readJson(plansFileOf(ctx.profileId), null)
    const skipsToday = (rawPlan && rawPlan.todaySkips && Array.isArray(rawPlan.todaySkips[today])) ? rawPlan.todaySkips[today] : []
    const tasks = (base.tasks || []).filter(task => !skipsToday.includes(task.id)).map(task => ({
      ...task,
      estMin: estimateOf(task),
      reason: reasonOf(task),
      finish: finishOf(task),
    }))
    // T20：按考试临近程度与任务类型做自适应排序（不是固定顺序）
    const urgency = view.daysLeft === null ? 1 : (view.daysLeft <= 30 ? 3 : (view.daysLeft <= 90 ? 2 : 1))
    const scoreOf = (task) => {
      const base = { review: 100, confirm: 85, weak: 60 + urgency * 5, gate: 55 + urgency * 10, words: 50 }[task.kind] || 40
      return base + Math.min(10, Number(task.count) || 0)
    }
    tasks.sort((left, right) => scoreOf(right) - scoreOf(left))
    const adaptive = {
      daysLeft: view.daysLeft,
      urgency,
      strategy: urgency >= 3 ? '考试临近：先复习到期/薄弱，再单词' : (urgency === 2 ? '中程：复习与补强交替' : '长程：保持节奏，先清到期'),
    }
    const suggestion = tasks.length > 0
      ? { text: '先做：' + tasks[0].title, tab: tasks[0].tab || 'mistakes', reason: tasks[0].reason }
      : (planTasks.length > 0
        ? { text: '按计划推进：' + planTasks[0].label, tab: 'plan', reason: planTasks[0].overdue ? '这条计划已过期' : '今日计划任务' }
        : { text: '今天没有硬任务，做 10 道错题复习保持手感', tab: 'mistakes', reason: '没有到期任务时保持最小节奏' })
    const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date().getDay()] || ''
    return {
      ok: true,
      date: today,
      weekday,
      daysLeft: view.daysLeft,
      examDate: view.examDate || null,
      phase: view.phase || null,
      profile: { id: ctx.profileId, name: (ctx.profile && ctx.profile.name) || '' },
      tasks,
      planTasks,
      due: view.dueToday || { mistakes: 0, words: 0 },
      recent: (view.recent || []).slice(0, 3),
      adaptive,
      progress: { todayActions: todaysEvents.length, totalTasks: tasks.length, skippedToday: skipsToday.length },
      suggestion,
      quickActions: [
        { id: 'mistakes', label: '加错题', tab: 'mistakes' },
        { id: 'resources', label: '导资料', tab: 'resources' },
        { id: 'practice', label: '开始练习', tab: 'practice' },
        { id: 'assessments', label: '记录测评', tab: 'assessments' },
      ],
      line: tasks.length === 0 ? '今天没有硬任务' : tasks.length + ' 件事等你开始',
    }
  }

  /** T14/T15：学习驾驶舱聚合（真实数据；没有样本时明确“尚未评估”，不编造等级）。 */
  async function dashboard () {
    const ctx = await ready()
    const view = await overview()
    const snap = await todaySnapshot()
    const mastery = await pointMastery()
    const state = await loadState()
    const events = await listEvents({ limit: 300 })
    const items = Array.isArray(events.items) ? events.items : []
    const dayOf = (value) => {
      const text = String(value || '')
      if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
      const date = new Date(text)
      return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
    }
    const countsByDay = new Map()
    for (const item of items) {
      const day = dayOf(item.occurredAt || item.at)
      if (day) countsByDay.set(day, (countsByDay.get(day) || 0) + 1)
    }
    const today = isoDay(0)
    const yesterday = new Date(Date.now() - 86400000)
    const pad = n => String(n).padStart(2, '0')
    const dayKey = date => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    const yesterdayKey = dayKey(yesterday)
    let streak = 0
    let cursor = new Date()
    for (let i = 0; i < 400; i += 1) {
      const key = dayKey(cursor)
      if (countsByDay.get(key)) streak += 1
      else if (!(i === 0 && key === today && countsByDay.get(yesterdayKey))) break
      cursor = new Date(cursor.getTime() - 86400000)
    }
    const activity = []
    for (let i = 13; i >= 0; i -= 1) {
      const date = new Date(Date.now() - i * 86400000)
      const key = dayKey(date)
      activity.push({ date: key, count: countsByDay.get(key) || 0 })
    }
    const pointsBySubject = new Map()
    for (const point of (mastery.points || [])) {
      if (!pointsBySubject.has(point.subject)) pointsBySubject.set(point.subject, [])
      pointsBySubject.get(point.subject).push(point)
    }
    const levelOf = (avg, measured) => {
      if (!measured || avg === null) return { key: 'unassessed', label: '尚未评估', hint: '样本不足，先做一次测评或复习' }
      if (avg >= 0.8) return { key: 'advanced', label: '熟练', hint: '掌握度 ' + Math.round(avg * 100) + '%' }
      if (avg >= 0.65) return { key: 'progressing', label: '进阶', hint: '掌握度 ' + Math.round(avg * 100) + '%' }
      if (avg >= 0.5) return { key: 'basic', label: '基础', hint: '掌握度 ' + Math.round(avg * 100) + '%' }
      return { key: 'weak', label: '待加强', hint: '掌握度 ' + Math.round(avg * 100) + '%' }
    }
    const subjects = (view.subjects || []).map(subject => {
      const points = pointsBySubject.get(subject.key) || []
      const measured = points.filter(point => point.mastery !== null)
      const avg = measured.length > 0 ? measured.reduce((sum, point) => sum + point.mastery, 0) / measured.length : null
      return {
        key: subject.key,
        name: subject.name,
        full: subject.full,
        target: subject.target,
        chapter: subject.chapter || null,
        status: subject.status || 'not-started',
        selfRating: subject.selfRating || null,
        wrong: subject.wrong || 0,
        attainment: subject.attainment,
        measuredPoints: measured.length,
        totalPoints: points.length,
        masteryAverage: avg === null ? null : Number(avg.toFixed(3)),
        ability: levelOf(avg, measured.length),
      }
    })
    const measuredSubjects = subjects.filter(subject => subject.masteryAverage !== null)
    const overallAverage = measuredSubjects.length > 0 ? measuredSubjects.reduce((sum, subject) => sum + subject.masteryAverage, 0) / measuredSubjects.length : null
    const overallAbility = levelOf(overallAverage, measuredSubjects.length)
    const weakRoutes = (mastery.points || []).filter(point => point.mastery !== null).sort((a, b) => a.mastery - b.mastery).slice(0, 3).map(point => ({
      subject: point.subject,
      point: point.point,
      mastery: point.mastery,
      level: point.level,
      action: 'practice',
      label: '薄弱点专项：' + (point.point || '未标注'),
    }))
    const tasks = snap.tasks || []
    const priorityId = snap.suggestion && tasks.length > 0 ? tasks[0].id : null
    const hour = new Date().getHours()
    const greeting = hour < 6 ? '夜深了' : (hour < 12 ? '早上好' : (hour < 18 ? '下午好' : '晚上好'))
    return {
      ok: true,
      date: today,
      greeting,
      profile: snap.profile || { name: '' },
      examDate: view.examDate || null,
      daysLeft: view.daysLeft,
      phase: view.phase || null,
      streak,
      activity,
      todayActions: countsByDay.get(today) || 0,
      overallAbility,
      subjects,
      weakRoutes,
      tasks,
      priorityId,
      suggestion: snap.suggestion || null,
      due: snap.due || null,
      planTasks: snap.planTasks || [],
      mastery: { measured: mastery.measured, total: mastery.total, average: mastery.average },
      line: '驾驶舱：' + subjects.length + ' 科 · 连续 ' + streak + ' 天 · 今日动作 ' + (countsByDay.get(today) || 0),
    }
  }

  /**
   * ROI 4（P1 轻量版）：统一收件箱 —— 待确认/到期/计划逾期/新资料/门槛 聚合。
   * 只读：复用今天/计划/资料/测评的现有读法，不写任何文件；0 计数的类别不返回。
   */
  async function inbox () {
    const ctx = await ready()
    const today = isoDay(0)
    const mistakes = await readJsonl(mistakesFile(ctx.profileId))
    const pending = mistakes.filter(row => row.status === 'pending')
    const dueMistakes = mistakes.filter(row => row.review && typeof row.review.nextAt === 'string' && row.review.nextAt !== '' && row.review.nextAt <= today)

    // 今日词包口径与 ensureDailyDeck 一致：到期优先 + 新词（stage 0），按每日上限封顶；
    // 收件箱是只读聚合，这里不落 settings.deck。
    const wordRows = await readJsonl(wordsFileOf(ctx.profileId))
    const wordLimit = wordConfig(await loadSettings()).dailyLimit
    const dueWords = wordRows.filter(row => typeof row.nextAt === 'string' && row.nextAt !== '' && row.nextAt <= today)
    const freshWords = wordRows.filter(row => (Number(row.stage) || 0) === 0 && !dueWords.includes(row))
    const deckSize = Math.min(dueWords.length + freshWords.length, wordLimit)

    const plan = await loadPlan()
    const planOverdue = (plan.tasks || []).filter(task => task.done !== true && typeof task.date === 'string' && task.date !== '' && task.date < today)

    // 近 7 天登记的资料（addResource 写 addedAt；老数据兼容 createdAt）
    const resourceView = await listResources({})
    const cutoff = Date.now() - 7 * 86400000
    const newResources = (resourceView.items || []).filter(row => {
      const at = typeof row.addedAt === 'string' && row.addedAt !== '' ? row.addedAt : row.createdAt
      if (typeof at !== 'string' || at === '') return false
      const time = new Date(at).getTime()
      return Number.isFinite(time) && time >= cutoff
    })

    const assessments = await listRows(assessmentFileOf(ctx.profileId))
    const unmetGates = evaluateGates(ctx.profile, assessments).filter(gate => gate.status === '未达')

    const items = [
      {
        id: 'mistakes-pending', type: 'mistakes', title: '待确认错题',
        detail: '回显卡过但还没确认入库', count: pending.length, tab: 'mistakes', action: '去错题本确认',
        samples: pending.slice(-3).reverse().map(row => ({ id: row.id, stem: String(row.stem || row.point || '（题图）').slice(0, 40) })),
      },
      {
        id: 'mistakes-review', type: 'review', title: '到期错题',
        detail: '按 1/3/7/15 天间隔今天到期', count: dueMistakes.length, tab: 'mistakes', action: '开始复习',
      },
      {
        id: 'words-due', type: 'words', title: '今日词包',
        detail: '到期或新词，按每日上限', count: deckSize, tab: 'words', action: '去听写',
      },
      {
        id: 'plan-overdue', type: 'plan', title: '逾期计划任务',
        detail: '计划里已过期未勾选', count: planOverdue.length, tab: 'plan', action: '去计划页',
        samples: planOverdue.slice(0, 3).map(task => ({ id: task.id, label: task.label })),
      },
      {
        id: 'resources-new', type: 'resources', title: '最近新增资料',
        detail: '近 7 天登记的资料，可安排阅读', count: newResources.length, tab: 'resources', action: '去资料库',
        samples: newResources.slice(0, 3).map(row => ({ id: row.id, title: row.title })),
      },
      {
        id: 'gate-unmet', type: 'assessments', title: '未通过门槛',
        detail: '阶段门槛未达标，建议补测评', count: unmetGates.length, tab: 'assessments', action: '去测评',
      },
    ].filter(item => item.count > 0)

    const total = items.reduce((sum, item) => sum + item.count, 0)
    return {
      ok: true,
      date: today,
      items,
      total,
      empty: items.length === 0,
      line: items.length === 0 ? '收件箱清空，按计划推进即可' : items.length + ' 类待处理，共 ' + total + ' 项',
    }
  }

  async function addWords (input = {}) {
    const ctx = await ready()
    const list = Array.isArray(input.words) ? input.words : []
    const rows = await listRows(wordsFileOf(ctx.profileId))
    const created = []
    for (const word of list) {
      const text = String(word.word || '').trim()
      if (text === '') continue
      const lower = text.toLowerCase()
      // 既要和已有词表比，也要和本批次已收的词比，否则同一批里的重复会被一起收进去
      if (rows.some(row => String(row.word).toLowerCase() === lower)) continue
      if (created.some(row => String(row.word).toLowerCase() === lower)) continue
      const record = {
        id: makeId('w', [...rows, ...created]),
        word: text,
        phonetic: typeof word.phonetic === 'string' ? word.phonetic : '',
        pos: typeof word.pos === 'string' ? word.pos : '',
        meaning: typeof word.meaning === 'string' ? word.meaning : '',
        example: typeof word.example === 'string' ? word.example : '',
        source: typeof input.source === 'string' ? input.source : '',
        group: mmddOf(new Date()),
        groupDate: isoDay(0),
        stage: 0,
        nextAt: isoDay(1),
        stats: { right: 0, wrong: 0, lastAt: null },
        createdAt: new Date().toISOString(),
      }
      created.push(record)
    }
    if (created.length > 0) await writeJsonl(wordsFileOf(ctx.profileId), [...rows, ...created])
    return { ok: true, added: created.length, skipped: list.length - created.length, items: created, line: '新增 ' + created.length + ' 个单词' }
  }

  /** 解析词表文本：支持每行 word | 释义、word,释义、纯单词，或 JSON 数组。 */
  function parseBankText (text) {
    const trimmed = String(text || '').trim()
    if (trimmed === '') return []
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed)
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.words) ? parsed.words : [])
      return list.map(item => (typeof item === 'string'
        ? { word: item, meaning: '' }
        : { word: String(item.word || item.name || ''), meaning: String(item.meaning || item.translation || item.cn || '') }))
    }
    return trimmed.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split(/\s*[|\t]\s*|\s*,\s*|\s{2,}/)
      return { word: parts[0] || '', meaning: parts.slice(1).join(' ') }
    })
  }

  async function readBankSource (input) {
    const url = String(input.url || '').trim()
    if (url !== '') {
      await assertNetwork('词表链接下载')
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20000)
      const response = await fetch(url, { signal: controller.signal })
      clearTimeout(timer)
      if (!response.ok) throw new StudyError(502, 'fetch-failed', '下载词表失败：HTTP ' + response.status)
      return { text: await response.text(), name: url.split('/').pop() || url }
    }
    let target = String(input.path || '').trim()
    if (target === '') {
      const settings = await loadSettings()
      const dir = String(settings.studyFolder || '')
      if (dir === '') throw new StudyError(400, 'missing-source', '给一个词表文件路径或下载链接')
      for (const name of ['words.txt', '词表.txt', 'words.json', '3500.txt']) {
        const probe = path.join(dir, name)
        const info = await fs.stat(probe).catch(() => null)
        if (info && info.isFile()) { target = probe; break }
      }
      if (target === '') throw new StudyError(404, 'no-words-file', '学习文件夹里没找到词表（words.txt / 词表.txt / words.json）')
    }
    const absolute = path.resolve(target)
    const text = await fs.readFile(absolute, 'utf8').catch(() => null)
    if (text === null) throw new StudyError(404, 'no-file', '读不到这个文件：' + absolute)
    return { text, name: path.basename(absolute) }
  }

  /** 读「百词斩 ZPAK0300」词卡：头部之后是两段明文 JSON（词条 + 详细释义），后面才是图片/音频。 */
  function parseZpakCard (buffer) {
    const text = buffer.toString('utf8')
    const values = []
    let pos = text.indexOf('{')
    for (let n = 0; n < 2 && pos >= 0; n += 1) {
      let depth = 0
      let inStr = false
      let esc = false
      let end = -1
      for (let i = pos; i < text.length; i += 1) {
        const ch = text[i]
        if (inStr) {
          if (esc) esc = false
          else if (ch === '\\') esc = true
          else if (ch === '"') inStr = false
          continue
        }
        if (ch === '"') { inStr = true; continue }
        if (ch === '{') depth += 1
        else if (ch === '}') { depth -= 1; if (depth === 0) { end = i; break } }
      }
      if (end < 0) break
      try { values.push(JSON.parse(text.slice(pos, end + 1))) } catch { break }
      pos = text.indexOf('{', end + 1)
    }
    const card = values.find(item => item && typeof item.word === 'string' && item.word) || null
    const detail = values.find(item => item && item.word && typeof item.word === 'object') || null
    if (!card && !detail) return null
    const word = String(card ? card.word : detail.word.word).trim()
    if (word === '') return null
    const meanings = []
    if (card && card.mean_cn) meanings.push(String(card.mean_cn))
    if (detail && Array.isArray(detail.cnMean)) {
      for (const item of detail.cnMean) if (item && item.mean) meanings.push(String(item.mean))
    }
    const meaning = [...new Set(meanings.map(item => item.replace(/\s+/g, ' ').trim()).filter(Boolean))].join('；').slice(0, 120)
    const phonetic = card && card.accent ? String(card.accent).replace(/\s+/g, ' ').trim().slice(0, 60) : ''
    const firstSentence = card && card.sentence
      ? { en: String(card.sentence), cn: String(card.sentence_trans || '') }
      : (detail && Array.isArray(detail.sentences) && detail.sentences[0]
        ? { en: String(detail.sentences[0].sentenceEn || ''), cn: String(detail.sentences[0].translate || '') }
        : { en: '', cn: '' })
    return {
      word,
      meaning,
      phonetic,
      example: firstSentence.en.slice(0, 200),
      exampleCn: firstSentence.cn.slice(0, 100),
    }
  }

  /** 只解压 zip 条目开头一段（zpk 的 JSON 在文件开头，不必要整包 900MB 全解）。 */
  function inflatePrefix (buffer, maxBytes) {
    return new Promise((resolve, reject) => {
      const inflate = zlib.createInflateRaw()
      const chunks = []
      let total = 0
      let done = false
      const finish = () => {
        if (done) return
        done = true
        try { inflate.destroy() } catch { /* 忽略 */ }
        resolve(Buffer.concat(chunks).slice(0, maxBytes))
      }
      inflate.on('data', chunk => {
        chunks.push(chunk)
        total += chunk.length
        if (total >= maxBytes) finish()
      })
      inflate.on('end', finish)
      inflate.on('error', reject)
      inflate.end(buffer)
    })
  }

  /** 词表包：支持 .zip（内含 .zpk 词卡或 txt/csv/json）与单个 .zpk。 */
  async function readWordPack (absolute) {
    if (/\.zpk$/i.test(absolute)) {
      const buffer = await fs.readFile(absolute)
      const word = parseZpakCard(buffer)
      if (!word) throw new StudyError(400, 'empty-pack', '这个 .zpk 里没解析出单词')
      return { entries: [word], name: path.basename(absolute) }
    }
    const handle = await fs.open(absolute, 'r')
    const size = (await handle.stat()).size
    if (size < 22) { await handle.close(); throw new StudyError(400, 'bad-pack', '文件太小，不是有效词表包') }
    const tailLen = Math.min(size, 22 + 65535)
    const tail = Buffer.alloc(tailLen)
    await handle.read(tail, 0, tailLen, size - tailLen)
    let eocd = -1
    for (let i = tail.length - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
    }
    if (eocd < 0) { await handle.close(); throw new StudyError(400, 'bad-pack', '不是有效 zip：找不到结束标记') }
    const count = tail.readUInt16LE(eocd + 10)
    const centralStart = tail.readUInt32LE(eocd + 16)
    const eocdAbs = size - tailLen + eocd
    const cdLen = Math.max(0, eocdAbs - centralStart)
    const cd = Buffer.alloc(cdLen)
    if (cdLen > 0) await handle.read(cd, 0, cdLen, centralStart)
    const entries = []
    let cursor = 0
    for (let index = 0; index < count && cursor + 46 <= cd.length; index += 1) {
      if (cd.readUInt32LE(cursor) !== 0x02014b50) break
      const method = cd.readUInt16LE(cursor + 10)
      const comp = cd.readUInt32LE(cursor + 20)
      const nameLen = cd.readUInt16LE(cursor + 28)
      const extraLen = cd.readUInt16LE(cursor + 30)
      const commentLen = cd.readUInt16LE(cursor + 32)
      const offset = cd.readUInt32LE(cursor + 42)
      const name = cd.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8')
      cursor += 46 + nameLen + extraLen + commentLen
      entries.push({ name, method, comp, offset })
    }

    const parseEntries = []
    let scanned = 0
    for (const entry of entries) {
      const lower = entry.name.toLowerCase()
      const isZpak = lower.endsWith('.zpk')
      const isText = /\.(txt|csv|json|tsv)$/.test(lower)
      if (!isZpak && !isText) continue
      scanned += 1
      if (scanned > 20000) break
      const header = Buffer.alloc(30)
      await handle.read(header, 0, 30, entry.offset)
      if (header.readUInt32LE(0) !== 0x04034b50) continue
      const nameLen = header.readUInt16LE(26)
      const extraLen = header.readUInt16LE(28)
      const dataStart = entry.offset + 30 + nameLen + extraLen
      const raw = Buffer.alloc(entry.comp)
      await handle.read(raw, 0, entry.comp, dataStart)
      let data = null
      try {
        data = entry.method === 8 ? await inflatePrefix(raw, 4 * 1024 * 1024) : raw
      } catch { continue }
      if (isZpak) {
        const word = parseZpakCard(data)
        if (word) parseEntries.push(word)
      } else {
        const text = data.toString('utf8')
        for (const item of parseBankText(text)) parseEntries.push({ word: item.word, meaning: item.meaning || '' })
      }
    }
    const name = path.basename(absolute)
    await handle.close().catch(() => {})
    if (parseEntries.length === 0) throw new StudyError(400, 'empty-pack', '词表包里没解析出单词（支持 .zpk 词卡或 txt/csv/json 词表）')
    return { entries: parseEntries, name }
  }

  /** 词库导入：只进「词库」，不进今日词本（今日词本靠 pickFromBank 抽取）。 */
  async function importWordBank (input = {}) {
    const ctx = await ready()
    const source = String(input.source || '词库').trim() || '词库'
    const packPath = (() => {
      if (typeof input.url === 'string' && input.url.trim() !== '') return ''
      const raw = String(input.path || '').trim()
      return /\.(zip|zpk)$/i.test(raw) ? path.resolve(raw) : ''
    })()
    let parsed = []
    let name = ''
    if (packPath !== '') {
      const pack = await readWordPack(packPath)
      parsed = pack.entries
      name = pack.name
    } else {
      const sourceText = await readBankSource(input)
      parsed = parseBankText(sourceText.text)
      name = sourceText.name
    }
    const bank = await listRows(wordbankFileOf(ctx.profileId))
    const known = new Set(bank.map(row => String(row.word).toLowerCase()))
    const created = []
    for (const item of parsed) {
      const word = String(item.word || '').trim().replace(/^\d+[.、)]\s*/, '')
      if (!/^[A-Za-z][A-Za-z0-9' .-]{0,60}$/.test(word)) continue
      const lower = word.toLowerCase()
      if (known.has(lower)) continue
      known.add(lower)
      const row = {
        id: 'b_' + (bank.length + created.length + 1).toString().padStart(6, '0'),
        word,
        meaning: String(item.meaning || '').slice(0, 120),
        source,
        list: name,
        pickedAt: null,
        addedAt: new Date().toISOString(),
      }
      if (item.phonetic) row.phonetic = String(item.phonetic).slice(0, 60)
      if (item.example) row.example = String(item.example).slice(0, 200)
      if (item.exampleCn) row.exampleCn = String(item.exampleCn).slice(0, 100)
      created.push(row)
    }
    if (created.length > 0) await writeJsonl(wordbankFileOf(ctx.profileId), [...bank, ...created])
    const total = bank.length + created.length
    return { ok: true, file: name, parsed: parsed.length, added: created.length, skipped: parsed.length - created.length, total, line: '词库新增 ' + created.length + ' 词（跳过 ' + (parsed.length - created.length) + '），词库共 ' + total + ' 词' }
  }

  async function listWordBank ({ limit = 500 } = {}) {
    const ctx = await ready()
    const rows = await listRows(wordbankFileOf(ctx.profileId))
    const bySource = new Map()
    for (const row of rows) bySource.set(row.source || '词库', (bySource.get(row.source || '词库') || 0) + 1)
    const unpicked = rows.filter(row => !row.pickedAt).length
    const max = Math.max(1, Math.min(Number(limit) || 500, 5000))
    return {
      ok: true,
      total: rows.length,
      unpicked,
      picked: rows.length - unpicked,
      sources: [...bySource.entries()].map(([source, count]) => ({ source, count })),
      items: rows.slice(-max).reverse(),
      line: '词库 ' + rows.length + ' 词（未取 ' + unpicked + '）',
    }
  }

  /** 从词库抽 N 个词进「今日词本」（会带当天分组），抽走的打上 pickedAt。 */
  async function pickFromBank (input = {}) {
    const ctx = await ready()
    const count = Math.max(1, Math.min(Number(input.count) || 20, 200))
    const source = typeof input.source === 'string' && input.source !== '' ? input.source : ''
    const rows = await listRows(wordbankFileOf(ctx.profileId))
    const pending = rows.filter(row => !row.pickedAt && (source === '' || row.source === source))
    if (pending.length === 0) throw new StudyError(400, 'bank-empty', '词库里没有可抽的词了，先导入词表')
    const take = pending.slice(0, count)
    const added = await addWords({ words: take.map(row => ({ word: row.word, meaning: row.meaning, phonetic: row.phonetic || '' })), source: source || take[0].source || '词库' })
    const takenIds = new Set(take.map(row => row.id))
    const now = new Date().toISOString()
    const next = rows.map(row => (takenIds.has(row.id) ? { ...row, pickedAt: now } : row))
    await writeJsonl(wordbankFileOf(ctx.profileId), next)
    return {
      ok: true,
      picked: added.added,
      skipped: added.skipped,
      left: next.filter(row => !row.pickedAt).length,
      group: mmddOf(new Date()),
      line: '从词库取 ' + added.added + ' 词进今日词本（分组 ' + mmddOf(new Date()) + '），词库还剩 ' + next.filter(row => !row.pickedAt).length + ' 词',
    }
  }

  /** 单词分组概览：按日期（如 11.30）统计每组多少个词。 */
  async function wordGroups () {
    const ctx = await ready()
    const rows = await listRows(wordsFileOf(ctx.profileId))
    const map = new Map()
    for (const row of rows) {
      const label = String(row.group || mmddOf(row.createdAt) || '未分组')
      map.set(label, (map.get(label) || 0) + 1)
    }
    const groups = [...map.entries()].map(([label, count]) => ({ label, count })).sort((left, right) => (left.label < right.label ? 1 : -1))
    return { ok: true, total: rows.length, groups, line: '共 ' + groups.length + ' 组 / ' + rows.length + ' 词' }
  }

  /** 给还没有分组的旧词补上分组：按 createdAt 归到当天，组名 11.30。 */
  async function groupWords () {
    const ctx = await ready()
    const rows = await listRows(wordsFileOf(ctx.profileId))
    let changed = 0
    const next = rows.map(row => {
      if (row.group) return row
      const created = row.createdAt ? new Date(row.createdAt) : new Date()
      const label = mmddOf(created) || mmddOf(new Date())
      changed += 1
      return { ...row, group: label, groupDate: label.replace('.', '-') }
    })
    if (changed > 0) await writeJsonl(wordsFileOf(ctx.profileId), next)
    const groups = new Map()
    for (const row of next) groups.set(row.group, (groups.get(row.group) || 0) + 1)
    return { ok: true, changed, groups: [...groups.entries()].map(([label, count]) => ({ label, count })), line: '已生成分组：新归组 ' + changed + ' 词，共 ' + groups.size + ' 组' }
  }

  async function markWord (input = {}) {
    const ctx = await ready()
    const id = String(input.id ?? '').trim()
    const rows = await listRows(wordsFileOf(ctx.profileId))
    const row = rows.find(item => item.id === id)
    if (!row) throw new StudyError(404, 'not-found', '没有这个单词：' + id)
    const known = input.known === true
    const stage = known ? Math.min((Number(row.stage) || 0) + 1, WORD_STAGES.length - 1) : 0
    const nextAt = isoDay(known ? WORD_STAGES[stage] : 1)
    const stats = {
      right: (row.stats?.right ?? 0) + (known ? 1 : 0),
      wrong: (row.stats?.wrong ?? 0) + (known ? 0 : 1),
      lastAt: new Date().toISOString(),
    }
    const next = { ...row, stage, nextAt, stats }
    await writeJsonl(wordsFileOf(ctx.profileId), rows.map(item => (item.id === id ? next : item)))
    await logEvent('word.review', {
      entityType: 'word', entityId: id, result: known ? 'known' : 'unknown', source: 'words',
    })
    return { ok: true, item: next, line: next.word + (known ? ' 已掌握，' : ' 记错，') + '下次 ' + nextAt }
  }

  /** P1：单词多模式判分（拼写 / 听写 / 例句 / 选择），成绩写入 stats.byMode 并推进 SRS。 */
  async function checkWord ({ id, mode, answer, correct } = {}) {
    const ctx = await ready()
    const wanted = String(id ?? '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少单词 id')
    const wordMode = WORD_MODES.includes(mode) ? mode : null
    if (!wordMode) throw new StudyError(400, 'bad-mode', 'mode 只能是 spell / dictation / example / choice')
    const rows = await listRows(wordsFileOf(ctx.profileId))
    let row = rows.find(item => item.id === wanted) || null
    let storeRows = rows
    let storeFile = wordsFileOf(ctx.profileId)
    let source = 'words'
    if (!row) {
      const bankRows = await listRows(wordbankFileOf(ctx.profileId))
      row = bankRows.find(item => item.id === wanted) || null
      if (!row) throw new StudyError(404, 'not-found', '没有这个单词：' + wanted)
      storeRows = bankRows
      storeFile = wordbankFileOf(ctx.profileId)
      source = 'bank'
    }
    let hit = false
    if (wordMode === 'choice') {
      if (typeof correct !== 'boolean') throw new StudyError(400, 'missing-correct', '选择模式需要 correct: true/false')
      hit = correct
    } else {
      const given = normalizeWordAnswer(answer)
      if (given === '') throw new StudyError(400, 'missing-answer', '拼写/听写/例句模式需要 answer')
      hit = given === normalizeWordAnswer(row.word)
    }
    const stats = row.stats && typeof row.stats === 'object' ? row.stats : {}
    const byMode = stats.byMode && typeof stats.byMode === 'object' ? stats.byMode : {}
    const bucket = byMode[wordMode] && typeof byMode[wordMode] === 'object' ? byMode[wordMode] : { right: 0, wrong: 0 }
    const stage = hit ? Math.min((Number(row.stage) || 0) + 1, WORD_STAGES.length - 1) : 0
    const nextAt = isoDay(hit ? WORD_STAGES[stage] : 1)
    const next = {
      ...row,
      stage,
      nextAt,
      stats: {
        right: (Number(stats.right) || 0) + (hit ? 1 : 0),
        wrong: (Number(stats.wrong) || 0) + (hit ? 0 : 1),
        lastAt: new Date().toISOString(),
        byMode: { ...byMode, [wordMode]: { right: (Number(bucket.right) || 0) + (hit ? 1 : 0), wrong: (Number(bucket.wrong) || 0) + (hit ? 0 : 1) } },
      },
    }
    await writeJsonl(storeFile, storeRows.map(item => (item.id === wanted ? next : item)))
    await logEvent('word.review', {
      entityType: 'word', entityId: wanted, result: wordMode + '/' + (hit ? 'correct' : 'wrong'), source,
    })
    return {
      ok: true,
      correct: hit,
      item: next,
      line: (hit ? '✓ ' : '✗ ') + row.word + ' · ' + WORD_MODE_TEXT[wordMode] + ' · 第 ' + ((Number(next.stage) || 0) + 1) + ' 轮 · 下次 ' + nextAt,
    }
  }

  // ── P2-6 LWT 风格上下文查词与词汇回收 ──────────────────────────────────
  // 点词查询 → 本地词典（生词本/词库/今日词本）→ 标记生词/在学/已会 → 回收进今日词本。
  const LEXICON_STATUS = ['new', 'learning', 'known']
  const LEXICON_STATUS_TEXT = { new: '生词', learning: '在学', known: '已会' }

  async function lookupWord ({ word, context, passageId, remember = false } = {}) {
    const ctx = await ready()
    const wanted = String(word || '').trim()
    const key = normalizeLexiconWord(wanted)
    if (key === '') throw new StudyError(400, 'missing-word', '缺少要查的单词')
    const file = lexiconFileOf(ctx.profileId)
    let rows = await listRows(file)
    let entry = rows.find(item => item && item.normalized === key) || null
    const words = await listRows(wordsFileOf(ctx.profileId))
    const bank = await listRows(wordbankFileOf(ctx.profileId))
    const todayHit = words.find(item => normalizeLexiconWord(item.word) === key) || null
    const bankHit = bank.find(item => normalizeLexiconWord(item.word) === key) || null
    const sources = []
    let meaning = ''
    let phonetic = ''
    let pos = ''
    if (entry) {
      if (entry.meaning) { sources.push('生词本'); meaning = entry.meaning }
      if (entry.phonetic) phonetic = entry.phonetic
      if (entry.pos) pos = entry.pos
    }
    if (bankHit) {
      sources.push('词库')
      if (!meaning) meaning = bankHit.meaning || ''
      if (!phonetic) phonetic = bankHit.phonetic || ''
      if (!pos) pos = bankHit.pos || ''
    }
    if (todayHit) {
      sources.push('今日词本')
      if (!meaning) meaning = todayHit.meaning || ''
      if (!phonetic) phonetic = todayHit.phonetic || ''
      if (!pos) pos = todayHit.pos || ''
    }
    if (remember) {
      const at = new Date().toISOString()
      const contextEntry = lexiconContextEntry({ context, passageId, source: 'reading' })
      if (!entry) {
        entry = {
          id: makeId('lx', rows),
          word: wanted,
          normalized: key,
          status: 'new',
          meaning,
          phonetic,
          pos,
          contexts: contextEntry ? [contextEntry] : [],
          lookups: 1,
          createdAt: at,
          updatedAt: at,
        }
        await addRow(file, entry)
        rows = [...rows, entry]
      } else {
        const patch = {
          lookups: (Number(entry.lookups) || 0) + 1,
          ...(contextEntry ? { contexts: appendLexiconContext(entry.contexts, contextEntry) } : {}),
          ...(!entry.meaning && meaning ? { meaning } : {}),
          ...(!entry.phonetic && phonetic ? { phonetic } : {}),
        }
        Object.assign(entry, patch)
        await patchRow(file, entry.id, patch)
      }
    }
    const uniqueSources = [...new Set(sources)]
    return {
      ok: true,
      word: wanted,
      normalized: key,
      status: entry ? entry.status : null,
      statusText: entry ? (LEXICON_STATUS_TEXT[entry.status] || entry.status) : '未收录',
      meaning,
      phonetic,
      pos,
      sources: uniqueSources,
      contexts: entry && Array.isArray(entry.contexts) ? entry.contexts : [],
      inToday: Boolean(todayHit),
      inBank: Boolean(bankHit),
      line: meaning === ''
        ? '「' + wanted + '」本地词库暂无释义，可标记后回收（之后可在单词页补释义）'
        : '「' + wanted + '」' + meaning + (uniqueSources.length > 0 ? '（来自 ' + uniqueSources.join('/') + '）' : ''),
    }
  }

  /** 标记生词状态（new/learning/known），可补释义与上下文。 */
  async function markLexiconWord ({ word, status = 'learning', meaning, phonetic, context, passageId } = {}) {
    const ctx = await ready()
    const wanted = String(word || '').trim()
    const key = normalizeLexiconWord(wanted)
    if (key === '') throw new StudyError(400, 'missing-word', '缺少单词')
    const nextStatus = LEXICON_STATUS.includes(String(status)) ? String(status) : 'learning'
    const file = lexiconFileOf(ctx.profileId)
    const rows = await listRows(file)
    let entry = rows.find(item => item && item.normalized === key) || null
    const at = new Date().toISOString()
    const contextEntry = lexiconContextEntry({ context, passageId, source: 'mark' })
    if (!entry) {
      entry = {
        id: makeId('lx', rows),
        word: wanted,
        normalized: key,
        status: nextStatus,
        meaning: String(meaning || '').trim().slice(0, 300),
        phonetic: String(phonetic || '').trim().slice(0, 100),
        pos: '',
        contexts: contextEntry ? [contextEntry] : [],
        lookups: 0,
        createdAt: at,
        updatedAt: at,
      }
      await addRow(file, entry)
    } else {
      const patch = { status: nextStatus }
      if (meaning !== undefined) patch.meaning = String(meaning || '').trim().slice(0, 300)
      if (phonetic !== undefined) patch.phonetic = String(phonetic || '').trim().slice(0, 100)
      if (contextEntry) patch.contexts = appendLexiconContext(entry.contexts, contextEntry)
      entry = { ...entry, ...patch, updatedAt: at }
      await patchRow(file, entry.id, patch)
    }
    await logEvent('word.lexicon', {
      entityType: 'word', entityId: entry.id,
      result: nextStatus, source: 'context',
    })
    return {
      ok: true,
      item: entry,
      line: '「' + wanted + '」→ ' + (LEXICON_STATUS_TEXT[nextStatus] || nextStatus) + (entry.meaning ? '（' + entry.meaning + '）' : ''),
    }
  }

  async function listLexicon ({ status, q, limit = 100 } = {}) {
    const ctx = await ready()
    const rows = await listRows(lexiconFileOf(ctx.profileId))
    const keyword = String(q || '').trim().toLowerCase()
    const counts = { new: 0, learning: 0, known: 0, total: rows.length }
    for (const row of rows) if (counts[row.status] !== undefined) counts[row.status] += 1
    const filtered = rows
      .filter(row => (!status || row.status === status) && (keyword === '' || (String(row.word || '') + ' ' + String(row.meaning || '')).toLowerCase().indexOf(keyword) >= 0))
      .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))
    const max = Math.max(1, Math.min(Number(limit) || 100, 500))
    return {
      ok: true,
      total: rows.length,
      counts,
      items: filtered.slice(0, max),
      line: '生词本 ' + rows.length + ' 词：生词 ' + counts.new + ' · 在学 ' + counts.learning + ' · 已会 ' + counts.known,
    }
  }

  /** 词汇回收：把生词本里 new/learning 的词加进今日词本（已会不回收，已在词本跳过）。 */
  async function recycleLexiconWords ({ limit = 10, word } = {}) {
    const ctx = await ready()
    const file = lexiconFileOf(ctx.profileId)
    const rows = await listRows(file)
    const key = word === undefined || word === null ? '' : normalizeLexiconWord(word)
    const candidates = rows
      .filter(item => item && item.status !== 'known' && (key === '' || item.normalized === key))
      .sort((left, right) => (Number(right.lookups) || 0) - (Number(left.lookups) || 0) || String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))
    const picked = candidates.slice(0, Math.max(1, Math.min(Number(limit) || 10, 50)))
    if (picked.length === 0) {
      return { ok: true, added: 0, skipped: 0, items: [], line: '生词本没有可回收的词（已会词不回收）' }
    }
    const result = await addWords({
      words: picked.map(item => ({ word: item.word, meaning: item.meaning || '', phonetic: item.phonetic || '' })),
      source: '上下文查词',
    })
    const at = new Date().toISOString()
    const pickedIds = new Set(picked.map(item => item.id))
    const next = rows.map(item => (pickedIds.has(item.id)
      ? { ...item, status: 'learning', recycledAt: at, updatedAt: at }
      : item))
    await writeJsonl(file, next)
    await logEvent('word.recycle', {
      entityType: 'word', result: result.added + ' 词', source: 'context',
    })
    return {
      ok: true,
      added: result.added,
      skipped: result.skipped,
      items: picked.map(item => ({ word: item.word, meaning: item.meaning || '', status: 'learning' })),
      line: '已回收 ' + result.added + ' 词进今日词本' + (result.skipped > 0 ? '（' + result.skipped + ' 个已在词本，跳过）' : ''),
    }
  }

  // ── 资料 / 知识卡 ───────────────────────────────────────────────────────

  // ── 知识库来源形状（T03/T04）：旧记录在读取时补默认值，不重写存量数据 ──
  const RESOURCE_SOURCE_TYPES = ['official_exam', 'public_practice', 'ai_generated', 'user_uploaded', 'web_page', 'unknown']
  function shapeResourceSource (input, fallback = {}) {
    const src = input && typeof input === 'object' ? input : {}
    const text = value => (value === undefined || value === null || value === '' ? null : String(value).trim().slice(0, 500))
    const type = RESOURCE_SOURCE_TYPES.includes(src.type) ? src.type : (src.url ? 'web_page' : 'user_uploaded')
    return {
      type,
      title: text(src.title) || text(fallback.title) || null,
      institution: text(src.institution),
      examYear: text(src.examYear),
      url: text(src.url),
      publishedAt: text(src.publishedAt),
      fetchedAt: text(src.fetchedAt),
      license: text(src.license),
      page: text(src.page),
      file: text(src.file) || text(fallback.file) || null,
      version: text(src.version),
    }
  }

  function resourceView (row) {
    const source = shapeResourceSource(row && row.source, row || {})
    const validation = row && row.validation && typeof row.validation === 'object' ? row.validation : {}
    return {
      ...row,
      source,
      fingerprint: row && row.fingerprint ? row.fingerprint : sha256(String(row && (row.title || row.file || '') || '') + '|' + String(source.url || '')).slice(0, 32),
      validation: {
        contentChecked: validation.contentChecked === true,
        sourceChecked: validation.sourceChecked === true,
        humanReviewed: validation.humanReviewed === true,
      },
    }
  }

  function questionView (row) {
    const validation = row && row.validation && typeof row.validation === 'object' ? row.validation : {}
    return {
      ...row,
      validation: {
        contentChecked: validation.contentChecked === true,
        answerChecked: validation.answerChecked === true,
        sourceChecked: validation.sourceChecked === true,
        humanReviewed: validation.humanReviewed === true,
      },
    }
  }

  // ── T01 联网检索（服务端代理；错误码可识别，不返回密钥） ──
  function asStudyError (error) {
    const info = toPublicError(error)
    return new StudyError(info.status, info.code, info.message)
  }
  async function researchStatusSafe () {
    try { return await researchStatus() } catch (error) { throw asStudyError(error) }
  }
  async function researchSearch ({ query, maxResults, includeDomains, searchDepth } = {}) {
    const settings = await loadSettings().catch(() => ({}))
    if (settings.network === false) throw new StudyError(503, 'network-disabled', '联网开关已关闭（设置→联网）：本地题库/资料功能照常可用')
    try { return await searchWeb({ query, maxResults, includeDomains, searchDepth }) } catch (error) { throw asStudyError(error) }
  }
  async function researchExtract ({ urls } = {}) {
    try { return await extractPages({ urls }) } catch (error) { throw asStudyError(error) }
  }

  /** 检索结果入库：URL 去重 + 正文抓取 + 来源字段；不生成题目、不改题库。 */
  async function saveResearchResource ({ url, title, subject, point, content, publishedAt, license, sourceType } = {}) {
    const ctx = await ready()
    const target = String(url || '').trim()
    if (!/^https?:\/\//i.test(target)) throw new StudyError(400, 'bad-url', '只支持 http/https 来源链接')
    const rows = await listRows(resourcesFileOf(ctx.profileId))
    const existed = rows.find(row => row && row.source && String(row.source.url || '') === target)
    if (existed) return { ok: true, duplicate: true, item: resourceView(existed), line: '同一来源已存在：' + (existed.title || existed.id) }
    let body = String(content || '')
    if (body.trim() === '') {
      const extracted = await researchExtract({ urls: [target] })
      const first = (extracted.results || [])[0]
      body = first ? String(first.content || '') : ''
      if (body.trim() === '') throw new StudyError(422, 'extract-empty', '没有抓到正文（可能需要登录/付费/版权限制），请改用粘贴正文导入')
    }
    const created = await addResource({
      title: title || target,
      subject: subject || null,
      points: point ? [point] : [],
      summary: body.slice(0, 500),
      source: {
        type: sourceType || 'web_page',
        title: title || target,
        url: target,
        publishedAt: publishedAt || null,
        fetchedAt: new Date().toISOString(),
        license: license || null,
      },
      contentForIndex: body,
    })
    return { ok: true, duplicate: false, item: created.item, line: '已保存来源：' + (created.item.title || target) }
  }

  // ── T02 资料解析（文本/Word/PDF/图片 OCR） ──
  async function parsePreview ({ path: filePath, text, title } = {}) {
    try {
      const parsed = text !== undefined && text !== null && String(text).trim() !== ''
        ? await parsePastedText(text, title)
        : await parseFile(filePath)
      return {
        ok: true,
        kind: parsed.kind,
        file: parsed.file || null,
        meta: parsed.meta || {},
        blocks: (parsed.blocks || []).slice(0, 40),
        truncated: (parsed.blocks || []).length > 40,
        line: '解析 ' + (parsed.kind || '资料') + '：' + (parsed.meta && parsed.meta.pages ? parsed.meta.pages + ' 页' : ((parsed.meta && parsed.meta.chars) || 0) + ' 字符') + '，共 ' + (parsed.blocks || []).length + ' 段',
      }
    } catch (error) {
      if (error instanceof ParseError) throw new StudyError(error.status || 422, error.code, error.message)
      throw new StudyError(422, 'parse-failed', '解析失败：' + String(error && error.message || error).slice(0, 300))
    }
  }

  // ── T11 导入中心：浏览器选文件/拖拽上传（不经路径） ──
  async function parseUpload ({ name, base64 } = {}) {
    const safeName = String(name || 'upload.bin').split(/[\\/]/).pop().slice(0, 120)
    const raw = String(base64 || '')
    if (raw === '') throw new StudyError(400, 'empty-file', '文件内容为空')
    const buffer = Buffer.from(raw, 'base64')
    if (buffer.length > 30 * 1024 * 1024) throw new StudyError(413, 'too-large', '文件超过 30MB，请拆分后再解析')
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-upload-'))
    const file = path.join(dir, safeName)
    try {
      await fs.writeFile(file, buffer)
      const parsed = await parseFile(file)
      return { ok: true, name: safeName, bytes: buffer.length, kind: parsed.kind, meta: parsed.meta, blocks: (parsed.blocks || []).slice(0, 20), line: '已读取 ' + safeName + '（' + (parsed.kind || '文件') + '）' }
    } catch (error) {
      if (error instanceof ParseError) throw new StudyError(error.status || 422, error.code, error.message)
      throw new StudyError(422, 'parse-failed', '解析失败：' + String(error && error.message || error).slice(0, 300))
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }

  async function saveUploadedResource ({ name, base64, subject, point, summary } = {}) {
    const ctx = await ready()
    const safeName = String(name || 'upload.bin').split(/[\\/]/).pop().slice(0, 120)
    const raw = String(base64 || '')
    if (raw === '') throw new StudyError(400, 'empty-file', '文件内容为空')
    const buffer = Buffer.from(raw, 'base64')
    if (buffer.length > 30 * 1024 * 1024) throw new StudyError(413, 'too-large', '文件超过 30MB')
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-upload-'))
    const tempFile = path.join(dir, safeName)
    try {
      await fs.writeFile(tempFile, buffer)
      return await addResource({
        title: safeName.replace(/\.[^.]+$/, ''),
        subject: subject || null,
        points: point ? [point] : [],
        summary: String(summary || '').slice(0, 500),
        sourcePath: tempFile,
        source: { type: 'user_uploaded', title: safeName, file: safeName },
      })
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }

  // ── T06/T07 独立核验与题库审计 ──
  async function verifyQuestion ({ id } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    const passages = await readJsonl(passagesFileOf(ctx.profileId))
    const papers = await readJsonl(paperFileOf(ctx.profileId))
    const row = rows.find(item => item && item.id === id)
    if (!row) throw new StudyError(404, 'question-not-found', '没有这道题：' + id)
    const passageMap = new Map(passages.filter(item => item && item.id).map(item => [item.id, item]))
    const result = await auditQuestion(row, { passageMap, existingRows: rows, papers })
    return { ok: true, ...result }
  }
  async function auditBank ({ limit } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    const passages = await readJsonl(passagesFileOf(ctx.profileId))
    const papers = await readJsonl(paperFileOf(ctx.profileId))
    const passageMap = new Map(passages.filter(item => item && item.id).map(item => [item.id, item]))
    const report = await runBankAudit({ questions: rows, papers, passageMap })
    const max = Math.max(1, Math.min(Number(limit) || 100, 1000))
    return { ...report, items: report.items.slice(0, max), line: '审计 ' + report.summary.total + ' 题：通过 ' + report.summary.pass + '，提示 ' + report.summary.warn + '，未通过 ' + report.summary.fail }
  }
  async function dedupeBank () {
    const ctx = await ready()
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    const papers = await readJsonl(paperFileOf(ctx.profileId))
    return dedupeReport(rows, papers)
  }
  async function listResources ({ subject } = {}) {
    const ctx = await ready()
    const rows = await listRows(resourcesFileOf(ctx.profileId))
    const scoped = subject ? rows.filter(row => row.subject === subject) : rows
    return { ok: true, total: rows.length, items: scoped.slice().reverse().map(resourceView) }
  }

  /**
   * 登记资料。给出 sourcePath（磁盘绝对路径）时会先复制进 <库根>/资料/，
   * 这样资料跟图片一样「文件归用户」，卸载插件也不丢。
   */
  async function addResource (input = {}) {
    const ctx = await ready()
    const rows = await listRows(resourcesFileOf(ctx.profileId))
    let storedFile = typeof input.file === 'string' && input.file !== '' ? input.file : null
    let copied = null
    const sourcePath = typeof input.sourcePath === 'string' ? input.sourcePath.trim() : ''
    if (sourcePath !== '') {
      const absolute = path.resolve(sourcePath)
      const buffer = await fs.readFile(absolute)
      const dir = path.join(ctx.libraryRoot, '资料')
      await ensureDir(dir)
      let name = path.basename(absolute)
      let target = path.join(dir, name)
      let counter = 1
      while (true) {
        try {
          await fs.access(target)
          counter += 1
          const ext = path.extname(name)
          target = path.join(dir, path.basename(name, ext) + '-' + counter + ext)
        } catch {
          break
        }
      }
      await fs.writeFile(target, buffer)
      storedFile = toPosix(path.relative(ctx.libraryRoot, target))
      copied = { bytes: buffer.length, file: storedFile }
    }
    const record = {
      id: makeId('r', rows),
      title: String(input.title || (storedFile ? path.basename(storedFile) : '未命名资料')),
      subject: typeof input.subject === 'string' ? input.subject : null,
      file: storedFile,
      pages: numberOr(input.pages, 0),
      summary: typeof input.summary === 'string' ? input.summary : '',
      tags: Array.isArray(input.tags) ? input.tags.map(String) : [],
      // P1 溯源：资料关联知识点 / 章节
      points: Array.isArray(input.points)
        ? [...new Set(input.points.map(item => String(item).trim()).filter(Boolean))].slice(0, 20)
        : [],
      chapter: typeof input.chapter === 'string' ? input.chapter.trim() : '',
      page: numberOr(input.page, 0),
      paragraph: typeof input.paragraph === 'string' ? input.paragraph.trim().slice(0, 60) : '',
      quote: typeof input.quote === 'string' ? input.quote.trim().slice(0, 300) : '',
      source: shapeResourceSource(input.source, { title: input.title, file: storedFile }),
      validation: { contentChecked: false, sourceChecked: false, humanReviewed: false },
      addedAt: new Date().toISOString(),
    }
    record.fingerprint = sha256(String(record.title || '') + '|' + String(record.source && record.source.url || '') + '|' + String(record.file || '')).slice(0, 32)
    await addRow(resourcesFileOf(ctx.profileId), record)
    await logEvent('resource.add', {
      subject: record.subject || undefined, entityType: 'resource', entityId: record.id,
      result: record.title, source: 'resources',
    })
    return {
      ok: true,
      item: record,
      copied,
      line: '已登记资料：' + record.title + (record.points.length > 0 ? '（关联 ' + record.points.length + ' 个知识点）' : '') + (copied ? '（已复制 ' + copied.bytes + ' 字节到 ' + copied.file + '）' : ''),
    }
  }

  /** P1：资料溯源——按知识点 / 关键词反查「在哪份资料、哪一节、哪段摘要」。 */
  async function traceResources ({ point, subject, q } = {}) {
    const ctx = await ready()
    const needle = String(point || q || '').trim()
    if (needle === '') throw new StudyError(400, 'missing-point', '要给知识点或关键词')
    const rows = await listRows(resourcesFileOf(ctx.profileId))
    const scoped = subject ? rows.filter(row => row.subject === subject) : rows
    const hits = []
    for (const row of scoped) {
      const points = Array.isArray(row.points) ? row.points.map(String) : []
      const tags = Array.isArray(row.tags) ? row.tags.map(String) : []
      const summaryText = String(row.summary || '')
      const matchedBy = points.includes(needle)
        ? '关联知识点'
        : points.some(item => item.includes(needle) || needle.includes(item))
          ? '关联知识点（部分匹配）'
          : String(row.chapter || '').includes(needle)
            ? '章节'
            : String(row.title || '').includes(needle)
              ? '标题'
              : summaryText.includes(needle)
                ? '摘要'
                : tags.some(item => item.includes(needle))
                  ? '标签'
                  : null
      if (!matchedBy) continue
      const at = summaryText.indexOf(needle)
      const snippet = at >= 0
        ? (at > 40 ? '…' + summaryText.slice(Math.max(0, at - 40), at + needle.length + 60) + '…' : summaryText.slice(0, Math.max(120, at + needle.length + 40)))
        : ''
      hits.push({
        id: row.id,
        title: row.title,
        subject: row.subject,
        file: row.file,
        chapter: row.chapter || '',
        page: Number(row.page) || 0,
        paragraph: row.paragraph || '',
        quote: row.quote || '',
        points,
        matchedBy,
        snippet,
        addedAt: row.addedAt,
      })
    }
    return {
      ok: true,
      point: needle,
      total: hits.length,
      items: hits,
      line: hits.length === 0 ? '没有匹配的资料：' + needle : '找到 ' + hits.length + ' 份相关资料',
    }
  }

  async function listCards ({ subject, point, q } = {}) {
    const ctx = await ready()
    const rows = await listRows(cardsFileOf(ctx.profileId))
    let scoped = subject ? rows.filter(row => row.subject === subject) : rows
    if (point) scoped = scoped.filter(row => row.point === point)
    if (q) {
      const needle = String(q).toLowerCase()
      scoped = scoped.filter(row => (String(row.title) + ' ' + String(row.body) + ' ' + String(row.point)).toLowerCase().includes(needle))
    }
    return { ok: true, total: rows.length, items: [...scoped].reverse() }
  }

  async function addCard (input = {}) {
    const ctx = await ready()
    const subjectDef = findSubject(ctx.profile, input.subject)
    const rows = await listRows(cardsFileOf(ctx.profileId))
    const record = {
      id: makeId('c', rows),
      subject: subjectDef.key,
      point: String(input.point || ''),
      title: String(input.title || '未命名知识卡'),
      body: String(input.body || ''),
      fromMistake: Array.isArray(input.fromMistake) ? input.fromMistake.map(String) : [],
      fromChat: input.fromChat === true,
      createdAt: new Date().toISOString(),
    }
    await addRow(cardsFileOf(ctx.profileId), record)
    return { ok: true, item: record, line: '已存知识卡：' + record.title }
  }

  // ── 删除 / 导入到会话 ────────────────────────────────────────────────
  const REMOVABLE = {
    mistakes: mistakesFile,
    assessments: assessmentFileOf,
    papers: paperFileOf,
    words: wordsFileOf,
    resources: resourcesFileOf,
    cards: cardsFileOf,
    questions: questionsFileOf,
  }

  async function removeRecord ({ kind, id } = {}) {
    const ctx = await ready()
    const fileOf = REMOVABLE[String(kind ?? '')]
    if (!fileOf) throw new StudyError(400, 'bad-kind', 'kind 只能是 ' + Object.keys(REMOVABLE).join(' / '))
    const wanted = String(id ?? '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const file = fileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const next = rows.filter(row => row.id !== wanted)
    if (next.length === rows.length) throw new StudyError(404, 'not-found', '没有这条记录：' + wanted)
    await writeJsonl(file, next)
    return { ok: true, kind, id: wanted, removed: 1, line: '已删除 ' + kind + ' ' + wanted }
  }

  /** 把一条记录变成一段会话提示词：说清是什么、要会话做什么。 */
  const MISTAKE_REASON_TEXT = {
    concept: '概念没掌握', calc: '计算出错', reading: '审题偏差', method: '方法不对',
    careless: '粗心', memorize: '记忆不牢', expression: '表达不规范', uncertain: '原因待确认',
  }
  const MISTAKE_METHOD_HINTS = {
    concept: '概念题：先把定义/适用条件写出来，再套本题条件。',
    calc: '计算题：把步骤拆到两步以内，每步验算一次。',
    reading: '审题：圈出限制词（至少/最多/不正确），再动笔。',
    method: '方法：先看正解第一步为什么换方法，再对照自己的第一步。',
    careless: '粗心：把这次的易错处写成一句提醒，下次做题前读一遍。',
    memorize: '记忆：用「定义 + 一个例子 + 一个反例」记住它。',
    expression: '表达：按得分点写，术语用标准说法，过程别跳步。',
    uncertain: '先人工确认错因：是概念、计算、审题还是表达？',
  }
  function mistakeHintLadder (row) {
    const reason = row.errorReason || row.type || ''
    return [
      '定位：这题考的是「' + (row.point || '这道题') + '」。先合上答案：它的定义/公式/方法你能说出几句？',
      MISTAKE_METHOD_HINTS[reason] || '按「先看条件 → 再定方法 → 最后验算」的顺序走一遍，别急着算。',
      row.rightAnswer
        ? '接近答案：对照你的作答「' + (row.studentAnswer || row.myAnswer || '（空）') + '」，和参考答案「' + row.rightAnswer + '」的差别在哪一步？'
        : '接近答案：把答案遮住自己重做一遍，最后只对照一步。',
    ]
  }

  async function buildSessionPrompt (ctx, kind, id, mode = 'explain') {
    if (kind === 'mistakes') {
      const rows = await readJsonl(mistakesFile(ctx.profileId))
      const row = rows.find(item => item.id === id)
      if (!row) throw new StudyError(404, 'not-found', '没有这条错题：' + id)
      // 三种模式对应 DeepTutor 的「深度解题 / 启发式追问 / 出题测验」
      const intros = {
        explain: '我错题库里有一条记录（id ' + row.id + '），请帮我讲透它，并给 2 道同考点变式（附答案与解析）。',
        socratic: '我错题库里有一条记录（id ' + row.id + '）。请用苏格拉底式引导：一次只问一个问题，从我卡住的那一步开始；我要是不动，再给一级提示（最多三级），我说“不会”才讲完整解法。不要一上来就给答案。',
        variant: '我错题库里有一条记录（id ' + row.id + '）。请只出 3 道同考点变式，先不要给答案，等我做完再逐题批改；难度递增，最后一题稍微超纲一点。',
      }
      const modeText = {
        explain: '模式：讲透——按「是什么 → 为什么错 → 怎么做 → 易错点」四段讲，最后各给 2 道同考点变式（附答案与解析）。',
        socratic: '模式：引导——一次只问一个问题；我不动就升一级提示（最多三级）；我说“不会”才讲完整解法，不要一上来给答案。',
        variant: '模式：只出变式——3 道同考点变式，先不给答案，等我答完再逐题批改；难度递增。',
      }[mode] || '模式：讲透。'
      const intro = intros[mode] || intros.explain
      const hints = mistakeHintLadder(row)
      const bankRows = await readJsonl(questionsFileOf(ctx.profileId))
      const variants = bankRows
        .filter(item => String(item.subject || '') === String(row.subject || '') && (!row.point || String(item.point || '') === String(row.point)))
        .slice(-3)
        .reverse()
        .map(item => ({ stem: String(item.stem || '').slice(0, 100), kind: item.kind || '' }))
      const lines = [
        intro,
        '',
        '题干：' + (row.stem || '（见题图）'),
        '我的答案：' + (row.studentAnswer || row.myAnswer || '—'),
        '正确答案：' + (row.rightAnswer || '—'),
        '解析：' + (row.analysis || '—'),
        '知识点：' + (row.point || '—'),
        '判定：' + (row.verdict || '—') + (row.errorReason ? ' · 原因：' + (MISTAKE_REASON_TEXT[row.errorReason] || row.errorReason) : ''),
        '题图：' + ctx.libraryRoot + '/' + row.file,
        '',
        modeText,
        '',
        '本地提示阶梯（可参考，别一次全给）：',
        ...hints.map((hint, index) => (index + 1) + ') ' + hint),
      ]
      if (variants.length > 0) {
        lines.push('', '题库里同知识点的题（可作为变式参考）：', ...variants.map(item => '· ' + item.stem + (item.kind ? '（' + item.kind + '）' : '')))
      }
      lines.push('', '闭环：最后请让我二选一「已掌握 / 仍需帮助」；我选完会写回错题复习计划（答对 +1，仍需帮助回第 1 轮）。')
      const suffix = mode === 'socratic' ? '（引导）' : mode === 'variant' ? '（变式）' : ''
      return { title: '错题 ' + row.id + suffix + '：' + String(row.stem || '').slice(0, 16), prompt: lines.join('\n') }
    }
    if (kind === 'papers') {
      const rows = await readJsonl(paperFileOf(ctx.profileId))
      const row = rows.find(item => item.id === id)
      if (!row) throw new StudyError(404, 'not-found', '没有这张卷：' + id)
      const prompt = [
        '这是我登记的试卷（id ' + row.id + '）：' + row.title,
        '科目 ' + row.subject + ' · 类型 ' + (row.kind || '—') + ' · 满分 ' + row.fullScore + ' · 题数 ' + (row.itemCount || 0),
        '范围：' + JSON.stringify(row.range || {}),
        '',
        '请帮我按 SPEC 8.5 的硬约束继续：补齐题目、每题给答案与解析、标注来源，并把成品存成 Word。校验不过就别存。',
      ].join('\n')
      return { title: '试卷 ' + row.id, prompt }
    }
    if (kind === 'cards') {
      const rows = await readJsonl(cardsFileOf(ctx.profileId))
      const row = rows.find(item => item.id === id)
      if (!row) throw new StudyError(404, 'not-found', '没有这张知识卡：' + id)
      const prompt = [
        '我的知识卡「' + row.title + '」（' + row.subject + ' · ' + row.point + '）：',
        row.body,
        '',
        '请补充一个更直观的讲解和一个易错点，并给一道检验题。',
      ].join('\n')
      return { title: '知识卡：' + row.title, prompt }
    }
    if (kind === 'resources') {
      const rows = await readJsonl(resourcesFileOf(ctx.profileId))
      const row = rows.find(item => item.id === id)
      if (!row) throw new StudyError(404, 'not-found', '没有这份资料：' + id)
      const prompt = [
        '我的资料「' + row.title + '」，文件：' + ctx.libraryRoot + '/' + (row.file || ''),
        row.summary ? '摘要：' + row.summary : '',
        '',
        '请读一下这份资料，按章节给出知识点索引，并指出我下一步该看哪几节。',
      ].filter(Boolean).join('\n')
      return { title: '资料：' + row.title, prompt }
    }
    if (kind === 'words') {
      const deck = await ensureDailyDeck()
      const byId = new Map(deck.rows.map(row => [row.id, row]))
      const words = deck.ids.map(item => byId.get(item)).filter(Boolean)
      const prompt = [
        '这是我今天的单词包（' + words.length + ' 个）：',
        words.map(item => item.word + (item.meaning ? '  ' + item.meaning : '')).join('\n'),
        '',
        '请逐个讲一下记忆点，并帮我造 3 个包含这些词的句子。',
      ].join('\n')
      return { title: '今日词包 ' + words.length + ' 词', prompt }
    }
    throw new StudyError(400, 'bad-kind', 'kind 只能是 mistakes / papers / cards / resources / words')
  }

  /** 读取某个会话最新一条 assistant 文本：用于「讲透它」之后回写讲解。 */
  async function latestSessionReply (input = {}) {
    const sessionId = String(input.id || '').trim()
    if (sessionId === '') throw new StudyError(400, 'missing-id', '要给会话 id')
    const home = process.env.DSH_HOME || path.join(process.env.USERPROFILE || '', '.dsh')
    const sessionsRoot = path.join(home, 'sessions')
    let dir = null
    const buckets = await fs.readdir(sessionsRoot).catch(() => [])
    for (const bucket of buckets) {
      const candidate = path.join(sessionsRoot, bucket, sessionId)
      const info = await fs.stat(candidate).catch(() => null)
      if (info && info.isDirectory()) { dir = candidate; break }
    }
    if (!dir) throw new StudyError(404, 'no-session', '找不到会话：' + sessionId)
    const file = path.join(dir, 'session.v4.jsonl.zstd')
    const buffer = await fs.readFile(file).catch(() => null)
    if (!buffer) return { ok: true, sessionId, reply: '', pending: true, line: '会话还没落盘' }
    // zstd 多帧：按 magic 切段分别解压
    const parts = []
    let start = 0
    for (let i = 0; i + 4 <= buffer.length; i += 1) {
      if (buffer[i] === 0x28 && buffer[i + 1] === 0xb5 && buffer[i + 2] === 0x2f && buffer[i + 3] === 0xfd && i > start) {
        parts.push(buffer.subarray(start, i))
        start = i
      }
    }
    parts.push(buffer.subarray(start))
    const chunks = []
    for (const part of parts) {
      try { chunks.push(zlib.zstdDecompressSync(part)) } catch { /* 跳过坏帧 */ }
    }
    const text = Buffer.concat(chunks).toString('utf8')
    let reply = ''
    for (const line of text.split('\n')) {
      if (line.indexOf('assistant/message') < 0) continue
      try {
        const event = JSON.parse(line)
        if (event.type !== 'assistant/message') continue
        const content = (event.data && event.data.message && event.data.message.content) || []
        const texts = content.filter(block => block && block.type === 'text').map(block => String(block.text || '').trim()).filter(Boolean)
        if (texts.length > 0) reply = texts.join('\n')
      } catch { /* 单行坏了不影响 */ }
    }
    return { ok: true, sessionId, reply, length: reply.length, pending: reply === '', line: reply === '' ? '模型还在生成' : '已取到 ' + reply.length + ' 字' }
  }

  async function openInSession ({ kind, id, mode } = {}) {
    const ctx = await ready()
    if (typeof importToSession !== 'function') {
      throw new StudyError(503, 'no-agents', '宿主没有 agents 服务，无法新建会话')
    }
    const useMode = TUTOR_MODES.includes(mode) ? mode : 'explain'
    const built = await buildSessionPrompt(ctx, String(kind ?? ''), String(id ?? '').trim(), useMode)
    if (String(kind ?? '') === 'mistakes') {
      await logEvent('tutor.open', { entityType: 'mistake', entityId: String(id ?? '').trim(), result: useMode, source: 'session' })
    }
    // 会话直接落在「错题集」工作区（库根本身），列表里就跟着错题集分组；
    // 库根不是注册工作区时再退回它的上级（edu）。
    const parentRoot = path.dirname(ctx.libraryRoot)
    const result = await importToSession({ prompt: built.prompt, title: built.title, preferredPaths: [ctx.libraryRoot, parentRoot] })
    return {
      ok: true,
      sessionId: result.sessionId,
      title: built.title,
      mode: useMode,
      line: '已新建会话 ' + result.sessionId + '（' + ({ explain: '讲透', socratic: '引导', variant: '变式' }[useMode] || useMode) + '），在左侧会话列表（当前工作区）里打开即可',
    }
  }

  const TUTOR_MODES = ['explain', 'socratic', 'variant']
  const TUTOR_OUTCOMES = ['mastered', 'need-help']

  /** 某道错题的「AI 老师」使用记录（会话打开 + 学完回写结果）。 */
  async function mistakeTutorHistory (ctx, id) {
    const rows = await readJsonl(eventsFileOf(ctx.profileId))
    const scoped = rows.filter(row => row.entityType === 'mistake' && row.entityId === id && (row.action === 'tutor.open' || row.action === 'tutor.result'))
    const lastOpen = [...scoped].reverse().find(row => row.action === 'tutor.open')
    const lastResult = [...scoped].reverse().find(row => row.action === 'tutor.result')
    if (!lastOpen && !lastResult) return null
    return {
      lastMode: lastOpen ? lastOpen.result : (lastResult ? String(lastResult.result).split('/')[0] : null),
      lastAt: (lastResult || lastOpen).occurredAt,
      lastResult: lastResult ? lastResult.result : null,
      history: scoped.slice(-6).map(row => ({ action: row.action, result: row.result, at: row.occurredAt })),
    }
  }

  async function tutorStatus ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少错题 id')
    return { ok: true, id: wanted, tutor: await mistakeTutorHistory(ctx, wanted) }
  }

  /** 预览某条记录的会话提示词（不建会话），便于检查三种模式注入是否完整。 */
  async function sessionPrompt ({ kind = 'mistakes', id, mode = 'explain' } = {}) {
    const ctx = await ready()
    return buildSessionPrompt(ctx, String(kind), String(id || '').trim(), TUTOR_MODES.includes(mode) ? mode : 'explain')
  }

  /** 闭环：学完回写结果——已掌握推进一轮复习，仍需帮助回到第 1 轮。 */
  async function tutorFeedback ({ id, mode, outcome } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少错题 id')
    if (!TUTOR_OUTCOMES.includes(outcome)) throw new StudyError(400, 'bad-outcome', 'outcome 只能是 mastered / need-help')
    const useMode = TUTOR_MODES.includes(mode) ? mode : 'explain'
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const row = rows.find(item => item.id === wanted)
    if (!row) throw new StudyError(404, 'not-found', '没有这条错题：' + wanted)
    const reviewed = outcome === 'mastered'
      ? await reviewMistake({ id: wanted, grade: 'good', note: '导师反馈：已掌握' })
      : await reviewMistake({ id: wanted, reset: true })
    await logEvent('tutor.result', {
      subject: row.subject, point: row.point, entityType: 'mistake', entityId: wanted,
      result: useMode + '/' + outcome, source: 'session',
    })
    return {
      ok: true,
      outcome,
      mode: useMode,
      stage: reviewed.stage,
      nextAt: reviewed.nextAt,
      line: '已回写：' + (outcome === 'mastered' ? '已掌握，复习 +1' : '仍需帮助，回到第 1 轮') + ' · 下次 ' + reviewed.nextAt,
    }
  }




  // ── 题库（整卷识别后沉淀，组卷时抽题） ────────────────────────────────────
  function normalizeStem (text) {
    return String(text || '').toLowerCase().replace(/[\s\u3000]+/g, '').replace(/[，。、；：！？,.;:!?（）()【】\[\]"'“”‘’]/g, '')
  }

  // 调用方可直接声明的来源类型；official_exam 只能经人工来源核验获得（R2-01）
  const CALLER_SOURCE_TYPES = ['ai_generated', 'public_practice', 'user_uploaded', 'unknown']

  /**
   * P0-6 题库生命周期：可练习 practice / 待审核 pending / 可正式组卷 eligible / 停用 disabled。
   * eligible 只能由「内容已审核 + 来源合规」自动获得，不能手工升高。
   */
  const QUESTION_MANUAL_STATUS = ['practice', 'pending', 'disabled']
  const QUESTION_LIFECYCLE_TEXT = { practice: '可练习', pending: '待审核', eligible: '可正式组卷', disabled: '停用' }
  function questionLifecycle (row, quality) {
    if (!row || typeof row !== 'object') return 'practice'
    if (row.lifecycle === 'disabled') return 'disabled'
    const reviewed = row.audit && row.audit.status === 'reviewed'
    const sourceOk = row.sourceType !== 'official_exam' || (row.sourceVerify && row.sourceVerify.status === 'verified')
    // P2-1a：英语阅读/完形题还必须通过质量闸门，才能进入「可正式组卷」
    const qualityOk = !quality || quality.checked !== true || quality.ok !== false
    if (reviewed && sourceOk && qualityOk) return 'eligible'
    if (row.lifecycle === 'pending') return 'pending'
    return 'practice'
  }

  const IMPORT_UA = 'dsh-study/1.19 (local study assistant; user-initiated single page)'

  function decodeEntities (text) {
    return String(text)
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
  }

  /** HTML → 纯文本（去脚本样式，块级标签换行），只抽文本，不执行页面脚本。 */
  function htmlToText (html) {
    const stripped = String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
    return decodeEntities(stripped).replace(/[ \t\u00a0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  }

  /** 从「1. 题干 / A. 选项 … / 答案：B / 解析：…」文本抽题，结构不符就不硬凑。 */
  function parseQuestionsFromText (raw) {
    const text = String(raw || '').replace(/\r\n/g, '\n')
    const blocks = text.split(/\n(?=\s*(?:\d{1,3}[.、)]|第\s*\d+\s*题))/).map(block => block.trim()).filter(Boolean)
    const items = []
    for (const block of blocks) {
      const lines = block.split('\n').map(line => line.trim()).filter(Boolean)
      if (lines.length === 0) continue
      const first = lines[0].replace(/^\s*\d{1,3}[.、)]\s*/, '').replace(/^第\s*\d+\s*题[:：]?\s*/, '')
      if (first.length < 6) continue
      const options = []
      const rest = []
      for (const line of lines.slice(1)) {
        const match = line.match(/^([A-Da-d])[.、):：]\s*(.+)$/)
        if (match) options.push(match[2].trim())
        else rest.push(line)
      }
      const answerMatch = block.match(/答\s*案\s*[:：]\s*([^\n]{1,40})/)
      const analysisMatch = block.match(/解\s*析\s*[:：]\s*([\s\S]{0,400})/)
      const stem = [first, ...rest.filter(line => !/^答\s*案/.test(line) && !/^解\s*析/.test(line) && !/^知识点/.test(line))].join(' ').trim()
      if (stem.length < 8) continue
      if (options.length === 0 && !answerMatch) continue
      items.push({
        stem: stem.slice(0, 500),
        options: options.slice(0, 6),
        answer: answerMatch ? answerMatch[1].trim() : '',
        analysis: analysisMatch ? analysisMatch[1].trim().slice(0, 400) : '',
        kind: options.length > 0 ? 'choice' : 'other',
        difficulty: 3,
      })
    }
    return items
  }

  /** robots.txt 允许性检查：只看 User-agent: * 组，最长前缀匹配，没有明确禁止即允许。 */
  async function robotsAllows (targetUrl) {
    const parsed = new URL(targetUrl)
    if (!/^https?:$/.test(parsed.protocol)) return { allowed: false, reason: 'only-http' }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const response = await fetch(parsed.origin + '/robots.txt', { signal: controller.signal, headers: { 'user-agent': IMPORT_UA } })
      if (!response.ok) return { allowed: true, reason: 'no-robots' }
      const text = await response.text()
      const rules = []
      let inStar = false
      for (const line of text.split('\n')) {
        const trimmed = line.replace(/#.*/, '').trim()
        if (trimmed === '') continue
        const agent = trimmed.match(/^user-agent\s*:\s*(.+)$/i)
        if (agent) { inStar = agent[1].trim() === '*'; continue }
        if (!inStar) continue
        const rule = trimmed.match(/^(disallow|allow)\s*:\s*(.*)$/i)
        if (rule) rules.push({ allow: rule[1].toLowerCase() === 'allow', path: rule[2].trim() })
      }
      const target = parsed.pathname + parsed.search
      let best = null
      for (const rule of rules) {
        if (rule.path === '') continue
        if (target.startsWith(rule.path) && (!best || rule.path.length > best.path.length)) best = rule
      }
      return { allowed: !best || best.allow, reason: best ? (best.allow ? 'allow-rule' : 'disallow-rule') : 'no-match' }
    } catch {
      return { allowed: false, reason: 'robots-unreachable' }
    } finally {
      clearTimeout(timer)
    }
  }

  async function fetchPublicPage (targetUrl) {
    await assertNetwork('公开页抓取')
    const parsed = new URL(targetUrl)
    if (!/^https?:$/.test(parsed.protocol)) throw new StudyError(400, 'bad-url', '只支持 http/https 链接')
    const robots = await robotsAllows(targetUrl)
    if (!robots.allowed) throw new StudyError(403, 'robots-denied', '目标站点 robots.txt 不允许抓取（' + robots.reason + '），请改为复制正文粘贴导入')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(targetUrl, {
        signal: controller.signal,
        headers: { 'user-agent': IMPORT_UA, accept: 'text/html,application/xhtml+xml,text/plain' },
        redirect: 'follow',
      })
      if (!response.ok) throw new StudyError(502, 'fetch-failed', '抓取失败：HTTP ' + response.status)
      const type = String(response.headers.get('content-type') || '')
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length > 3 * 1024 * 1024) throw new StudyError(413, 'too-large', '页面过大（>3MB），请复制正文粘贴导入')
      const raw = buffer.toString('utf8')
      const text = /html|xml/i.test(type) ? htmlToText(raw) : raw
      const bv = (targetUrl.match(/BV[0-9A-Za-z]{10}/) || [])[0]
      if (bv) {
        try {
          const viewRes = await fetch('https://api.bilibili.com/x/web-interface/view?bvid=' + bv, { headers: { 'user-agent': IMPORT_UA } })
          const view = await viewRes.json()
          const desc = view && view.data && view.data.desc ? String(view.data.desc) : ''
          if (desc) return { text: text + '\n' + desc, robots, bvid: bv, note: 'B站公开接口：页面正文+视频简介' }
        } catch { /* 兜底失败不阻塞 */ }
      }
      return { text, robots, bvid: bv || null, note: /html|xml/i.test(type) ? '网页正文抽取' : '纯文本' }
    } finally {
      clearTimeout(timer)
    }
  }

  /** 预览/导入公开文本里的题：只处理用户给的链接或粘贴正文，注明来源。 */
  async function importQuestionsFromPublic (input = {}) {
    // R2-07：公开资料抓取/粘贴导入按用户决策默认停用；未经重新授权不得启用或扩展（含安全边界评审）
    const settings = await loadSettings()
    if (settings.allowPublicImport !== true) {
      throw new StudyError(403, 'public-import-disabled', '公开资料抓取已停用（用户决策 R2-07）。如需启用：显式设置 allowPublicImport=true，并先评审 URL 校验/重定向/内网与回环地址限制/响应体上限/robots 与站点条款等安全边界。')
    }
    const subject = String(input.subject || 'cs')
    const targetUrl = String(input.url || '').trim()
    const pasted = String(input.text || '').trim()
    if (targetUrl === '' && pasted === '') throw new StudyError(400, 'empty-source', '给一个公开链接，或把正文粘贴进来')
    let text = pasted
    let meta = { note: '粘贴文本' }
    let robots = null
    if (targetUrl !== '') {
      const fetched = await fetchPublicPage(targetUrl)
      text = fetched.text
      robots = fetched.robots
      meta = { note: (fetched.note || '公开网页') + ' ' + targetUrl, url: targetUrl }
    }
    const items = parseQuestionsFromText(text)
    const source = String(input.sourceNote || meta.note).slice(0, 200)
    if (input.apply === true && items.length > 0) {
      const saved = await addQuestions({ subject, items: items.map(item => ({ ...item, subject })), source: { note: source } })
      return {
        ok: true,
        applied: true,
        parsed: items.length,
        saved,
        robots,
        source,
        preview: items.slice(0, 5).map(item => ({ stem: item.stem.slice(0, 80), options: item.options.length, answer: item.answer })),
        line: '从公开文本解析 ' + items.length + ' 题，入库 ' + saved.added + ' 题（跳过重复 ' + saved.duplicates + '）',
      }
    }
    return {
      ok: true,
      applied: false,
      parsed: items.length,
      robots,
      source,
      preview: items.slice(0, 8).map(item => ({ stem: item.stem.slice(0, 100), options: item.options.length, answer: item.answer })),
      line: items.length === 0
        ? '没解析出题：需要「1. 题干 / A. 选项 / 答案：X」这种结构，或正文不是题目'
        : '解析出 ' + items.length + ' 题，确认后再点导入',
    }
  }

  async function addQuestions ({ subject, items, source } = {}) {
    const ctx = await ready()
    if (!Array.isArray(items) || items.length === 0) throw new StudyError(400, 'empty', '没有题目：items 至少一条')
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const seen = new Set(rows.map(row => row.hash))
    const stamp = Date.now()
    const added = []
    const duplicates = []
    const similar = []
    let dropped = 0
    for (let index = 0; index < items.length; index += 1) {
      const note = source && source.note ? String(source.note) : ''
      const shaped = questionShape({ ...items[index], subject: items[index].subject || subject, source: { note } })
      if (!shaped) { dropped += 1; continue }
      // P0：文章与题目分离——带 passageId 的题必须存在该文章；阅读题还要有可核对证据（完形靠空位上下文）
      if (shaped.passageId !== '') {
        const passages = await readJsonl(passagesFileOf(ctx.profileId))
        const passage = passages.find(item => item && item.id === shaped.passageId)
        if (!passage) throw new StudyError(400, 'unknown-passage', '没有这篇文章：' + shaped.passageId)
        if (shaped.kind !== 'cloze' && !shaped.evidence) throw new StudyError(400, 'missing-evidence', '带阅读文章的题必须给答案证据（paragraph + quote）')
        if (shaped.evidence) {
          const text = normalizeWhitespace(passage.text)
          const quote = normalizeWhitespace(shaped.evidence.quote)
          if (text.indexOf(quote) < 0) throw new StudyError(400, 'evidence-mismatch', '答案证据引用不在这篇文章里：' + quote.slice(0, 40))
        }
        // 题干没内嵌正文时自动带上文章正文，便于预览/试卷按文章分组打印
        if (!shaped.passage) shaped.passage = String(passage.text || '').slice(0, 4000)
      }
      // R2-01/R2-02：新题审核、来源核验、官方真题标签一律由服务端强制，不信任调用方传入字段
      const claimedOfficial = String(items[index].sourceType || '') === 'official_exam'
      if (!CALLER_SOURCE_TYPES.includes(shaped.sourceType) && !claimedOfficial) shaped.sourceType = 'unknown'
      shaped.audit = { answer: 'unreviewed', analysis: 'unreviewed', status: 'unreviewed' }
      shaped.sourceVerify = { status: 'unverified' }
      const callerEvidence = normalizeSourceEvidence(items[index].sourceEvidence || (items[index].sourceVerify && items[index].sourceVerify.evidence) || {})
      let storedNote = note
      if (claimedOfficial) {
        const missing = missingSourceEvidence(callerEvidence)
        if (missing.length === 0) {
          shaped.sourceType = 'official_exam'
          shaped.sourceVerify = { status: 'pending', evidence: callerEvidence, note: '官方真题来源证据齐全，待人工来源核验' }
          shaped.sourceMeta = shapeSourceMeta({ ...callerEvidence, title: callerEvidence.title, url: callerEvidence.url, fetchedAt: callerEvidence.fetchedAt, examYear: callerEvidence.examYear })
          storedNote = note || '官方真题（来源证据已随题提交，待人工核验）'
        } else {
          shaped.sourceType = 'unknown'
          storedNote = note + '（调用方声称官方真题但缺少来源证据：' + missing.join('、') + '；入库按来源待核实处理）'
        }
      } else if (shaped.sourceMeta && shaped.sourceMeta.url) {
        shaped.sourceVerify = { status: 'pending', note: '有来源链接，待人工核验' }
      }
      // 题目完整档案的独立校验标志：新题一律四项 false，由审核动作逐项置真
      shaped.validation = { contentChecked: false, answerChecked: false, sourceChecked: false, humanReviewed: false }
      // 去重哈希：题干 + 阅读材料。无材料时与旧算法一致（兼容存量数据）；同题干不同文章视为不同题
      const passagePart = shaped.passage ? '|' + normalizeStem(shaped.passage).slice(0, 80) : ''
      const hash = sha256(normalizeStem(shaped.stem) + passagePart).slice(0, 24)
      if (seen.has(hash)) {
        duplicates.push(shaped.stem.slice(0, 40))
        continue
      }
      seen.add(hash)
      // 四级查重（只报告不拦截）：一级完全重复、二级近似文字、三级词面向量、四级跨试卷历史
      const dup = classifyDuplicate({ ...shaped, hash }, rows, await readJsonl(paperFileOf(ctx.profileId)))
      for (const hit of dup.hits) {
        if (similar.length >= 5) break
        if (hit.level === 1) continue
        similar.push({ ...hit, level: hit.level })
      }
      // sourceMeta.title 与迁移逻辑一致：没有显式标题时回填来源备注
      const sourceMeta = shapeSourceMeta(shaped.sourceMeta && shaped.sourceMeta.title ? shaped.sourceMeta : { title: note || null })
      added.push({
        id: 'q_' + stamp.toString(36) + '_' + index,
        ...shaped,
        sourceMeta,
        validation: shaped.validation,
        hash,
        version: 1,
        source: {
          paperId: source && source.paperId ? String(source.paperId) : null,
          note: storedNote,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    }
    if (added.length > 0) {
      await writeJsonl(file, [...rows, ...added])
      for (const row of added) {
        await appendQuestionHistory(ctx.profileId, {
          questionId: row.id,
          version: 1,
          action: 'create',
          by: 'import',
          at: row.createdAt,
          sourceType: row.sourceType,
        })
      }
    }
    return {
      ok: true,
      added: added.length,
      duplicates: duplicates.length,
      dropped,
      similar,
      ids: added.map(row => row.id),
      line: '入库 ' + added.length + ' 题'
        + (duplicates.length > 0 ? '，跳过完全重复 ' + duplicates.length + ' 题' : '')
        + (dropped > 0 ? '，跳过不完整 ' + dropped + ' 题（题干为空或结构不完整，未写入）' : '')
        + (similar.length > 0 ? '，注意疑似近似重复 ' + similar.length + ' 题（可去题库核对）' : ''),
    }
  }

  /**
   * P0：阅读文章独立存储（Passage）。文章与题目分离、可多题共用；
   * 文章正文按空行切段并生成 paragraphMap，供答案证据引用段落号。
   */
  async function addPassage ({ title, text, genre, level, topic, language, sourceMeta } = {}) {
    const ctx = await ready()
    const body = String(text || '').trim()
    if (body === '') throw new StudyError(400, 'missing-text', '文章正文不能为空')
    if (body.length > 20000) throw new StudyError(400, 'text-too-long', '文章正文过长（>20000 字符），请拆分')
    if (normalizeWhitespace(body).length < 40) throw new StudyError(400, 'text-too-short', '文章太短，至少约 40 个字符')
    const file = passagesFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const sha = sha256(normalizeWhitespace(body)).slice(0, 16)
    const existed = rows.find(row => row && sha256(normalizeWhitespace(row.text)).slice(0, 16) === sha)
    if (existed) return { ok: true, duplicate: true, passage: existed, line: '同样文章已存在：' + existed.id }
    const paragraphs = body.split(/\n{2,}/).map(item => item.trim()).filter(Boolean)
    const row = {
      id: 'psg_' + Date.now().toString(36) + '_' + String(Math.floor(Math.random() * 1000)).padStart(3, '0'),
      version: 1,
      title: String(title || '').trim() || ('阅读文章 ' + new Date().toISOString().slice(0, 10)),
      text: body,
      language: String(language || 'en'),
      wordCount: body.split(/\s+/).filter(Boolean).length,
      paraCount: paragraphs.length,
      genre: String(genre || ''),
      level: String(level || ''),
      topic: String(topic || ''),
      paragraphMap: paragraphs.map((item, index) => ({ index: index + 1, text: item })),
      sourceMeta: shapeSourceMeta(sourceMeta),
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    await writeJsonl(file, [...rows, row])
    return { ok: true, passage: row, line: '已存文章 ' + row.id + '（' + row.wordCount + ' 词，' + row.paraCount + ' 段）' }
  }

  async function listPassages ({ q } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(passagesFileOf(ctx.profileId))
    const keyword = String(q || '').trim().toLowerCase()
    const items = keyword === ''
      ? rows
      : rows.filter(row => (String(row.title || '') + ' ' + String(row.text || '')).toLowerCase().indexOf(keyword) >= 0)
    return {
      ok: true,
      total: rows.length,
      items: items.slice(-100).reverse(),
      line: rows.length === 0 ? '还没有阅读文章' : '文章库共 ' + rows.length + ' 篇',
    }
  }

  /** P0-2：题库 schema 迁移（只加字段，不删题）。apply=false 只出报告。 */
  async function migrateQuestions ({ apply = false } = {}) {
    const ctx = await ready()
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const next = rows.map(row => {
      const note = row.source && row.source.note ? row.source.note : ''
      const sourceType = SOURCE_TYPES.includes(row.sourceType) ? row.sourceType : inferSourceType(note)
      return {
        ...row,
        sourceType,
        sourceMeta: shapeSourceMeta(row.sourceMeta || { title: note || null }),
        sourceVerify: shapeSourceVerify(row.sourceVerify),
        audit: shapeAudit(row.audit),
        points: row.points === undefined ? null : row.points,
      }
    })
    const byType = {}
    let missingSource = 0
    let unreviewed = 0
    let officialClaimWithoutEvidence = 0
    let legacyReviewed = 0
    for (const row of next) {
      byType[row.sourceType] = (byType[row.sourceType] || 0) + 1
      if (!row.sourceMeta || !row.sourceMeta.title) missingSource += 1
      if (!row.audit || row.audit.status !== 'reviewed') unreviewed += 1
      if (row.sourceType === 'official_exam' && (!row.sourceVerify || row.sourceVerify.status !== 'verified')) officialClaimWithoutEvidence += 1
      if (row.audit && row.audit.status === 'reviewed') legacyReviewed += 1
    }
    let backup = null
    if (apply === true) {
      backup = file + '.bak-' + Date.now()
      await fs.copyFile(file, backup)
      await writeJsonl(file, next)
    }
    return {
      ok: true,
      dryRun: apply !== true,
      total: rows.length,
      byType,
      missingSource,
      unreviewed,
      officialClaimWithoutEvidence,
      legacyReviewed,
      backup,
      line: (apply === true ? '已迁移 ' : '预演：') + rows.length + ' 题 · 类型分布 ' + JSON.stringify(byType)
        + ' · 内容未审核 ' + unreviewed
        + ' · 官方声明未核验 ' + officialClaimWithoutEvidence
        + (legacyReviewed > 0 ? ' · 历史已审核 ' + legacyReviewed : '')
        + (backup ? ' · 备份 ' + backup : ''),
    }
  }

  // R2-10：人工复核队列的风险排序——官方声明待核验 > 用户上传 > 来源未知 > 公开练习 > AI 原创
  const REVIEW_RISK = { pending: 4, user_uploaded: 3, unknown: 2, public_practice: 1, ai_generated: 0 }
  function reviewRiskOf (row) {
    const verify = row.sourceVerify && row.sourceVerify.status ? row.sourceVerify.status : 'unverified'
    if (verify === 'pending') return REVIEW_RISK.pending
    return REVIEW_RISK[row.sourceType] ?? 2
  }

  async function listQuestions ({ subject, point, q, limit = 200, audit, sourceType, verify, sort, compact, fields } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    const passages = await readJsonl(passagesFileOf(ctx.profileId))
    const qualityMap = buildQualityMap(rows, passages)
    const keyword = String(q || '').trim().toLowerCase()
    const filtered = rows.filter(row => {
      if (subject && row.subject !== subject) return false
      if (point && String(row.point || '').indexOf(point) < 0) return false
      if (audit && (row.audit && row.audit.status ? row.audit.status : 'unreviewed') !== audit) return false
      if (sourceType && (row.sourceType || 'unknown') !== sourceType) return false
      if (verify && (row.sourceVerify && row.sourceVerify.status ? row.sourceVerify.status : 'unverified') !== verify) return false
      if (keyword === '') return true
      return (row.stem + ' ' + row.point + ' ' + row.answer).toLowerCase().indexOf(keyword) >= 0
    })
    const byPoint = new Map()
    const auditCounts = { unreviewed: 0, reviewed: 0, disputed: 0 }
    const sourceVerifyCounts = { unverified: 0, pending: 0, verified: 0, rejected: 0 }
    const sourceTypeCounts = {}
    const lifecycleCounts = { practice: 0, pending: 0, eligible: 0, disabled: 0 }
    for (const row of rows) {
      const key = String(row.subject || '') + '|' + String(row.point || '（未标注）')
      byPoint.set(key, (byPoint.get(key) || 0) + 1)
      const status = row.audit && row.audit.status ? row.audit.status : 'unreviewed'
      auditCounts[status] = (auditCounts[status] || 0) + 1
      const verifyStatus = row.sourceVerify && row.sourceVerify.status ? row.sourceVerify.status : 'unverified'
      sourceVerifyCounts[verifyStatus] = (sourceVerifyCounts[verifyStatus] || 0) + 1
      const type = row.sourceType || 'unknown'
      sourceTypeCounts[type] = (sourceTypeCounts[type] || 0) + 1
      lifecycleCounts[questionLifecycle(row, qualityMap.get(row.id))] += 1
    }
    const sorted = sort === 'risk'
      ? filtered.slice().sort((left, right) => {
        const riskDiff = reviewRiskOf(right) - reviewRiskOf(left)
        if (riskDiff !== 0) return riskDiff
        return String(left.subject || '').localeCompare(String(right.subject || ''))
      })
      : filtered.slice(-Math.max(1, Math.min(Number(limit) || 200, 1000))).reverse()
    return {
      ok: true,
      total: rows.length,
      shown: Math.min(filtered.length, Math.max(1, Math.min(Number(limit) || 200, 1000))),
      items: sorted.slice(0, Math.max(1, Math.min(Number(limit) || 200, 1000))).map(row => {
        const item = {
          ...row,
          sourceVerify: row.sourceVerify && row.sourceVerify.status ? row.sourceVerify : { status: 'unverified' },
          validation: questionView(row).validation,
          lifecycle: questionLifecycle(row, qualityMap.get(row.id)),
          quality: qualityMap.get(row.id) || evaluateQuestionQuality(row, { rows }),
        }
        // ROI-6：列表字段白名单——只带列表页真正要用的字段；答案/解析/正文/证据/校验原始 JSON 一律不下发
        if (fields === 'list') {
          return {
            id: row.id,
            subject: row.subject,
            point: row.point,
            kind: row.kind,
            chapter: row.chapter || '',
            stem: row.stem,
            version: row.version,
            lifecycle: item.lifecycle,
            audit: item.audit,
            sourceType: item.sourceType,
            sourceVerify: item.sourceVerify,
            validation: item.validation,
            quality: item.quality,
            hasPassage: Boolean(String(row.passage || '').trim()) || Boolean(row.passageId),
            points: row.points,
            updatedAt: row.updatedAt,
          }
        }
        if (!flagOn(compact)) return item
        // compact 精简——正文/证据/校验原始 JSON 不下发，passage 只留 hasPassage 布尔位；quality 摘要保留
        const { passage, evidence, math, tech, code, ...rest } = item
        return { ...rest, hasPassage: Boolean(String(passage || '').trim()) || Boolean(item.passageId) }
      }),
      sort: sort === 'risk' ? 'risk' : 'recent',
      points: [...byPoint.entries()].map(([key, count]) => {
        const [subjectKey, pointKey] = key.split('|')
        return { subject: subjectKey, point: pointKey, count }
      }).sort((left, right) => right.count - left.count),
      auditCounts,
      sourceVerifyCounts,
      sourceTypeCounts,
      lifecycleCounts,
      qualityCounts: summarizeQuality(qualityMap),
      line: rows.length === 0 ? '题库还是空的' : '题库共 ' + rows.length + ' 题',
    }
  }

  /** ROI-6：GET /questions?id= 按需取单题完整字段（passage/evidence/math/tech/code 原文），供编辑/详情；不存在 404。 */
  async function getQuestion ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id ?? '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少题目 id')
    const [rows, passages] = await Promise.all([
      readJsonl(questionsFileOf(ctx.profileId)),
      readJsonl(passagesFileOf(ctx.profileId)),
    ])
    const row = rows.find(item => item && item.id === wanted)
    if (!row) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    const quality = evaluateQuestionQuality(row, {
      passageMap: new Map(passages.filter(item => item && item.id).map(item => [item.id, item])),
      rows,
    })
    return {
      ok: true,
      item: {
        ...row,
        sourceVerify: row.sourceVerify && row.sourceVerify.status ? row.sourceVerify : { status: 'unverified' },
        validation: questionView(row).validation,
        lifecycle: questionLifecycle(row, quality),
        quality,
      },
    }
  }

  // ── P3-2 题目/试卷 JSON/CSV 导入导出 ───────────────────────────────────
  // 导出保留来源/评分/rubric/数学/计算机/C 语言/媒体关联字段；导入重新走服务端
  // 校验与去重，内容审核与来源核验一律重置（不信任导入文件里的 reviewed/verified）。
  async function exportQuestions ({ format = 'json' } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    if (rows.length === 0) throw new StudyError(400, 'empty-bank', '题库还是空的，没有可导出的题')
    const fmt = TRANSFER_FORMATS.includes(format) ? format : 'json'
    const now = new Date()
    const stamp = isoDay(0).replace(/-/g, '') + '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0')
    const dir = path.join(ctx.libraryRoot, '导出')
    await ensureDir(dir)
    const file = path.join(dir, '题目-' + stamp + '.' + fmt)
    await fs.writeFile(file, fmt === 'csv' ? questionsCsv(rows) : JSON.stringify(rows, null, 2), 'utf8')
    const relative = toPosix(path.relative(ctx.libraryRoot, file))
    return { ok: true, format: fmt, count: rows.length, file: relative, line: '已导出 ' + rows.length + ' 题（' + fmt.toUpperCase() + '）→ ' + relative }
  }

  async function exportPapers ({ format = 'json' } = {}) {
    const ctx = await ready()
    const rows = await listRows(paperFileOf(ctx.profileId))
    if (rows.length === 0) throw new StudyError(400, 'empty-papers', '还没有试卷记录，没有可导出的试卷')
    const fmt = TRANSFER_FORMATS.includes(format) ? format : 'json'
    const now = new Date()
    const stamp = isoDay(0).replace(/-/g, '') + '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0')
    const dir = path.join(ctx.libraryRoot, '导出')
    await ensureDir(dir)
    const file = path.join(dir, '试卷-' + stamp + '.' + fmt)
    await fs.writeFile(file, fmt === 'csv' ? papersCsv(rows) : JSON.stringify(rows, null, 2), 'utf8')
    const relative = toPosix(path.relative(ctx.libraryRoot, file))
    return { ok: true, format: fmt, count: rows.length, file: relative, line: '已导出 ' + rows.length + ' 张试卷（' + fmt.toUpperCase() + '）→ ' + relative }
  }

  /**
   * 导入题目：支持 JSON（数组或 {items:[]}）与 CSV。
   * apply=false 只做校验/去重预演；apply=true 逐题走 addQuestions（审核/来源核验重置）。
   */
  async function importQuestions ({ format = 'json', text, filePath, apply = false } = {}) {
    const ctx = await ready()
    const fmt = TRANSFER_FORMATS.includes(format) ? format : 'json'
    let raw = String(text || '')
    if (raw.trim() === '' && typeof filePath === 'string' && filePath.trim() !== '') {
      const absolute = path.resolve(filePath.trim())
      raw = await fs.readFile(absolute, 'utf8').catch(() => { throw new StudyError(404, 'file-not-found', '导入文件读不到：' + absolute) })
    }
    if (raw.trim() === '') throw new StudyError(400, 'empty-import', '导入内容为空：给 text 或 filePath')
    let records = []
    if (fmt === 'csv') {
      const table = parseCsvTable(raw)
      if (table.length < 2) throw new StudyError(400, 'empty-import', 'CSV 至少要有表头 + 一行数据')
      const headers = table[0].map(cell => String(cell || '').trim())
      records = table.slice(1).map(cells => {
        const row = {}
        headers.forEach((key, index) => { if (key !== '') row[key] = cells[index] === undefined ? '' : cells[index] })
        return row
      })
    } else {
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch (error) {
        throw new StudyError(400, 'bad-json', 'JSON 解析失败：' + String(error && error.message || error).slice(0, 80))
      }
      records = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : [])
    }
    if (records.length === 0) throw new StudyError(400, 'empty-import', '没有可导入的题目')
    const bank = await readJsonl(questionsFileOf(ctx.profileId))
    const seen = new Set(bank.map(row => row && row.hash).filter(Boolean))
    const passages = await readJsonl(passagesFileOf(ctx.profileId))
    const passageMap = new Map(passages.filter(item => item && item.id).map(item => [item.id, item]))
    const errors = []
    const valid = []
    let duplicates = 0
    let officialDemoted = 0
    const decodeField = (value) => {
      if (value === undefined || value === null || value === '') return undefined
      if (typeof value === 'object') return value
      try { return JSON.parse(value) } catch { throw new Error('结构化字段不是合法 JSON') }
    }
    for (let index = 0; index < records.length; index += 1) {
      try {
        const record = records[index] && typeof records[index] === 'object' ? records[index] : {}
        const item = {
          stem: record.stem,
          subject: record.subject,
          point: record.point,
          kind: record.kind,
          difficulty: record.difficulty,
          points: record.points,
          blank: record.blank,
          options: decodeField(record.options),
          answer: record.answer,
          analysis: record.analysis,
          passageId: record.passageId,
          evidence: decodeField(record.evidence),
          rubric: decodeField(record.rubric),
          math: decodeField(record.math),
          tech: decodeField(record.tech),
          code: decodeField(record.code),
          sourceType: record.sourceType,
          sourceMeta: decodeField(record.sourceMeta),
        }
        const shaped = questionShape(item)
        if (!shaped) throw new Error('题干为空')
        if (shaped.passageId !== '') {
          const passage = passageMap.get(shaped.passageId)
          if (!passage) throw new Error('关联文章不存在：' + shaped.passageId)
          if (shaped.kind !== 'cloze' && !shaped.evidence) throw new Error('阅读题缺少答案证据（paragraph + quote）')
          if (shaped.evidence) {
            const quote = normalizeWhitespace(shaped.evidence.quote)
            if (normalizeWhitespace(passage.text).indexOf(quote) < 0) throw new Error('答案证据不在文章里：' + quote.slice(0, 30))
          }
          // 与 addQuestions 一致：没内嵌正文时自动带文章正文，保证去重哈希一致
          if (!shaped.passage) shaped.passage = String(passage.text || '').slice(0, 4000)
        }
        const passagePart = shaped.passage ? '|' + normalizeStem(shaped.passage).slice(0, 80) : ''
        const hash = sha256(normalizeStem(shaped.stem) + passagePart).slice(0, 24)
        if (seen.has(hash)) { duplicates += 1; continue }
        seen.add(hash)
        if (String(shaped.sourceType) === 'official_exam') officialDemoted += 1
        valid.push({ ...item, subject: shaped.subject, hash })
      } catch (error) {
        errors.push({ row: index + 1, message: String(error && error.message || error).slice(0, 120) })
      }
    }
    let added = 0
    const ids = []
    if (apply === true) {
      for (const item of valid) {
        try {
          const result = await addQuestions({ subject: item.subject, items: [item], source: { note: '导入 ' + fmt.toUpperCase() + '（来源与审核需重新核验）' } })
          added += result.added
          ids.push(...result.ids)
        } catch (error) {
          errors.push({ row: '导入', message: String(error && error.message || error).slice(0, 120) })
        }
      }
    }
    return {
      ok: true,
      format: fmt,
      parsed: records.length,
      valid: valid.length,
      added: apply === true ? added : 0,
      duplicates,
      invalid: errors.length,
      officialDemoted,
      ids,
      errors: errors.slice(0, 10),
      preview: valid.slice(0, 5).map(item => ({ subject: item.subject, kind: item.kind, stem: String(item.stem || '').slice(0, 60), sourceType: item.sourceType || 'unknown' })),
      dryRun: apply !== true,
      line: '解析 ' + records.length + ' 条：可导入 ' + valid.length + '，重复 ' + duplicates + '，错误 ' + errors.length
        + (apply === true ? '，已导入 ' + added : '（预演，未写入）')
        + (officialDemoted > 0 ? '；' + officialDemoted + ' 条「官方真题」会降级为来源待核实' : ''),
    }
  }

  /** P2-1a：单题质量校验入口（页面「校验」按钮 / study_question_quality 工具）。 */  async function checkQuestionQuality ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const [rows, passages] = await Promise.all([
      readJsonl(questionsFileOf(ctx.profileId)),
      readJsonl(passagesFileOf(ctx.profileId)),
    ])
    const row = rows.find(item => item && item.id === wanted)
    if (!row) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    const quality = evaluateQuestionQuality(row, {
      passageMap: new Map(passages.filter(item => item && item.id).map(item => [item.id, item])),
      rows,
    })
    const lifecycle = questionLifecycle(row, quality)
    return {
      ok: true,
      id: wanted,
      subject: row.subject || '',
      kind: row.kind || '',
      checked: quality.checked,
      pass: quality.ok,
      issues: quality.issues,
      warnings: quality.warnings || [],
      rubric: Array.isArray(row.rubric) ? row.rubric : null,
      rubricTotal: Array.isArray(row.rubric) ? rubricTotal(row.rubric) : null,
      math: quality.math || null,
      tech: quality.tech || null,
      techText: quality.tech ? techText(quality.tech) : null,
      code: quality.code || null,
      codeText: quality.code ? codeEnvText(quality.code) : null,
      lifecycle,
      line: quality.checked
        ? '质量校验' + (quality.ok ? '通过' : '未过：' + quality.issues.map(item => item.message).join('；'))
          + ((quality.warnings || []).length > 0 ? '；提示：' + quality.warnings.map(item => item.message).join('；') : '')
          + '；生命周期 ' + QUESTION_LIFECYCLE_TEXT[lifecycle]
        : '该题型没有质量校验（英语阅读/完形/写作/翻译、数学计算/证明/填空才有）；生命周期 ' + QUESTION_LIFECYCLE_TEXT[lifecycle],
    }
  }

  async function removeQuestion ({ id } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const next = rows.filter(row => row.id !== wanted)
    if (next.length === rows.length) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    // 破坏性操作：删前自动备份（2.6 数据安全）
    const backup = file + '.bak-del-' + Date.now()
    await fs.copyFile(file, backup)
    await writeJsonl(file, next)
    return { ok: true, id: wanted, removed: 1, backup, line: '已删除题目 ' + wanted + '（已备份到 ' + backup.split(/[\\/]/).pop() + '）' }
  }

  function auditStatusLabel (audit) {
    const status = audit && typeof audit === 'object' ? audit.status : 'unreviewed'
    return { unreviewed: '未审核', reviewed: '已审核', disputed: '存疑' }[status] || '未审核'
  }

  /** 阅读材料分组：同一篇文章的题目连续排列（稳定排序），保证材料在预览/Word 里只打印一次。 */
  function groupByPassage (rows) {
    const order = new Map()
    for (const row of rows) {
      const key = String((row && row.passage) || '')
      if (!order.has(key)) order.set(key, order.size)
    }
    return rows.slice().sort((left, right) => {
      const a = order.get(String((left && left.passage) || '')) ?? 0
      const b = order.get(String((right && right.passage) || '')) ?? 0
      return a - b
    })
  }

  /** 题目变更历史（追加写，不覆盖）：创建/编辑/内容审核/来源核验都留痕。 */
  async function appendQuestionHistory (profileId, entry) {
    const file = questionHistoryFileOf(profileId)
    await ensureDir(path.dirname(file))
    await fs.appendFile(file, JSON.stringify(entry) + '\n', 'utf8')
  }

  function questionContentOf (row) {
    return [row.stem, JSON.stringify(row.options || []), row.answer, row.analysis, row.passage || ''].join('\u0000')
  }

  /** 编辑题目白名单字段；来源/审核/核验字段不允许经编辑接口修改（R2-01/02）。 */
  const QUESTION_EDIT_FIELDS = ['stem', 'subject', 'point', 'options', 'answer', 'analysis', 'kind', 'difficulty', 'passage', 'passageId', 'evidence', 'points', 'blank', 'rubric', 'math', 'tech', 'code']
  const QUESTION_EDIT_BLOCKED = ['sourceType', 'sourceMeta', 'sourceVerify', 'audit', 'version', 'hash', 'id']

  /**
   * P0-2b：答案/解析人工审核入口。
   * status: reviewed=整题确认（答案+解析都标已审核）、unreviewed=打回未审核、disputed=存疑。
   * 显式传 answer/analysis 可单独覆盖字段；reviewedAt/reviewedBy/note 记录审核轨迹。
   */
  async function reviewQuestion ({ id, answer, analysis, status, note } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    if (answer !== undefined && !['reviewed', 'unreviewed'].includes(answer)) throw new StudyError(400, 'bad-audit', 'answer 只能是 reviewed / unreviewed')
    if (analysis !== undefined && !['reviewed', 'unreviewed'].includes(analysis)) throw new StudyError(400, 'bad-audit', 'analysis 只能是 reviewed / unreviewed')
    if (status !== undefined && !['unreviewed', 'reviewed', 'disputed'].includes(status)) throw new StudyError(400, 'bad-audit', 'status 只能是 unreviewed / reviewed / disputed')
    if (answer === undefined && analysis === undefined && status === undefined) throw new StudyError(400, 'empty-audit', '至少给 status（unreviewed / reviewed / disputed）')
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row && row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    const current = shapeAudit(rows[index].audit)
    const nextAudit = {
      ...current,
      answer: answer !== undefined ? answer : current.answer,
      analysis: analysis !== undefined ? analysis : current.analysis,
      status: status !== undefined ? status : current.status,
    }
    // 整体状态联动（只作用于未显式传的字段）：标已审核 = 答案+解析都确认；标未审核/存疑 = 打回未确认（保留 reviewedAt 轨迹）
    if (status === 'reviewed') {
      if (answer === undefined) nextAudit.answer = 'reviewed'
      if (analysis === undefined) nextAudit.analysis = 'reviewed'
    }
    if (status === 'unreviewed' || status === 'disputed') {
      if (answer === undefined) nextAudit.answer = 'unreviewed'
      if (analysis === undefined) nextAudit.analysis = 'unreviewed'
    }
    // R2-03：只有答案与解析都审核通过，总体内容状态才允许是「已审核」
    if (nextAudit.status === 'reviewed' && (nextAudit.answer !== 'reviewed' || nextAudit.analysis !== 'reviewed')) {
      throw new StudyError(400, 'inconsistent-audit', '内容审核「已审核」要求答案和解析都已审核（answer=' + nextAudit.answer + ', analysis=' + nextAudit.analysis + '）')
    }
    // P0：独立文章的阅读题必须带段落证据才能标记已审核（任务书 5.3：没有文本依据的题不得通过审核）
    //     完形题以空位上下文为准（第几空 + 答案 + 解析），不要求 evidence。
    if (rows[index].passageId && rows[index].kind !== 'cloze' && nextAudit.status === 'reviewed' && (!rows[index].evidence || !rows[index].evidence.quote)) {
      throw new StudyError(400, 'missing-evidence', '阅读题缺少答案证据（段落号+原文引用），不能标记为已审核')
    }
    // P2-1a：英语阅读/完形质量闸门——先校验，未过不允许「已审核」（否则会进入可正式组卷）
    if (nextAudit.status === 'reviewed') {
      const passages = await readJsonl(passagesFileOf(ctx.profileId))
      const passageMap = new Map(passages.filter(item => item && item.id).map(item => [item.id, item]))
      const quality = evaluateQuestionQuality(rows[index], { passageMap, rows })
      if (quality.checked && !quality.ok) {
        const code = quality.label === '数学' ? 'math-quality' : quality.label === '计算机' ? 'tech-quality' : quality.label === 'C语言' ? 'code-quality' : 'english-quality'
        const prefix = quality.label === '数学'
          ? '数学题独立校验未通过'
          : quality.label === '计算机'
            ? '计算机题版本/依据校验未通过'
            : quality.label === 'C语言'
              ? 'C 语言代码题环境/用例校验未通过'
              : '英语题型质量校验未通过'
        throw new StudyError(400, code, prefix + '，不能标记已审核：' + quality.issues.map(item => item.message).join('；'))
      }
    }
    nextAudit.reviewedAt = new Date().toISOString()
    nextAudit.reviewedBy = 'manual'
    if (note !== undefined) nextAudit.note = String(note).slice(0, 200)
    const at = new Date().toISOString()
    const previousValidation = questionView(rows[index]).validation
    const updated = {
      ...rows[index],
      audit: nextAudit,
      validation: {
        ...previousValidation,
        answerChecked: nextAudit.answer === 'reviewed' && nextAudit.analysis === 'reviewed',
        contentChecked: nextAudit.status === 'reviewed',
        humanReviewed: nextAudit.status === 'reviewed',
      },
      updatedAt: at,
    }
    rows[index] = updated
    await writeJsonl(file, rows)
    await appendQuestionHistory(ctx.profileId, {
      questionId: wanted,
      version: Number(rows[index].version || 1),
      action: 'review',
      by: 'manual',
      at,
      audit: nextAudit,
    })
    return { ok: true, id: wanted, audit: nextAudit, line: '题目 ' + wanted + ' → ' + auditStatusLabel(nextAudit) + (nextAudit.note ? '（' + nextAudit.note + '）' : '') }
  }

  /**
   * P0-3：编辑题目 = 生成新版本（历史卷保存的是快照，不随编辑变化）。
   * 来源/审核/核验字段不允许经编辑接口修改（必须走 reviewQuestion / reviewSource）；
   * 题干/选项/答案/解析/材料变化后，内容审核自动打回未审核，需要重新人工审核。
   */
  /**
   * P0-6：手工调整题库生命周期（只能在 可练习 / 待审核 / 停用 之间；
   * 「可正式组卷」只能由内容审核 + 来源合规自动产生，不能手工升高）。
   */
  async function setQuestionLifecycle ({ id, status } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const nextStatus = String(status || '').trim()
    if (!QUESTION_MANUAL_STATUS.includes(nextStatus)) {
      throw new StudyError(400, 'bad-lifecycle', 'status 只能是 practice / pending / disabled（可正式组卷只能由审核自动产生）')
    }
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row && row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    const row = { ...rows[index] }
    if (nextStatus === 'practice') delete row.lifecycle
    else row.lifecycle = nextStatus
    row.updatedAt = new Date().toISOString()
    rows[index] = row
    await writeJsonl(file, rows)
    // P2-1a：返回的生效生命周期要带上质量闸门结果，并说明未过原因
    const passages = await readJsonl(passagesFileOf(ctx.profileId))
    const quality = evaluateQuestionQuality(row, { passageMap: new Map(passages.filter(item => item && item.id).map(item => [item.id, item])), rows })
    const lifecycle = questionLifecycle(row, quality)
    const qualityNote = quality.checked && !quality.ok
      ? '（质量校验未过，不能进入可正式组卷：' + quality.issues.map(item => item.message).join('；') + '）'
      : ''
    await logEvent('question.lifecycle', {
      subject: row.subject, point: row.point, entityType: 'question', entityId: wanted,
      result: nextStatus + '（' + QUESTION_LIFECYCLE_TEXT[lifecycle] + '）', source: 'bank',
    })
    const view = await listQuestions({ limit: 1 })
    return {
      ok: true,
      id: wanted,
      lifecycle,
      quality,
      counts: view.lifecycleCounts,
      line: '题目 ' + wanted + ' 生命周期：' + QUESTION_LIFECYCLE_TEXT[lifecycle] + qualityNote,
    }
  }

  async function editQuestion ({ id, ...patch } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row && row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    const row = rows[index]
    for (const key of QUESTION_EDIT_BLOCKED) {
      if (Object.prototype.hasOwnProperty.call(patch, key) && key !== 'version' && key !== 'hash' && key !== 'id') {
        throw new StudyError(400, 'immutable-field', '字段 ' + key + ' 不能通过编辑接口修改（来源/审核请走核验或审核接口）')
      }
    }
    const provided = QUESTION_EDIT_FIELDS.filter(key => Object.prototype.hasOwnProperty.call(patch, key))
    if (provided.length === 0) throw new StudyError(400, 'empty-edit', '没有可修改的字段：' + QUESTION_EDIT_FIELDS.join(' / '))
    const candidate = { ...row }
    for (const key of provided) candidate[key] = patch[key]
    const shaped = questionShape(candidate)
    if (!shaped) throw new StudyError(400, 'bad-question', '编辑后题干为空，拒绝保存')
    if (shaped.passageId !== '') {
      const passages = await readJsonl(passagesFileOf(ctx.profileId))
      const passage = passages.find(item => item && item.id === shaped.passageId)
      if (!passage) throw new StudyError(400, 'unknown-passage', '没有这篇文章：' + shaped.passageId)
      if (shaped.kind !== 'cloze' && !shaped.evidence) throw new StudyError(400, 'missing-evidence', '带阅读文章的题必须给答案证据（paragraph + quote）')
      if (shaped.evidence && normalizeWhitespace(passage.text).indexOf(normalizeWhitespace(shaped.evidence.quote)) < 0) {
        throw new StudyError(400, 'evidence-mismatch', '答案证据引用不在这篇文章里：' + shaped.evidence.quote.slice(0, 40))
      }
      if (!shaped.passage) shaped.passage = String(passage.text || '').slice(0, 4000)
    }
    const stable = value => JSON.stringify(value === undefined ? null : value)
    const changed = provided.filter(key => stable(row[key]) !== stable(shaped[key]))
    if (changed.length === 0) throw new StudyError(400, 'no-change', '字段值与当前一致，未生成新版本')
    const contentChanged = changed.some(key => ['stem', 'options', 'answer', 'analysis', 'passage', 'kind', 'blank', 'rubric', 'math', 'tech', 'code'].includes(key))
    const before = {}
    const after = {}
    for (const key of changed) {
      before[key] = row[key] === undefined ? null : row[key]
      after[key] = shaped[key] === undefined ? null : shaped[key]
    }
    const version = Number(row.version || 1) + 1
    const at = new Date().toISOString()
    const nextAudit = contentChanged ? { answer: 'unreviewed', analysis: 'unreviewed', status: 'unreviewed' } : shapeAudit(row.audit)
    const updated = { ...row, ...shaped, version, audit: nextAudit, updatedAt: at }
    // questionShape 对空 rubric/math 返回 undefined（不写空字段）；编辑时显式清空要真的删掉
    if (provided.includes('rubric') && !shaped.rubric) delete updated.rubric
    if (provided.includes('math') && !shaped.math) delete updated.math
    if (provided.includes('tech') && !shaped.tech) delete updated.tech
    if (provided.includes('code') && !shaped.code) delete updated.code
    rows[index] = updated
    await writeJsonl(file, rows)
    await appendQuestionHistory(ctx.profileId, {
      questionId: wanted,
      version,
      action: 'edit',
      by: 'manual',
      at,
      changed,
      before,
      after,
      auditReset: contentChanged,
    })
    return {
      ok: true,
      id: wanted,
      version,
      changed,
      auditReset: contentChanged,
      audit: nextAudit,
      line: '题目 ' + wanted + ' 已更新为 v' + version + '（改 ' + changed.join('/') + '）' + (contentChanged ? '，内容审核已重置为未审核' : ''),
    }
  }

  function sourceVerifyLabel (status) {
    return { unverified: '未核验', pending: '待核验', verified: '已核验', rejected: '已拒绝' }[status] || '未核验'
  }

  /**
   * R2-01/R2-03：人工来源核验（来源真实性与内容审核分离）。
   * 只有 verified 才允许把题目升为 official_exam；证据不完整直接拒绝；每次核验都写历史。
   */
  async function reviewSource ({ id, status, evidence, note, official = false } = {}) {
    const ctx = await ready()
    const wanted = String(id || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-id', '缺少 id')
    if (status !== undefined && !SOURCE_VERIFY_STATUS.includes(status)) throw new StudyError(400, 'bad-status', 'status 只能是 unverified / pending / verified / rejected')
    const final = status || 'pending'
    if (official === true && final !== 'verified') throw new StudyError(400, 'verify-required', '升为官方真题必须先完成来源核验（status=verified）')
    const file = questionsFileOf(ctx.profileId)
    const rows = await readJsonl(file)
    const index = rows.findIndex(row => row && row.id === wanted)
    if (index < 0) throw new StudyError(404, 'not-found', '没有这道题：' + wanted)
    const row = rows[index]
    const current = shapeSourceVerify(row.sourceVerify)
    const normalized = normalizeSourceEvidence(evidence)
    let nextType = row.sourceType || 'unknown'
    if (final === 'verified') {
      const missing = missingSourceEvidence(normalized)
      if (missing.length > 0) throw new StudyError(400, 'evidence-incomplete', '来源核验证据不完整：缺 ' + missing.join('、'))
      if (official === true) nextType = 'official_exam'
    } else if (nextType === 'official_exam') {
      // 来源被撤回/驳回/待定时，不得继续标记为官方真题
      nextType = 'unknown'
    }
    const at = new Date().toISOString()
    const entry = { status: final, by: 'manual', at, note: note ? String(note).slice(0, 200) : '' }
    if (final === 'verified') entry.evidence = normalized
    const history = Array.isArray(current.history) ? current.history.slice(-19) : []
    const nextVerify = {
      status: final,
      by: 'manual',
      at,
      history: [...history, entry],
    }
    if (note !== undefined) nextVerify.note = String(note).slice(0, 200)
    if (final === 'verified') nextVerify.evidence = normalized
    const updated = {
      ...row,
      sourceType: nextType,
      sourceVerify: nextVerify,
      validation: { ...questionView(row).validation, sourceChecked: final === 'verified' },
      updatedAt: at,
    }
    rows[index] = updated
    await writeJsonl(file, rows)
    await appendQuestionHistory(ctx.profileId, {
      questionId: wanted,
      version: Number(updated.version || 1),
      action: 'verify-source',
      by: 'manual',
      at,
      status: final,
      sourceType: nextType,
      evidence: final === 'verified' ? normalized : null,
    })
    return {
      ok: true,
      id: wanted,
      sourceType: nextType,
      sourceVerify: nextVerify,
      line: '题目 ' + wanted + ' 来源 → ' + sourceVerifyLabel(final) + (nextType === 'official_exam' ? '（官方真题已核验）' : ''),
    }
  }


  /** 从本机文件夹批量登记资料（用户在网盘客户端下好文件后，直接指这个目录）。 */
  async function importResourceFolder (input = {}) {
    const ctx = await ready()
    let rawDir = String(input.dir || '').trim()
    if (rawDir === '') {
      const settings = await loadSettings()
      rawDir = String(settings.studyFolder || '')
      if (rawDir === '') throw new StudyError(400, 'missing-dir', '先设置「学习文件夹」，只从它读取资料')
    }
    const dir = path.resolve(rawDir)
    const stat = await fs.stat(dir).catch(() => null)
    if (!stat || !stat.isDirectory()) throw new StudyError(404, 'no-dir', '这个路径不是文件夹：' + dir)

    const extensions = new Set(['.pdf', '.docx', '.doc', '.md', '.txt', '.epub', '.pptx', '.xlsx', '.jpg', '.jpeg', '.png'])
    const maxFiles = Math.max(1, Math.min(Number(input.limit) || 100, 500))
    const depth = Math.max(0, Math.min(Number(input.depth) || 2, 4))
    const collected = []

    async function walk (current, level) {
      if (collected.length >= maxFiles) return
      const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (collected.length >= maxFiles) return
        if (entry.name.startsWith('.')) continue
        const full = path.join(current, entry.name)
        if (entry.isDirectory()) {
          if (level < depth) await walk(full, level + 1)
          continue
        }
        const ext = path.extname(entry.name).toLowerCase()
        if (!extensions.has(ext)) continue
        const info = await fs.stat(full).catch(() => null)
        collected.push({ path: full, name: entry.name, bytes: info ? info.size : 0 })
      }
    }

    await walk(dir, 0)
    if (collected.length === 0) {
      return { ok: true, added: 0, skipped: 0, items: [], line: '这个文件夹里没找到可登记的资料（支持 pdf/docx/md/txt/epub/ppt/xlsx/图片）' }
    }

    const rows = await listRows(resourcesFileOf(ctx.profileId))
    const known = new Set(rows.map(row => String(row.sourcePath || '').toLowerCase().replace(/\\/g, '/')).filter(Boolean))
    let added = 0
    let skipped = 0
    const created = []
    for (const file of collected) {
      const key = file.path.toLowerCase().replace(/\\/g, '/')
      if (known.has(key)) { skipped += 1; continue }
      known.add(key)
      const record = {
        id: makeId('r', [...rows, ...created]),
        title: path.basename(file.name, path.extname(file.name)),
        subject: typeof input.subject === 'string' && input.subject !== '' ? input.subject : null,
        file: null,
        sourcePath: file.path,
        external: true,
        bytes: file.bytes,
        pages: 0,
        summary: '',
        tags: [],
        addedAt: new Date().toISOString(),
      }
      created.push(record)
      added += 1
    }
    for (const record of created) await addRow(resourcesFileOf(ctx.profileId), record)
    return {
      ok: true,
      dir,
      added,
      skipped,
      items: created.map(row => ({ id: row.id, title: row.title, bytes: row.bytes })),
      line: '从 ' + dir + ' 登记 ' + added + ' 份资料' + (skipped > 0 ? '（已存在跳过 ' + skipped + '）' : ''),
    }
  }

  /** 蓝图统一从 lib/blueprints.js 读取；档案可用 exam.blueprintId 绑定（含年份/考纲版本）。 */
  function blueprintsList () {
    return Object.values(EXAM_BLUEPRINTS).map(blueprint => ({
      id: blueprint.id, label: blueprint.label, school: blueprint.school,
      examYear: blueprint.examYear, syllabusVersion: blueprint.syllabusVersion, total: blueprint.total,
    }))
  }

  function blueprintOf (profile) {
    const key = (profile && profile.exam && (profile.exam.blueprintId || profile.exam.blueprint)) || DEFAULT_BLUEPRINT_ID
    const blueprint = EXAM_BLUEPRINTS[key] || EXAM_BLUEPRINTS[DEFAULT_BLUEPRINT_ID]
    return { ok: true, ...blueprint, plannedTotal: blueprint.subjects.reduce((sum, subject) => sum + subject.full, 0) }
  }

  function escapeHtml (value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }

  /** 按考纲蓝图在插件内直接组卷：抽本地题库 → 出 Word → 返回预览地址；缺题位明确标出，不调模型。 */
  async function generateExamPaper (input = {}) {
    const ctx = await ready()
    const blueprint = blueprintOf(ctx.profile)
    const wantedSubjects = Array.isArray(input.subjects) && input.subjects.length > 0
      ? new Set(input.subjects.map(String))
      : (typeof input.subject === 'string' && input.subject !== '' ? new Set([input.subject]) : null)
    const chosen = wantedSubjects ? blueprint.subjects.filter(subject => wantedSubjects.has(subject.key)) : blueprint.subjects
    if (chosen.length === 0) throw new StudyError(400, 'no-subject', '指定的科目不在蓝图里')
    const chosenTotal = chosen.reduce((sum, subject) => sum + subject.full, 0)
    const template = ['exam', 'daily', 'answer'].includes(String(input.template || '')) ? String(input.template) : 'exam'
    const layout = PAPER_LAYOUTS[template] || PAPER_LAYOUTS.exam
    const title = String(input.title || '').trim() || ('安徽专升本' + (chosen.length === blueprint.subjects.length ? '全科' : chosen[0].name) + '模拟卷 ' + isoDay(0))
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    const passages = await readJsonl(passagesFileOf(ctx.profileId))
    const qualityMap = buildQualityMap(rows, passages)
    // 最近 6 张卷的文章使用次数：优先抽没出现过的文章，避免每份卷重复同一批阅读
    const recentPassageUse = new Map()
    const previousPapers = (await readJsonl(paperFileOf(ctx.profileId))).slice(-6)
    for (let paperIndex = 0; paperIndex < previousPapers.length; paperIndex += 1) {
      // 越新的卷权重越高：紧邻的上一张卷 +4，上上张 +1，避免连续两张卷抽到同一批文章
      const recencyBonus = paperIndex === previousPapers.length - 1 ? 4 : paperIndex === previousPapers.length - 2 ? 1 : 0
      const previous = previousPapers[paperIndex]
      for (const previousSubject of (previous.sections || [])) {
        for (const previousSection of (previousSubject.sections || [])) {
          for (const previousQuestion of (previousSection.questions || [])) {
            const passageKey = String(previousQuestion.passageId || '')
            if (passageKey !== '') recentPassageUse.set(passageKey, (recentPassageUse.get(passageKey) || 0) + 1 + recencyBonus)
          }
        }
      }
    }
    // R2-03/正式卷准入 + P0-6 生命周期：warn（默认，允许未审核题但明确记录提示）| verified-only（只抽可正式组卷的题）
    const auditPolicy = input.auditPolicy === 'verified-only' ? 'verified-only' : 'warn'
    const used = new Set()
    const sectionsOut = []
    let itemCount = 0
    let gapCount = 0
    let totalScore = 0
    let unreviewedCount = 0
    let disabledCount = 0
    let qualityBlockedCount = 0
    const gaps = []
    const questionVersions = []
    for (const subject of chosen) {
      const subjectSections = []
      for (const section of subject.sections) {
        const wantedKinds = Array.isArray(section.kinds) ? section.kinds : []
        // 严格题型：只用属于本题型的题，禁止其他题型补位
        const matchedAll = rows.filter(row => String(row.subject || '') === subject.key && !used.has(row.id) && wantedKinds.includes(String(row.kind || '')))
        const matched = auditPolicy === 'verified-only'
          ? matchedAll.filter(row => questionLifecycle(row, qualityMap.get(row.id)) === 'eligible')
          : matchedAll.filter(row => questionLifecycle(row, qualityMap.get(row.id)) !== 'disabled')
        disabledCount += matchedAll.filter(row => questionLifecycle(row, qualityMap.get(row.id)) === 'disabled').length
        // P2-1a：已审核但因英语质量闸门被挡在正式卷外的题，单独计数并提示
        qualityBlockedCount += matchedAll.filter(row => {
          const quality = qualityMap.get(row.id)
          return quality && quality.checked && !quality.ok && row.audit && row.audit.status === 'reviewed'
        }).length
        // 随机打散：同一题型池子大于题量时，每次组卷抽到不同题目
        const randomized = matched.slice()
        for (let swapIndex = randomized.length - 1; swapIndex > 0; swapIndex -= 1) {
          const target = Math.floor(Math.random() * (swapIndex + 1))
          const temp = randomized[swapIndex]
          randomized[swapIndex] = randomized[target]
          randomized[target] = temp
        }
        let candidates = randomized
        if (wantedKinds.includes('reading') || wantedKinds.includes('cloze')) {
          // 阅读/完形按整篇文章抽：先按文章分组，再优先取最近卷里没出现过的文章，整组放进同一份卷
          const groups = new Map()
          for (const row of randomized) {
            const groupKey = String(row.passageId || row.passage || row.id)
            if (!groups.has(groupKey)) groups.set(groupKey, [])
            groups.get(groupKey).push(row)
          }
          const ordered = Array.from(groups.values())
          for (let swapIndex = ordered.length - 1; swapIndex > 0; swapIndex -= 1) {
            const target = Math.floor(Math.random() * (swapIndex + 1))
            const temp = ordered[swapIndex]
            ordered[swapIndex] = ordered[target]
            ordered[target] = temp
          }
          const wordsOf = (group) => {
            const first = group[0] || {}
            return String(first.passage || '').split(/\s+/).filter(Boolean).length
          }
          const usageOf = (group) => {
            const first = group[0] || {}
            return recentPassageUse.get(String(first.passageId || '')) || 0
          }
          // 优先长文（≥150 词），再优先最近卷没用过的文章，最后按词数从长到短
          const priorityOf = (group) => (wordsOf(group) < 150 ? 1 : 0)
          ordered.sort((left, right) => priorityOf(left) - priorityOf(right) || usageOf(left) - usageOf(right) || wordsOf(right) - wordsOf(left))
          const chosen = []
          for (const group of ordered) {
            if (chosen.length >= section.count) break
            chosen.push(...group.slice(0, Math.max(1, section.count - chosen.length)))
          }
          if (chosen.length > 0) candidates = chosen
        }
        const picked = groupByPassage(candidates.slice(0, section.count))
        unreviewedCount += picked.filter(row => !row.audit || row.audit.status !== 'reviewed').length
        for (const row of picked) used.add(row.id)
        const questions = picked.map(row => {
          questionVersions.push({ id: row.id, version: Number(row.version || 1) })
          return {
            id: row.id,
            stem: row.stem || '',
            options: Array.isArray(row.options) ? row.options : [],
            answer: row.answer || '',
            analysis: row.analysis || '',
            passage: row.passage || '',
            passageId: row.passageId || '',
            evidence: row.evidence || null,
            point: row.point || '',
            kind: row.kind || '',
            difficulty: Number.isFinite(Number(row.difficulty)) ? Number(row.difficulty) : null,
            points: Number.isFinite(Number(row.points)) ? Number(row.points) : null,
            rubric: Array.isArray(row.rubric) && row.rubric.length > 0 ? row.rubric : null,
            math: row.math && typeof row.math === 'object' ? row.math : null,
            tech: row.tech && typeof row.tech === 'object' ? row.tech : null,
            code: row.code && typeof row.code === 'object' ? row.code : null,
            sourceType: row.sourceType || 'unknown',
            sourceVerify: row.sourceVerify || { status: 'unverified' },
            audit: row.audit || { answer: 'unreviewed', analysis: 'unreviewed', status: 'unreviewed' },
          }
        })
        const gap = Math.max(0, section.count - questions.length)
        itemCount += questions.length
        gapCount += gap
        totalScore += questions.length * section.points
        if (gap > 0) gaps.push({ subject: subject.key, subjectName: subject.name, section: section.name, planned: section.count, actual: questions.length, missing: gap, kinds: wantedKinds })
        subjectSections.push({ name: section.name, planned: section.count, points: section.points, questions, gap })
      }
      sectionsOut.push({ key: subject.key, name: subject.name, full: subject.full, note: subject.note, sections: subjectSections })
    }
    // 自校验：每道题必须属于该题型，题数与分值必须与蓝图一致（缺题单独报告）
    const recomputedScore = sectionsOut.reduce((sum, subject) => sum + subject.sections.reduce((acc, section) => acc + section.questions.length * section.points, 0), 0)
    const plannedCount = chosen.reduce((sum, subject) => sum + subject.sections.reduce((acc, section) => acc + section.count, 0), 0)
    for (const subject of sectionsOut) {
      for (const section of subject.sections) {
        const allowed = (chosen.find(item => item.key === subject.key)?.sections || []).find(item => item.name === section.name)?.kinds || []
        for (const question of section.questions) {
          if (!allowed.includes(question.kind)) throw new StudyError(500, 'paper-invalid', '题型越界：' + subject.key + '/' + section.name + ' 抽到 ' + question.kind)
        }
      }
    }
    if (recomputedScore !== totalScore) throw new StudyError(500, 'paper-invalid', '分值校验失败：' + recomputedScore + ' != ' + totalScore)
    if (itemCount + gapCount !== plannedCount) throw new StudyError(500, 'paper-invalid', '题数校验失败：' + (itemCount + gapCount) + ' != ' + plannedCount)
    if (input.strict === true && gaps.length > 0) {
      throw new StudyError(409, 'paper-incomplete', '缺少 ' + gapCount + ' 道符合考试蓝图的已审核题目，严格模式已取消生成：' + gaps.map(gap => gap.subjectName + '·' + gap.section + ' 缺 ' + gap.missing).join('；'))
    }
    // T08：知识点/难度覆盖报告（实际抽取分布；蓝图配置的权重若存在则另附目标）
    const pointCounts = {}
    const difficultyCounts = { easy: 0, medium: 0, hard: 0 }
    for (const subject of sectionsOut) {
      for (const section of subject.sections) {
        for (const question of section.questions) {
          const point = String(question.point || '未标注')
          pointCounts[point] = (pointCounts[point] || 0) + 1
          const level = Number(question.difficulty)
          if (Number.isFinite(level) && level >= 1) difficultyCounts[level >= 4 ? 'hard' : (level >= 3 ? 'medium' : 'easy')] += 1
        }
      }
    }
    const coverage = {
      points: pointCounts,
      difficulty: difficultyCounts,
      targets: chosen.map(subject => ({ key: subject.key, difficulty: subject.difficulty || null, pointWeights: subject.pointWeights || null })),
    }
    const blocks = []
    for (const subject of sectionsOut) {
      blocks.push({ type: 'heading', text: subject.name + '（满分 ' + subject.full + '）' })
      if (subject.note) blocks.push({ type: 'muted', text: '范围：' + subject.note })
      let index = 1
      for (const section of subject.sections) {
        blocks.push({ type: 'text', text: '【' + section.name + '】' + section.planned + ' 题 × ' + section.points + ' 分' })
        let lastPassage = ''
        for (const question of section.questions) {
          // 阅读材料按文章分组：同一篇文章只在组首打印一次，避免每道题重复整篇
          const passage = String(question.passage || '')
          if (passage !== '' && passage !== lastPassage) {
            blocks.push({ type: 'muted', text: '阅读材料：' })
            // 按段落打印：每段首行缩进两字，段间留一行空行，和真实卷面排版一致
            const passageParagraphs = passage.split(/\n+/).map(part => part.trim()).filter(Boolean)
            for (const part of passageParagraphs) blocks.push({ type: 'text', text: '　　' + part })
            if (passageParagraphs.length > 1) blocks.push({ type: 'muted', text: ' ' })
            lastPassage = passage
          }
          blocks.push({ type: 'text', text: index + '. ' + question.stem })
          for (const option of (question.options || [])) {
            blocks.push({ type: 'text', text: '　' + option })
          }
          if (template !== 'exam') blocks.push({ type: 'muted', text: '知识点：' + (question.point || '—') + '　来源类型：' + sourceTypeLabel(question.sourceType) + '　来源核验：' + sourceVerifyLabel(question.sourceVerify && question.sourceVerify.status) + '　内容审核：' + auditStatusLabel(question.audit) + '　题库 ' + question.id })
          if (template !== 'exam') blocks.push({ type: 'muted', text: '参考答案：' + (question.answer || '—') })
          if (template !== 'exam') blocks.push({ type: 'muted', text: '解析：' + (question.analysis || '—') })
          // P2-1b：主观题评分 rubric 随试卷打印，便于按点批改
          if (template !== 'exam' && Array.isArray(question.rubric) && question.rubric.length > 0) {
            blocks.push({ type: 'muted', text: '评分 rubric（合计 ' + rubricTotal(question.rubric) + ' 分）：' + rubricText(question.rubric) })
          }
          // P2-2：数学题推导步骤随卷打印，便于按步复核
          if (template !== 'exam' && question.math && Array.isArray(question.math.steps) && question.math.steps.length > 0) {
            blocks.push({ type: 'muted', text: '推导步骤：' + question.math.steps.map((step, stepIndex) => (stepIndex + 1) + ') ' + step).join('；') })
          }
          // P2-3：计算机题适用版本/知识点依据随卷打印
          if (template !== 'exam' && question.tech && (question.tech.product || question.tech.version || question.tech.basis)) {
            blocks.push({ type: 'muted', text: '适用版本/依据：' + techText(question.tech) })
          }
          // P2-4：C 语言代码题的编译环境与测试用例随卷打印（只打印，不执行）
          if (template !== 'exam' && question.code && (question.code.standard || question.code.compiler || question.code.platform || (question.code.inputs || []).length > 0)) {
            blocks.push({ type: 'muted', text: '编译环境：' + (codeEnvText(question.code) || '未注明') })
            if (Array.isArray(question.code.inputs) && question.code.inputs.length > 0) {
              blocks.push({ type: 'muted', text: '测试用例：' + question.code.inputs.map((item, itemIndex) => (itemIndex + 1) + ') ' + (item.stdin ? '输入 ' + item.stdin + ' → ' : '') + '期望输出 ' + item.expected).join('；') })
            }
          }
          if (template !== 'exam' && question.evidence && question.evidence.quote) {
            blocks.push({ type: 'muted', text: '答案依据：第 ' + (question.evidence.paragraph || 1) + ' 段「' + question.evidence.quote + '」' + (question.evidence.reasoning ? '（' + question.evidence.reasoning + '）' : '') })
          }
          index += 1
        }
        if (section.gap > 0) {
          blocks.push({ type: 'muted', text: '（本题型还缺 ' + section.gap + ' 题：先在题库补题，再重新生成）' })
        }
        blocks.push({ type: 'divider' })
      }
    }
    const subtitle = template === 'exam'
      ? '满分 ' + chosenTotal + ' 分 · 考试时间 90 分钟 · 姓名：________ · 学号：________'
      : blueprint.label + ' · 本卷满分 ' + chosenTotal + ' · ' + layout.label + ' · ' + new Date().toLocaleString('zh-CN')
    const buffer = buildPaperDocx({ title, subtitle, blocks, template })
    const exportDir = path.join(ctx.libraryRoot, '出卷')
    await ensureDir(exportDir)
    const safeName = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)
    const fileName = safeName + (template === 'exam' ? '' : '-' + template) + '.docx'
    const absolute = path.join(exportDir, fileName)
    await fs.writeFile(absolute, buffer)
    const id = 'p_' + Date.now().toString(36)
    const paper = {
      id,
      title,
      subject: 'mixed',
      kind: 'blueprint',
      blueprint: blueprint.id,
      blueprintMeta: {
        id: blueprint.id,
        label: blueprint.label,
        school: blueprint.school,
        examYear: blueprint.examYear,
        syllabusVersion: blueprint.syllabusVersion,
        sourceRefs: blueprint.sourceRefs || [],
      },
      fullScore: chosenTotal,
      realScore: totalScore,
      itemCount,
      gapCount,
      gaps,
      partial: gapCount > 0,
      template,
      coverage,
      auditPolicy,
      unreviewedCount,
      qualityBlockedCount,
      questionVersions,
      status: 'todo',
      file: '出卷/' + fileName,
      sections: sectionsOut,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const papers = await readJsonl(paperFileOf(ctx.profileId))
    await writeJsonl(paperFileOf(ctx.profileId), [...papers, paper])
    return {
      ok: true,
      paper: {
        id: paper.id, title, fullScore: paper.fullScore, realScore: totalScore,
        itemCount, gapCount, gaps, partial: gapCount > 0, template, coverage, auditPolicy, unreviewedCount, disabledCount, qualityBlockedCount,
        questionVersions,
        file: paper.file, blueprintMeta: paper.blueprintMeta,
      },
      fileUrl: '/dsh-study/api/media?path=' + encodeURIComponent(paper.file),
      previewUrl: '/dsh-study/api/papers/preview?id=' + encodeURIComponent(id),
      line: '已生成《' + title + '》：' + itemCount + ' 题 / 实得 ' + totalScore + ' 分'
        + (gapCount > 0 ? '（缺 ' + gapCount + ' 题：' + gaps.map(gap => gap.subjectName + '·' + gap.section + ' 缺 ' + gap.missing).join('；') + '）' : '')
        + (unreviewedCount > 0 ? '（含 ' + unreviewedCount + ' 道未审核题，仅作练习参考）' : '')
        + (qualityBlockedCount > 0 ? '（另有 ' + qualityBlockedCount + ' 道已审核题未过英语质量闸门，未进入正式卷）' : ''),
    }
  }

  /** T08：当前档案蓝图的校验结果（不通过也不阻断旧卷，但组卷页会提示）。 */
  async function blueprintAudit () {
    const ctx = await ready()
    const blueprint = blueprintOf(ctx.profile)
    const problems = auditBlueprint(blueprint)
    return {
      ok: problems.length === 0,
      id: blueprint.id, label: blueprint.label, examYear: blueprint.examYear,
      verification: blueprint.verification || null,
      sourceRefs: blueprint.sourceRefs || [],
      subjects: blueprint.subjects.map(subject => ({ key: subject.key, name: subject.name, full: subject.full, difficulty: subject.difficulty || null, pointWeights: subject.pointWeights || null })),
      problems,
      line: problems.length === 0 ? '蓝图校验通过' : ('蓝图有 ' + problems.length + ' 项问题：' + problems.slice(0, 3).join('；')),
    }
  }

  /** T10：按指定模板重新导出 Word（不重建试卷、不改题）。 */
  async function exportPaperDocx ({ id, template } = {}) {
    const ctx = await ready()
    const wantedId = String(id || '').trim()
    if (wantedId === '') throw new StudyError(400, 'missing-id', '缺少试卷 id')
    const papers = await readJsonl(paperFileOf(ctx.profileId))
    const paper = papers.find(row => row && String(row.id) === wantedId)
    if (!paper) throw new StudyError(404, 'no-paper', '找不到试卷：' + wantedId)
    const tpl = ['exam', 'daily', 'answer'].includes(String(template || '')) ? String(template) : 'exam'
    const blocks = []
    for (const subject of (paper.sections || [])) {
      blocks.push({ type: 'heading', text: subject.name + '（满分 ' + subject.full + '）' })
      if (subject.note) blocks.push({ type: 'muted', text: '范围：' + subject.note })
      let index = 1
      for (const section of (subject.sections || [])) {
        blocks.push({ type: 'text', text: '【' + section.name + '】' + section.planned + ' 题 × ' + section.points + ' 分' })
        let lastPassage = ''
        for (const question of (section.questions || [])) {
          const passage = String(question.passage || '')
          if (passage !== '' && passage !== lastPassage) {
            blocks.push({ type: 'muted', text: '阅读材料：' })
            for (const part of passage.split(/\n+/).map(part => part.trim()).filter(Boolean)) blocks.push({ type: 'text', text: '　　' + part })
            lastPassage = passage
          }
          blocks.push({ type: 'text', text: index + '. ' + (question.stem || '') })
          for (const option of (question.options || [])) blocks.push({ type: 'text', text: '　' + option })
          if (tpl !== 'exam') {
            blocks.push({ type: 'muted', text: '知识点：' + (question.point || '—') + '　参考答案：' + (question.answer || '—') })
            if (question.analysis) blocks.push({ type: 'muted', text: '解析：' + question.analysis })
          }
          index += 1
        }
        if (section.gap > 0) blocks.push({ type: 'muted', text: '（本题型还缺 ' + section.gap + ' 题）' })
        blocks.push({ type: 'divider' })
      }
    }
    const layout = PAPER_LAYOUTS[tpl] || PAPER_LAYOUTS.exam
    const subtitleBase = paper.blueprintMeta && paper.blueprintMeta.label ? paper.blueprintMeta.label : (paper.kind === 'bank' ? '题库组卷' : '安徽专升本模拟卷')
    const subtitle = tpl === 'exam' ? ('满分 ' + (paper.fullScore || 0) + ' 分 · 考试时间 90 分钟 · 姓名：________ · 学号：________') : (subtitleBase + ' · ' + layout.label + ' · ' + new Date().toLocaleString('zh-CN'))
    const buffer = buildPaperDocx({ title: paper.title, subtitle, blocks, template: tpl })
    const exportDir = path.join(ctx.libraryRoot, '出卷')
    await ensureDir(exportDir)
    const safeName = String(paper.title || '试卷').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)
    const fileName = safeName + (tpl === 'exam' ? '-真实考试' : (tpl === 'daily' ? '-日常训练' : '-答案解析')) + '.docx'
    const absolute = path.join(exportDir, fileName)
    await fs.writeFile(absolute, buffer)
    return { ok: true, id: paper.id, template: tpl, file: '出卷/' + fileName, fileUrl: '/dsh-study/api/media?path=' + encodeURIComponent('出卷/' + fileName), line: '已按「' + layout.label + '」模板导出：' + fileName }
  }

/** 试卷预览（HTML，直接在插件里看；不跳会话）。 */
  async function paperPreview (input = {}) {
    const ctx = await ready()
    const id = String(input.id || '')
    const rows = await readJsonl(paperFileOf(ctx.profileId))
    const paper = rows.find(row => String(row.id) === id)
    if (!paper) throw new StudyError(404, 'no-paper', '找不到试卷：' + id)
    let sections = Array.isArray(paper.sections) ? paper.sections : []
    // 题库组卷没有 sections 快照：按存储的抽题清单即时组装，保证预览有完整题面
    if (sections.length === 0 && paper.range && Array.isArray(paper.range.questionIds) && paper.range.questionIds.length > 0) {
      const bank = await readJsonl(questionsFileOf(ctx.profileId))
      const byId = new Map(bank.map(row => [String(row.id), row]))
      const picked = paper.range.questionIds.map(qid => byId.get(String(qid))).filter(Boolean)
      if (picked.length > 0) {
        const per = Math.round(((paper.fullScore || 0) / picked.length) * 100) / 100
        sections = [{
          key: 'mixed', name: '题库抽题', full: paper.fullScore || 0, note: '',
          sections: [{
            name: paper.title || '题目', planned: picked.length, points: per, gap: 0,
            questions: groupByPassage(picked).map(row => ({
              id: row.id, stem: row.stem || '', options: Array.isArray(row.options) ? row.options : [],
              answer: row.answer || '', analysis: row.analysis || '', passage: row.passage || '',
              passageId: row.passageId || '', evidence: row.evidence || null,
              point: row.point || '', kind: row.kind || '',
              difficulty: Number.isFinite(Number(row.difficulty)) ? Number(row.difficulty) : null,
              points: Number.isFinite(Number(row.points)) ? Number(row.points) : null,
              rubric: Array.isArray(row.rubric) && row.rubric.length > 0 ? row.rubric : null,
              math: row.math && typeof row.math === 'object' ? row.math : null,
              tech: row.tech && typeof row.tech === 'object' ? row.tech : null,
              code: row.code && typeof row.code === 'object' ? row.code : null,
              sourceType: row.sourceType || 'unknown',
              sourceVerify: row.sourceVerify || { status: 'unverified' },
              audit: row.audit || { answer: 'unreviewed', analysis: 'unreviewed', status: 'unreviewed' },
            })),
          }],
        }]
      }
    }
    const body = sections.map(subject => {
      const inner = (subject.sections || []).map(section => {
        let lastPassage = ''
        const questions = (section.questions || []).map((question, index) => {
          const passage = String(question.passage || '')
          const showPassage = passage !== '' && passage !== lastPassage
          if (passage !== '') lastPassage = passage
          return '<li>'
            + (showPassage
              ? '<div class="passage">' + passage.split(/\n+/).map(part => part.trim()).filter(Boolean).map(part => '<p>' + escapeHtml(part) + '</p>').join('') + '</div>'
              : '')
            + '<div class="stem">' + escapeHtml(question.stem) + '</div>'
            + (question.options || []).map((option, optionIndex) => '<div class="opt">' + String.fromCharCode(65 + optionIndex) + '. ' + escapeHtml(option) + '</div>').join('')
            + '<div class="meta">知识点：' + escapeHtml(question.point || '—') + ' · ' + escapeHtml(question.kind || '') + ' · 来源：' + escapeHtml(sourceTypeLabel(question.sourceType)) + ' · 来源核验：' + escapeHtml(sourceVerifyLabel(question.sourceVerify && question.sourceVerify.status)) + ' · 内容审核：' + escapeHtml(auditStatusLabel(question.audit)) + '</div>'
            + (question.answer ? '<div class="answer">参考答案：' + escapeHtml(question.answer) + '</div>' : '')
            + (question.analysis ? '<div class="meta">解析：' + escapeHtml(question.analysis) + '</div>' : '')
            + (Array.isArray(question.rubric) && question.rubric.length > 0
              ? '<div class="rubric">评分 rubric（合计 ' + escapeHtml(String(rubricTotal(question.rubric))) + ' 分）：' + escapeHtml(rubricText(question.rubric)) + '</div>'
              : '')
            + (question.math && Array.isArray(question.math.steps) && question.math.steps.length > 0
              ? '<div class="steps">推导步骤：' + question.math.steps.map((step, stepIndex) => (stepIndex + 1) + ') ' + escapeHtml(step)).join('；') + '</div>'
              : '')
            + (question.tech && (question.tech.product || question.tech.version || question.tech.basis)
              ? '<div class="tech">适用版本/依据：' + escapeHtml(techText(question.tech)) + '</div>'
              : '')
            + (question.code && (question.code.standard || question.code.compiler || question.code.platform || (question.code.inputs || []).length > 0)
              ? '<div class="code">编译环境：' + escapeHtml(codeEnvText(question.code) || '未注明')
                + (Array.isArray(question.code.inputs) && question.code.inputs.length > 0
                  ? ' · 测试用例：' + question.code.inputs.map((item, itemIndex) => (itemIndex + 1) + ') ' + escapeHtml((item.stdin ? '输入 ' + item.stdin + ' → ' : '') + '期望输出 ' + item.expected)).join('；')
                  : '')
                + '</div>'
              : '')
            + (question.evidence && question.evidence.quote
              ? '<div class="evidence">答案依据：第 ' + escapeHtml(String(question.evidence.paragraph || 1)) + ' 段「' + escapeHtml(question.evidence.quote) + '」' + (question.evidence.reasoning ? '（' + escapeHtml(question.evidence.reasoning) + '）' : '') + '</div>'
              : '') + '</li>'
        }).join('')
        const gap = section.gap > 0 ? '<p class="gap">还缺 ' + section.gap + ' 题（先在题库补题再重新生成）</p>' : ''
        return '<section><h3>' + escapeHtml(section.name) + ' <span class="pill">' + (section.questions || []).length + '/' + section.planned + ' 题 · ' + section.points + ' 分/题</span></h3>' + gap + '<ol>' + questions + '</ol></section>'
      }).join('')
      return '<article><h2>' + escapeHtml(subject.name) + ' <span class="pill">满分 ' + subject.full + '</span></h2>' + (subject.note ? '<p class="meta">范围：' + escapeHtml(subject.note) + '</p>' : '') + inner + '</article>'
    }).join('')
    const allQuestions = sections.flatMap(subject => (subject.sections || []).flatMap(section => section.questions || []))
    const contentReviewed = allQuestions.filter(question => question.audit && question.audit.status === 'reviewed').length
    const contentUnreviewed = allQuestions.length - contentReviewed
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + escapeHtml(paper.title) + '</title>'
      + '<style>body{font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;max-width:860px;margin:32px auto;padding:0 20px;color:#11181C;line-height:1.7}'
      + 'h1{font-size:22px}h2{font-size:17px;margin-top:28px;border-bottom:1px solid #eee;padding-bottom:6px}h3{font-size:15px;margin:18px 0 6px}'
      + '.pill{font-size:12px;font-weight:500;color:#006FEE;background:#e8f1ff;border-radius:999px;padding:1px 8px;margin-left:8px}'
      + '.opt{font-size:13px;color:#3f3f46;margin-top:2px}'
      + '.passage{background:#f7f8fa;border-left:3px solid #93b4f7;padding:10px 12px;margin-bottom:10px;font-size:13px;color:#374151;line-height:1.85}'
      + '.passage p{margin:0 0 8px;text-indent:2em}.passage p:last-child{margin-bottom:0}'
      + '.meta{color:#71717a;font-size:12px}.answer{color:#0a7d33;font-size:13px;margin-top:2px}.gap{color:#c20e4d;font-size:13px}'
      + '.rubric{color:#92400e;font-size:12px;margin-top:2px;background:#fffbeb;border-left:3px solid #f59e0b;padding:4px 8px;border-radius:0 4px 4px 0}'
      + '.steps{color:#1e40af;font-size:12px;margin-top:2px;background:#eff6ff;border-left:3px solid #3b82f6;padding:4px 8px;border-radius:0 4px 4px 0}'
      + '.tech{color:#065f46;font-size:12px;margin-top:2px;background:#ecfdf5;border-left:3px solid #10b981;padding:4px 8px;border-radius:0 4px 4px 0}'
      + '.code{color:#3730a3;font-size:12px;margin-top:2px;background:#eef2ff;border-left:3px solid #6366f1;padding:4px 8px;border-radius:0 4px 4px 0}'
      + '.evidence{color:#0e7490;font-size:12px;margin-top:2px}'
      + 'li{margin-bottom:12px}ol{padding-left:22px}.stem{font-size:14px}</style></head><body>'
      + '<h1>' + escapeHtml(paper.title) + '</h1>'
      + '<p class="meta">' + escapeHtml(blueprintLabel(paper.blueprint)) + ' · 考试年份 ' + escapeHtml(paper.blueprintMeta?.examYear || '未注明') + ' · 考纲 ' + escapeHtml(paper.blueprintMeta?.syllabusVersion || '未注明') + ' · 满分 ' + paper.fullScore + ' · 实际抽到 ' + (paper.itemCount || 0) + ' 题 / ' + (paper.realScore || 0) + ' 分 · 内容审核：已审核 ' + contentReviewed + ' / 未审核 ' + contentUnreviewed + '（策略 ' + escapeHtml(paper.auditPolicy || 'warn') + '）· 生成于 ' + escapeHtml(paper.createdAt || '') + '</p>'
      + body + '</body></html>'
  }

  function sourceTypeLabel (type) {
    return {
      official_exam: '官方真题',
      public_practice: '公开练习',
      ai_generated: 'AI 原创练习',
      user_uploaded: '用户上传',
      unknown: '来源待核实',
    }[type] || '来源待核实'
  }

  function blueprintLabel (id) {
    const blueprint = EXAM_BLUEPRINTS[id]
    return blueprint ? blueprint.label : '自定义卷'
  }

  /** 从题库组卷：按科目/知识点抽题，登记成一张待做试卷。 */
  async function buildPaperFromBank ({ title, subject, count = 20, points, fullScore } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(questionsFileOf(ctx.profileId))
    let pool = rows.filter(row => !subject || row.subject === subject)
    if (Array.isArray(points) && points.length > 0) {
      const wanted = new Set(points.map(String))
      pool = pool.filter(row => wanted.has(String(row.point || '')))
    }
    if (pool.length === 0) throw new StudyError(400, 'empty-bank', '题库里没有符合条件的题：先整卷识别入库')
    const limit = Math.max(1, Math.min(Number(count) || 20, pool.length))
    // 打散后截取，避免每次都抽到同一批
    const shuffled = pool.slice()
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1))
      const temp = shuffled[index]
      shuffled[index] = shuffled[swap]
      shuffled[swap] = temp
    }
    const picked = shuffled.slice(0, limit)
    // 同一批题重复点「组卷」不再新增卷子（之前会无限复制同一张）
    const paperFile = paperFileOf(ctx.profileId)
    const papers = await readJsonl(paperFile)
    const pickedIds = picked.map(row => row.id).sort().join(',')
    const duplicated = papers.find(existing => {
      const ids = existing && existing.range && Array.isArray(existing.range.questionIds)
        ? existing.range.questionIds.slice().sort().join(',')
        : ''
      return ids !== '' && ids === pickedIds && String(existing.title || '') === String(title || existing.title || '')
    })
    if (duplicated) {
      return {
        ok: true,
        duplicate: true,
        paper: duplicated,
        picked: picked.map(row => ({ id: row.id, stem: row.stem.slice(0, 60), point: row.point })),
        line: '这张卷已经组过：' + duplicated.title + '（' + picked.length + ' 题），没有重复新建',
      }
    }
    const id = 'p_' + Date.now().toString(36)
    const stamp = new Date()
    const fallbackTitle = '题库组卷 ' + isoDay(0) + ' ' + String(stamp.getHours()).padStart(2, '0') + ':' + String(stamp.getMinutes()).padStart(2, '0')
    const effectiveFull = Number.isFinite(Number(fullScore)) ? Number(fullScore) : 0
    const perPoint = picked.length > 0 ? Math.round((effectiveFull / picked.length) * 100) / 100 : 0
    // P0-3：题库卷也保存题目快照——之后编辑题库不会改变历史卷的题面与答案
    const snapshotQuestions = picked.map(row => ({
      id: row.id,
      version: Number(row.version || 1),
      stem: row.stem || '',
      options: Array.isArray(row.options) ? row.options : [],
      answer: row.answer || '',
      analysis: row.analysis || '',
      passage: row.passage || '',
      passageId: row.passageId || '',
      evidence: row.evidence || null,
      point: row.point || '',
      kind: row.kind || '',
      points: Number.isFinite(Number(row.points)) ? Number(row.points) : null,
      rubric: Array.isArray(row.rubric) && row.rubric.length > 0 ? row.rubric : null,
      math: row.math && typeof row.math === 'object' ? row.math : null,
      tech: row.tech && typeof row.tech === 'object' ? row.tech : null,
      code: row.code && typeof row.code === 'object' ? row.code : null,
      sourceType: row.sourceType || 'unknown',
      sourceVerify: row.sourceVerify || { status: 'unverified' },
      audit: row.audit || { answer: 'unreviewed', analysis: 'unreviewed', status: 'unreviewed' },
    }))
    const paper = {
      id,
      title: String(title || fallbackTitle),
      subject: String(subject || 'mixed'),
      kind: 'bank',
      range: { questionIds: picked.map(row => row.id), points: [...new Set(picked.map(row => row.point).filter(Boolean))] },
      fullScore: effectiveFull,
      itemCount: picked.length,
      sections: [{
        key: 'mixed',
        name: '题库抽题',
        full: effectiveFull,
        note: '',
        sections: [{
          name: String(title || fallbackTitle),
          planned: picked.length,
          points: perPoint,
          gap: 0,
          questions: snapshotQuestions,
        }],
      }],
      questionVersions: picked.map(row => ({ id: row.id, version: Number(row.version || 1) })),
      status: 'todo',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    await writeJsonl(paperFile, [...papers, paper])
    return {
      ok: true,
      paper,
      picked: picked.map(row => ({ id: row.id, stem: row.stem.slice(0, 60), point: row.point })),
      line: '已组卷：' + paper.title + '（' + picked.length + ' 题）',
    }
  }




  async function getStudyFolder () {
    const settings = await loadSettings()
    return { ok: true, dir: settings.studyFolder || '', exists: settings.studyFolder ? Boolean(await fs.stat(settings.studyFolder).catch(() => null)) : false }
  }

  async function setStudyFolder (input = {}) {
    const settings = await loadSettings()
    const raw = String(input.dir || '').trim()
    if (raw === '') {
      await saveSettings({ ...settings, studyFolder: '' })
      return { ok: true, dir: '', line: '已清空学习文件夹（只从它读取资料）' }
    }
    const absolute = path.resolve(raw)
    const stat = await fs.stat(absolute).catch(() => null)
    if (!stat || !stat.isDirectory()) throw new StudyError(404, 'no-dir', '这个路径不是文件夹：' + absolute)
    await saveSettings({ ...settings, studyFolder: absolute })
    return { ok: true, dir: absolute, line: '学习文件夹已设为 ' + absolute + '（以后只扫这里）' }
  }

  /** 从 txt/csv/json 词表文件导入单词，一行一词，可写 word | 释义 或 word,释义。 */
  /** Phase 3 闭环：资料 → 练习——按资料关联知识点从题库组一套练习。 */
  async function practiceFromResource ({ id, count = 10 } = {}) {
    const ctx = await ready()
    const wantedId = String(id || '').trim()
    if (wantedId === '') throw new StudyError(400, 'missing-id', '缺少资料 id')
    const resources = await listRows(resourcesFileOf(ctx.profileId))
    const resource = resources.find(row => row && row.id === wantedId)
    if (!resource) throw new StudyError(404, 'not-found', '没有这条资料：' + wantedId)
    const points = Array.isArray(resource.points) ? resource.points.filter(point => typeof point === 'string' && point.trim() !== '') : []
    if (points.length === 0) throw new StudyError(400, 'no-points', '这条资料还没关联知识点：先在资料页补上知识点，再生成练习')
    const bank = await readJsonl(questionsFileOf(ctx.profileId))
    const pool = bank.filter(row => row && row.lifecycle !== 'disabled' && points.some(point => String(row.point || '').includes(point)))
    if (pool.length === 0) throw new StudyError(404, 'not-enough', '题库里没有这些知识点的题：先导入题目，或换一条资料')
    const limit = Math.max(1, Math.min(Number(count) || 10, 30))
    const picked = pool.slice(-limit).reverse()
    const subjectDef = findSubject(ctx.profile, resource.subject)
    const paper = await savePaper({
      subject: subjectDef.key,
      kind: 'special',
      title: '资料专项：' + (resource.title || wantedId),
      range: { points },
      durationMin: Math.min(60, Math.max(10, picked.length * 2)),
      fullScore: subjectDef.full || 100,
      sections: [{
        key: subjectDef.key, name: subjectDef.name, full: subjectDef.full || 100,
        sections: [{ name: '资料专项', questions: picked }],
      }],
    })
    const practice = await startPractice({ kind: 'set', paperId: paper.item.id, subject: subjectDef.key, count: picked.length })
    return {
      ok: true,
      paperId: paper.item.id,
      points,
      questionCount: picked.length,
      practice: practice.session,
      line: '已按「' + (resource.title || wantedId) + '」生成练习：' + picked.length + ' 题',
    }
  }

  /** Phase 3 导入中心：预览/导入多类文件（资料 / 词表 / 题目 / 错题图片）。 */
  async function importCenter ({ items, subject, apply = false } = {}) {
    const ctx = await ready()
    const list = Array.isArray(items)
      ? items.filter(item => item && ((typeof item.path === 'string' && item.path.trim() !== '') || (typeof item.text === 'string' && item.text.trim() !== '')))
      : []
    if (list.length === 0) throw new StudyError(400, 'no-items', '至少给一个路径或粘贴内容')
    if (list.length > 50) throw new StudyError(400, 'too-many', '一次最多 50 项')
    const detect = (item) => {
      const wanted = String(item.kind || 'auto')
      if (wanted !== 'auto') return wanted
      if (typeof item.text === 'string' && item.text.trim() !== '') {
        const head = item.text.trim()
        return (head.startsWith('[') || head.startsWith('{')) ? 'questions' : 'words'
      }
      const file = String(item.path || '').trim()
      const ext = path.extname(file).toLowerCase()
      if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].includes(ext)) return 'mistakes'
      if (ext === '.json') return 'questions'
      if (ext === '.csv') return 'questions'
      if (ext === '.txt') return 'words'
      return 'resource'
    }
    const rows = []
    for (let index = 0; index < list.length; index += 1) {
      const item = list[index]
      const kind = detect(item)
      const file = String(item.path || '').trim()
      const row = { index, kind, path: file || null, title: '', status: 'ok', note: '', detail: null }
      try {
        if (file === '' && kind !== 'questions' && kind !== 'words') throw new StudyError(400, 'missing-path', '这一类需要文件路径')
        const stat = file !== '' ? await fs.stat(path.resolve(file)).catch(() => null) : null
        if (file !== '' && !stat) throw new StudyError(404, 'file-not-found', '读不到：' + file)
        row.title = file !== '' ? path.basename(file) : (kind === 'questions' ? '粘贴的题目' : '粘贴的词表')
        if (kind === 'resource') {
          if (stat.isDirectory()) {
            row.note = '文件夹'
            row.detail = { directory: true }
          } else {
            row.note = Math.max(1, Math.round(stat.size / 1024)) + ' KB'
            row.title = path.basename(file, path.extname(file))
            row.detail = { bytes: stat.size }
          }
        } else if (kind === 'questions') {
          const format = /\.csv$/i.test(file) ? 'csv' : 'json'
          const preview = await importQuestions({ format, text: item.text, filePath: file || undefined, apply: false })
          row.status = preview.valid > 0 ? (preview.duplicates > 0 ? 'confirm' : 'ok') : 'error'
          row.note = preview.line
          row.detail = { parsed: preview.parsed, valid: preview.valid, duplicates: preview.duplicates, invalid: preview.invalid, format }
        } else if (kind === 'words') {
          let text = String(item.text || '')
          if (text.trim() === '' && file !== '') {
            if (/\.(zip|zpk)$/i.test(file)) {
              row.note = '词表包（导入后进入词库）'
              row.detail = { bank: true, mode: 'pack' }
            } else {
              text = await fs.readFile(path.resolve(file), 'utf8').catch(() => '')
            }
          }
          if (!(row.detail && row.detail.mode === 'pack')) {
            const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
            row.detail = { mode: (lines[0] || '').startsWith('[') || (lines[0] || '').startsWith('{') ? 'json' : 'text' }
            row.note = '约 ' + lines.length + ' 行'
            if (lines.length === 0) { row.status = 'error'; row.note = '没有可解析的内容' }
          }
        } else if (kind === 'mistakes') {
          row.note = Math.max(1, Math.round(stat.size / 1024)) + ' KB'
          row.detail = { bytes: stat.size }
        }
      } catch (error) {
        row.status = 'error'
        row.note = error && error.message ? error.message : String(error)
      }
      rows.push(row)
    }
    if (apply !== true) {
      const okCount = rows.filter(row => row.status === 'ok' || row.status === 'confirm').length
      return { ok: true, dryRun: true, items: rows, total: rows.length, importable: okCount, line: '预览 ' + rows.length + ' 项：可导入 ' + okCount + '，失败 ' + rows.filter(row => row.status === 'error').length }
    }
    for (const row of rows) {
      if (row.status === 'error') { row.result = { ok: false, error: row.note }; continue }
      const source = list[row.index]
      try {
        if (row.kind === 'questions') {
          const outcome = await importQuestions({ format: (row.detail && row.detail.format) || 'json', text: source.text, filePath: source.path || undefined, apply: true })
          row.result = { ok: true, added: outcome.added, line: outcome.line }
        } else if (row.kind === 'words') {
          let wordPath = source.path || undefined
          let tempDir = null
          if ((!wordPath || String(wordPath).trim() === '') && typeof source.text === 'string' && source.text.trim() !== '') {
            tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-words-'))
            wordPath = path.join(tempDir, 'words.txt')
            await fs.writeFile(wordPath, source.text, 'utf8')
          }
          try {
            const outcome = await importWordFile({ path: wordPath })
            row.result = { ok: true, added: outcome.added || 0, line: outcome.line }
          } finally {
            if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {})
          }
        } else if (row.kind === 'resource') {
          if (row.detail && row.detail.directory) {
            const outcome = await importResourceFolder({ dir: source.path, subject })
            row.result = { ok: true, added: (outcome.added || 0), line: outcome.line || '已登记文件夹' }
          } else {
            await addResource({ title: row.title, subject, sourcePath: source.path })
            row.result = { ok: true, added: 1, line: '已登记资料：' + row.title }
          }
        } else if (row.kind === 'mistakes') {
          const outcome = await importImages({ subject, images: [{ path: source.path }] })
          const results = Array.isArray(outcome.results) ? outcome.results : []
          const added = results.filter(entry => entry.ok && !entry.duplicate).length
          const duplicates = results.filter(entry => entry.ok && entry.duplicate).length
          row.result = { ok: true, added, duplicates, line: '归档 ' + added + ' 张' + (duplicates > 0 ? '，重复 ' + duplicates : '') }
        } else {
          row.result = { ok: false, error: '未知类型：' + row.kind }
        }
      } catch (error) {
        row.result = { ok: false, error: error && error.message ? error.message : String(error) }
      }
    }
    const imported = rows.filter(row => row.result && row.result.ok).length
    return {
      ok: true, dryRun: false, items: rows, total: rows.length, imported,
      failed: rows.filter(row => !row.result || !row.result.ok).length,
      line: '已导入 ' + imported + '/' + rows.length + ' 项',
    }
  }

  async function importWordFile (input = {}) {
    const ctx = await ready()
    let target = String(input.path || '').trim()
    if (target === '') {
      const settings = await loadSettings()
      target = settings.studyFolder || ''
      if (target === '') throw new StudyError(400, 'missing-dir', '先设置学习文件夹，或直接给词表文件路径')
      let candidate = ''
      for (const name of ['words.txt', 'word.txt', '词表.txt', 'words.json', '词表.json']) {
        const probe = path.join(target, name)
        const info = await fs.stat(probe).catch(() => null)
        if (info && info.isFile()) { candidate = probe; break }
      }
      if (candidate === '') throw new StudyError(404, 'no-words-file', '学习文件夹里没找到词表（支持 words.txt / 词表.txt / words.json）')
      target = candidate
    }
    const absolute = path.resolve(target)
    if (/\.(zip|zpk)$/i.test(absolute)) {
      const result = await importWordBank({ path: absolute, source: String(input.source || path.basename(absolute)).replace(/\.(zip|zpk)$/i, '') || '词库' })
      return {
        ok: true,
        file: absolute,
        parsed: result.parsed,
        added: result.added,
        skipped: result.skipped,
        line: result.line + '（词表包已导入「词库」，可用「取 20 个进今日词本」）',
      }
    }
    const text = await fs.readFile(absolute, 'utf8').catch(() => null)
    if (text === null) throw new StudyError(404, 'no-file', '读不到这个文件：' + absolute)

    let entries = []
    const trimmed = text.trim()
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed)
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.words) ? parsed.words : [])
      entries = list.map(item => {
        if (typeof item === 'string') return { word: item, meaning: '' }
        return { word: String(item.word || item.name || ''), meaning: String(item.meaning || item.translation || item.cn || ''), phonetic: item.phonetic || '' }
      })
    } else {
      entries = trimmed.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
        const parts = line.split(/\s*[|\t]\s*|\s*,\s*|\s{2,}/)
        if (parts.length > 1) return { word: parts[0] || '', meaning: parts.slice(1).join(' ') }
        // 常见词表格式：apple 苹果（单词 + 单个空格 + 中文释义）
        const spaced = line.match(/^([A-Za-z][A-Za-z0-9' .-]*?)\s+([\u4e00-\u9fa5][\s\S]*)$/)
        return spaced ? { word: spaced[1], meaning: spaced[2] } : { word: parts[0] || '', meaning: '' }
      })
    }
    const words = entries
      .map(item => ({
        word: String(item.word || '').trim().replace(/^\d+[.、)]\s*/, ''),
        meaning: String(item.meaning || '').trim().slice(0, 60),
        phonetic: item.phonetic ? String(item.phonetic) : '',
      }))
      .filter(item => /^[A-Za-z][A-Za-z0-9' .-]{0,60}$/.test(item.word))
    if (words.length === 0) throw new StudyError(400, 'empty-file', '这个文件里没解析出英文单词')
    const result = await addWords({ words, source: String(input.source || path.basename(absolute)) })
    return { ok: true, file: absolute, parsed: words.length, added: result.added, skipped: result.skipped, line: '从 ' + path.basename(absolute) + ' 导入 ' + result.added + ' 词' + (result.skipped ? '（重复跳过 ' + result.skipped + '）' : '') }
  }

  // 快讯正文摘要：抓文章页，取 og:image / description / 正文开头，失败就只留标题
  const articleCache = new Map()
  async function fetchArticleSummary (url) {
    if (articleCache.has(url)) return articleCache.get(url)
    const fallback = { summary: '', image: null }
    if (!(await networkEnabled())) return fallback
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 2500)
      const response = await fetch(url, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0 dsh-study' } })
      clearTimeout(timer)
      if (!response.ok) return fallback
      const html = await response.text()
      const meta = (names) => {
        for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
          const raw = tag[0]
          const keyMatch = raw.match(/(?:name|property)\s*=\s*["']([^"']+)["']/i)
          const contentMatch = raw.match(/content\s*=\s*["']([^"']*)["']/i)
          if (!keyMatch || !contentMatch) continue
          if (names.includes(keyMatch[1].toLowerCase())) return contentMatch[1]
        }
        return ''
      }
      const image = meta(['og:image', 'twitter:image']) || null
      const description = meta(['description', 'og:description', 'twitter:description'])
      let text = description
      if (/Matrix|写作社区|无需申请/.test(text)) text = ''
      if (!text) {
        const boilerplate = /Matrix|写作社区|无需申请|自由写作|共创|版权|关注我们|扫码|App 下载|登录|注册/
        const paragraphs = []
        const clean = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
        for (const match of clean.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
          const line = match[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
          if (line.length >= 30 && !boilerplate.test(line)) paragraphs.push(line)
        }
        paragraphs.sort((left, right) => right.length - left.length)
        text = paragraphs.slice(0, 2).join(' ')
        if (text === '') {
          const body = clean.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
          text = body.slice(0, 200)
        }
      }
      const result = { summary: String(text).replace(/\s+/g, ' ').trim().slice(0, 150), image }
      articleCache.set(url, result)
      return result
    } catch {
      articleCache.set(url, fallback)
      return fallback
    }
  }


  /** 本地结构化讲解（不调模型）：判定、错因、知识点卡、同类错题、下一步动作。 */
  async function explainMistake (input = {}) {
    const ctx = await ready()
    const id = String(input.id || '').trim()
    if (id === '') throw new StudyError(400, 'missing-id', '要给错题 id')
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const mistake = rows.find(row => row.id === id)
    if (!mistake) throw new StudyError(404, 'no-mistake', '找不到这条错题：' + id)

    const VERDICT = {
      'marked-wrong': '老师批改：判错',
      'ai-wrong': '识别判定：错',
      correct: '这题其实做对了',
      uncertain: '判定不确定，需人工确认',
      'blank-unknown': '空白，原因待确认',
    }
    const REASON = {
      concept: '概念没掌握：这条知识点本身没学透',
      calc: '计算出错：思路对，算错了',
      reading: '审题偏差：看错条件或问法',
      method: '方法不对：选了不适用的解法',
      careless: '粗心：会做但写错',
      memorize: '记忆不牢：知识点记混或记不全',
      expression: '表达不规范：过程/书写/术语不完整',
      uncertain: '原因待确认：先人工判定错因',
    }
    const METHOD_HINTS = {
      concept: '概念题：先把定义/适用条件写出来，再套本题条件。',
      calc: '计算题：把步骤拆到两步以内，每步验算一次。',
      reading: '审题：圈出限制词（至少/最多/不正确），再动笔。',
      method: '方法：先看正解第一步为什么换方法，再对照自己的第一步。',
      careless: '粗心：把这次的易错处写成一句提醒，下次做题前读一遍。',
      memorize: '记忆：用「定义 + 一个例子 + 一个反例」记住它。',
      expression: '表达：按得分点写，术语用标准说法，过程别跳步。',
      uncertain: '先人工确认错因：是概念、计算、审题还是表达？',
    }
    const verdict = VERDICT[mistake.verdict] || '未判定'
    const reasonKey = mistake.errorReason || mistake.type || ''
    const reason = REASON[reasonKey] || ''

    const cards = await readJsonl(cardsFileOf(ctx.profileId))
    const pointCards = mistake.point
      ? cards.filter(card => card.point === mistake.point).slice(-3).reverse()
      : []

    const similar = rows
      .filter(row => row.id !== mistake.id && row.point && row.point === mistake.point)
      .slice(-3)
      .reverse()
      .map(row => ({ id: row.id, stem: String(row.stem || '').slice(0, 80), at: row.createdAt || row.at || '' }))

    const steps = []
    if (mistake.verdict === 'blank-unknown' || mistake.subtype) {
      steps.push('先分清是「不会」还是「没时间」：不会就回知识点，没时间就练限时。')
    }
    if (reasonKey === 'concept') steps.push('把这条知识点写成 3 句话：定义、适用条件、一个例子；然后重做本题。')
    if (reasonKey === 'calc') steps.push('把计算步骤拆成 2 步以内的小段，每步验算一次。')
    if (reasonKey === 'reading') steps.push('圈出题干里的限制词（至少/最多/不正确），再选。')
    if (reasonKey === 'method') steps.push('对照正解的第一步，看它为什么换了方法。')
    if (reasonKey === 'careless') steps.push('把易错处写成一句提醒，下次做题前读一遍。')
    if (mistake.rightAnswer) steps.push('合上答案自己重做一遍，做对再点「复习 +1」。')

    // 提示阶梯：定位 → 方法 → 接近答案（默认不直接给答案）
    const pointName = mistake.point || '这道题'
    const hints = mistakeHintLadder({ ...mistake, point: pointName })
    // 变式题：同科目同知识点的题库题（本地规则，不调用模型）
    const bankRows = await readJsonl(questionsFileOf(ctx.profileId))
    const variants = bankRows
      .filter(row => String(row.subject || '') === String(mistake.subject || '') && (!mistake.point || String(row.point || '') === String(mistake.point)))
      .slice(-3)
      .reverse()
      .map(row => ({ id: row.id, stem: String(row.stem || '').slice(0, 100), point: row.point || '', kind: row.kind || '' }))
    const tutor = await mistakeTutorHistory(ctx, id)

    const hintLevel = Number(input.hint)
    if (Number.isFinite(hintLevel) && hintLevel >= 1 && hintLevel <= 3) {
      await logEvent('hint.view', {
        entityType: 'mistake', entityId: id, point: mistake.point || '', result: 'hint-' + Math.floor(hintLevel),
      })
    }

    return {
      ok: true,
      id,
      point: mistake.point || '',
      verdict,
      reason,
      stem: mistake.stem || '',
      studentAnswer: mistake.studentAnswer || mistake.myAnswer || '',
      rightAnswer: mistake.rightAnswer || '',
      analysis: mistake.analysis || '',
      cards: pointCards.map(card => ({ id: card.id, title: card.title, body: card.body })),
      similar,
      steps,
      hints,
      variants,
      tutor,
      hintLevel: Number.isFinite(hintLevel) ? Math.floor(hintLevel) : 0,
      line: (mistake.point ? '【' + mistake.point + '】' : '') + verdict + (reason ? ' · ' + reason : ''),
    }
  }

  // ── 每日推荐（feed）：按日期做种子，同一天稳定、跨天变化 ──────────────
  const FEED_NEWS_TTL = 30 * 60 * 1000
  let feedNewsCache = { at: 0, items: [] }
  const FEED_PATTERNS = [
    { title: '开头 · 现象引入', text: 'With the rapid development of information technology, online learning has become an increasingly common choice for college students.', cn: '随着信息技术的快速发展，在线学习已经成为大学生越来越普遍的选择。', usage: '议论文首段引出背景，后面接 "This trend has aroused wide public concern." 自然过渡。', source: '' },
    { title: '开头 · 观点对比', text: 'When it comes to whether students should take part-time jobs, opinions vary from person to person: some regard it as valuable practice, while others worry that it may distract them from study.', cn: '谈到学生是否应该做兼职，人们看法不一：有人认为这是宝贵的锻炼，也有人担心它会分散学习精力。', usage: '典型 "双观点" 开头，适合利弊分析类题目；后半句可直接作为对比段的第一句。', source: '' },
    { title: '开头 · 引用名言', text: 'As the old saying goes, "Rome was not built in a day." This proverb reminds us that any meaningful progress, including English learning, calls for patience and steady effort.', cn: '正如古语所说："罗马不是一天建成的。" 这句谚语提醒我们，任何有意义的进步——包括英语学习——都需要耐心与持续的努力。', usage: '名言开头必须"翻译+落到自己的论点"，否则显得空。可替换引语为 "Where there is a will, there is a way."', source: '英语谚语（民间，出处不详）' },
    { title: '过渡 · 递进', text: 'What is more important, regular review plays a vital role in turning short-term memory into long-term knowledge, which is exactly what most students lack.', cn: '更重要的是，定期复习在把短期记忆转化为长期知识方面起着关键作用，而这正是大多数学生所欠缺的。', usage: '第二段开头用，先递进再点出"问题所在"，为下文建议铺垫。', source: '' },
    { title: '论证 · 举例', text: 'A case in point is a freshman who spends twenty minutes reviewing vocabulary every morning; within one semester his reading speed improved by nearly thirty percent.', cn: '一个典型的例子是一名大一新生，他每天早上花二十分钟复习词汇；一个学期内，他的阅读速度提高了近百分之三十。', usage: '举例要"具体到人+具体数字"，比空泛的 "For example, many students..." 有力得多。', source: '' },
    { title: '论证 · 因果', text: 'The reason why so many students fail to keep their plans lies in the fact that they set goals that are too ambitious to carry out in daily life.', cn: '许多学生无法坚持计划的原因在于：他们设定的目标过于宏大，难以在日常生活中执行。', usage: '因果句模板：The reason why ... lies in the fact that ...；可反向用于"结果→原因"。', source: '' },
    { title: '让步 · 转折', text: 'Admittedly, part-time jobs may take up some study time; nevertheless, the communication skills and sense of responsibility they cultivate are far more valuable in the long run.', cn: '诚然，兼职可能会占用一些学习时间；然而，从长远来看，它们所培养的沟通能力和责任感要宝贵得多。', usage: '让步段标准结构：Admittedly, ...; nevertheless, ...。先承认对方有理，再反驳，评分友好。', source: '' },
    { title: '结尾 · 呼吁', text: 'Only in this way can we make the best use of our limited time and turn every small effort into visible progress in the near future.', cn: '只有这样，我们才能充分利用有限的时间，并在不久的将来把每一份微小的努力变成看得见的进步。', usage: 'Only in this way can we ... 是倒装句，结尾用能提分；注意 can 提前后动词用原形。', source: '' },
    { title: '结尾 · 总结', text: 'Taking all these factors into consideration, we may safely draw the conclusion that a balanced plan, rather than a perfect one, is what really keeps us moving forward.', cn: '综合考虑所有这些因素，我们可以有把握地得出结论：真正让我们不断前进的，是一个平衡的计划，而不是一个完美的计划。', usage: '总结段万能句型；把 rather than 结构用上，句式复杂度立刻提升。', source: '' },
    { title: '名言 · 坚持', text: 'Thomas Edison once said, "Genius is one percent inspiration and ninety-nine percent perspiration," which perfectly explains why consistent practice matters more than talent.', cn: '托马斯·爱迪生曾说："天才是百分之一的灵感加百分之九十九的汗水。" 这句话完美解释了为什么持续练习比天赋更重要。', usage: '引用后必须用 which 从句把它和论点绑定，否则是"贴名言"。', source: 'Thomas Edison（托马斯·爱迪生）' },
  ]

  function feedHash (text) {
    let hash = 7
    for (const ch of String(text)) hash = (hash * 31 + ch.charCodeAt(0)) % 1000003
    return hash
  }

  function feedRotate (list, seed) {
    if (!Array.isArray(list) || list.length === 0) return []
    const offset = Math.abs(seed) % list.length
    return list.slice(offset).concat(list.slice(0, offset))
  }

  // 国内可直连的 RSS（Google News / RSSHub 实测被墙）
  const FEED_NEWS_SOURCES = [
    { name: '少数派', url: 'https://sspai.com/feed' },
    { name: 'IT之家', url: 'https://www.ithome.com/rss/' },
    { name: '爱范儿', url: 'https://www.ifanr.com/feed' },
    { name: '小众软件', url: 'https://www.appinn.com/feed/' },
  ]

  function parseRss (xml, sourceName) {
    const items = []
    for (const block of xml.split('<item>').slice(1, 16)) {
      const title = (block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1]
      const link = (block.match(/<link>([\s\S]*?)<\/link>/) || [])[1]
      if (!title || !link) continue
      const clean = String(title)
        .replace(/<[^>]+>/g, '')
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
        .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim()
      if (clean === '') continue
      const image = (block.match(/<enclosure[^>]*url="([^"]+)"/) || block.match(/<media:content[^>]*url="([^"]+)"/) || [])[1] || null
      const pub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || ''
      const at = pub ? new Date(pub).toISOString() : ''
      items.push({ title: clean.slice(0, 80), url: String(link).trim(), source: sourceName, image, at })
    }
    return items
  }

  async function fetchHotNews () {
    if (!(await networkEnabled())) return []
    const now = Date.now()
    if (now - feedNewsCache.at < FEED_NEWS_TTL) return feedNewsCache.items
    const collected = []
    for (const source of FEED_NEWS_SOURCES) {
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 6000)
        const response = await fetch(source.url, { signal: controller.signal })
        clearTimeout(timer)
        if (!response.ok) continue
        collected.push(...parseRss(await response.text(), source.name))
      } catch {
        /* 单个源失败不影响其它源 */
      }
    }
    const seen = new Set()
    const bySource = new Map()
    for (const item of collected) {
      if (!item.title || /首页推荐|登录|注册/.test(item.title)) continue
      const key = item.title.replace(/\s+/g, '').slice(0, 24)
      if (seen.has(key)) continue
      seen.add(key)
      const list = bySource.get(item.source) || []
      list.push(item)
      bySource.set(item.source, list)
    }
    // 各来源轮流取，避免全是一个站的内容
    const unique = []
    const groups = [...bySource.values()]
    for (let index = 0; unique.length < 20 && groups.some(group => index < group.length); index += 1) {
      for (const group of groups) {
        if (group[index]) unique.push(group[index])
      }
    }
    if (unique.length > 0) feedNewsCache = { at: now, items: unique }
    return unique.length > 0 ? unique : feedNewsCache.items
  }

  async function dailyFeed ({ fresh } = {}) {
    const ctx = await ready()
    const today = isoDay(0)
    const base = today.replace(/-/g, '')
    const jitter = (fresh === true || fresh === '1' || fresh === 'yes') ? Math.floor(Math.random() * 997) : 0
    const seed = (key) => feedHash(base + '|' + key) + jitter

    const words = await readJsonl(wordsFileOf(ctx.profileId))
    const questions = await readJsonl(questionsFileOf(ctx.profileId))
    const mastery = await pointMastery()
    const subjects = (ctx.profile.subjects || []).map(item => item.key)
    const subjectName = new Map((ctx.profile.subjects || []).map(item => [item.key, item.name]))
    // P1：用户反馈影响排序——不相关 7 天、已掌握 30 天、稍后 1 天内不再推荐
    const feedback = await readJsonl(feedFeedbackFileOf(ctx.profileId))
    const windows = { irrelevant: 7, mastered: 30, later: 1 }
    const suppressPoint = new Set()
    const suppressItem = new Set()
    for (const row of feedback) {
      const days = windows[row.action] ?? 0
      if (!(days > 0)) continue
      const until = new Date(Date.now() - days * 86400000).toISOString()
      if (String(row.at || '') < until) continue
      if (row.subject) suppressPoint.add(String(row.subject) + '|' + String(row.point || ''))
      if (row.itemId) suppressItem.add(String(row.itemId))
    }
    let suppressedCount = 0

    const items = []
    for (const subject of subjects) {
      const pool = (mastery.points || []).filter(point => point.subject === subject && point.mastery !== null && point.mastery < 0.7)
      const ordered = feedRotate(pool, seed('point:' + subject))
      const viable = ordered.filter(point => {
        if (suppressPoint.has(subject + '|' + String(point.point || ''))) { suppressedCount += 1; return false }
        return true
      })
      if (viable.length === 0) continue
      const point = viable[0]
      const pointCards = (await readJsonl(cardsFileOf(ctx.profileId))).filter(card => card.point === point.point)
      const cardBody = pointCards.length > 0 ? String(pointCards[pointCards.length - 1].body || '') : ''
      const reasonGuide = {
        concept: '概念没学透：先用一句话说清「它是什么」，再举一个反例，最后重做本题。',
        calc: '计算出错：把步骤拆到两步以内，每步验算一次，别在脑子里跳步。',
        reading: '审题偏差：圈出限制词（至少/最多/不正确），再动笔。',
        method: '方法不对：先看正解第一步为什么换方法，再对照自己的第一步。',
        careless: '粗心：把这次的易错处写成一句提醒，下次做题前读一遍。',
      }
      items.push({
        id: 'point-' + subject,
        type: 'point',
        subject,
        subjectName: subjectName.get(subject) || subject,
        title: point.point,
        detail: '掌握度 ' + Math.round(point.mastery * 100) + '% · 错过 ' + point.wrong + ' 道',
        brief: cardBody.split('\n').filter(Boolean).slice(0, 2).join(' ').slice(0, 120) || ('这条知识点属于「' + (subjectName.get(subject) || subject) + '」，目前掌握度 ' + Math.round(point.mastery * 100) + '%，错过 ' + point.wrong + ' 道题。'),
        steps: [
          '它是什么：' + point.point + (point.point.length < 18 ? '（' + (subjectName.get(subject) || subject) + ' 基础概念）' : ''),
          '为什么错：' + (point.errorReasons && Object.keys(point.errorReasons).length > 0 ? Object.entries(point.errorReasons).sort((left, right) => right[1] - left[1]).slice(0, 1).map(entry => (reasonGuide[entry[0]] || entry[0] + '：' + entry[1] + ' 次')).join('') : '还没有标注错因，先从最近一道错题标起'),
          '怎么记：合上答案重做一遍，做对点「复习 +1」，三天后再看一次',
        ],
        action: { tab: 'mistakes' },
        reason: '掌握度 ' + Math.round(point.mastery * 100) + '%（低于 70% 提醒线）；已错过 ' + point.wrong + ' 道',
        why: { basis: 'mastery-gap', mastery: point.mastery, wrong: point.wrong },
      })
    }

    const wordPick = feedRotate(words, seed('word')).slice(0, 4).map(item => ({
      word: item.word,
      meaning: item.meaning || '',
      phonetic: item.phonetic || '',
    }))
    const wordsDue = words.filter(item => typeof item.nextAt === 'string' && item.nextAt !== '' && item.nextAt <= today).length
    if (wordPick.length > 0 && !suppressItem.has('words')) {
      items.push({
        id: 'words',
        type: 'words',
        title: '今日 ' + wordPick.length + ' 词',
        words: wordPick,
        action: { tab: 'words' },
        reason: '词库随机 ' + wordPick.length + ' 词' + (wordsDue > 0 ? '（今天有 ' + wordsDue + ' 个到期）' : ''),
        why: { basis: 'word-due', due: wordsDue, total: words.length },
      })
    } else if (wordPick.length > 0 && suppressItem.has('words')) {
      suppressedCount += 1
    }

    if (questions.length > 0 && !suppressItem.has('question')) {
      // 优先从最薄弱的知识点抽题（理由可解释：掌握度最低优先）
      const weakPoints = (mastery.points || [])
        .filter(point => point.mastery !== null && !suppressPoint.has(point.subject + '|' + point.point))
        .slice()
        .sort((left, right) => left.mastery - right.mastery)
      const weakPoint = weakPoints[0] || null
      const pool = weakPoint
        ? questions.filter(row => row.point === weakPoint.point && !suppressPoint.has(String(row.subject) + '|' + String(row.point || '')))
        : questions
      const pick = (pool.length > 0 ? feedRotate(pool, seed('question')) : feedRotate(questions, seed('question')))[0]
      items.push({
        id: 'question',
        type: 'question',
        subject: pick.subject || '',
        point: pick.point || '',
        title: '今日一题 · ' + (pick.point || pick.subject || '综合'),
        stem: String(pick.stem || '').slice(0, 220),
        answer: String(pick.answer || ''),
        analysis: String(pick.analysis || ''),
        action: { tab: 'bank' },
        reason: weakPoint
          ? '来自最薄弱知识点「' + weakPoint.point + '」（掌握度 ' + Math.round(weakPoint.mastery * 100) + '%）'
          : '从题库随机抽一道',
        why: weakPoint ? { basis: 'weakest-point', point: weakPoint.point, mastery: weakPoint.mastery } : { basis: 'random' },
      })
    } else if (suppressItem.has('question')) {
      suppressedCount += 1
    }

    const pattern = feedRotate(FEED_PATTERNS, seed('pattern'))[0]
    if (pattern && !suppressItem.has('pattern')) {
      items.push({
        id: 'pattern',
        type: 'pattern',
        title: '英语写作 · ' + pattern.title,
        detail: pattern.text,
        cn: pattern.cn || '',
        usage: pattern.usage || '',
        source: pattern.source || '',
        reason: '写作素材每日轮换（素材库 ' + FEED_PATTERNS.length + ' 条；出处见卡片）',
        why: { basis: 'pattern-rotation' },
      })
    } else if (suppressItem.has('pattern')) {
      suppressedCount += 1
    }

    const news = await fetchHotNews()
    const newsPick = feedRotate(news, seed('news')).slice(0, 6)
    const enriched = await Promise.all(newsPick.map(async item => {
      const extra = await fetchArticleSummary(item.url)
      return { ...item, summary: extra.summary || '', image: item.image || extra.image || null }
    }))
    for (let index = 0; index < enriched.length; index += 1) {
      const item = enriched[index]
      items.push({
        id: 'news-' + index,
        type: 'news',
        title: item.title,
        summary: item.summary,
        url: item.url,
        source: item.source,
        at: item.at || '',
        image: item.image || null,
        tone: feedHash(item.title) % 6,
        reason: '资讯频道（与备考资料分开）：来源 ' + (item.source || '未知'),
        why: { basis: 'news-channel', source: item.source || '' },
      })
    }

    return {
      ok: true,
      date: today,
      fresh: jitter > 0,
      items,
      counts: items.reduce((acc, item) => { acc[item.type] = (acc[item.type] || 0) + 1; return acc }, {}),
      newsOnline: news.length > 0,
      suppressed: suppressedCount,
      line: '今日推荐 ' + items.length + ' 条' + (news.length > 0 ? '（含热门快讯）' : '（离线）') + (suppressedCount > 0 ? '（按你的反馈已跳过 ' + suppressedCount + ' 条）' : ''),
    }
  }

  /** P1：推荐反馈（不相关 7 天 / 已掌握 30 天 / 稍后 1 天内不再推荐）。 */
  const FEED_FEEDBACK_ACTIONS = ['irrelevant', 'mastered', 'later']
  async function postFeedFeedback ({ itemId, itemType, subject, point, action } = {}) {
    const ctx = await ready()
    const wanted = String(itemId || '').trim()
    if (wanted === '') throw new StudyError(400, 'missing-item', '缺少 itemId')
    if (!FEED_FEEDBACK_ACTIONS.includes(action)) throw new StudyError(400, 'bad-action', 'action 只能是 irrelevant / mastered / later')
    const row = {
      id: 'ff_' + Date.now().toString(36) + '_' + String(Math.floor(Math.random() * 1000)).padStart(3, '0'),
      itemId: wanted,
      itemType: itemType ? String(itemType).slice(0, 20) : '',
      subject: subject ? String(subject).slice(0, 20) : '',
      point: point ? String(point).slice(0, 80) : '',
      action,
      at: new Date().toISOString(),
    }
    const file = feedFeedbackFileOf(ctx.profileId)
    await ensureDir(path.dirname(file))
    await fs.appendFile(file, JSON.stringify(row) + '\n', 'utf8')
    return { ok: true, feedback: row, line: '反馈已记录：' + ({ irrelevant: '不相关（7 天不再推荐）', mastered: '已掌握（30 天不再推荐）', later: '稍后（明天再看）' }[action]) }
  }

  async function listFeedFeedback ({ limit = 20 } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(feedFeedbackFileOf(ctx.profileId))
    const max = Math.max(1, Math.min(Number(limit) || 20, 200))
    return { ok: true, total: rows.length, items: rows.slice(-max).reverse() }
  }

  /** P1：冲刺学习块执行记录（开始/暂停/完成/跳过 + 实际用时 → StudyEvent）。 */
  const SPRINT_RESULTS = ['done', 'paused', 'skipped']
  const SPRINT_TARGETS = ['mistakes', 'paper', 'words', 'plan', 'free']
  async function recordSprint ({ targetType, targetId, plannedSec, actualSec, result } = {}) {
    const ctx = await ready()
    if (!SPRINT_RESULTS.includes(result)) throw new StudyError(400, 'bad-result', 'result 只能是 done / paused / skipped')
    const planned = Math.max(60, Math.min(Number(plannedSec) || 900, 4 * 3600))
    const actual = Math.max(0, Math.min(Number(actualSec) || 0, 4 * 3600))
    const type = SPRINT_TARGETS.includes(targetType) ? targetType : 'free'
    const row = {
      id: 'sp_' + Date.now().toString(36) + '_' + String(Math.floor(Math.random() * 1000)).padStart(3, '0'),
      date: isoDay(0),
      targetType: type,
      targetId: targetId ? String(targetId).slice(0, 80) : '',
      plannedSec: Math.floor(planned),
      actualSec: Math.floor(actual),
      result,
      at: new Date().toISOString(),
    }
    const file = sprintFileOf(ctx.profileId)
    await ensureDir(path.dirname(file))
    await fs.appendFile(file, JSON.stringify(row) + '\n', 'utf8')
    await logEvent(result === 'skipped' ? 'sprint.skip' : 'sprint.complete', {
      entityType: 'sprint', entityId: row.id, durationMs: row.actualSec * 1000,
      result: result + '/' + Math.round(row.actualSec) + 's',
    })
    const minutes = Math.round(row.actualSec / 60 * 10) / 10
    return {
      ok: true,
      session: row,
      line: (result === 'done' ? '完成一块冲刺（' : result === 'skipped' ? '跳过一块冲刺（' : '暂停记录（') + minutes + ' 分钟）',
    }
  }

  async function sprintSummary ({ date } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(sprintFileOf(ctx.profileId))
    const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : isoDay(0)
    const today = rows.filter(row => row.date === day)
    const totalSec = today.reduce((acc, row) => acc + (Number(row.actualSec) || 0), 0)
    const byResult = { done: 0, paused: 0, skipped: 0 }
    for (const row of today) byResult[row.result] = (byResult[row.result] || 0) + 1
    return {
      ok: true,
      date: day,
      count: today.length,
      totalSec,
      totalMin: Math.round(totalSec / 60 * 10) / 10,
      byResult,
      items: today.slice(-10).reverse(),
      line: '今日冲刺：' + byResult.done + ' 块完成 · ' + (totalSec < 60 ? (Math.round(totalSec / 6) / 10) : Math.round(totalSec / 60)) + ' 分钟' + (byResult.skipped > 0 ? ' · 跳过 ' + byResult.skipped : ''),
    }
  }

  // ── 打字练习（借鉴 monkeytype 的 CPM/准确率/最佳记录，keybr 的薄弱词统计） ──
  function typingFileOf (profileId) { return path.join(profileDir(profileId), 'typing.jsonl') }

  async function recordTyping (input = {}) {
    const ctx = await ready()
    const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
    const seconds = Math.max(1, num(input.durationSec, 0))
    const chars = Math.max(1, num(input.chars, 0))
    const correctChars = Math.max(0, Math.min(num(input.correctChars, 0), chars))
    const words = Math.max(0, num(input.words, 0))
    const row = {
      id: 'typing_' + Date.now().toString(36),
      at: new Date().toISOString(),
      mode: String(input.mode || 'time'),
      durationSec: Math.round(seconds),
      chars,
      correctChars,
      words,
      cpm: Math.round((correctChars / seconds) * 60),
      wpm: Math.round((words / seconds) * 60),
      accuracy: Number((correctChars / chars).toFixed(3)),
      errors: Array.isArray(input.errors)
        ? input.errors.slice(0, 60).map(item => ({
          expected: String(item && item.expected || '').slice(0, 40),
          typed: String(item && item.typed || '').slice(0, 40),
        }))
        : [],
    }
    const rows = await readJsonl(typingFileOf(ctx.profileId))
    await writeJsonl(typingFileOf(ctx.profileId), [...rows, row])
    await logEvent('typing.session', {
      entityType: 'typing', entityId: row.id, durationMs: row.durationSec * 1000,
      result: row.cpm + 'cpm/' + Math.round(row.accuracy * 100) + '%', source: 'typing',
    })
    return { ok: true, item: row, line: row.cpm + ' CPM · 准确率 ' + Math.round(row.accuracy * 100) + '%' }
  }

  async function typingStats () {
    const ctx = await ready()
    const rows = await readJsonl(typingFileOf(ctx.profileId))
    if (rows.length === 0) {
      return { ok: true, total: 0, bestCpm: null, avgCpm: null, avgAccuracy: null, days: [], weakWords: [], recent: [], line: '还没有打字记录' }
    }
    const recent = rows.slice(-10)
    const bestCpm = rows.reduce((max, row) => Math.max(max, Number(row.cpm) || 0), 0)
    const avgCpm = Math.round(recent.reduce((sum, row) => sum + (Number(row.cpm) || 0), 0) / recent.length)
    const avgAccuracy = Number((recent.reduce((sum, row) => sum + (Number(row.accuracy) || 0), 0) / recent.length).toFixed(3))
    // 最近 7 天：按日期聚合次数与最好成绩
    const byDay = new Map()
    for (const row of rows) {
      const day = String(row.at || '').slice(0, 10)
      if (!day) continue
      const bucket = byDay.get(day) || { date: day, count: 0, bestCpm: 0 }
      bucket.count += 1
      bucket.bestCpm = Math.max(bucket.bestCpm, Number(row.cpm) || 0)
      byDay.set(day, bucket)
    }
    const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-7)
    // 薄弱词：打错次数最多的 expected
    const wrong = new Map()
    for (const row of rows) {
      for (const error of row.errors || []) {
        const key = String(error.expected || '').trim().toLowerCase()
        if (key === '') continue
        wrong.set(key, (wrong.get(key) || 0) + 1)
      }
    }
    const weakWords = [...wrong.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([word, count]) => ({ word, count }))
    return {
      ok: true,
      total: rows.length,
      bestCpm,
      avgCpm,
      avgAccuracy,
      days,
      weakWords,
      recent: rows.slice(-10).reverse().map(row => ({
        id: row.id, at: row.at, cpm: row.cpm, accuracy: row.accuracy,
        durationSec: row.durationSec, words: row.words, mode: row.mode,
      })),
      line: '共 ' + rows.length + ' 次 · 最佳 ' + bestCpm + ' CPM · 近 10 次均 ' + avgCpm + ' CPM',
    }
  }

  // ── 语言包 ─────────────────────────────────────────────────────────────
  async function getLocale ({ lang } = {}) {
    const dict = await loadLocale(lang)
    return { ok: true, lang: supportedLocales().includes(String(lang)) ? String(lang) : 'zh', dict, line: Object.keys(dict).length + ' 条文案' }
  }

  // ── 知识点掌握度（借鉴 DeepTutor 的「精通之路」，但用本地数据算，不猜） ──────
  /**
   * 掌握度 = 测评得分率 - 错题惩罚 + 复习稳定性加成，全部可解释、可回溯到具体记录。
   * 没有数据的知识点返回 level='未测'，不当成 0 分。
   */
  async function pointMastery () {
    const ctx = await ready()
    const mistakes = await readJsonl(mistakesFile(ctx.profileId))
    const assessments = await listRows(assessmentFileOf(ctx.profileId))
    const buckets = new Map()

    const touch = (subject, point) => {
      const key = String(subject || '') + '|' + String(point || '')
      if (!buckets.has(key)) {
        buckets.set(key, {
          subject, point: String(point || ''),
          wrong: 0, correct: 0, blank: 0,
          stabilitySum: 0, stabilityCount: 0,
          assessScore: 0, assessFull: 0, assessCount: 0,
          ids: [], lastAt: null,
        })
      }
      return buckets.get(key)
    }

    for (const row of mistakes) {
      const bucket = touch(row.subject, row.point)
      if (row.verdict === 'correct') bucket.correct += 1
      else if (String(row.verdict || '').startsWith('blank')) bucket.blank += 1
      else bucket.wrong += 1
      const stability = Number(row.review && row.review.stability)
      if (Number.isFinite(stability) && stability > 0) {
        bucket.stabilitySum += stability
        bucket.stabilityCount += 1
      }
      if (bucket.ids.length < 8) bucket.ids.push(row.id)
      const at = row.updatedAt || row.createdAt || null
      if (at && (!bucket.lastAt || at > bucket.lastAt)) bucket.lastAt = at
    }

    for (const assessment of assessments) {
      for (const item of assessment.knowledge ?? []) {
        const bucket = touch(assessment.subject, item.point)
        bucket.assessScore += Number(item.score) || 0
        bucket.assessFull += Number(item.full) || 0
        bucket.assessCount += 1
      }
    }

    const points = [...buckets.values()].map(bucket => {
      const hasAssess = bucket.assessFull > 0
      const rate = hasAssess ? bucket.assessScore / bucket.assessFull : null
      const attempts = bucket.wrong + bucket.correct + bucket.blank
      const stability = bucket.stabilityCount > 0 ? bucket.stabilitySum / bucket.stabilityCount : 0
      const penalty = Math.min(0.4, bucket.wrong * 0.12 + bucket.blank * 0.04)
      const bonus = Math.min(0.25, stability / 24)
      let score = null
      if (hasAssess || attempts > 0) {
        const base = hasAssess ? rate : 0.55
        score = Math.max(0, Math.min(1, base - penalty + bonus))
      }
      const level = score === null ? '未测' : score < 0.5 ? '薄弱' : score < 0.7 ? '不稳' : '稳'
      return {
        subject: bucket.subject,
        point: bucket.point || '（未标注）',
        mastery: score === null ? null : Number(score.toFixed(3)),
        level,
        wrong: bucket.wrong,
        correct: bucket.correct,
        blank: bucket.blank,
        assessRate: rate === null ? null : Number(rate.toFixed(3)),
        avgStability: bucket.stabilityCount > 0 ? Number(stability.toFixed(2)) : null,
        evidence: bucket.ids,
        lastAt: bucket.lastAt,
      }
    })

    points.sort((left, right) => {
      const a = left.mastery === null ? 2 : left.mastery
      const b = right.mastery === null ? 2 : right.mastery
      return a - b
    })
    const measured = points.filter(item => item.mastery !== null)
    return {
      ok: true,
      total: points.length,
      measured: measured.length,
      average: measured.length > 0 ? Number((measured.reduce((sum, item) => sum + item.mastery, 0) / measured.length).toFixed(3)) : null,
      points,
      weak: points.filter(item => item.level === '薄弱').slice(0, 10),
      line: measured.length === 0 ? '还没有可算掌握度的数据' : '已测 ' + measured.length + ' / ' + points.length + ' 个知识点',
    }
  }

  // ── 文档导出：错题本 / 周报 ──────────────────────────────────────────
  async function exportMistakesDocx ({ subject, limit = 200 } = {}) {
    const ctx = await ready()
    const rows = await readJsonl(mistakesFile(ctx.profileId))
    const filtered = rows.filter(row => !subject || row.subject === subject).slice(-Math.max(1, Math.min(Number(limit) || 200, 500)))
    if (filtered.length === 0) throw new StudyError(400, 'empty', '没有可导出的错题')
    const blocks = []
    const groups = new Map()
    for (const row of filtered) {
      if (!groups.has(row.subject)) groups.set(row.subject, [])
      groups.get(row.subject).push(row)
    }
    for (const [subjectKey, items] of groups) {
      const label = (ctx.profile.subjects || []).find(item => item.key === subjectKey || item.name === subjectKey)
      blocks.push({ type: 'heading', text: label ? label.name : subjectKey })
      blocks.push({ type: 'muted', text: '共 ' + items.length + ' 道' })
      for (const row of items) {
        blocks.push({ type: 'text', text: '[' + row.id + '] ' + (row.stem || '（见题图）') })
        const meta = []
        if (row.studentAnswer) meta.push('我的答案：' + row.studentAnswer)
        if (row.rightAnswer) meta.push('正确答案：' + row.rightAnswer)
        if (row.analysis) meta.push('解析：' + row.analysis)
        if (row.point) meta.push('知识点：' + row.point)
        if (row.errorReason) meta.push('错因：' + row.errorReason)
        if (row.review && row.review.nextAt) meta.push('下次复习：' + row.review.nextAt)
        meta.push('题图：' + row.file + (row.crop ? '（裁切区域）' : ''))
        blocks.push({ type: 'muted', text: meta.join('　｜　') })
        blocks.push({ type: 'divider' })
      }
    }
    const docx = buildBlocksDocx({
      title: '错题本',
      subtitle: (ctx.profile.name || '') + ' · ' + isoDay(0) + ' · ' + filtered.length + ' 道',
      blocks,
    })
    const dir = path.join(ctx.libraryRoot, '出卷')
    await fs.mkdir(dir, { recursive: true })
    const file = path.join(dir, '错题本-' + isoDay(0).replace(/-/g, '') + '.docx')
    await fs.writeFile(file, docx)
    return { ok: true, file, count: filtered.length, line: '错题本已导出：' + filtered.length + ' 道 → ' + file }
  }

  async function exportWeeklyDocx () {
    const ctx = await ready()
    const today = isoDay(0)
    const weekAgo = dayParts(new Date(Date.now() - 7 * 86400000)).yyyymmdd
    const mistakes = await readJsonl(mistakesFile(ctx.profileId))
    const assessments = await listRows(assessmentFileOf(ctx.profileId))
    const words = await readJsonl(wordsFileOf(ctx.profileId))
    const recentMistakes = mistakes.filter(row => String(row.created || '').slice(0, 10) >= weekAgo)
    const recentAssessments = assessments.filter(row => String(row.date || '') >= weekAgo)
    const due = mistakes.filter(row => row.review && row.review.nextAt && row.review.nextAt <= today).length
    const gateRows = evaluateGates(ctx.profile, assessments)
    const blocks = [
      { type: 'table', headers: ['指标', '数值'], rows: [
        ['本周新增错题', String(recentMistakes.length)],
        ['本周测评', String(recentAssessments.length)],
        ['错题总数', String(mistakes.length)],
        ['今日到期复习', String(due)],
        ['待确认入库', String(mistakes.filter(row => row.status === 'pending').length)],
        ['单词总数', String(words.length)],
      ] },
    ]
    if (gateRows.length > 0) {
      blocks.push({ type: 'heading', text: '阶段门槛' })
      blocks.push({ type: 'table', headers: ['门槛', '当前', '判定'], rows: gateRows.map(gate => [gate.label, gate.current === null ? '—' : String(gate.current), gate.status]) })
    }
    blocks.push({ type: 'heading', text: '本周新增' })
    if (recentMistakes.length === 0) blocks.push({ type: 'muted', text: '本周没有新增错题。' })
    for (const row of recentMistakes.slice(0, 30)) {
      blocks.push({ type: 'text', text: '[' + row.id + '] ' + String(row.stem || '（题图）').slice(0, 80) })
    }
    const tasks = await todayTasks()
    blocks.push({ type: 'heading', text: '下周建议' })
    for (const task of tasks.tasks) blocks.push({ type: 'text', text: '· ' + task.title + '：' + (task.detail || '') })
    if (tasks.tasks.length === 0) blocks.push({ type: 'text', text: '· 按当前计划推进，无需调整。' })
    const docx = buildBlocksDocx({ title: '本周学习报告', subtitle: (ctx.profile.name || '') + ' · ' + weekAgo + ' → ' + today, blocks })
    const dir = path.join(ctx.libraryRoot, '出卷')
    await fs.mkdir(dir, { recursive: true })
    const file = path.join(dir, '周报-' + today.replace(/-/g, '') + '.docx')
    await fs.writeFile(file, docx)
    return { ok: true, file, line: '周报已导出 → ' + file }
  }

  function recordClientMount (body = {}) {
    mounts.count += 1
    mounts.lastAt = new Date().toISOString()
    mounts.lastSlot = typeof body.slot === 'string' ? body.slot : 'main'
    mounts.lastUserAgent = typeof body.userAgent === 'string' ? body.userAgent.slice(0, 200) : null
    return { ok: true, count: mounts.count, at: mounts.lastAt }
  }

  async function updateSettings (patch = {}) {
    const ctx = await ready()
    const next = { ...ctx.settings }
    if (typeof patch.libraryRoot === 'string' && patch.libraryRoot !== '') next.libraryRoot = patch.libraryRoot
    if (typeof patch.activeProfile === 'string' && patch.activeProfile !== '') next.activeProfile = patch.activeProfile
    const saved = await saveSettings(next)
    cached = null
    readyPromise = null
    return { ok: true, settings: saved }
  }

  const guard = (task) => (...args) => withLock('dsh-study:mutate', () => task(...args))

  return {
    ready,
    health,
    overview,
    loadState,
    updateState: guard(updateState),
    listMistakes,
    importImages: guard(importImages),
    updateMistake: guard(updateMistake),
    splitMistakes: guard(splitMistakes),
    searchMistakes,
    searchAll,
    importCenter,
    batchRecords,
    listOperations,
    undoOperation: guard(undoOperation),
    completeFocus,
    startRetest,
    practiceFromResource,
    gradeRetest,
    remediateAssessment,
    todaySnapshot,
    dashboard,
    inbox,
    recordTodayFeedback,
    reviewMistake: guard(reviewMistake),
    mediaFile,
    recordClientMount,
    recordToolReport,
    removeRecord: guard(removeRecord),
    openInSession: guard(openInSession),
    sessionPrompt,
    tutorStatus,
    tutorFeedback: guard(tutorFeedback),
    latestSessionReply: guard(latestSessionReply),
    updateProfileSettings: guard(updateProfileSettings),
    updateNetworkSetting: guard(updateNetworkSetting),
    updateWordConfig: guard(updateWordConfig),
    getWordConfig: guard(getWordConfig),
    getLocale,
    dailyFeed,
    explainMistake,
    getStudyFolder,
    setStudyFolder,
    importWordFile,
    recordTyping: guard(recordTyping),
    typingStats,
    pointMastery,
    importResourceFolder: guard(importResourceFolder),
    addQuestions: guard(addQuestions),
    editQuestion: guard(editQuestion),
    setQuestionLifecycle: guard(setQuestionLifecycle),
    removeQuestion: guard(removeQuestion),
    reviewQuestion: guard(reviewQuestion),
    checkQuestionQuality: guard(checkQuestionQuality),
    addPassage: guard(addPassage),
    listPassages,
    recordEvent: guard(recordEvent),
    listEvents,
    eventSummary,
    metricsSnapshot,
    postFeedFeedback: guard(postFeedFeedback),
    listFeedFeedback,
    recordSprint: guard(recordSprint),
    sprintSummary,
    reviewSource: guard(reviewSource),
    listQuestions,
    getQuestion,
    exportQuestions: guard(exportQuestions),
    exportPapers: guard(exportPapers),
    importQuestions: guard(importQuestions),
    importQuestionsFromPublic: guard(importQuestionsFromPublic),
    migrateQuestions: guard(migrateQuestions),
    blueprintsList: guard(blueprintsList),
    sourceTypes: SOURCE_TYPES,
    buildPaperFromBank: guard(buildPaperFromBank),
    blueprintOf: guard(blueprintOf),
    generateExamPaper: guard(generateExamPaper),
    paperPreview: guard(paperPreview),
    exportMistakesDocx,
    exportWeeklyDocx,
    saveMediaVariant: guard(saveMediaVariant),
    exportDictation: guard(exportDictation),
    listProfiles,
    createProfile: guard(createProfile),
    switchProfile: guard(switchProfile),
    exportBackup: guard(exportBackup),
    restoreBackup: guard(restoreBackup),
    listAssessments,
    addAssessment: guard(addAssessment),
    assessmentReport,
    listPapers,
    getPaper,
    blueprintAudit,
    exportPaperDocx: guard(exportPaperDocx),
    savePaper: guard(savePaper),
    setPaperStatus: guard(setPaperStatus),
    gradePaper: guard(gradePaper),
    startMock: guard(startMock),
    submitMock: guard(submitMock),
    gradeMock: guard(gradeMock),
    abandonMock: guard(abandonMock),
    listMocks,
    startPractice: guard(startPractice),
    answerPractice: guard(answerPractice),
    practiceSettings: guard(practiceSettings),
    savePracticeSettings: guard(savePracticeSettings),
    practiceStatus,
    loadPlan,
    adjustPlan: guard(adjustPlan),
    planAdaptive,
    applyPlanAdaptive: guard(applyPlanAdaptive),
    generatePlan: guard(generatePlan),
    listWords,
    checkWord: guard(checkWord),
    lookupWord: guard(lookupWord),
    markLexiconWord: guard(markLexiconWord),
    listLexicon,
    recycleLexiconWords: guard(recycleLexiconWords),
    rebuildDeck: guard(rebuildDeck),
    todayTasks,
    addWords: guard(addWords),
    wordGroups: guard(wordGroups),
    importWordBank: guard(importWordBank),
    listWordBank: guard(listWordBank),
    pickFromBank: guard(pickFromBank),
    groupWords: guard(groupWords),
    markWord: guard(markWord),
    listResources,
    researchStatus: researchStatusSafe,
    researchSearch,
    researchExtract,
    saveResearchResource: guard(saveResearchResource),
    parsePreview,
    parseUpload,
    saveUploadedResource: guard(saveUploadedResource),
    verifyQuestion,
    auditBank,
    dedupeBank,
    addResource: guard(addResource),
    traceResources,
    listCards,
    addCard: guard(addCard),
    gradingSummary,
    updateSettings: guard(updateSettings),
    get template () { return AUTHOR_PROFILE },
  }
}
