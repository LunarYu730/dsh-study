/**
 * 指标与门槛（SPEC §7）。
 * 原则：没有数据就是「未测」，绝不用估算值冒充实测。
 */

function sortedByTime (rows) {
  return [...rows].sort((a, b) => {
    const left = String(a.date || '') + String(a.createdAt || '')
    const right = String(b.date || '') + String(b.createdAt || '')
    return left.localeCompare(right)
  })
}

/** 测评类别：形成性（小测/周测，只记录过程）与总结性（诊断/阶段/模考，参与达成率与门槛）。 */
export const SUMMATIVE_KINDS = ['diagnostic', 'phase', 'mock']

export function categoryOf (kind) {
  return SUMMATIVE_KINDS.includes(String(kind || '')) ? 'summative' : 'formative'
}

/** 科目达成率 = 最近一次「总结性」测评总分 ÷ 目标分；形成性测评不参与达成率。 */
export function attainmentOf (profile, assessments) {
  const out = {}
  for (const subject of profile.subjects ?? []) {
    const rows = sortedByTime(assessments.filter(item => item.subject === subject.key && categoryOf(item.kind) === 'summative'))
    const last = rows.length > 0 ? rows[rows.length - 1] : null
    out[subject.key] = last === null
      ? null
      : {
        score: last.totalScore,
        fullScore: last.fullScore,
        target: subject.target,
        rate: subject.target > 0 ? Number((last.totalScore / subject.target).toFixed(4)) : null,
        date: last.date,
        kind: last.kind,
        category: 'summative',
      }
  }
  return out
}

/** 某科某题型的最近一次正确率（Σ得分 ÷ Σ满分）；只取总结性测评。 */
export function itemTypeRate (assessments, subjectKey, type) {
  const rows = sortedByTime(assessments.filter(item => item.subject === subjectKey && categoryOf(item.kind) === 'summative'))
  const last = rows.length > 0 ? rows[rows.length - 1] : null
  if (last === null || !Array.isArray(last.items)) return null
  let score = 0
  let full = 0
  for (const item of last.items) {
    if (!item || item.type !== type) continue
    score += Number(item.score) || 0
    full += Number(item.full) || 0
  }
  return full > 0 ? Number((score / full).toFixed(4)) : null
}

export function mocks (assessments) {
  return sortedByTime(assessments.filter(item => item.kind === 'mock'))
}

export function mockAverage (assessments) {
  const rows = mocks(assessments)
  if (rows.length === 0) return null
  const sum = rows.reduce((acc, item) => acc + (Number(item.totalScore) || 0), 0)
  return Number((sum / rows.length).toFixed(1))
}

export function mockFloor (assessments) {
  const rows = mocks(assessments)
  if (rows.length === 0) return null
  return rows.reduce((min, item) => Math.min(min, Number(item.totalScore) || 0), Number.POSITIVE_INFINITY)
}

function compare (current, op, value) {
  if (op === '>=') return current >= value
  if (op === '>') return current > value
  if (op === '<=') return current <= value
  if (op === '<') return current < value
  return false
}

/**
 * 门槛判定：未测 / 通过 / 未达。
 * 指标名与 SPEC §6.2 的 gates.metric 对齐；算不出来的一律「未测」。
 */
export function evaluateGates (profile, assessments) {
  const rates = attainmentOf(profile, assessments)
  const available = Object.values(rates).filter(item => item !== null && typeof item.rate === 'number')
  const averageRate = available.length === 0
    ? null
    : Number((available.reduce((acc, item) => acc + item.rate, 0) / available.length).toFixed(4))

  return (profile.gates ?? []).map(gate => {
    let current = null
    if (gate.metric === 'subject.attainment') current = averageRate
    else if (gate.metric === 'math.calc.correctRate') current = itemTypeRate(assessments, 'math', 'calc')
    else if (gate.metric === 'mock.avg') current = mockAverage(assessments)
    else if (gate.metric === 'mock.floor') current = mockFloor(assessments)

    const status = current === null ? '未测' : (compare(current, gate.op, gate.value) ? '通过' : '未达')
    return {
      phase: gate.phase,
      metric: gate.metric,
      op: gate.op,
      target: gate.value,
      label: gate.label,
      current,
      status,
      unit: gate.metric === 'subject.attainment' || gate.metric === 'math.calc.correctRate' ? 'rate' : 'score',
    }
  })
}

/** 趋势：按日期给出各科 totalScore，供页面画折线；形成性与总结性都保留，用 category 区分。 */
export function trendOf (assessments, subjectKey) {
  return sortedByTime(assessments.filter(item => item.subject === subjectKey))
    .map(item => ({
      date: item.date,
      total: Number(item.totalScore) || 0,
      full: Number(item.fullScore) || 0,
      kind: item.kind,
      category: categoryOf(item.kind),
    }))
}
