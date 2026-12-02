/**
 * 统一学习事件（StudyEvent）：命名目录、归一化与形状（从 service.js 拆出）。
 *
 * 命名约定：`domain.verb`（小写、至少一个点），例如 review.complete / practice.answer。
 * 新增动作先登记到 EVENT_CATALOG（分类 + 中文名）；未登记但格式合法的动作仍可写入，
 * 指标里会以 category 前缀归类并列入 unknownActions，方便发现拼写漂移。
 */

export const EVENT_CATALOG = {
  'review.complete': { category: 'review', label: '错题复习' },
  'word.review': { category: 'word', label: '单词复习' },
  'word.lexicon': { category: 'word', label: '生词标记' },
  'word.recycle': { category: 'word', label: '词汇回收' },
  'typing.session': { category: 'typing', label: '打字练习' },
  'assessment.add': { category: 'assessment', label: '录测评' },
  'assessment.grade': { category: 'assessment', label: '批改试卷' },
  'plan.adaptive.apply': { category: 'plan', label: '采用计划建议' },
  'plan.adaptive.dismiss': { category: 'plan', label: '忽略计划建议' },
  'practice.start': { category: 'practice', label: '开始练习' },
  'practice.answer': { category: 'practice', label: '练习作答' },
  'practice.complete': { category: 'practice', label: '完成练习' },
  'question.lifecycle': { category: 'question', label: '题库生命周期' },
  'resource.add': { category: 'resource', label: '登记资料' },
  'hint.view': { category: 'tutor', label: '看提示' },
  'tutor.open': { category: 'tutor', label: '打开 AI 老师' },
  'tutor.result': { category: 'tutor', label: 'AI 老师结果' },
}

export const EVENT_ACTION_PATTERN = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/

/** 旧名/口语名 → 标准 action；目前只做小写归一与少量别名。 */
export const EVENT_ACTION_ALIASES = {
  review: 'review.complete',
  'word.check': 'word.review',
  'practice.finish': 'practice.complete',
}

export function normalizeEventAction (action) {
  const raw = String(action || '').trim().toLowerCase()
  if (raw === '') return ''
  const canonical = EVENT_ACTION_ALIASES[raw] || raw
  return EVENT_ACTION_PATTERN.test(canonical) ? canonical : ''
}

export function eventCategoryOf (action) {
  const canonical = normalizeEventAction(action)
  if (canonical === '') return 'unknown'
  return (EVENT_CATALOG[canonical] && EVENT_CATALOG[canonical].category) || canonical.split('.')[0]
}

export function eventLabelOf (action) {
  const canonical = normalizeEventAction(action)
  return (EVENT_CATALOG[canonical] && EVENT_CATALOG[canonical].label) || canonical || '未知动作'
}

/** 一条事件 = 谁在什么对象上做了什么、何时、耗时、结果、来源。 */
export function shapeEvent (input) {
  const at = typeof input.occurredAt === 'string' && input.occurredAt !== '' ? input.occurredAt : new Date().toISOString()
  const text = value => (value === undefined || value === null || value === '' ? null : String(value).slice(0, 100))
  return {
    eventId: 'evt_' + Date.now().toString(36) + '_' + String(Math.floor(Math.random() * 1000)).padStart(3, '0'),
    action: normalizeEventAction(input.action),
    subjectId: input.subject ? String(input.subject) : '',
    knowledgePointId: input.point ? String(input.point) : '',
    entityType: input.entityType ? String(input.entityType) : 'other',
    entityId: input.entityId ? String(input.entityId) : '',
    occurredAt: at,
    durationMs: Number.isFinite(Number(input.durationMs)) ? Math.max(0, Math.floor(Number(input.durationMs))) : null,
    result: text(input.result),
    confidence: text(input.confidence),
    source: text(input.source) || 'page',
  }
}
