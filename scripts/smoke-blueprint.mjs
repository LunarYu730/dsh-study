import { EXAM_BLUEPRINTS, auditBlueprint } from '../lib/blueprints.js'

const base = JSON.parse(JSON.stringify(EXAM_BLUEPRINTS['anhui-zhuan-sheng-ben-cs-2026']))
const clone = () => JSON.parse(JSON.stringify(base))
const passed = []

function expectProblem (label, mutate, needle) {
  const blueprint = clone()
  mutate(blueprint)
  const problems = auditBlueprint(blueprint)
  if (!problems.some(problem => problem.includes(needle))) {
    throw new Error(label + ' 应被拒绝（需包含「' + needle + '」），实际 problems=' + JSON.stringify(problems))
  }
  passed.push(label)
}

// 正向：当前蓝图必须通过全部校验
const okProblems = auditBlueprint(clone())
if (okProblems.length > 0) throw new Error('当前蓝图应通过校验：' + JSON.stringify(okProblems))

// 算术一致性
expectProblem('科目分节合计不符', b => { b.subjects[0].sections[0].count = 99 }, '分节合计')
expectProblem('总分与科目合计不符', b => { b.total = 599 }, '科目满分合计')
expectProblem('count 必须正整数', b => { b.subjects[0].sections[0].count = 0 }, 'count 必须是正整数')
expectProblem('points 必须正数', b => { b.subjects[0].sections[0].points = 0 }, 'points 必须是正数')
expectProblem('空 sections', b => { b.subjects[0].sections = [] }, 'sections 为空')
// 结构
expectProblem('多题型小节', b => { b.subjects[0].sections[0].kinds = ['choice', 'judge'] }, '必须单一题型')
expectProblem('科目内题型重复', b => { b.subjects[0].sections[1].kinds = ['choice'] }, '题型重复')
expectProblem('section 重名', b => { b.subjects[0].sections[1].name = b.subjects[0].sections[0].name }, 'section 重复')
// 来源证据
expectProblem('空来源', b => { b.sourceRefs = [] }, 'sourceRefs 为空')
expectProblem('来源缺 publisher', b => { delete b.sourceRefs[0].publisher }, '缺少 publisher')
expectProblem('来源缺 fetchedAt', b => { delete b.sourceRefs[0].fetchedAt }, '缺少 fetchedAt')
expectProblem('来源缺 url/file', b => { delete b.sourceRefs[0].url }, '缺少 url 或 file')
expectProblem('来源状态非法', b => { b.sourceRefs[0].status = 'bogus' }, 'status 非法')
// 年份与核验状态
expectProblem('年份非法', b => { b.examYear = '26' }, 'examYear')
expectProblem('考纲版本为空', b => { b.syllabusVersion = '' }, 'syllabusVersion')
expectProblem('核验状态非法', b => { b.verification.status = 'done' }, 'verification.status')
expectProblem('verified 缺依据', b => { b.verification = { status: 'verified' } }, 'verified 状态必须')

console.log(JSON.stringify({ passed: passed.length + 1, negativeCases: passed }, null, 2))
