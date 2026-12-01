import { createStudyService } from '../lib/service.js'

const quiet = { info() {}, warn() {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot: process.argv[2] } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

// 1. 入库一道题，默认未审核
const added = await service.addQuestions({
  subject: 'cs',
  items: [{
    stem: '1KB 等于多少字节？A. 100 B. 1000 C. 1024 D. 2048',
    options: ['100', '1000', '1024', '2048'],
    answer: 'C',
    analysis: '1KB = 2^10 = 1024 字节',
    point: '存储单位',
    kind: 'choice',
    difficulty: 2,
  }],
})
const id = added.ids[0]
if (!id) throw new Error('addQuestions 没有返回 id')
const listed = await service.listQuestions({})
const fresh = listed.items.find(row => row.id === id)
if (!fresh || fresh.audit.status !== 'unreviewed') throw new Error('新题默认应是未审核')

// 2. 标已审核：答案+解析联动确认，并写审核轨迹
const reviewed = await service.reviewQuestion({ id, status: 'reviewed' })
if (reviewed.audit.status !== 'reviewed' || reviewed.audit.answer !== 'reviewed' || reviewed.audit.analysis !== 'reviewed') {
  throw new Error('reviewed 联动失败：' + JSON.stringify(reviewed.audit))
}
if (!reviewed.audit.reviewedAt || reviewed.audit.reviewedBy !== 'manual') throw new Error('审核轨迹缺失')

// 3. 存疑：整体存疑，字段打回未确认，note 保留
const disputed = await service.reviewQuestion({ id, status: 'disputed', note: '选项疑似有误' })
if (disputed.audit.status !== 'disputed' || disputed.audit.answer !== 'unreviewed' || disputed.audit.analysis !== 'unreviewed') {
  throw new Error('disputed 应打回未确认：' + JSON.stringify(disputed.audit))
}
if (disputed.audit.note !== '选项疑似有误') throw new Error('note 未保存')

// 4. 显式字段覆盖：status=unreviewed 但单独确认答案
const partial = await service.reviewQuestion({ id, status: 'unreviewed', answer: 'reviewed' })
if (partial.audit.status !== 'unreviewed' || partial.audit.answer !== 'reviewed' || partial.audit.analysis !== 'unreviewed') {
  throw new Error('显式字段覆盖失败：' + JSON.stringify(partial.audit))
}

// 5. 错误分支
await expectError('missing-id', () => service.reviewQuestion({}))
await expectError('empty-audit', () => service.reviewQuestion({ id, note: '只有备注' }))
await expectError('bad-audit', () => service.reviewQuestion({ id, status: 'checked' }))
await expectError('not-found', () => service.reviewQuestion({ id: 'q_不存在', status: 'reviewed' }))

// 6. 持久化核对：重读文件仍是最后一次写入的状态
const persisted = (await service.listQuestions({})).items.find(row => row.id === id)
if (!persisted || persisted.audit.status !== 'unreviewed' || persisted.audit.answer !== 'reviewed') {
  throw new Error('持久化不一致：' + JSON.stringify(persisted && persisted.audit))
}

// 7. 内容审核一致性：总体 reviewed 必须要求答案+解析都已审核
await expectError('inconsistent-audit', () => service.reviewQuestion({ id, status: 'reviewed', answer: 'unreviewed' }))

// 8. 来源核验与内容审核分离：默认未核验；无证据不能标已核验；核验后才能升为 official_exam
if (!persisted.sourceVerify || persisted.sourceVerify.status !== 'unverified') throw new Error('来源核验默认应为 unverified')
await expectError('missing-id', () => service.reviewSource({}))
await expectError('evidence-incomplete', () => service.reviewSource({ id, status: 'verified', official: true }))
await expectError('verify-required', () => service.reviewSource({ id, official: true, status: 'pending' }))
const pendingSource = await service.reviewSource({ id, status: 'pending', note: '待核验来源' })
if (pendingSource.sourceVerify.status !== 'pending') throw new Error('待核验状态未写入')
const verified = await service.reviewSource({
  id,
  status: 'verified',
  official: true,
  evidence: { institution: '安徽省教育招生考试院', examYear: '2026', title: '2026 安徽专升本计算机基础真题', url: 'https://example.edu/2026-zhuan-sheng-ben.pdf', fetchedAt: '2026-12-02' },
  note: '人工核验官方来源',
})
if (verified.sourceType !== 'official_exam') throw new Error('核验通过后应可升为 official_exam：' + verified.sourceType)
if (verified.sourceVerify.status !== 'verified' || verified.sourceVerify.by !== 'manual') throw new Error('核验轨迹不完整')
if (!Array.isArray(verified.sourceVerify.history) || verified.sourceVerify.history.length < 2) throw new Error('来源核验历史应至少 2 条')
const contentAfterVerify = (await service.listQuestions({})).items.find(row => row.id === id)
if (contentAfterVerify.audit.status !== 'unreviewed') throw new Error('来源核验不得改变内容审核状态')
// 驳回：来源不再核验，official 类型必须降级，历史保留
const rejected = await service.reviewSource({ id, status: 'rejected', note: '证据与标题不符' })
if (rejected.sourceVerify.status !== 'rejected') throw new Error('驳回状态未写入')
if (rejected.sourceType === 'official_exam') throw new Error('来源被驳回后不得继续标记官方真题')
if (!rejected.sourceVerify.history.some(entry => entry.status === 'verified')) throw new Error('来源核验历史丢失')

console.log(JSON.stringify({
  added: id,
  defaultAudit: fresh.audit,
  afterReviewed: reviewed.audit,
  afterDisputed: disputed.audit,
  afterPartial: partial.audit,
  persisted: persisted.audit,
  sourceVerify: {
    pending: pendingSource.sourceVerify.status,
    verified: verified.sourceVerify.status,
    rejected: rejected.sourceVerify.status,
    history: rejected.sourceVerify.history.length,
    officialAfterVerify: verified.sourceType,
    contentUnaffected: contentAfterVerify.audit.status,
  },
  errors: ['missing-id', 'empty-audit', 'bad-audit', 'not-found', 'inconsistent-audit', 'evidence-incomplete', 'verify-required'].join(','),
}, null, 2))
