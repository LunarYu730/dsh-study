/**
 * P2-4 C 语言代码题：编译环境 + 测试用例 + 静态风险扫描（只静态检查，绝不编译/执行代码）
 * - 代码题缺 code{standard,compiler,platform,inputs} → 提示（不阻断）
 * - gets / fflush(stdin) / i=i++ / 常量除零 → 阻断审核
 * - strcpy/strcat/sprintf、scanf("%s") 不限宽、void main → 提示
 */
import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

const goodCode = {
  standard: 'C99',
  compiler: 'GCC 13.2',
  platform: 'Linux x86-64',
  inputs: [{ stdin: '3', expected: '6' }, { stdin: '5', expected: '15' }],
}

// 1. 合规代码题：环境 + 用例齐全，可审核
const good = await service.addQuestions({
  subject: 'c',
  items: [{
    stem: '编程：输入 n，输出 1 到 n 的和（用循环实现）。',
    kind: 'program',
    answer: 'int i,n,s=0; scanf("%d",&n); for(i=1;i<=n;i++) s+=i; printf("%d",s);',
    analysis: '循环累加。',
    code: goodCode,
  }],
})
const goodId = good.ids[0]
let view = await service.listQuestions({ limit: 100 })
let row = view.items.find(item => item.id === goodId)
if (!row.code || row.code.standard !== 'C99' || row.code.inputs.length !== 2) throw new Error('code 元数据未保存：' + JSON.stringify(row.code))
if (!row.quality.checked || !row.quality.ok || row.quality.warnings.length !== 0) throw new Error('合规代码题应通过：' + JSON.stringify(row.quality))
await service.reviewQuestion({ id: goodId, status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === goodId)
if (row.lifecycle !== 'eligible') throw new Error('合规代码题审核后应可正式组卷：' + row.lifecycle)

// 2. 缺 code：提示级（不阻断）
const noCode = await service.addQuestions({
  subject: 'c',
  items: [{ stem: '读程序写结果：int s=0; for(i=1;i<=3;i++) s+=i; printf("%d",s);', kind: 'read', answer: '6', analysis: '1+2+3=6。' }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noCode.ids[0])
if (!row.quality.warnings.some(warning => warning.code === 'code-env-missing')) throw new Error('代码题缺环境应提示：' + JSON.stringify(row.quality))
await service.reviewQuestion({ id: noCode.ids[0], status: 'reviewed' })
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noCode.ids[0])
if (row.lifecycle !== 'eligible') throw new Error('提示级不应阻断 eligible：' + row.lifecycle)

// 3. gets()：阻断
const gets = await service.addQuestions({
  subject: 'c',
  items: [{
    stem: '程序改错：char s[10]; gets(s); 指出问题。',
    kind: 'fix',
    answer: 'gets 不安全且 C11 起移除，应改 fgets(s,10,stdin)。',
    analysis: 'gets 不检查边界。',
    code: { ...goodCode },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === gets.ids[0])
if (!row.quality.issues.some(issue => issue.code === 'code-unsafe-gets')) throw new Error('gets 应阻断：' + JSON.stringify(row.quality))
await expectError('code-quality', () => service.reviewQuestion({ id: gets.ids[0], status: 'reviewed' }))

// 4. 常量除零 / fflush(stdin) / i=i++：阻断
const ub = await service.addQuestions({
  subject: 'c',
  items: [
    { stem: '程序改错：int x = 5 / 0; 找出问题。', kind: 'fix', answer: '除数为 0，未定义。', analysis: '常量除零。', code: { ...goodCode } },
    { stem: '程序改错：fflush(stdin); 清空输入缓冲。', kind: 'fix', answer: 'fflush(stdin) 行为未定义，应避免。', analysis: '非标准。', code: { ...goodCode } },
    { stem: '程序改错：i = i++; 找出问题。', kind: 'fix', answer: '同一表达式重复修改 i，未定义。', analysis: '未定义行为。', code: { ...goodCode } },
  ],
})
view = await service.listQuestions({ limit: 100 })
const ubRows = ub.ids.map(id => view.items.find(item => item.id === id))
if (!ubRows[0].quality.issues.some(issue => issue.code === 'code-division-by-zero')) throw new Error('常量除零应阻断：' + JSON.stringify(ubRows[0].quality))
if (!ubRows[1].quality.issues.some(issue => issue.code === 'code-undefined-behavior')) throw new Error('fflush(stdin) 应阻断：' + JSON.stringify(ubRows[1].quality))
if (!ubRows[2].quality.issues.some(issue => issue.code === 'code-undefined-behavior')) throw new Error('i=i++ 应阻断：' + JSON.stringify(ubRows[2].quality))

// 5. 不安全库函数 / scanf 不限宽 / void main：提示不阻断
const unsafe = await service.addQuestions({
  subject: 'c',
  items: [{
    stem: '编程：char a[10]; strcpy(a,"hi"); scanf("%s", a); void main(){} 写出输出。',
    kind: 'program',
    answer: 'hi',
    analysis: '字符串复制与输入。',
    code: { ...goodCode },
  }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === unsafe.ids[0])
const unsafeCodes = row.quality.warnings.map(warning => warning.code)
if (!unsafeCodes.includes('code-unsafe-library')) throw new Error('strcpy 应提示：' + JSON.stringify(row.quality))
if (!unsafeCodes.includes('code-unsafe-scanf')) throw new Error('scanf("%s") 应提示：' + JSON.stringify(row.quality))
if (!unsafeCodes.includes('code-nonstandard-main')) throw new Error('void main 应提示：' + JSON.stringify(row.quality))
if (!row.quality.ok) throw new Error('不安全写法只是提示，不应阻断：' + JSON.stringify(row.quality))

// 6. 环境字段不全：提示
const partial = await service.addQuestions({
  subject: 'c',
  items: [{ stem: '读程序：int a=1; printf("%d",a); 输出？', kind: 'read', answer: '1', analysis: '直接输出。', code: { standard: 'C99' } }],
})
row = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === partial.ids[0])
const partialCodes = row.quality.warnings.map(warning => warning.code)
for (const code of ['code-compiler-missing', 'code-platform-missing', 'code-testcases-missing']) {
  if (!partialCodes.includes(code)) throw new Error('环境不全应提示 ' + code + '：' + JSON.stringify(row.quality))
}

// 7. 质量接口返回 code / codeText
const checked = await service.checkQuestionQuality({ id: goodId })
if (!checked.code || !checked.codeText || checked.codeText.indexOf('C99') < 0) throw new Error('质量接口应返回编译环境：' + JSON.stringify(checked))

// 8. 试卷预览打印编译环境与测试用例（新档案里只有本用例的题）
const paper = await service.generateExamPaper({ subjects: ['c'] })
const previewHtml = await service.paperPreview({ id: paper.paper.id })
if (!previewHtml.includes('编译环境：标准 C99 · GCC 13.2 · Linux x86-64')) throw new Error('试卷预览缺少编译环境：' + previewHtml.slice(0, 500))
if (!previewHtml.includes('测试用例：1) 输入 3 → 期望输出 6')) throw new Error('试卷预览缺少测试用例：' + previewHtml.slice(0, 500))

// 9. 编辑 code：生成新版本 + 审核打回；清空后回到提示
const before = Number(row.version || 1)
const edited = await service.editQuestion({
  id: goodId,
  code: { ...goodCode, standard: 'C11', compiler: 'Clang 17' },
})
if (edited.version !== before + 1 || edited.auditReset !== true) throw new Error('改 code 应生成新版本并重置审核：' + JSON.stringify(edited))
const cleared = await service.editQuestion({ id: goodId, code: null })
const clearedRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === goodId)
if (clearedRow.code !== undefined && clearedRow.code !== null) throw new Error('code 未清空：' + JSON.stringify(clearedRow.code))
if (!clearedRow.quality.warnings.some(warning => warning.code === 'code-env-missing')) throw new Error('清空后应回到缺环境提示：' + JSON.stringify(clearedRow.quality))

console.log(JSON.stringify({
  good: { lifecycle: 'eligible', codeText: checked.codeText },
  missing: { warning: 'code-env-missing', lifecycle: 'eligible' },
  blocked: { gets: 'code-unsafe-gets', divZero: 'code-division-by-zero', ub: 'code-undefined-behavior', review: 'code-quality' },
  warnings: { unsafe: unsafeCodes, partial: partialCodes },
  preview: { env: true, cases: true },
  edit: { version: edited.version, cleared: cleared.changed },
}, null, 2))
