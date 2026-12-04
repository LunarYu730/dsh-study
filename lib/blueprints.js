/**
 * 考试蓝图配置（P0-3）：院校/专业/年份/考纲版本/来源依据都在这里，不再硬编码进业务逻辑。
 * 结构：id → { id, label, school, examYear, syllabusVersion, total, note, sourceRefs[], subjects[] }
 * 新增/修订蓝图只改这个文件；试卷生成时会把蓝图快照存进 paper。
 */

export const DEFAULT_BLUEPRINT_ID = 'anhui-zhuan-sheng-ben-cs-2026'

/** 蓝图/来源证据的核验状态（R2-04）。 */
export const BLUEPRINT_VERIFY_STATUS = ['verified', 'reference', 'pending']

export const EXAM_BLUEPRINTS = {
  'anhui-zhuan-sheng-ben-cs-2026': {
    id: 'anhui-zhuan-sheng-ben-cs-2026',
    label: '安徽专升本 · 计算机科学与技术（合肥大学）',
    school: '合肥大学',
    examYear: '2026',
    syllabusVersion: '2026-03（合肥大学 2026 招生章程 + 专业课考试大纲）',
    total: 600,
    verifiedAt: '2026-12-01',
    verification: {
      status: 'reference',
      checkedAt: '2026-12-01',
      note: '依据公开页面（招生章程 + 公开转述大纲）整理；题型/题量为参考结构，未取得官方原件全文前不得标注为官方核验。',
    },
    note: '公共课全省统考（英语+高等数学，各 150）；专业课校考（计算机专业基础 + C 语言，各 150）。题型/题量为参考结构，未核实的最新大纲请更新 sourceRefs 后修订。',
    sourceRefs: [
      { title: '合肥大学 2026 年普通高校专升本招生章程', publisher: '合肥大学', url: 'https://www.hfuu.edu.cn/zs/5d/08/c3026a154888/page.htm', fetchedAt: '2026-12-01', status: 'reference' },
      { title: '2026 合肥大学专升本计算机科学与技术专业课大纲（转述）', publisher: '公开转述资料', url: 'https://zsb.xdf.cn/202607/15275594.html', fetchedAt: '2026-12-01', status: 'reference' },
    ],
    subjects: [
      { key: 'english', name: '英语（公共课）', full: 150, note: '词汇语法 / 完形 / 阅读 / 翻译 / 写作（对齐精英专升本模拟卷结构）', difficulty: { easy: 40, medium: 40, hard: 20, note: '参考结构，待官方考纲核验' }, sections: [
        { name: '词汇与语法', kinds: ['choice'], count: 15, points: 2 },
        { name: '完形填空', kinds: ['cloze'], count: 10, points: 2 },
        { name: '阅读理解', kinds: ['reading'], count: 20, points: 2 },
        { name: '翻译', kinds: ['translation'], count: 6, points: 5 },
        { name: '写作', kinds: ['writing'], count: 1, points: 30 },
      ] },
      { key: 'math', name: '高等数学（公共课）', full: 150, note: '函数/极限/导数/积分/微分方程/级数（对齐精英钻石班《高数》模拟卷：选择 12、填空 6、解答 7，120 分钟）', difficulty: { easy: 45, medium: 35, hard: 20, note: '参考结构，待官方考纲核验' }, sections: [
        { name: '选择题', kinds: ['choice'], count: 12, points: 4 },
        { name: '填空题', kinds: ['fill'], count: 6, points: 4 },
        { name: '计算题', kinds: ['calc'], count: 5, points: 10 },
        { name: '综合题', kinds: ['proof'], count: 2, points: 14 },
      ] },
      { key: 'cs', name: '计算机专业基础（专业课）', full: 150, note: '王伟/张迎《计算机应用基础》：硬件、安全、网络、操作系统、Office 2010（对齐《计算机专业基础考前模拟试题第1套》：单选 50、判断 20、填空 20、简答 4，分值折算为 150）', difficulty: { easy: 50, medium: 35, hard: 15, note: '参考结构，待官方考纲核验' }, sections: [
        { name: '单项选择题', kinds: ['choice'], count: 50, points: 1 },
        { name: '判断题', kinds: ['judge'], count: 20, points: 1 },
        { name: '填空题', kinds: ['fill'], count: 20, points: 2 },
        { name: '简答题', kinds: ['short'], count: 4, points: 10 },
      ] },
      { key: 'c', name: 'C 语言程序设计（专业课）', full: 150, note: '苏小红《C 语言程序设计》第 5 版：基础 40% / 数据结构 10% / 编程 50%（对齐精英 C 语言考前模拟卷：单选 30、判断 10、填空 10、读程 8、编程 2）', difficulty: { easy: 40, medium: 40, hard: 20, note: '参考结构，待官方考纲核验' }, sections: [
        { name: '单项选择题', kinds: ['choice'], count: 30, points: 2 },
        { name: '判断题', kinds: ['judge'], count: 10, points: 1 },
        { name: '填空题', kinds: ['fill'], count: 10, points: 2 },
        { name: '读程序写结果', kinds: ['read'], count: 8, points: 5 },
        { name: '编程题', kinds: ['program'], count: 2, points: 10 },
      ] },
    ],
  },
}

/** 校验蓝图必需字段、算术一致性与来源证据（check-blueprints.mjs / smoke-blueprint.mjs 复用）。 */
export function auditBlueprint (blueprint) {
  const problems = []
  if (!blueprint || typeof blueprint !== 'object') return ['blueprint 不是对象']
  for (const field of ['id', 'label', 'school', 'examYear', 'syllabusVersion', 'total', 'note', 'sourceRefs', 'subjects', 'verification']) {
    if (blueprint[field] === undefined || blueprint[field] === null) problems.push('缺少字段 ' + field)
  }
  // 年份 / 考纲 / 核验状态
  if (!/^\d{4}$/.test(String(blueprint.examYear || ''))) problems.push('examYear 必须是 4 位年份')
  if (!blueprint.syllabusVersion || String(blueprint.syllabusVersion).trim() === '') problems.push('syllabusVersion 为空')
  const verify = blueprint.verification && typeof blueprint.verification === 'object' ? blueprint.verification : {}
  if (!BLUEPRINT_VERIFY_STATUS.includes(verify.status)) problems.push('verification.status 必须是 verified / reference / pending')
  if (verify.status === 'verified' && (!verify.checkedAt || !verify.note)) problems.push('verified 状态必须记录核验时间与依据说明')
  // 来源证据
  if (!Array.isArray(blueprint.sourceRefs) || blueprint.sourceRefs.length === 0) problems.push('sourceRefs 为空')
  else {
    blueprint.sourceRefs.forEach((ref, index) => {
      if (!ref || typeof ref !== 'object') { problems.push('sourceRefs[' + index + '] 不是对象'); return }
      for (const field of ['title', 'publisher', 'fetchedAt', 'status']) {
        if (!ref[field]) problems.push('sourceRefs[' + index + '] 缺少 ' + field)
      }
      if (!ref.url && !ref.file) problems.push('sourceRefs[' + index + '] 缺少 url 或 file')
      if (ref.status && !BLUEPRINT_VERIFY_STATUS.includes(ref.status)) problems.push('sourceRefs[' + index + '].status 非法')
    })
  }
  // 科目 / 分节算术一致性
  if (!Array.isArray(blueprint.subjects) || blueprint.subjects.length === 0) problems.push('subjects 为空')
  else {
    let totalBySubjects = 0
    const seenSubjects = new Set()
    for (const subject of blueprint.subjects) {
      if (!subject || typeof subject !== 'object') { problems.push('科目不是对象'); continue }
      if (!subject.key || !subject.name) problems.push('科目 key/name 缺失')
      if (seenSubjects.has(subject.key)) problems.push('科目重复：' + subject.key)
      seenSubjects.add(subject.key)
      const full = Number(subject.full)
      if (!Number.isFinite(full) || full <= 0) problems.push(subject.key + ' full 必须是正数')
      totalBySubjects += Number.isFinite(full) ? full : 0
      if (!Array.isArray(subject.sections) || subject.sections.length === 0) { problems.push(subject.key + ' sections 为空'); continue }
      let sectionSum = 0
      const seenKinds = new Set()
      const seenNames = new Set()
      for (const section of subject.sections) {
        if (!section || typeof section !== 'object' || !section.name) { problems.push(subject.key + ' 有 section 缺 name'); continue }
        if (seenNames.has(section.name)) problems.push(subject.key + ' section 重复：' + section.name)
        seenNames.add(section.name)
        if (!Array.isArray(section.kinds) || section.kinds.length === 0) { problems.push(subject.key + '/' + section.name + ' 缺少 kinds'); continue }
        if (section.kinds.length !== 1) problems.push(subject.key + '/' + section.name + ' 必须单一题型')
        for (const kind of section.kinds) {
          if (typeof kind !== 'string' || kind === '') problems.push(subject.key + '/' + section.name + ' kind 非法')
          if (seenKinds.has(kind)) problems.push(subject.key + ' 题型重复：' + kind)
          seenKinds.add(kind)
        }
        const count = Number(section.count)
        const points = Number(section.points)
        if (!Number.isInteger(count) || count <= 0) problems.push(subject.key + '/' + section.name + ' count 必须是正整数')
        if (!Number.isFinite(points) || points <= 0) problems.push(subject.key + '/' + section.name + ' points 必须是正数')
        if (Number.isInteger(count) && Number.isFinite(points)) sectionSum += count * points
      }
      const rounded = Math.round(sectionSum * 100) / 100
      if (Number.isFinite(full) && rounded !== Math.round(full * 100) / 100) {
        problems.push(subject.key + ' 分节合计 ' + rounded + ' != full ' + full)
      }
    }
    const total = Math.round(Number(blueprint.total) * 100) / 100
    if (!Number.isFinite(total)) problems.push('total 必须是数字')
    else if (Math.round(totalBySubjects * 100) / 100 !== total) problems.push('科目满分合计 ' + totalBySubjects + ' != total ' + blueprint.total)
  }
  // 可选：知识点权重（知识点 -> 百分比）与难度分布（easy/medium/hard）
  for (const subject of (Array.isArray(blueprint.subjects) ? blueprint.subjects : [])) {
    if (!subject || typeof subject !== 'object') continue
    if (subject.difficulty !== undefined) {
      const diff = subject.difficulty && typeof subject.difficulty === 'object' ? subject.difficulty : null
      if (!diff) problems.push(subject.key + ' difficulty 必须是对象')
      else {
        for (const key of ['easy', 'medium', 'hard']) {
          const value = Number(diff[key])
          if (!Number.isFinite(value) || value < 0) problems.push(subject.key + ' difficulty.' + key + ' 必须是非负数字')
        }
        const sum = ['easy', 'medium', 'hard'].reduce((acc, key) => acc + (Number(diff[key]) || 0), 0)
        if (Math.abs(sum - 100) > 0.01) problems.push(subject.key + ' difficulty 合计 ' + sum + ' != 100')
      }
    }
    if (subject.pointWeights !== undefined) {
      const weights = subject.pointWeights && typeof subject.pointWeights === 'object' ? subject.pointWeights : null
      if (!weights) problems.push(subject.key + ' pointWeights 必须是对象')
      else {
        const entries = Object.entries(weights)
        if (entries.length === 0) problems.push(subject.key + ' pointWeights 为空')
        let sum = 0
        for (const [point, value] of entries) {
          if (String(point).trim() === '') problems.push(subject.key + ' pointWeights 有空知识点')
          const number = Number(value)
          if (!Number.isFinite(number) || number < 0) problems.push(subject.key + ' pointWeights.' + point + ' 必须是非负数字')
          sum += Number.isFinite(number) ? number : 0
        }
        if (Math.abs(sum - 100) > 0.01) problems.push(subject.key + ' pointWeights 合计 ' + sum + ' != 100')
      }
    }
  }
  return problems
}
