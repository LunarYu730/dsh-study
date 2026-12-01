/**
 * 考试蓝图配置（P0-3）：院校/专业/年份/考纲版本/来源依据都在这里，不再硬编码进业务逻辑。
 * 结构：id → { id, label, school, examYear, syllabusVersion, total, note, sourceRefs[], subjects[] }
 * 新增/修订蓝图只改这个文件；试卷生成时会把蓝图快照存进 paper。
 */

export const DEFAULT_BLUEPRINT_ID = 'anhui-zhuan-sheng-ben-cs-2026'

export const EXAM_BLUEPRINTS = {
  'anhui-zhuan-sheng-ben-cs-2026': {
    id: 'anhui-zhuan-sheng-ben-cs-2026',
    label: '安徽专升本 · 计算机科学与技术（合肥大学）',
    school: '合肥大学',
    examYear: '2026',
    syllabusVersion: '2026-03（合肥大学 2026 招生章程 + 专业课考试大纲）',
    total: 600,
    verifiedAt: '2026-12-01',
    note: '公共课全省统考（英语+高等数学，各 150）；专业课校考（计算机专业基础 + C 语言，各 150）。题型/题量为参考结构，未核实的最新大纲请更新 sourceRefs 后修订。',
    sourceRefs: [
      { title: '合肥大学 2026 年普通高校专升本招生章程', url: 'https://www.hfuu.edu.cn/zs/5d/08/c3026a154888/page.htm' },
      { title: '2026 合肥大学专升本计算机科学与技术专业课大纲（转述）', url: 'https://zsb.xdf.cn/202607/15275594.html' },
    ],
    subjects: [
      { key: 'english', name: '英语（公共课）', full: 150, note: '词汇语法 / 阅读 / 翻译 / 写作', sections: [
        { name: '词汇与语法', kinds: ['choice'], count: 20, points: 1.5 },
        { name: '阅读理解', kinds: ['reading'], count: 20, points: 2 },
        { name: '翻译', kinds: ['translation'], count: 5, points: 6 },
        { name: '写作', kinds: ['writing'], count: 1, points: 50 },
      ] },
      { key: 'math', name: '高等数学（公共课）', full: 150, note: '函数/极限/导数/积分/微分方程/级数', sections: [
        { name: '选择题', kinds: ['choice'], count: 10, points: 4 },
        { name: '填空题', kinds: ['fill'], count: 6, points: 4 },
        { name: '计算题', kinds: ['calc'], count: 6, points: 10 },
        { name: '证明与应用题', kinds: ['proof'], count: 2, points: 13 },
      ] },
      { key: 'cs', name: '计算机专业基础（专业课）', full: 150, note: '王伟/张迎《计算机应用基础》：硬件、安全、网络、操作系统、Office 2010', sections: [
        { name: '选择题', kinds: ['choice'], count: 25, points: 2 },
        { name: '判断题', kinds: ['judge'], count: 15, points: 2 },
        { name: '简答题', kinds: ['short'], count: 7, points: 10 },
      ] },
      { key: 'c', name: 'C 语言程序设计（专业课）', full: 150, note: '苏小红《C 语言程序设计》第 5 版：基础 40% / 数据结构 10% / 编程 50%', sections: [
        { name: '单项选择题', kinds: ['choice'], count: 15, points: 2 },
        { name: '填空题', kinds: ['fill'], count: 10, points: 2 },
        { name: '读程序写结果', kinds: ['read'], count: 4, points: 5 },
        { name: '程序改错', kinds: ['fix'], count: 4, points: 5 },
        { name: '程序补全', kinds: ['complete'], count: 4, points: 5 },
        { name: '编程题', kinds: ['program'], count: 2, points: 20 },
      ] },
    ],
  },
}

/** 校验蓝图必需字段（check-blueprints.mjs 复用）。 */
export function auditBlueprint (blueprint) {
  const problems = []
  if (!blueprint || typeof blueprint !== 'object') return ['blueprint 不是对象']
  for (const field of ['id', 'label', 'school', 'examYear', 'syllabusVersion', 'total', 'note', 'sourceRefs', 'subjects']) {
    if (blueprint[field] === undefined || blueprint[field] === null) problems.push('缺少字段 ' + field)
  }
  if (!Array.isArray(blueprint.subjects) || blueprint.subjects.length === 0) problems.push('subjects 为空')
  else {
    for (const subject of blueprint.subjects) {
      if (!subject.key || !subject.name || !Number.isFinite(Number(subject.full))) problems.push('科目字段不合法：' + JSON.stringify(subject.key))
      for (const section of subject.sections || []) {
        if (!section.name || !Array.isArray(section.kinds) || section.kinds.length === 0) problems.push(subject.key + ' 的题型缺少 kinds')
        if (!Number.isFinite(Number(section.count)) || !Number.isFinite(Number(section.points))) problems.push(subject.key + '/' + section.name + ' 题数或分值非法')
      }
    }
  }
  return problems
}
