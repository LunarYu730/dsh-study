const { classifyDuplicate, auditQuestion, runBankAudit } = await import(new URL('../lib/question-audit.js', import.meta.url).href)
const q1 = { id: 'a', subject: 'cs', point: 'p', stem: '计算机硬件系统由哪五部分组成？', options: ['A. 运算器', 'B. 控制器', 'C. 存储器', 'D. 输入输出设备'], answer: 'A', analysis: '解析' }
const q2 = { ...q1, id: 'b' }
const q3 = { ...q1, id: 'c', stem: '计算机硬件系统由哪五部分构成？' }
const q4 = { ...q1, id: 'd', stem: '请说明计算机硬件系统的五大组成部分。' }
const level1 = classifyDuplicate(q2, [q1])
const level2or3 = classifyDuplicate(q3, [q1])
const level4 = classifyDuplicate(q4, [], [{ id: 'p1', title: '旧卷', sections: [{ items: [{ stem: '请说明计算机硬件系统的五大组成部分。' }] }] }])
if (level1.maxLevel !== 1) throw new Error('一级查重失败')
if (![2, 3].includes(level2or3.maxLevel)) throw new Error('二/三级查重失败：' + level2or3.maxLevel)
if (level4.maxLevel !== 4) throw new Error('四级跨卷查重失败')
const missingAnalysis = await auditQuestion({ ...q1, id: 'e', analysis: '' }, { existingRows: [] })
if (missingAnalysis.verdict !== 'fail') throw new Error('结构校验未拦截缺解析')
const officialBad = await auditQuestion({ ...q1, id: 'f', sourceType: 'official_exam', sourceMeta: {} }, { existingRows: [] })
if (!officialBad.checks.some(c => c.name === '官方真题来源证据' && c.status === 'fail')) throw new Error('官方真题证据校验未生效')
const officialGood = await auditQuestion({ ...q1, id: 'g', sourceType: 'official_exam', sourceMeta: { evidence: { institution: '考试院', examYear: '2026', title: '说明', url: 'https://x' } } }, { existingRows: [] })
if (!officialGood.checks.some(c => c.name === '官方真题来源证据' && c.status === 'pass')) throw new Error('官方真题证据校验误判')
const report = await runBankAudit({ questions: [q1, q2], papers: [] })
if (report.summary.total !== 2 || report.summary.pass + report.summary.fail + report.summary.warn !== 2) throw new Error('全库审计汇总错误')
console.log('ok audit smoke', JSON.stringify({ level1: level1.maxLevel, level23: level2or3.maxLevel, level4: level4.maxLevel, report: report.summary }))