/**
 * 会话工具（SPEC 9.3）：给智能体用的 study_* 集合。
 *
 * 刻意不 import '@deepseek-ai/dsh-tools'：那是宿主 peer 包，手动 junction 安装的
 * bundle 里解析不到（market 只给声明 peerDependencies 的包做桥接）。
 * 这里直接给 ctx.tools.register 传普通对象；注册结果会写进 /health 的 tools 字段。
 */


/**
 * provider 只认标准 JSON Schema。这里把「属性表 + required: true」的简写递归转成
 * { type:'object', properties, required:[...] }，数组补 items，避免整串工具被拒
 * （报错只给函数名和路径，很难定位）。
 */
function normalizeSchema (node, isRoot = false) {
  if (node === null || node === undefined) return { type: 'string' }
  if (typeof node !== 'object' || Array.isArray(node)) return { type: 'string' }
  const spec = { ...node }
  // required 只能出现在对象上，且必须是数组；任何位置残留 required:true 都会被 provider 拒
  const declaredRequired = Array.isArray(spec.required) ? spec.required.slice() : []
  delete spec.required
  if (spec.type === 'array') {
    spec.items = normalizeSchema(spec.items, false)
    return spec
  }
  if (spec.type === 'object' || spec.properties) {
    const properties = {}
    const required = declaredRequired
    for (const key of Object.keys(spec.properties || {})) {
      const child = spec.properties[key]
      if (child && typeof child === 'object' && child.required === true) required.push(key)
      properties[key] = normalizeSchema(child, false)
    }
    const schema = {
      type: 'object',
      properties,
      additionalProperties: isRoot ? false : true,
    }
    const unique = [...new Set(required.filter(key => key && key !== 'required'))]
    if (unique.length > 0) schema.required = unique
    if (typeof spec.description === 'string' && spec.description !== '') schema.description = spec.description
    return schema
  }
  delete spec.nullable
  if (Array.isArray(spec.enum) && spec.enum.length === 0) delete spec.enum
  return spec
}

function toJsonSchema (parameters) {
  if (parameters === null || parameters === undefined || typeof parameters !== 'object' || Array.isArray(parameters)) {
    return { type: 'object', properties: {}, additionalProperties: false }
  }
  if (parameters.type === 'object' && parameters.properties && typeof parameters.properties === 'object') {
    return normalizeSchema(parameters, true)
  }
  return normalizeSchema({ type: 'object', properties: parameters }, true)
}

const SUBJECT_HINT = '科目 key 或名字（cs/math/english/c，或 计算机基础/高数/英语/C语言）'

/** 老记录可能缺字段；显式缺省统一变 null，否则工具返回值不是 lossless JSON。 */
function safe (value) {
  return value === undefined ? null : value
}

/** 工具结果渲染：先给一句人话（line 字段），再附完整 JSON。 */
function renderStudy (_args, value) {
  if (value === null || value === undefined) return [{ type: 'text', text: '(无输出)' }]
  if (typeof value === 'string') return [{ type: 'text', text: value }]
  const head = typeof value.line === 'string' ? value.line + '\n\n' : ''
  let body
  try {
    body = JSON.stringify(value, null, 2)
  } catch {
    body = String(value)
  }
  return [{ type: 'text', text: head + body }]
}

/** 宿主要求每个工具声明 output { schema, render }。 */
function withOutput (spec) {
  const next = Object.assign({}, spec, {
    parameters: toJsonSchema(spec.parameters),
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: renderStudy,
    },
  })
  delete next.inputSchema
  return next
}

export function createStudyTools ({ service }) {
  const statusTool = {
    name: 'study_status',
    description: '查看 dsh-study 现状：档案、库根、错题总数与各科目/各状态计数、今日复习到期数。'
      + '用户问「我现在错题多少 / 今天要复习几道」时先调它。',
    parameters: {},
    execute: async function () {
      const health = await service.health()
      return {
        profileId: health.profileId,
        profileName: health.profileName,
        libraryRoot: health.libraryRoot,
        libraryExists: health.libraryExists,
        mistakes: health.mistakes,
        line: '共 ' + health.mistakes.total + ' 条错题；待确认 ' + (health.mistakes.byStatus.pending || 0)
          + ' 条；今日复习到期 ' + health.mistakes.dueReview + ' 条',
      }
    },
  }

  const exportTool = {
    name: 'study_export_dictation',
    description: '把词表导出成 Word 听写纸（A4，一页 20 词，左列中文提示、右列书写格），落到 <库根>/出卷/。',
    parameters: {
      title: { type: 'string', description: '标题，默认「英语单词听写纸」' },
      count: { type: 'integer', description: '导出前 N 个词，默认 20' },
    },
    execute: async function (args) {
      const result = await service.exportDictation({ title: args.title, count: args.count })
      return { file: result.file, words: result.words, bytes: result.bytes, line: result.line }
    },
  }

  const tasksTool = {
    name: 'study_tasks_today',
    description: '今日任务（规则引擎算的，不调模型）：到期错题、待确认、今日词包、最薄弱知识点、没过的门槛。用户问「今天学什么」时先调它。',
    parameters: {},
    execute: async function () {
      const result = await service.todayTasks()
      return { date: result.date, tasks: result.tasks, line: result.line }
    },
  }

  const deckTool = {
    name: 'study_word_deck',
    description: '单词每日词包：action=get 看今天的包（到期优先、默认 20 个），action=rebuild 换一组。',
    parameters: {
      action: { type: 'string', enum: ['get', 'rebuild'] },
    },
    execute: async function (args) {
      if (args.action === 'rebuild') {
        const result = await service.rebuildDeck()
        return { deckSize: result.deckSize, ids: result.ids, line: result.line }
      }
      const result = await service.listWords({ deck: 'today' })
      return {
        deckSize: result.deckSize,
        dailyLimit: result.dailyLimit,
        due: result.due,
        total: result.total,
        rest: result.rest,
        words: result.items.map(function (item) { return item.word }),
        line: '今天 ' + result.deckSize + ' 个词（到期 ' + result.due + '，全表 ' + result.total + '）',
      }
    },
  }

  const sessionTool = {
    name: 'study_open_in_session',
    description: '把一条记录（错题/试卷/知识卡/资料/今日词包）导入到一个新的 DSH 会话里继续做。返回新会话 id。',
    parameters: {
      kind: { type: 'string', required: true, enum: ['mistakes', 'papers', 'cards', 'resources', 'words'] },
      id: { type: 'string', description: '记录 id；kind=words 时可省略' },
      mode: { type: 'string', enum: ['explain', 'socratic', 'variant'], description: '错题模式：讲透 / 引导追问 / 只出变式' },
    },
    execute: async function (args) {
      const result = await service.openInSession({ kind: args.kind, id: args.id, mode: args.mode })
      return { sessionId: result.sessionId, title: result.title, line: result.line }
    },
  }

  const removeTool = {
    name: 'study_remove_record',
    description: '删除一条记录（误导入、测错的卡都靠它）：kind = mistakes / assessments / papers / words / resources / cards。',
    parameters: {
      kind: { type: 'string', required: true, enum: ['mistakes', 'assessments', 'papers', 'words', 'resources', 'cards'] },
      id: { type: 'string', required: true },
    },
    execute: async function (args) {
      const result = await service.removeRecord({ kind: args.kind, id: args.id })
      return { removed: result.removed, line: result.line }
    },
  }

  const exportReportTool = {
    name: 'study_export_report',
    description: '导出 Word：kind=mistakes 出错题本（按科目分组），kind=weekly 出本周学习报告（统计表 + 门槛 + 建议）。文件落在 <库根>/出卷/。',
    parameters: {
      kind: { type: 'string', required: true, enum: ['mistakes', 'weekly'] },
      subject: { type: 'string', description: 'kind=mistakes 时限定科目 key' },
    },
    execute: async function (args) {
      const result = args.kind === 'weekly'
        ? await service.exportWeeklyDocx()
        : await service.exportMistakesDocx({ subject: args.subject })
      return { file: result.file, count: result.count ?? null, line: result.line }
    },
  }

  const backupTool = {
    name: 'study_export_backup',
    description: '把当前档案的全部索引（profile/state/plans/mistakes/assessments/papers/words/resources/cards）打成一个 zip 备份，落到 <库根>/备份/，附 manifest 清单。',
    parameters: {},
    execute: async function () {
      const result = await service.exportBackup()
      return { file: result.file, bytes: result.bytes, files: result.files, line: result.line }
    },
  }

  const profileListTool = {
    name: 'study_profile_list',
    description: '列出本机所有学习档案（多档案）：id、名称、考试日、科目数、哪个是当前档案。',
    parameters: {},
    execute: async function () {
      const result = await service.listProfiles()
      return {
        active: result.active,
        libraryRoot: result.libraryRoot,
        items: result.items,
        line: '共 ' + result.items.length + ' 个档案，当前 ' + result.active,
      }
    },
  }

  const profileCreateTool = {
    name: 'study_profile_create',
    description: '新建学习档案（不碰现有档案的数据）。模板可选：zhuan-sheng-ben-anhui-cs / kaoyan-generic / cet4 / final-exam。',
    parameters: {
      id: { type: 'string', required: true, description: '小写字母数字连字符，如 kaoyan-2027' },
      name: { type: 'string' },
      template: { type: 'string', description: '模板 id，省略用作者模板' },
      examDate: { type: 'string', description: 'YYYY-MM-DD' },
      libraryRoot: { type: 'string', description: '这个档案的库根目录（可选，会写进全局设置）' },
      subjects: {
        type: 'array',
        description: '自定义科目（省略则用模板的）',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            key: { type: 'string', required: true },
            name: { type: 'string' },
            dir: { type: 'string' },
            full: { type: 'number' },
            target: { type: 'number' },
            floor: { type: 'number' },
          },
        },
      },
    },
    execute: async function (args) {
      const result = await service.createProfile(args)
      return { id: result.profile.id, name: result.profile.name, subjects: result.profile.subjects.length, line: result.line }
    },
  }

  const profileSwitchTool = {
    name: 'study_profile_switch',
    description: '切换当前学习档案（不重启，页面与工具随即读写新档案的数据）。',
    parameters: {
      id: { type: 'string', required: true },
    },
    execute: async function (args) {
      const result = await service.switchProfile(args)
      return { active: result.active, name: result.profile.name, line: result.line }
    },
  }

  const assessmentTool = {
    name: 'study_assessment_add',
    description: '录一次测评（诊断/阶段/周测/模考/小测）：给各题型得分与满分，自动汇总总分并算出达成率。',
    parameters: {
      subject: { type: 'string', required: true, description: SUBJECT_HINT },
      kind: { type: 'string', enum: ['diagnostic', 'phase', 'weekly', 'mock', 'mini'] },
      date: { type: 'string', description: 'YYYY-MM-DD，省略用今天' },
      durationMin: { type: 'integer' },
      items: {
        type: 'array',
        description: '各题型得分/满分',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            type: { type: 'string', required: true, description: 'choice/fill/calc/read/fix/program 等' },
            score: { type: 'number', required: true },
            full: { type: 'number', required: true },
          },
        },
      },
      knowledge: {
        type: 'array',
        description: '按知识点的得分/满分，可选',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            point: { type: 'string', required: true },
            score: { type: 'number', required: true },
            full: { type: 'number', required: true },
          },
        },
      },
      totalScore: { type: 'number', description: '省略则按 items 求和' },
      fullScore: { type: 'number' },
      wrongCount: { type: 'integer' },
      note: { type: 'string' },
    },
    execute: async function (args) {
      const result = await service.addAssessment(args)
      return {
        id: result.item.id,
        date: result.item.date,
        totalScore: result.item.totalScore,
        fullScore: result.item.fullScore,
        attainment: safe(result.attainment),
        line: result.line,
      }
    },
  }

  const passageAddTool = {
    name: 'study_passage_add',
    description: '存一篇阅读文章（文章与题目分离，可被多道阅读题共用）。存好后题目用 passageId 引用它，并用 evidence{paragraph, quote} 指向答案所在的段落和原句。完形填空文章在正文里用 {{1}} {{2}} … 标出空位。',
    parameters: {
      title: { type: 'string', description: '文章标题' },
      text: { type: 'string', description: '文章正文（多段用空行分隔）' },
      genre: { type: 'string', description: '体裁（可选，如 说明文/议论文）' },
      level: { type: 'string', description: '难度（可选）' },
      topic: { type: 'string', description: '主题（可选）' },
    },
    execute: async function (args) {
      const result = await service.addPassage({ title: args.title, text: args.text, genre: args.genre, level: args.level, topic: args.topic })
      return { id: result.passage.id, duplicate: !!result.duplicate, wordCount: result.passage.wordCount, paraCount: result.passage.paraCount, line: result.line }
    },
  }

  const questionAddTool = {
    name: 'study_question_add',
    description: '把整卷识别出的题目存进题库（一道一条，题干必填）。识别一张卷子后调它批量入库；同题干会自动去重。subject 可写在每条或顶层。阅读题可用 passageId 引用 study_passage_add 存的文章，并带 evidence{paragraph, quote} 指向答案段落原句；完形题用 passageId + blank（第几空）关联文章，一行一空，答案、解析必填；写作/翻译题用 rubric 登记评分点与分值；数学计算/证明题用 math 做独立数值校验；计算机题用 tech 绑定适用版本与依据；C 语言代码题用 code{standard,compiler,platform,inputs:[{stdin,expected}]} 说明编译环境与测试用例。',
    parameters: {
      subject: { type: 'string', description: '科目 key 或名字（cs/math/english/c）' },
      items: {
        type: 'array',
        description: '题目数组：{ stem, point?, options?, answer?, analysis?, kind?, difficulty?, passageId?, evidence?, blank?, rubric?, math?, tech?, code? }',
        items: { type: 'object', additionalProperties: true },
      },
      paperId: { type: 'string', description: '来源试卷 id（可选）' },
      note: { type: 'string', description: '来源说明，如「2026 安徽专升本真题 计算机基础」' },
    },
    execute: async function (args) {
      const result = await service.addQuestions({
        subject: args.subject,
        items: args.items,
        source: { paperId: args.paperId, note: args.note },
      })
      return { added: result.added, duplicates: result.duplicates, ids: result.ids, line: result.line }
    },
  }

  const questionListTool = {
    name: 'study_questions_list',
    description: '看题库：总数、按知识点分布、筛选后的题目（题干/答案/知识点/难度）。用户问「题库里有什么 / 有没有某考点的题」时用。',
    parameters: {
      subject: { type: 'string' },
      point: { type: 'string' },
      q: { type: 'string', description: '关键词（题干/知识点/答案）' },
      limit: { type: 'number' },
    },
    execute: async function (args) {
      const result = await service.listQuestions({
        subject: args.subject, point: args.point, q: args.q, limit: args.limit,
      })
      return {
        total: result.total,
        shown: result.shown,
        points: result.points.slice(0, 15),
        items: result.items.map(function (item) {
          return { id: item.id, subject: item.subject, point: item.point, stem: String(item.stem).slice(0, 80), difficulty: item.difficulty }
        }),
        line: result.line,
      }
    },
  }

  const questionStatusTool = {
    name: 'study_question_status',
    description: '设置题目生命周期：可练习（practice）/ 待审核（pending）/ 停用（disabled）。「可正式组卷」(eligible) 只能由内容审核 + 来源合规自动产生，不能手工设置。',
    parameters: {
      id: { type: 'string', required: true, description: '题目 id' },
      status: { type: 'string', required: true, enum: ['practice', 'pending', 'disabled'], description: 'practice / pending / disabled' },
    },
    execute: async function (args) {
      const result = await service.setQuestionLifecycle({ id: args.id, status: args.status })
      return { id: result.id, lifecycle: result.lifecycle, counts: result.counts, line: result.line }
    },
  }

  const questionQualityTool = {
    name: 'study_question_quality',
    description: '内容质量校验：英语阅读/完形（文章/证据段落/答案/解析/空位，未过不能审核与正式组卷）、写作/翻译 rubric（缺评分点会提示）、数学计算/证明（answerExpr 与抽样点独立数值校验，未过不能审核）、计算机版本敏感题（适用版本/知识点依据）、C 语言代码题（编译环境/测试用例/静态风险，只读不执行）。给 id 检查单题；省略 id 返回全库汇总。',
    parameters: {
      id: { type: 'string', description: '题目 id；省略则汇总全库质量校验结果' },
    },
    execute: async function (args) {
      if (args.id) {
        const result = await service.checkQuestionQuality({ id: args.id })
        return {
          id: result.id,
          checked: result.checked,
          pass: result.pass,
          issues: result.issues.map(item => item.code + '：' + item.message),
          warnings: result.warnings.map(item => item.code + '：' + item.message),
          rubric: result.rubric,
          rubricTotal: result.rubricTotal,
          math: result.math,
          tech: result.tech,
          techText: result.techText,
          code: result.code,
          codeText: result.codeText,
          lifecycle: result.lifecycle,
          line: result.line,
        }
      }
      const view = await service.listQuestions({ limit: 1000 })
      const problems = view.items
        .filter(item => item.quality && item.quality.checked && !item.quality.ok)
        .slice(0, 10)
        .map(item => ({
          id: item.id,
          kind: item.kind,
          stem: String(item.stem || '').slice(0, 40),
          issues: item.quality.issues.map(issue => issue.message),
        }))
      const pending = view.items
        .filter(item => item.quality && item.quality.checked && (item.quality.warnings || []).length > 0)
        .slice(0, 10)
        .map(item => ({
          id: item.id,
          kind: item.kind,
          stem: String(item.stem || '').slice(0, 40),
          warnings: item.quality.warnings.map(warning => warning.message),
        }))
      return {
        qualityCounts: view.qualityCounts,
        problems,
        pending,
        line: '内容质量校验：已检查 ' + view.qualityCounts.checked + ' 题，通过 ' + view.qualityCounts.ok + '，待修 ' + view.qualityCounts.issues
          + (view.qualityCounts.warnings > 0 ? '，待补/待核对 ' + view.qualityCounts.warnings : ''),
      }
    },
  }

  const questionsExportTool = {
    name: 'study_questions_export',
    description: '把题库导出成 JSON 或 CSV 文件（保留来源/审核/评分 rubric/数学/计算机/C 语言/阅读证据字段），文件落到 <库根>/导出/，可直接下载或给别人。',
    parameters: {
      format: { type: 'string', enum: ['json', 'csv'], description: 'json（完整）/ csv（表格）' },
    },
    execute: async function (args) {
      const result = await service.exportQuestions({ format: args.format })
      return { file: result.file, count: result.count, format: result.format, line: result.line }
    },
  }

  const questionsImportTool = {
    name: 'study_questions_import',
    description: '从 JSON（数组或 {items:[]}）或 CSV 导入题目：apply=false 先预演（解析/去重/错误行），apply=true 才写入；导入内容审核与来源核验一律重置，官方真题会降级为来源待核实。',
    parameters: {
      format: { type: 'string', enum: ['json', 'csv'], description: 'json / csv（默认 json）' },
      text: { type: 'string', description: '文件内容（与 filePath 二选一）' },
      filePath: { type: 'string', description: '本机文件绝对路径（与 text 二选一）' },
      apply: { type: 'boolean', description: 'true 才写入；默认 false 只预演' },
    },
    execute: async function (args) {
      const result = await service.importQuestions({ format: args.format, text: args.text, filePath: args.filePath, apply: args.apply === true })
      return {
        dryRun: result.dryRun,
        parsed: result.parsed,
        valid: result.valid,
        added: result.added,
        duplicates: result.duplicates,
        invalid: result.invalid,
        officialDemoted: result.officialDemoted,
        errors: result.errors,
        preview: result.preview,
        line: result.line,
      }
    },
  }

  const papersExportTool = {
    name: 'study_papers_export',
    description: '把试卷记录导出成 JSON（含题面快照）或 CSV（试卷清单 + 分值/题数/状态），文件落到 <库根>/导出/。',
    parameters: {
      format: { type: 'string', enum: ['json', 'csv'], description: 'json / csv' },
    },
    execute: async function (args) {
      const result = await service.exportPapers({ format: args.format })
      return { file: result.file, count: result.count, format: result.format, line: result.line }
    },
  }

  const questionEditTool = {
    name: 'study_question_edit',
    description: '编辑题库里的题目（生成新版本，历史试卷保存的是快照不受影响）。题干/选项/答案/解析/材料改动后内容审核自动打回未审核；来源与审核状态不能经此修改（用人工审核/来源核验）。',
    parameters: {
      id: { type: 'string', description: '题目 id（如 q_xxx）' },
      stem: { type: 'string' },
      subject: { type: 'string' },
      point: { type: 'string' },
      options: { type: 'array', items: { type: 'string' } },
      answer: { type: 'string' },
      analysis: { type: 'string' },
      kind: { type: 'string' },
      difficulty: { type: 'number' },
      passage: { type: 'string', description: '阅读材料（题干同时更新）' },
      passageId: { type: 'string', description: '关联文章 id（阅读/完形）' },
      evidence: {
        type: 'object',
        description: '阅读题答案证据：{ paragraph, quote, reasoning? }',
        properties: {
          paragraph: { type: 'number' },
          quote: { type: 'string' },
          reasoning: { type: 'string' },
        },
      },
      blank: { type: 'number', description: '完形题：第几空（从 1 开始）' },
      rubric: {
        type: 'array',
        description: '写作/翻译评分 rubric：评分点 + 分值（合计分建议与题目分值一致）',
        items: {
          type: 'object',
          properties: {
            point: { type: 'string', description: '评分点，如 内容切题' },
            points: { type: 'number', description: '该评分点分值' },
            detail: { type: 'string', description: '评分说明（可选）' },
          },
        },
      },
      math: {
        type: 'object',
        description: '数学独立校验：{ answerExpr, variable?, domain?{min,max,exclude?}, samples?[{x|参数, expected}], steps?[string] }',
        properties: {
          answerExpr: { type: 'string', description: '标准答案表达式，如 2x-1 / x^2/2*ln(x)-x^2/4' },
          variable: { type: 'string', description: '自变量（默认 x）' },
          domain: {
            type: 'object',
            properties: {
              min: { type: 'number' },
              max: { type: 'number' },
              exclude: { type: 'array', items: { type: 'number' } },
            },
          },
          samples: {
            type: 'array',
            description: '抽样点：[{x: 0.5, expected: 0.25}]；参数题可带参数 {x:1, a:2, expected: 3}',
            items: { type: 'object', additionalProperties: true },
          },
          steps: { type: 'array', items: { type: 'string' }, description: '推导步骤（可含 左边=右边 的等式，会被数值复核）' },
        },
      },
      tech: {
        type: 'object',
        description: '计算机题适用版本与知识点依据：{ product, version, basis, asOf? }',
        properties: {
          product: { type: 'string', description: '产品/系统/协议，如 Windows / Office / HTTP' },
          version: { type: 'string', description: '版本/标准号，如 10 / 2016 / HTTP/1.1 / IEEE 754' },
          basis: { type: 'string', description: '知识点依据：教材章节 / 官方文档 / 标准号' },
          asOf: { type: 'string', description: '依据日期 YYYY-MM-DD（用于判断是否过旧）' },
        },
      },
      code: {
        type: 'object',
        description: 'C 语言代码题编译环境与测试用例（只静态校验，不执行代码）：{ standard, compiler, platform, inputs:[{stdin?, expected, note?}], notes? }',
        properties: {
          standard: { type: 'string', description: 'C 标准，如 C89 / C99 / C11' },
          compiler: { type: 'string', description: '编译器与版本，如 GCC 13.2 / MSVC 19.40' },
          platform: { type: 'string', description: '运行平台，如 Linux x86-64 / Windows 10 x64' },
          inputs: {
            type: 'array',
            description: '测试用例：[{stdin:"3", expected:"6"}]',
            items: { type: 'object', additionalProperties: true },
          },
          notes: { type: 'string' },
        },
      },
      points: { type: 'number' },
    },
    execute: async function (args) {
      const patch = {}
      for (const key of ['stem', 'subject', 'point', 'options', 'answer', 'analysis', 'kind', 'difficulty', 'passage', 'passageId', 'evidence', 'blank', 'rubric', 'math', 'tech', 'code', 'points']) {
        if (Object.prototype.hasOwnProperty.call(args, key)) patch[key] = args[key]
      }
      const result = await service.editQuestion({ id: args.id, ...patch })
      return { id: result.id, version: result.version, changed: result.changed, auditReset: result.auditReset, line: result.line }
    },
  }

  const eventsTool = {
    name: 'study_events',
    description: '看统一学习事件（近 7 天总览 + 最近事件）：复习、背词、打字、测评、计划任务、资料登记都会留痕。用户问「最近学了什么 / 学习记录 / 事件」时用。',
    parameters: {
      days: { type: 'number', description: '统计天数（默认 7）' },
      action: { type: 'string', description: '只看某个动作（如 review.complete / word.review / typing.session / assessment.add）' },
      limit: { type: 'number', description: '最近事件条数（默认 10）' },
    },
    execute: async function (args) {
      const summary = await service.eventSummary({ days: args.days })
      const list = await service.listEvents({ action: args.action, limit: args.limit || 10 })
      return {
        days: summary.days,
        total: summary.total,
        byAction: summary.byAction,
        byCategory: summary.byCategory,
        topActions: summary.topActions,
        unknownActions: summary.unknownActions,
        lastAt: summary.lastAt,
        recent: list.items.map(function (item) {
          return { action: item.action, entityType: item.entityType, entityId: item.entityId, result: item.result, at: item.occurredAt }
        }),
        line: '近 ' + summary.days + ' 天 ' + summary.total + ' 个学习事件（' + Object.keys(summary.byCategory || {}).length + ' 类）',
      }
    },
  }

  const metricsTool = {
    name: 'study_metrics',
    description: '运行指标体检：近 N 天学习事件（按分类/动作 Top）、错题/题库/单词/试卷/测评/练习数量与状态；用于回答「最近学习量/数据规模/有没有异常事件名」。',
    parameters: {
      days: { type: 'number', description: '事件统计天数（默认 7，最多 90）' },
    },
    execute: async function (args) {
      const result = await service.metricsSnapshot({ days: args.days })
      return {
        days: result.days,
        events: {
          total: result.events.total,
          byCategory: result.events.byCategory,
          topActions: result.events.topActions,
          unknownActions: result.events.unknownActions,
          lastAt: result.events.lastAt,
        },
        data: result.data,
        line: result.line,
      }
    },
  }

  const paperFromBankTool = {
    name: 'study_paper_from_bank',
    description: '从题库组卷：按科目/知识点抽 N 题，登记成一张待做试卷（papers.jsonl，status=todo）。组完可用 study_export_report 之外的方式导出，或直接在试卷页录分。',
    parameters: {
      title: { type: 'string' },
      subject: { type: 'string' },
      count: { type: 'number' },
      points: { type: 'array', description: '限定知识点（可选）' },
      fullScore: { type: 'number' },
    },
    execute: async function (args) {
      const result = await service.buildPaperFromBank({
        title: args.title, subject: args.subject, count: args.count, points: args.points, fullScore: args.fullScore,
      })
      return { paperId: result.paper.id, itemCount: result.paper.itemCount, picked: result.picked, line: result.line }
    },
  }

  const practiceStartTool = {
    name: 'study_practice_start',
    description: '开始一组互动练习（本地判分，不调模型）：kind=fill 填空 / reading 阅读理解 / set 题组（默认最近一张试卷）。同类型有未完成练习时自动续学。返回下一题（不含答案）；作答用 study_practice_answer。',
    parameters: {
      kind: { type: 'string', enum: ['fill', 'reading', 'set'], description: 'fill / reading / set（默认 fill）' },
      subject: { type: 'string', description: '科目 key（填空题/阅读题可选，如 c/math/english/cs）' },
      count: { type: 'number', description: '题数（默认 10，最多 50）' },
      paperId: { type: 'string', description: 'kind=set 时指定试卷 id（默认最近一张）' },
    },
    execute: async function (args) {
      const result = await service.startPractice({ kind: args.kind, subject: args.subject, count: args.count, paperId: args.paperId })
      return { resumed: result.resumed, session: result.session, question: result.question, line: result.line }
    },
  }

  const practiceAnswerTool = {
    name: 'study_practice_answer',
    description: '提交互动练习的一题作答：本地判分（选项可填字母或选项原文，填空做归一化/数值等价），返回对错、参考答案、解析和下一题；完成后给出正确率并写 practice.complete 学习事件。',
    parameters: {
      id: { type: 'string', required: true, description: '练习 id（study_practice_start 返回）' },
      answer: { type: 'string', required: true, description: '作答内容（字母 A/B/C/D 或选项原文；填空直接写答案）' },
    },
    execute: async function (args) {
      const result = await service.answerPractice({ id: args.id, answer: args.answer })
      return {
        correct: result.correct,
        expected: result.expected,
        analysis: result.analysis,
        done: result.done,
        session: result.session,
        nextQuestion: result.nextQuestion,
        line: result.line,
      }
    },
  }

  const practiceStatusTool = {
    name: 'study_practice_status',
    description: '看互动练习状态：当前未完成练习（可续学）与最近完成记录（正确率/题数/时间）。',
    parameters: {
      limit: { type: 'number', description: '最近记录条数（默认 10）' },
    },
    execute: async function (args) {
      const result = await service.practiceStatus({ limit: args.limit })
      return { active: result.active, activeQuestion: result.activeQuestion, sessions: result.sessions, line: result.line }
    },
  }

  const folderImportTool = {
    name: 'study_resource_import_folder',
    description: '把本机一个文件夹里的资料（pdf/docx/md/txt/epub/ppt/xlsx/图片）批量登记进资料库。用户在网盘客户端下载好资料后，直接把目录给我就行；不复制文件，只记索引路径。',
    parameters: {
      dir: { type: 'string', required: true, description: '文件夹绝对路径，如 C:/Users/你/Downloads/专升本资料' },
      subject: { type: 'string', description: SUBJECT_HINT },
      limit: { type: 'integer', description: '最多登记多少个文件，默认 100' },
      depth: { type: 'integer', description: '递归层数，默认 2' },
    },
    execute: async function (args) {
      const result = await service.importResourceFolder({ dir: args.dir, subject: args.subject, limit: args.limit, depth: args.depth })
      return { added: result.added, skipped: result.skipped, items: result.items.slice(0, 20), line: result.line }
    },
  }

  const explainTool = {
    name: 'study_explain_mistake',
    description: '本地结构化讲解一条错题（不调模型）：判定、错因解释、该知识点的知识卡、同类错题、下一步动作。用户问「这道题为什么错 / 怎么改」时先调它，再决定要不要进会话深讲。',
    parameters: { id: { type: 'string', required: true, description: '错题 id，如 m_20261130_005' } },
    execute: async function (args) {
      const result = await service.explainMistake({ id: args.id })
      return {
        point: result.point, verdict: result.verdict, reason: result.reason,
        cards: result.cards.map(card => ({ title: card.title, body: String(card.body).slice(0, 200) })),
        similar: result.similar, steps: result.steps, line: result.line,
      }
    },
  }

  const wordImportTool = {
    name: 'study_word_import_file',
    description: '从词表导入单词：支持 txt/csv/json，也支持 .zip 词表包与百词斩 .zpk 词书备份（自动解析词卡）；.zip/.zpk 会导入「词库」而不是今日词本。不给路径时读「学习文件夹」下的 words.txt / 词表.txt / words.json。适合先把词表放进学习文件夹再导入。',
    parameters: {
      path: { type: 'string', description: '词表文件绝对路径，省略则找学习文件夹里的默认词表' },
      source: { type: 'string', description: '来源标记，如 百词斩 / CET4' },
    },
    execute: async function (args) {
      const result = await service.importWordFile({ path: args.path, source: args.source })
      return { parsed: result.parsed, added: result.added, skipped: result.skipped, file: result.file, line: result.line }
    },
  }

  const wordCheckTool = {
    name: 'study_word_check',
    description: '单词多模式判分：拼写 / 听写 / 例句模式传 answer 由本地比对，选择模式传 correct；成绩写入该词 byMode 统计，答对推进一轮复习阶段、答错回第一轮。',
    parameters: {
      id: { type: 'string', required: true, description: '单词 id' },
      mode: { type: 'string', required: true, enum: ['spell', 'dictation', 'example', 'choice'], description: '模式' },
      answer: { type: 'string', description: '拼写/听写/例句模式的作答' },
      correct: { type: 'boolean', description: '选择模式是否答对' },
    },
    execute: async function (args) {
      const result = await service.checkWord({ id: args.id, mode: args.mode, answer: args.answer, correct: args.correct })
      return { correct: result.correct, stage: result.item.stage, nextAt: result.item.nextAt, byMode: result.item.stats.byMode, line: result.line }
    },
  }

  const wordLookupTool = {
    name: 'study_word_lookup',
    description: 'LWT 风格上下文查词：在阅读/练习里遇到生词时查义（先查生词本，再查词库/今日词本）。remember=true 时记录这次查词与上下文，后续可标记与回收。',
    parameters: {
      word: { type: 'string', required: true, description: '要查的单词（点词得到的原形/词形）' },
      context: { type: 'string', description: '所在句子/上下文（可选，最多 300 字）' },
      passageId: { type: 'string', description: '阅读文章 id（可选）' },
      remember: { type: 'boolean', description: '是否记录这次查词（默认 false）' },
    },
    execute: async function (args) {
      const result = await service.lookupWord({ word: args.word, context: args.context, passageId: args.passageId, remember: args.remember === true })
      return {
        word: result.word,
        status: result.status,
        statusText: result.statusText,
        meaning: result.meaning,
        phonetic: result.phonetic,
        sources: result.sources,
        inToday: result.inToday,
        inBank: result.inBank,
        contexts: result.contexts,
        line: result.line,
      }
    },
  }

  const wordMarkTool = {
    name: 'study_word_mark',
    description: '标记生词状态（new 生词 / learning 在学 / known 已会），可补释义/音标/上下文；写入 context 生词本（lexicon.jsonl）。',
    parameters: {
      word: { type: 'string', required: true, description: '单词' },
      status: { type: 'string', enum: ['new', 'learning', 'known'], description: 'new / learning / known（默认 learning）' },
      meaning: { type: 'string', description: '释义（可选，补全本地词典）' },
      phonetic: { type: 'string', description: '音标（可选）' },
      context: { type: 'string', description: '所在句子/上下文（可选）' },
      passageId: { type: 'string', description: '阅读文章 id（可选）' },
    },
    execute: async function (args) {
      const result = await service.markLexiconWord({ word: args.word, status: args.status, meaning: args.meaning, phonetic: args.phonetic, context: args.context, passageId: args.passageId })
      return { word: result.item.word, status: result.item.status, meaning: result.item.meaning, line: result.line }
    },
  }

  const wordRecycleTool = {
    name: 'study_word_recycle',
    description: '词汇回收：把生词本里「生词/在学」的词加进今日词本（已会不回收、已在词本跳过），进入后续拼写/听写复习。可只回收一个词。',
    parameters: {
      limit: { type: 'number', description: '回收多少个词（默认 10，最多 50）' },
      word: { type: 'string', description: '只回收这个单词（可选）' },
    },
    execute: async function (args) {
      const result = await service.recycleLexiconWords({ limit: args.limit, word: args.word })
      return { added: result.added, skipped: result.skipped, items: result.items, line: result.line }
    },
  }

  const resourceTraceTool = {
    name: 'study_resource_trace',
    description: '资料溯源：按知识点/关键词反查在哪些资料里（返回匹配字段、章节、摘要片段与文件路径），回答「这个点在讲义哪一节哪一段」。',
    parameters: {
      point: { type: 'string', required: true, description: '知识点或关键词' },
      subject: { type: 'string', description: '限定科目（可选）' },
    },
    execute: async function (args) {
      const result = await service.traceResources({ point: args.point, subject: args.subject })
      return {
        point: result.point,
        total: result.total,
        items: result.items.map(item => ({ title: item.title, chapter: item.chapter, matchedBy: item.matchedBy, snippet: item.snippet, file: item.file })),
        line: result.line,
      }
    },
  }

  const studyFolderTool = {
    name: 'study_set_folder',
    description: '设置「学习文件夹」：资料与词表只从这里读取（用户自己把下载的文件移进去）。设为空字符串则清空。',
    parameters: {
      dir: { type: 'string', required: true, description: '文件夹绝对路径；传空字符串清空设置' },
    },
    execute: async function (args) {
      const result = await service.setStudyFolder({ dir: args.dir })
      return { dir: result.dir, line: result.line }
    },
  }

  const feedTool = {
    name: 'study_daily_feed',
    description: '每日推荐流（每天不同、按日期做种子）：薄弱知识点、今日单词、今日一题、英语写作句型、可选热门快讯。用户问「今天推荐什么 / 有什么可看的」时用。',
    parameters: {
      fresh: { type: 'boolean', description: 'true 换一批（随机抖动），false 用当天固定推荐' },
    },
    execute: async function (args) {
      const result = await service.dailyFeed({ fresh: args.fresh === true })
      return {
        date: result.date,
        counts: result.counts,
        newsOnline: result.newsOnline,
        items: result.items.map(function (item) {
          return { type: item.type, title: item.title, detail: item.detail || null, words: item.words || null, stem: item.stem || null }
        }),
        line: result.line,
      }
    },
  }

  const typingTool = {
    name: 'study_typing_stats',
    description: '打字练习统计：总次数、最佳/平均 CPM、平均准确率、最近 7 天、最常打错的词（薄弱词）。用户问「我打字多快 / 哪些词老打错」时用。',
    parameters: {},
    execute: async function () {
      const result = await service.typingStats()
      return {
        total: result.total,
        bestCpm: result.bestCpm,
        avgCpm: result.avgCpm,
        avgAccuracy: result.avgAccuracy,
        weakWords: result.weakWords,
        days: result.days,
        line: result.line,
      }
    },
  }

  const masteryTool = {
    name: 'study_mastery',
    description: '知识点掌握度（本地算，可解释）：每个知识点的掌握度、薄弱/不稳/稳、错几道、测评得分率、平均复习稳定性、证据记录 id。用户问「我哪里最弱 / 哪个知识点没掌握」时用。',
    parameters: {},
    execute: async function () {
      const result = await service.pointMastery()
      return {
        total: result.total,
        measured: result.measured,
        average: result.average,
        weak: result.weak.map(item => ({
          subject: item.subject,
          point: item.point,
          mastery: item.mastery,
          wrong: item.wrong,
          evidence: item.evidence,
        })),
        line: result.line,
      }
    },
  }

  const reportTool = {
    name: 'study_report',
    description: '测评报告：各科达成率、门槛判定（通过/未达/未测）、趋势、计算题正确率、模考均分与保底。',
    parameters: {
      subject: { type: 'string', description: SUBJECT_HINT },
    },
    execute: async function (args) {
      const result = await service.assessmentReport({ subject: args.subject })
      return {
        counts: result.counts,
        attainment: result.attainment,
        gates: result.gates.map(function (gate) {
          return { label: gate.label, status: gate.status, current: safe(gate.current), target: gate.target }
        }),
        trend: result.trend,
        mockAvg: safe(result.mockAvg),
        mockFloor: safe(result.mockFloor),
      }
    },
  }

  const paperTool = {
    name: 'study_paper_save',
    description: '登记一张出好的卷子（Word/PDF 在会话里生成，插件只登记与展示）。校验不过不要存。',
    parameters: {
      subject: { type: 'string', required: true, description: SUBJECT_HINT },
      kind: { type: 'string', enum: ['weekly', 'chapter', 'mock', 'special', 'variant'] },
      title: { type: 'string' },
      durationMin: { type: 'integer' },
      fullScore: { type: 'integer' },
      range: { type: 'object', additionalProperties: true, description: '章节/知识点范围' },
      sections: { type: 'array', description: '题目分区', items: { type: 'object', additionalProperties: true } },
      file: { type: 'object', additionalProperties: true, description: '落盘文件相对路径' },
      quality: { type: 'object', additionalProperties: true, description: '校验结果' },
    },
    execute: async function (args) {
      const result = await service.savePaper(args)
      return { id: result.item.id, title: result.item.title, itemCount: result.item.itemCount, status: result.item.status, line: result.line }
    },
  }

  const planTool = {
    name: 'study_plan_adjust',
    description: '调整计划：追加任务或勾选完成，并记录调整原因（SPEC 8.8 要求保留原因与前后对比）。',
    parameters: {
      addTasks: {
        type: 'array',
        description: '要追加的任务',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string', required: true },
            subject: { type: 'string' },
            phase: { type: 'integer' },
          },
        },
      },
      toggleTasks: { type: 'array', description: '要切换完成状态的任务 id', items: { type: 'string' } },
      reason: { type: 'string', description: '为什么调整，写用户原话' },
    },
    execute: async function (args) {
      const result = await service.adjustPlan(args)
      return { taskCount: result.tasks.length, adjustments: result.adjustments.length, line: result.line }
    },
  }

  const wordTool = {
    name: 'study_word_add',
    description: '批量加单词（一行一个，可带音标、词性、释义、例句）。听写只播放不判分。',
    parameters: {
      source: { type: 'string', description: '来源，如 reading-2026-11-28' },
      words: {
        type: 'array',
        required: true,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            word: { type: 'string', required: true },
            phonetic: { type: 'string' },
            pos: { type: 'string' },
            meaning: { type: 'string' },
            example: { type: 'string' },
          },
        },
      },
    },
    execute: async function (args) {
      const result = await service.addWords({ words: args.words, source: args.source })
      return { added: result.added, skipped: result.skipped, line: result.line }
    },
  }

  const resourceTool = {
    name: 'study_resource_save',
    description: '登记资料（PDF 教材/讲义）：会话抽完文本摘要后调它，插件只存索引。',
    parameters: {
      title: { type: 'string', required: true },
      subject: { type: 'string' },
      file: { type: 'string', description: '库内相对路径，如 资料/xx.pdf' },
      sourcePath: { type: 'string', description: '磁盘绝对路径；给了就复制进 <库根>/资料/，比 file 优先' },
      pages: { type: 'integer' },
      summary: { type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
    },
    execute: async function (args) {
      const result = await service.addResource(args)
      return {
        id: result.item.id,
        title: result.item.title,
        file: result.item.file,
        copied: result.copied ? result.copied.bytes : null,
        line: result.line,
      }
    },
  }

  const cardTool = {
    name: 'study_card_save',
    description: '按知识点存一张知识卡（思路、易错点、例题），可挂到具体错题上，供相似题检索关联。',
    parameters: {
      subject: { type: 'string', required: true, description: SUBJECT_HINT },
      point: { type: 'string', required: true, description: '知识点名' },
      title: { type: 'string', required: true },
      body: { type: 'string', required: true },
      fromMistake: { type: 'array', description: '关联的错题 id', items: { type: 'string' } },
      fromChat: { type: 'boolean' },
    },
    execute: async function (args) {
      const result = await service.addCard(args)
      return { id: result.item.id, point: result.item.point, line: result.line }
    },
  }

  const overviewTool = {
    name: 'study_overview',
    description: '总览：距考试 D-N、当前阶段、四科各自学到哪一章/状态/目标分、阶段门槛、今日复习到期、最近动态。'
      + '用户问「我现在什么进度 / 还有多久考试 / 下一步干什么」时用它。',
    parameters: {},
    execute: async function () {
      const view = await service.overview()
      return {
        examDate: safe(view.examDate),
        daysLeft: safe(view.daysLeft),
        phase: safe(view.phase),
        stateUpdatedAt: safe(view.stateUpdatedAt),
        subjects: view.subjects.map(function (subject) {
          return {
            key: subject.key,
            name: subject.name,
            chapter: safe(subject.chapter),
            status: subject.status,
            target: subject.target,
            floor: subject.floor,
            wrong: subject.wrong,
            attainment: safe(subject.attainment),
          }
        }),
        gates: view.gates.map(function (gate) {
          return { label: gate.label, status: gate.status, current: safe(gate.current) }
        }),
        dueToday: view.dueToday,
        counts: view.counts,
        recent: view.recent,
        line: view.line,
      }
    },
  }

  const stateTool = {
    name: 'study_state_update',
    description: '更新某科学习状态（学到哪一章 / not-started|learning|done / 集数 / 自评 1-5）。'
      + '会话里用户口述进度必须先原样记下 raw 原话（SPEC 6.4），歧义先回问一句再写。',
    parameters: {
      subject: { type: 'string', required: true, description: SUBJECT_HINT },
      chapter: { type: 'string', description: '当前章节名' },
      status: { type: 'string', enum: ['not-started', 'learning', 'done'] },
      episodes: { type: 'integer', description: '已看集数/讲数' },
      selfRating: { type: 'integer', description: '自评掌握度 1-5' },
      raw: { type: 'string', description: '用户原话，必须原样保存，供回溯' },
    },
    execute: async function (args) {
      const result = await service.updateState({
        subject: args.subject,
        chapter: args.chapter,
        status: args.status,
        episodes: args.episodes,
        selfRating: args.selfRating,
        raw: args.raw,
      })
      return {
        subject: result.subject,
        state: {
          chapter: safe(result.state.chapter),
          status: result.state.status,
          episodes: result.state.episodes,
          selfRating: safe(result.state.selfRating),
        },
        line: result.line,
      }
    },
  }

  const importTool = {
    name: 'study_import_images',
    description: '把图片归档进错题库：复制到 <库根>/<科目>/<年-月>/<日期>-序号.jpg，sha256 去重，'
      + '并写 mistakes.jsonl（status=pending）。图片二选一给 attachmentId 或 path。'
      + '归档后要自己 read_image 读落盘文件做批改式识别，再用 study_mistake_update 回填。',
    parameters: {
      subject: { type: 'string', required: true, description: SUBJECT_HINT },
      images: {
        type: 'array',
        required: true,
        description: '每项给 attachmentId（附件库 sha256）或 path（磁盘绝对路径）',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            attachmentId: { type: 'string' },
            path: { type: 'string' },
          },
        },
      },
      date: { type: 'string', description: '归档日期 YYYY-MM-DD，省略用今天' },
      point: { type: 'string', description: '知识点，可省略' },
    },
    execute: async function (args) {
      const result = await service.importImages({
        subject: args.subject,
        images: Array.isArray(args.images) ? args.images : [],
        date: args.date,
        point: args.point,
      })
      return {
        wrote: result.wrote,
        duplicates: result.duplicates,
        failed: result.failed,
        subjectDir: result.subjectDir,
        month: result.month,
        items: result.items.map(function (item) {
          return {
            ok: item.ok,
            duplicate: item.duplicate,
            id: item.id,
            file: item.file,
            bytes: item.bytes,
            error: item.error || null,
          }
        }),
        line: '新归档 ' + result.wrote + ' 张，去重 ' + result.duplicates + ' 张，失败 ' + result.failed + ' 张',
      }
    },
  }

  const splitTool = {
    name: 'study_split_page',
    description: '裁题区：把一页分成逐题记录。每题给 crop（归一化 0~1 的 x/y/w/h，相对整页图）与题干、答案、'
      + '判定等字段；共用的还是同一张页面图，不复制字节。' + SUBJECT_HINT,
    parameters: {
      file: { type: 'string', required: true, description: '页面图的库内相对路径，如 计算机基础/2026-11/2026-11-30-001.jpg' },
      subject: { type: 'string', required: true, description: SUBJECT_HINT },
      items: {
        type: 'array',
        required: true,
        description: '每道题一个对象',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            crop: {
              type: 'object',
              required: true,
              description: '归一化裁框，左上角 x,y 与宽高 w,h，取值 0~1',
              properties: {
                x: { type: 'number', required: true },
                y: { type: 'number', required: true },
                w: { type: 'number', required: true },
                h: { type: 'number', required: true },
              },
            },
            stem: { type: 'string' },
            studentAnswer: { type: 'string' },
            rightAnswer: { type: 'string' },
            analysis: { type: 'string' },
            point: { type: 'string' },
            type: { type: 'string', enum: ['concept', 'calc', 'reading', 'method', 'careless', 'memorize', 'expression', 'uncertain'] },
            verdict: { type: 'string', enum: ['marked-wrong', 'ai-wrong', 'correct', 'uncertain', 'blank-unknown'] },
            gradedBy: { type: 'string', enum: ['mark', 'ai', 'user'] },
            errorReason: { type: 'string', enum: ['concept', 'calc', 'reading', 'method', 'careless', 'memorize', 'expression', 'uncertain'] },
            subtype: { type: 'string', enum: ['unknown', 'time', 'skip'] },
            confidence: { type: 'number' },
            status: { type: 'string', enum: ['pending', 'done', 'needs-check'] },
          },
        },
      },
    },
    execute: async function (args) {
      const result = await service.splitMistakes({
        file: args.file,
        subject: args.subject,
        items: Array.isArray(args.items) ? args.items : [],
      })
      return {
        file: result.file,
        created: result.created,
        ids: result.ids,
        pageSize: result.pageSize,
        line: '拆出 ' + result.created + ' 道题：' + result.ids.join('、'),
      }
    },
  }

  const updateTool = {
    name: 'study_mistake_update',
    description: '回填/修改一条错题。批改式识别用：studentAnswer（我读到的你的答案）、rightAnswer、analysis、'
      + 'verdict、gradedBy、errorReason。回显确认后传 status=done 才真正入库完成。',
    parameters: {
      id: { type: 'string', required: true, description: '错题 id，如 m_20261130_005' },
      stem: { type: 'string' },
      studentAnswer: { type: 'string', description: '学生原始作答（从图上读到）' },
      myAnswer: { type: 'string' },
      rightAnswer: { type: 'string' },
      analysis: { type: 'string' },
      point: { type: 'string' },
      type: { type: 'string', enum: ['concept', 'calc', 'reading', 'method', 'careless', 'memorize', 'expression', 'uncertain'] },
      confidence: { type: 'number' },
      status: { type: 'string', enum: ['pending', 'done', 'needs-check'] },
      verdict: { type: 'string', enum: ['marked-wrong', 'ai-wrong', 'correct', 'uncertain', 'blank-unknown'] },
      gradedBy: { type: 'string', enum: ['mark', 'ai', 'user'] },
      errorReason: { type: 'string', enum: ['concept', 'calc', 'reading', 'method', 'careless', 'memorize', 'expression', 'uncertain'] },
      subtype: { type: 'string', enum: ['unknown', 'time', 'skip'] },
      rotation: { type: 'integer', description: '整页旋转角度 0/90/180/270' },
    },
    execute: async function (args) {
      const patch = Object.assign({}, args)
      const result = await service.updateMistake(patch)
      return {
        id: result.item.id,
        status: result.item.status,
        verdict: result.item.verdict,
        point: result.item.point,
        line: '已更新 ' + result.item.id + '：' + result.item.status + ' / ' + result.item.verdict,
      }
    },
  }

  const listTool = {
    name: 'study_mistakes_list',
    description: '列出错题（默认最近 100 条，可筛科目/状态，可隐藏已拆页的整页记录）。',
    parameters: {
      subject: { type: 'string', description: SUBJECT_HINT },
      status: { type: 'string', enum: ['pending', 'done', 'needs-check'] },
      limit: { type: 'integer' },
      hideSplit: { type: 'boolean', description: 'true 时隐藏已拆成逐题的整页记录' },
    },
    execute: async function (args) {
      const result = await service.listMistakes({
        subject: args.subject,
        status: args.status,
        limit: args.limit,
        hideSplit: args.hideSplit === true,
      })
      return {
        total: result.total,
        returned: result.returned,
        items: result.items.map(function (item) {
          return {
            id: safe(item.id),
            subject: safe(item.subject),
            status: safe(item.status),
            verdict: safe(item.verdict),
            point: safe(item.point),
            stem: String(item.stem || '').slice(0, 60),
            file: safe(item.file),
            crop: safe(item.crop),
          }
        }),
      }
    },
  }

  const searchTool = {
    name: 'study_mistake_search',
    description: '找历史错题：知识点精确匹配 + 题干子串/3-gram 相似度。用户问「以前错过类似的吗」时用。',
    parameters: {
      q: { type: 'string', description: '关键词或题干片段（两三个字也行）' },
      point: { type: 'string', description: '知识点精确匹配' },
      subject: { type: 'string', description: SUBJECT_HINT },
      limit: { type: 'integer' },
    },
    execute: async function (args) {
      const result = await service.searchMistakes({
        q: args.q,
        point: args.point,
        subject: args.subject,
        limit: args.limit,
      })
      return {
        query: result.query,
        point: result.point,
        count: result.items.length,
        items: result.items.map(function (item) {
          return {
            id: safe(item.id),
            similarity: safe(item.similarity),
            point: safe(item.point),
            stem: String(item.stem || '').slice(0, 80),
            verdict: safe(item.verdict),
          }
        }),
      }
    },
  }

  const summaryTool = {
    name: 'study_grading_summary',
    description: '本页/本卷批改统计：做错几道、空白几道，空白再分不会、没时间、跳过（SPEC 8.2 口径）。',
    parameters: {
      assessmentId: { type: 'string', description: '只统计某次测评关联的题，可省略' },
    },
    execute: async function (args) {
      const result = await service.gradingSummary({ assessmentId: args.assessmentId })
      return {
        total: result.total,
        wrong: result.wrong,
        correct: result.correct,
        uncertain: result.uncertain,
        blank: result.blank,
        byVerdict: result.byVerdict,
        line: result.line,
      }
    },
  }

  const reviewTool = {
    name: 'study_review',
    description: '复习推进：按 1/3/7/15 天间隔推进一轮；reset=true 归零（误触时用）。',
    parameters: {
      id: { type: 'string', required: true },
      reset: { type: 'boolean' },
      note: { type: 'string' },
    },
    execute: async function (args) {
      const result = await service.reviewMistake({ id: args.id, reset: args.reset === true, note: args.note })
      return {
        id: result.item.id,
        stage: result.stage,
        nextAt: result.nextAt,
        reset: result.reset === true,
        line: result.reset === true
          ? '复习已归零，下次 ' + result.nextAt
          : '已推进到第 ' + result.stage + ' 轮，下次 ' + result.nextAt,
      }
    },
  }

  return [
    statusTool, overviewTool, stateTool,
    importTool, splitTool, updateTool, listTool, searchTool, summaryTool, reviewTool,
    assessmentTool, reportTool, paperTool, planTool, wordTool, resourceTool, cardTool,
    tasksTool, deckTool, sessionTool, removeTool, masteryTool,
    questionAddTool, questionEditTool, questionStatusTool, questionQualityTool, passageAddTool, questionListTool, paperFromBankTool, questionsExportTool, questionsImportTool, papersExportTool, practiceStartTool, practiceAnswerTool, practiceStatusTool, wordLookupTool, wordMarkTool, wordRecycleTool, eventsTool, metricsTool, typingTool, folderImportTool, feedTool, wordImportTool, wordCheckTool, resourceTraceTool, studyFolderTool, explainTool,
    exportReportTool, exportTool, backupTool, profileListTool, profileCreateTool, profileSwitchTool,
  ].map(withOutput)
}
