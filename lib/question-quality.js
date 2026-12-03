/**
 * 题库题目形状与质量校验（从 service.js 拆出的纯领域模块）：
 * - 来源/审核/证据/rubric 形状
 * - 数学独立数值校验（表达式求值、抽样点、步骤等式）
 * - 计算机版本绑定、C 语言编译环境/测试用例/静态风险
 * - 英语阅读/完形证据闸门、写作/翻译 rubric 提示
 * - questionShape / evaluateQuestionQuality / 质量汇总
 *
 * 不依赖 service 的文件读写，只处理题目对象；调用方传 passageMap/rows 即可。
 */

  export const SOURCE_TYPES = ['official_exam', 'public_practice', 'ai_generated', 'user_uploaded', 'unknown']
  export const SOURCE_VERIFY_STATUS = ['unverified', 'pending', 'verified', 'rejected']

  export function inferSourceType (note) {
    const text = String(note || '')
    if (/AI|生成|原创/i.test(text)) return 'ai_generated'
    if (/同考点变式|m_\d|用户上传/i.test(text)) return 'user_uploaded'
    // 不再从备注文字推断 official_exam（R2-01：避免备注声称官方即自动成为官方真题）
    if (/公开|资料|讲义|转述|整理/i.test(text)) return 'public_practice'
    return 'unknown'
  }


  export function normalizeSourceEvidence (input) {
    const src = input && typeof input === 'object' ? input : {}
    const text = value => (value === undefined || value === null || value === '' ? null : String(value).trim().slice(0, 500))
    return {
      institution: text(src.institution),
      examYear: text(src.examYear),
      title: text(src.title),
      url: text(src.url),
      file: text(src.file),
      fetchedAt: text(src.fetchedAt),
    }
  }

  export function missingSourceEvidence (evidence) {
    const missing = []
    if (!evidence.institution) missing.push('机构/院校')
    if (!evidence.examYear) missing.push('考试年份')
    if (!evidence.title) missing.push('资料标题')
    if (!evidence.url && !evidence.file) missing.push('官方 URL 或原始文件标识')
    return missing
  }

  export function shapeSourceVerify (input) {
    const src = input && typeof input === 'object' ? input : {}
    const status = SOURCE_VERIFY_STATUS.includes(src.status) ? src.status : 'unverified'
    const out = { status }
    if (typeof src.by === 'string' && src.by !== '') out.by = src.by
    if (typeof src.at === 'string' && src.at !== '') out.at = src.at
    if (typeof src.note === 'string' && src.note !== '') out.note = src.note.slice(0, 200)
    if (src.evidence && typeof src.evidence === 'object') out.evidence = normalizeSourceEvidence(src.evidence)
    if (Array.isArray(src.history)) out.history = src.history.slice(-20)
    return out
  }

  export function shapeSourceMeta (meta) {
    const input = meta && typeof meta === 'object' ? meta : {}
    const text = value => (value === undefined || value === null || value === '' ? null : String(value))
    return {
      title: text(input.title),
      publisher: text(input.publisher),
      url: text(input.url),
      fetchedAt: text(input.fetchedAt),
      examYear: text(input.examYear),
      syllabusVersion: text(input.syllabusVersion),
      license: text(input.license),
    }
  }

  export function shapeAudit (audit) {
    const input = audit && typeof audit === 'object' ? audit : {}
    const status = ['unreviewed', 'reviewed', 'disputed'].includes(input.status) ? input.status : 'unreviewed'
    const shaped = {
      answer: input.answer === 'reviewed' ? 'reviewed' : 'unreviewed',
      analysis: input.analysis === 'reviewed' ? 'reviewed' : 'unreviewed',
      status,
    }
    if (typeof input.reviewedAt === 'string' && input.reviewedAt !== '') shaped.reviewedAt = input.reviewedAt
    if (typeof input.reviewedBy === 'string' && input.reviewedBy !== '') shaped.reviewedBy = input.reviewedBy
    if (typeof input.note === 'string' && input.note !== '') shaped.note = input.note.slice(0, 200)
    return shaped
  }

  function shapeEvidence (input) {
    const src = input && typeof input === 'object' ? input : {}
    const quote = typeof src.quote === 'string' ? src.quote.trim().slice(0, 500) : ''
    if (quote === '') return null
    const paragraph = Number(src.paragraph)
    return {
      paragraph: Number.isFinite(paragraph) && paragraph > 0 ? Math.floor(paragraph) : 1,
      quote,
      reasoning: typeof src.reasoning === 'string' ? src.reasoning.trim().slice(0, 500) : '',
    }
  }

  /**
   * P2-1b：主观题评分 rubric（评分点 + 分值，可选说明）。
   * 输入宽容：`{ point, points, detail? }`，也接受 name/label、score/full/value 别名；
   * 非法条目丢弃，空数组返回 null（不写空字段）。
   */
  function shapeRubric (input) {
    if (!Array.isArray(input)) return null
    const items = []
    for (const raw of input.slice(0, 12)) {
      if (!raw || typeof raw !== 'object') continue
      const point = String(raw.point ?? raw.name ?? raw.label ?? '').trim().slice(0, 80)
      const points = Number(raw.points ?? raw.score ?? raw.full ?? raw.value)
      if (point === '' || !Number.isFinite(points) || points <= 0 || points > 100) continue
      const detail = String(raw.detail ?? raw.note ?? raw.description ?? '').trim().slice(0, 200)
      items.push({
        point,
        points: Math.round(points * 2) / 2,
        ...(detail !== '' ? { detail } : {}),
      })
    }
    return items.length > 0 ? items : null
  }

  export function rubricTotal (rubric) {
    const items = Array.isArray(rubric) ? rubric : []
    return Number(items.reduce((sum, item) => sum + Number(item && item.points || 0), 0).toFixed(1))
  }

  /** 评分 rubric 的一句话展示：内容 10 分（切题）；结构 8 分… */
  export function rubricText (rubric) {
    const items = Array.isArray(rubric) ? rubric : []
    return items
      .map(item => item.point + ' ' + item.points + ' 分' + (item.detail ? '（' + item.detail + '）' : ''))
      .join('；')
  }

  // ── P2-2 数学独立校验：本地表达式求值（不联网、不调模型） ────────────────
  // 支持 + - * / ^、括号、隐式乘（2x / 2(x+1)）、常数 pi/e、函数 sqrt/abs/ln/log/exp/sin/cos/tan。
  // 只用于「抽样复核」：答案与推导等式在若干点上数值一致，不等于符号证明。
  const MATH_CONSTANTS = { pi: Math.PI, e: Math.E }
  const MATH_FUNCTIONS = {
    sqrt: Math.sqrt,
    abs: Math.abs,
    ln: Math.log,
    log: Math.log,
    log10: Math.log10,
    exp: Math.exp,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
  }

  function mathNormalizeExpression (text) {
    return String(text || '')
      .replace(/[−–—]/g, '-')
      .replace(/[×·]/g, '*')
      .replace(/÷/g, '/')
      .replace(/π/g, 'pi')
      .replace(/√\s*\(/g, 'sqrt(')
      .replace(/²/g, '^2').replace(/³/g, '^3')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function evaluateMathExpression (input, vars = {}) {
    const source = mathNormalizeExpression(input)
    if (source === '') throw new Error('空表达式')
    let pos = 0
    const skip = () => { while (pos < source.length && /\s/.test(source[pos])) pos += 1 }
    const peek = () => source[pos] || ''
    const fail = (message) => { throw new Error(message + '（位置 ' + pos + '）') }

    function parseNumber () {
      skip()
      const match = /^(\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(pos))
      if (!match) return null
      pos += match[0].length
      return Number(match[0])
    }

    function parseIdentifier () {
      skip()
      const match = /^[A-Za-z_][A-Za-z_0-9]*/.exec(source.slice(pos))
      if (!match) return null
      pos += match[0].length
      return match[0]
    }

    function parsePrimary () {
      skip()
      const ch = peek()
      if (ch === '(') {
        pos += 1
        const value = parseExpr()
        skip()
        if (peek() !== ')') fail('缺少右括号')
        pos += 1
        return value
      }
      const number = parseNumber()
      if (number !== null) return number
      const name = parseIdentifier()
      if (name === null) fail('无法识别的字符「' + ch + '」')
      skip()
      if (MATH_FUNCTIONS[name] && peek() === '(') {
        pos += 1
        const args = []
        skip()
        if (peek() !== ')') {
          while (true) {
            args.push(parseExpr())
            skip()
            if (peek() === ',') { pos += 1; continue }
            if (peek() === ')') break
            fail('函数参数格式错误')
          }
        }
        skip()
        if (peek() !== ')') fail('函数缺少右括号')
        pos += 1
        return MATH_FUNCTIONS[name](...args)
      }
      if (Object.prototype.hasOwnProperty.call(MATH_CONSTANTS, name)) return MATH_CONSTANTS[name]
      if (Object.prototype.hasOwnProperty.call(vars, name) && Number.isFinite(Number(vars[name]))) return Number(vars[name])
      fail('未知变量或函数「' + name + '」')
    }

    function parseUnary () {
      skip()
      if (peek() === '-') { pos += 1; const value = parseUnary(); return value === null ? null : -value }
      if (peek() === '+') { pos += 1; return parseUnary() }
      return parsePower()
    }

    function parsePower () {
      const base = parsePrimary()
      skip()
      if (peek() === '^') {
        pos += 1
        const exponent = parseUnary()
        if (base === null || exponent === null) return null
        return Math.pow(base, exponent)
      }
      return base
    }

    function parseTerm () {
      let value = parseUnary()
      while (true) {
        skip()
        const ch = peek()
        if (ch === '*') { pos += 1; value *= parseUnary(); continue }
        if (ch === '/') { pos += 1; value /= parseUnary(); continue }
        // 隐式乘：2x、2(x+1)、x pi
        if (ch !== '' && (ch === '(' || /[A-Za-z0-9.]/.test(ch))) {
          value *= parseUnary()
          continue
        }
        break
      }
      return value
    }

    function parseExpr () {
      let value = parseTerm()
      while (true) {
        skip()
        const ch = peek()
        if (ch === '+') { pos += 1; value += parseTerm(); continue }
        if (ch === '-') { pos += 1; value -= parseTerm(); continue }
        break
      }
      return value
    }

    const result = parseExpr()
    skip()
    if (pos < source.length) fail('多余的内容「' + source.slice(pos, pos + 12) + '」')
    return result
  }

  export function parseMathNumber (text) {
    const raw = String(text || '').trim().replace(/\s+/g, '')
    if (raw === '') return null
    if (!/^[-+*/^().0-9eEpi]+$/.test(raw) && !/^sqrt\(|ln\(|log\(/.test(raw)) return null
    try {
      const value = evaluateMathExpression(raw, {})
      return Number.isFinite(value) ? value : null
    } catch {
      return null
    }
  }

  export function sameMathValue (left, right) {
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false
    return Math.abs(left - right) <= 1e-6 * Math.max(1, Math.abs(left), Math.abs(right))
  }

  /**
   * P2-2：数学题的独立校验元数据。
   * { answerExpr, variable?, domain?{min,max,exclude?}, samples?[{x|参数:数值, expected, note?}], steps?[string] }
   * samples 可带参数（如 a:2），支持参数化题在多点复核。
   */
  function shapeMathCheck (input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null
    const answerExpr = String(input.answerExpr ?? input.expression ?? input.answer ?? '').trim().slice(0, 300)
    if (answerExpr === '') return null
    const variable = (input.variable === undefined || input.variable === null || String(input.variable).trim() === '')
      ? 'x'
      : String(input.variable).trim().slice(0, 12)
    const shaped = { answerExpr, variable, samples: [], steps: [] }
    const domain = input.domain && typeof input.domain === 'object' && !Array.isArray(input.domain) ? input.domain : null
    if (domain) {
      const clean = {}
      for (const key of ['min', 'max']) {
        if (Number.isFinite(Number(domain[key]))) clean[key] = Number(domain[key])
      }
      if (Array.isArray(domain.exclude)) {
        const exclude = domain.exclude.map(Number).filter(Number.isFinite).slice(0, 10)
        if (exclude.length > 0) clean.exclude = exclude
      }
      if (Object.keys(clean).length > 0) shaped.domain = clean
    }
    if (Array.isArray(input.samples)) {
      for (const raw of input.samples.slice(0, 20)) {
        if (!raw || typeof raw !== 'object') continue
        const expected = Number(raw.expected)
        if (!Number.isFinite(expected)) continue
        const sample = { expected }
        for (const [key, value] of Object.entries(raw)) {
          if (key === 'expected' || key === 'note') continue
          const number = Number(value)
          if (Number.isFinite(number)) sample[key] = number
        }
        shaped.samples.push(sample)
      }
    }
    if (Array.isArray(input.steps)) {
      shaped.steps = input.steps
        .map(step => String(step || '').trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 12)
    }
    return shaped
  }

  function mathSampleText (sample, variable) {
    const parts = []
    for (const [key, value] of Object.entries(sample)) {
      if (key === 'expected' || key === 'note') continue
      parts.push(key + '=' + value)
    }
    if (parts.length === 0) parts.push(variable + '=∅')
    return parts.join('，')
  }

  /**
   * 独立校验：抽样点代入 answerExpr 对比 expected；推导步骤里可数值复核的等式在抽样点验证；
   * 定义域端点/开闭与未定义点（除零、负数开方、非正对数）给出问题或提示。
   */
  function evaluateMathCheck (row) {
    const math = row && row.math && typeof row.math === 'object' ? row.math : null
    const issues = []
    const warnings = []
    if (!math) {
      return {
        checked: true,
        ok: true,
        issues,
        warnings: [qualityIssue('math-check-missing', '缺少独立校验：answerExpr + 抽样点（可附推导步骤），数学计算题无法复核')],
        samples: 0,
        passed: 0,
        checkedSteps: 0,
        uncheckableSteps: 0,
      }
    }
    const variable = math.variable || 'x'
    const domain = math.domain && typeof math.domain === 'object' ? math.domain : null
    const expr = String(math.answerExpr || '')
    if (/sqrt|ln|log|\btan\b|\/\s*[A-Za-z(]/.test(expr) && !domain) {
      warnings.push(qualityIssue('math-domain-unstated', '表达式含开方/对数/除法，建议声明定义域（domain.min/max/exclude）'))
    }
    if (!Array.isArray(math.steps) || math.steps.length === 0) {
      warnings.push(qualityIssue('math-steps-missing', '缺少推导步骤，过程无法复核'))
    }
    const samples = Array.isArray(math.samples) ? math.samples : []
    if (samples.length === 0) {
      warnings.push(qualityIssue('math-samples-missing', '没有抽样点，答案无法独立复核'))
    }
    let passed = 0
    for (let index = 0; index < samples.length; index += 1) {
      const sample = samples[index]
      const x = Number(sample[variable])
      if (domain && Number.isFinite(x)) {
        if (Number.isFinite(domain.min) && x < domain.min) {
          issues.push(qualityIssue('math-sample-out-of-domain', '第 ' + (index + 1) + ' 个抽样点 ' + mathSampleText(sample, variable) + ' 在定义域下界之外'))
        }
        if (Number.isFinite(domain.max) && x > domain.max) {
          issues.push(qualityIssue('math-sample-out-of-domain', '第 ' + (index + 1) + ' 个抽样点 ' + mathSampleText(sample, variable) + ' 在定义域上界之外'))
        }
        if (Array.isArray(domain.exclude) && domain.exclude.map(Number).includes(x)) {
          issues.push(qualityIssue('math-sample-excluded', '第 ' + (index + 1) + ' 个抽样点 ' + mathSampleText(sample, variable) + ' 是定义域排除点'))
        }
      }
      const vars = {}
      for (const [key, value] of Object.entries(sample)) {
        if (key !== 'expected' && key !== 'note') vars[key] = Number(value)
      }
      let value
      try {
        value = evaluateMathExpression(expr, vars)
      } catch (error) {
        issues.push(qualityIssue('math-expression-error', 'answerExpr 无法解析：' + String(error && error.message || error).slice(0, 60)))
        value = null
      }
      if (value === null || !Number.isFinite(value)) {
        issues.push(qualityIssue('math-undefined', '第 ' + (index + 1) + ' 个抽样点 ' + mathSampleText(sample, variable) + ' 处表达式无定义或不能计算'))
        continue
      }
      if (sameMathValue(value, Number(sample.expected))) passed += 1
      else issues.push(qualityIssue('math-sample-mismatch', '第 ' + (index + 1) + ' 个抽样点 ' + mathSampleText(sample, variable) + '：预期 ' + sample.expected + '，实算 ' + Number(value.toFixed(6))))
    }
    // 推导步骤：只复核「左边 = 右边」且两边都能数值求值的等式
    let checkedSteps = 0
    let uncheckableSteps = 0
    for (let index = 0; index < (math.steps || []).length; index += 1) {
      const step = String(math.steps[index])
      const parts = step.split('=')
      if (parts.length !== 2) { uncheckableSteps += 1; continue }
      const contexts = samples.length > 0 ? samples : [{ [variable]: 1, expected: 0 }]
      let comparable = 0
      let mismatch = false
      for (const sample of contexts) {
        const vars = {}
        for (const [key, value] of Object.entries(sample)) {
          if (key !== 'expected' && key !== 'note') vars[key] = Number(value)
        }
        let left
        let right
        try {
          left = evaluateMathExpression(parts[0], vars)
          right = evaluateMathExpression(parts[1], vars)
        } catch {
          left = null
          right = null
        }
        if (left === null || right === null || !Number.isFinite(left) || !Number.isFinite(right)) continue
        comparable += 1
        if (!sameMathValue(left, right)) mismatch = true
      }
      if (comparable === 0) { uncheckableSteps += 1; continue }
      checkedSteps += 1
      if (mismatch) issues.push(qualityIssue('math-step-mismatch', '第 ' + (index + 1) + ' 步等式在抽样点不成立：' + step.slice(0, 50)))
    }
    if ((math.steps || []).length > 0 && checkedSteps === 0) {
      warnings.push(qualityIssue('math-steps-uncheckable', '推导步骤无法数值复核（含文字/极限/积分式），需人工核对'))
    }
    // 边界：声明了定义域端点就要求在端点附近有抽样
    if (domain && samples.length > 0 && (Number.isFinite(domain.min) || Number.isFinite(domain.max))) {
      const xs = samples.map(sample => Number(sample[variable])).filter(Number.isFinite)
      const edges = []
      if (Number.isFinite(domain.min)) edges.push(domain.min)
      if (Number.isFinite(domain.max)) edges.push(domain.max)
      const uncovered = edges.filter(edge => !xs.some(x => Math.abs(x - edge) <= Math.max(1e-9, Math.abs(edge) * 0.05)))
      if (uncovered.length > 0) warnings.push(qualityIssue('math-boundary-unsampled', '定义域端点附近没有抽样点（' + uncovered.join('、') + '），开闭/边界行为未复核'))
    }
    // 答案与 answerExpr 的数值一致性（答案能解析成数、表达式为常数时）
    const answerNumber = parseMathNumber(row && row.answer)
    if (answerNumber !== null) {
      try {
        const value = evaluateMathExpression(expr, {})
        if (Number.isFinite(value) && !sameMathValue(value, answerNumber)) {
          issues.push(qualityIssue('math-answer-mismatch', '答案数值 ' + answerNumber + ' 与 answerExpr 计算值 ' + Number(value.toFixed(6)) + ' 不一致'))
        }
      } catch {
        // answerExpr 含变量时不比对固定答案
      }
    }
    return {
      checked: true,
      ok: issues.length === 0,
      issues,
      warnings,
      samples: samples.length,
      passed,
      checkedSteps,
      uncheckableSteps,
    }
  }

  function isMathSubject (subject) {
    const key = String(subject || '').trim().toLowerCase()
    return key === 'math' || key === '数学' || key === '高等数学' || key.indexOf('math') === 0
  }

  // ── P2-3 计算机版本敏感知识 ──────────────────────────────────────────────
  // 题目可绑定：适用产品/版本 + 知识点依据（教材章节/官方文档/标准号）+ 依据日期。
  // 题干明确写到具体版本/标准却没绑定 → 阻断；只提到平台/协议 → 提示补齐；依据过旧 → 提示。
  const TECH_GENERIC_PATTERN = /(Windows|Office|WPS|HTTP\/?[0-9.]*|TCP\/IP|IPv[46]|Unicode|UTF-?8|GB2312|ARMv\d|x86(-64)?|RISC-?V|DDR\d|USB ?\d(?:\.\d)?|UEFI|GPT|MBR|FAT32|NTFS|ext4|PCIe|SATA|NVMe|Wi-?Fi ?\d|Bluetooth ?\d|IEEE ?802\.\d+|SQL|MySQL|Oracle|Java ?\d+|Python ?\d+)/i
  const TECH_SPECIFIC_PATTERN = /(Windows (?:7|8|10|11)|Office ?(?:20\d{2}|365)|Excel ?20\d{2}|Word ?20\d{2}|WPS ?20\d{2}|HTTP\/[12](?:\.\d)?|IPv[46]|UTF-?8|GB2312|ARMv\d|x86-64|USB ?[234](?:\.\d)?|Wi-?Fi ?[456]|Bluetooth ?\d(?:\.\d)?|FAT32|NTFS|ext4|UEFI|GPT|MBR)/i

  function isComputerSubject (subject) {
    const key = String(subject || '').trim().toLowerCase()
    return key === 'cs' || key === '计算机' || key === '计算机基础' || key.indexOf('computer') === 0
  }

  function shapeTech (input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null
    const text = value => (value === undefined || value === null ? '' : String(value).trim())
    const product = text(input.product ?? input.software ?? input.name).slice(0, 80)
    const version = text(input.version ?? input.edition).slice(0, 40)
    const basis = text(input.basis ?? input.reference ?? input.source).slice(0, 240)
    const rawDate = text(input.asOf ?? input.date)
    const asOf = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !Number.isNaN(Date.parse(rawDate)) ? rawDate : ''
    if (product === '' && version === '' && basis === '' && asOf === '') return null
    return {
      ...(product !== '' ? { product } : {}),
      ...(version !== '' ? { version } : {}),
      ...(basis !== '' ? { basis } : {}),
      ...(asOf !== '' ? { asOf } : {}),
    }
  }

  export function techText (tech) {
    if (!tech) return ''
    const head = [tech.product, tech.version].filter(Boolean).join(' ')
    const parts = []
    if (head !== '') parts.push('适用 ' + head)
    if (tech.basis) parts.push('依据 ' + tech.basis)
    if (tech.asOf) parts.push('截至 ' + tech.asOf)
    return parts.join(' · ')
  }

  function techBinding (row) {
    const title = [row && row.stem, row && row.analysis].filter(Boolean).join(' ')
    const specific = TECH_SPECIFIC_PATTERN.test(title)
    const generic = TECH_GENERIC_PATTERN.test(title)
    const tech = row && row.tech && typeof row.tech === 'object' ? row.tech : null
    const issues = []
    const warnings = []
    if (!tech) {
      if (specific) {
        issues.push(qualityIssue('tech-version-unbound', '题干提到具体版本/标准，必须用 tech 绑定适用版本与知识点依据（basis）'))
      } else if (generic) {
        warnings.push(qualityIssue('tech-binding-missing', '涉及平台/协议/标准，建议绑定适用版本与知识点依据（tech）'))
      }
      return { checked: generic || specific, ok: issues.length === 0, issues, warnings, tech: null }
    }
    if (!tech.basis) warnings.push(qualityIssue('tech-basis-missing', '缺少知识点依据（教材章节/官方文档/标准号）'))
    if (!tech.version) warnings.push(qualityIssue('tech-version-missing', '缺少适用版本/标准号'))
    if (!tech.product) warnings.push(qualityIssue('tech-product-missing', '缺少适用产品/系统名'))
    if (tech.asOf) {
      const stamp = Date.parse(tech.asOf)
      if (Number.isFinite(stamp) && Date.now() - stamp > 1000 * 60 * 60 * 24 * 730) {
        warnings.push(qualityIssue('tech-stale', '知识点依据日期已超过 2 年（' + tech.asOf + '），请核对是否仍适用'))
      }
    }
    return { checked: true, ok: issues.length === 0, issues, warnings, tech }
  }

  // ── P2-4 C 语言代码题：编译环境 + 测试用例 + 静态风险扫描 ────────────────
  // 只做静态文本检查，绝不编译/执行题目里的代码（不执行不可信代码）。
  const CODE_QUALITY_KINDS = ['read', 'program', 'complete', 'fix']
  const C_CODE_HINT = /(#include|printf\s*\(|scanf\s*\(|for\s*\(|while\s*\(|int\s+main|gets\s*\(|strcpy\s*\()/

  function isCSubject (subject) {
    const key = String(subject || '').trim().toLowerCase()
    return key === 'c' || key === 'c语言' || key === 'c语言程序' || key === 'clanguage'
  }

  function shapeCodeEnv (input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null
    const text = value => (value === undefined || value === null ? '' : String(value).trim())
    const shaped = {
      standard: text(input.standard ?? input.cStandard).slice(0, 20),
      compiler: text(input.compiler).slice(0, 80),
      platform: text(input.platform ?? input.environment).slice(0, 80),
      notes: text(input.notes).slice(0, 200),
      inputs: [],
    }
    const cases = input.inputs ?? input.testcases ?? input.cases
    if (Array.isArray(cases)) {
      for (const raw of cases.slice(0, 10)) {
        if (!raw || typeof raw !== 'object') continue
        const expected = text(raw.expected ?? raw.output ?? raw.stdout).slice(0, 200)
        if (expected === '') continue
        shaped.inputs.push({
          ...(text(raw.stdin ?? raw.input) !== '' ? { stdin: text(raw.stdin ?? raw.input).slice(0, 200) } : {}),
          expected,
          ...(text(raw.note) !== '' ? { note: text(raw.note).slice(0, 120) } : {}),
        })
      }
    }
    const empty = shaped.standard === '' && shaped.compiler === '' && shaped.platform === '' && shaped.notes === '' && shaped.inputs.length === 0
    return empty ? null : shaped
  }

  export function codeEnvText (code) {
    if (!code) return ''
    const parts = []
    if (code.standard) parts.push('标准 ' + code.standard)
    if (code.compiler) parts.push(code.compiler)
    if (code.platform) parts.push(code.platform)
    return parts.join(' · ')
  }

  function scanCodeRisks (text) {
    const issues = []
    const warnings = []
    if (/(^|[^\w])gets\s*\(/.test(text)) issues.push(qualityIssue('code-unsafe-gets', '使用了 gets()（C11 起已移除，缓冲区溢出风险）'))
    if (/(^|[^\w])fflush\s*\(\s*stdin\s*\)/.test(text)) issues.push(qualityIssue('code-undefined-behavior', 'fflush(stdin) 行为未定义（非标准扩展）'))
    if (/(^|[^\w])([A-Za-z_]\w*)\s*=\s*\2\s*\+\+\s*;/.test(text)) issues.push(qualityIssue('code-undefined-behavior', '同一变量既赋值又自增（如 i=i++），求值顺序未定义'))
    if (/(\/\s*0(?![.\d])|%\s*0(?![.\d]))/.test(text)) issues.push(qualityIssue('code-division-by-zero', '出现除数为 0 的常量表达式'))
    if (/\bstrcpy\s*\(|\bstrcat\s*\(|\bsprintf\s*\(/.test(text)) warnings.push(qualityIssue('code-unsafe-library', '使用了 strcpy/strcat/sprintf 等不检查边界的函数，需说明缓冲区大小'))
    if (/scanf\s*\(\s*"%s"/.test(text)) warnings.push(qualityIssue('code-unsafe-scanf', 'scanf("%s") 未限宽，存在溢出风险'))
    if (/\bvoid\s+main\s*\(/.test(text)) warnings.push(qualityIssue('code-nonstandard-main', 'void main 非标准写法，建议 int main(void)'))
    return { issues, warnings }
  }

  function codeBinding (row) {
    const kind = String((row && row.kind) || '')
    const stem = String((row && row.stem) || '')
    const hasCode = CODE_QUALITY_KINDS.includes(kind) || C_CODE_HINT.test(stem)
    const code = row && row.code && typeof row.code === 'object' ? row.code : null
    if (!hasCode && !code) return { checked: false, ok: true, issues: [], warnings: [], code: null }
    const issues = []
    const warnings = []
    if (!code) {
      warnings.push(qualityIssue('code-env-missing', '代码题缺少编译环境与测试用例（standard/compiler/platform/inputs），输出假设无法复核'))
      return { checked: true, ok: true, issues, warnings, code: null }
    }
    if (!code.standard) warnings.push(qualityIssue('code-standard-missing', '缺少 C 标准（如 C89/C99/C11）'))
    if (!code.compiler) warnings.push(qualityIssue('code-compiler-missing', '缺少编译器/版本（如 GCC 13.2、MSVC 19.40）'))
    if (!code.platform) warnings.push(qualityIssue('code-platform-missing', '缺少运行平台（如 Linux x86-64、Windows 10 x64）'))
    if (!Array.isArray(code.inputs) || code.inputs.length === 0) warnings.push(qualityIssue('code-testcases-missing', '缺少测试用例（输入 → 期望输出）'))
    const scanned = scanCodeRisks([row.stem, row.answer, row.analysis].filter(Boolean).join('\n'))
    issues.push(...scanned.issues)
    warnings.push(...scanned.warnings)
    return { checked: true, ok: issues.length === 0, issues, warnings, code }
  }

  export function normalizeWhitespace (text) {
    return String(text || '').replace(/\s+/g, ' ').trim()
  }

  export function questionShape (item) {
    const stem = String(item && item.stem || '').trim()
    if (stem === '') return null
    const sourceNote = item && item.source && item.source.note ? item.source.note : ''
    const sourceType = SOURCE_TYPES.includes(item.sourceType) ? item.sourceType : inferSourceType(sourceNote)
    const rubric = shapeRubric(item && item.rubric)
    const math = shapeMathCheck(item && item.math)
    const tech = shapeTech(item && item.tech)
    const code = shapeCodeEnv(item && item.code)
    return {
      stem,
      subject: String(item.subject || ''),
      point: String(item.point || ''),
      options: Array.isArray(item.options) ? item.options.map(String) : [],
      answer: String(item.answer || ''),
      analysis: String(item.analysis || ''),
      passage: String(item.passage || '').trim().slice(0, 4000),
      passageId: String(item.passageId || '').trim().slice(0, 64),
      evidence: shapeEvidence(item.evidence),
      kind: String(item.kind || 'other'),
      difficulty: Number.isFinite(Number(item.difficulty)) ? Math.max(1, Math.min(5, Number(item.difficulty))) : 3,
      sourceType,
      sourceMeta: shapeSourceMeta(item.sourceMeta),
      sourceVerify: shapeSourceVerify(item.sourceVerify),
      audit: shapeAudit(item.audit),
      points: Number.isFinite(Number(item.points)) ? Number(item.points) : null,
      ...(Number.isFinite(Number(item.blank)) && Number(item.blank) >= 1 ? { blank: Math.floor(Number(item.blank)) } : {}),
      ...(rubric ? { rubric } : {}),
      ...(math ? { math } : {}),
      ...(tech ? { tech } : {}),
      ...(code ? { code } : {}),
    }
  }

  // ── P2-1a 英语题型质量闸门 ───────────────────────────────────────────────
  // 阅读：文章存在、证据段落真实存在且引用句就在第 N 段、答案/解析齐全；
  // 完形：文章空位完整（{{1}}…{{n}}）、每空一条题、答案唯一、解析齐全。
  // 不通过 → questionLifecycle 拒绝进入 eligible，reviewQuestion 拒绝标「已审核」。
  const ENGLISH_GATED_KINDS = ['reading', 'cloze']
  // P2-1b：主观题 rubric 检查（提示级，不阻断 eligible；但缺 rubric 会明显标出）
  const RUBRIC_KINDS = ['writing', 'translation']
  // P2-2：数学计算/证明/填空要做独立数值校验（有 math 元数据的题也校验）
  const MATH_QUALITY_KINDS = ['calc', 'proof', 'fill']
  const ENGLISH_SUBJECT_KEYS = ['英语', '阅读', '写作', '翻译', '听力', 'reading', 'writing', 'translation', 'listening']
  const QUALITY_KIND_LABEL = { reading: '阅读', cloze: '完形', writing: '写作', translation: '翻译' }

  function isEnglishSubject (subject) {
    const key = String(subject || '').trim().toLowerCase()
    if (key === '') return false
    if (key === 'english' || key.indexOf('english') === 0) return true
    return ENGLISH_SUBJECT_KEYS.includes(key)
  }

  function qualityIssue (code, message) {
    return { code, message }
  }

  /** 文章按空行切段（优先用入库时的 paragraphMap，缺省时按正文重建）。 */
  function passageParagraphs (passage) {
    if (!passage) return []
    if (Array.isArray(passage.paragraphMap) && passage.paragraphMap.length > 0) {
      return passage.paragraphMap.map((para, index) => ({
        index: Number(para && para.index) || index + 1,
        text: String((para && para.text) || ''),
      }))
    }
    return String(passage.text || '').split(/\n{2,}/).map(part => part.trim()).filter(Boolean)
      .map((text, index) => ({ index: index + 1, text }))
  }

  /** 完形空位标记：文章正文用 {{1}} {{2}} … 标出空位，返回升序空号。 */
  function clozeBlankNumbers (passage) {
    const text = String((passage && passage.text) || '')
    const numbers = []
    const pattern = /\{\{\s*(\d{1,3})\s*\}\}/g
    let match
    while ((match = pattern.exec(text)) !== null) {
      const number = Number(match[1])
      if (number >= 1 && !numbers.includes(number)) numbers.push(number)
    }
    return numbers.sort((left, right) => left - right)
  }

  function optionQualityIssues (row, prefix) {
    const issues = []
    const options = Array.isArray(row && row.options)
      ? row.options.map(item => normalizeWhitespace(item)).filter(Boolean)
      : []
    if (options.length === 0) return issues
    if (new Set(options).size !== options.length) {
      issues.push(qualityIssue(prefix + '-options-duplicate', '选项有重复'))
    }
    const answer = normalizeWhitespace(row && row.answer)
    if (answer !== '') {
      const hits = options.filter(option => option === answer).length
      if (hits !== 1) {
        issues.push(qualityIssue(prefix + '-answer-not-unique', '答案必须与且仅与一个选项一致（当前匹配 ' + hits + ' 个）'))
      }
    }
    return issues
  }

  function readingQualityIssues (row, passage) {
    const issues = []
    if (!row.passageId) {
      issues.push(qualityIssue('reading-no-passage', '阅读题必须用 passageId 关联文章'))
    } else if (!passage) {
      issues.push(qualityIssue('reading-unknown-passage', '关联文章不存在：' + row.passageId))
    }
    if (passage) {
      const words = Number(passage.wordCount) || normalizeWhitespace(passage.text).split(/\s+/).filter(Boolean).length
      if (words < 20) issues.push(qualityIssue('reading-context-short', '文章只有 ' + words + ' 词，上下文可能不完整'))
    }
    const evidence = row.evidence && typeof row.evidence === 'object' ? row.evidence : null
    if (!evidence || normalizeWhitespace(evidence.quote) === '') {
      issues.push(qualityIssue('reading-evidence-missing', '缺少答案证据（段落号 + 原文引用）'))
    } else if (passage) {
      const paragraphs = passageParagraphs(passage)
      const number = Number(evidence.paragraph) || 1
      const paragraph = paragraphs.find(item => item.index === number)
      if (!paragraph) {
        issues.push(qualityIssue('reading-evidence-paragraph-missing', '证据段落第 ' + number + ' 段不存在（文章共 ' + paragraphs.length + ' 段）'))
      } else if (normalizeWhitespace(paragraph.text).indexOf(normalizeWhitespace(evidence.quote)) < 0) {
        issues.push(qualityIssue('reading-evidence-quote-mismatch', '引用句不在第 ' + number + ' 段：' + String(evidence.quote).slice(0, 30)))
      }
    }
    if (normalizeWhitespace(row.answer) === '') issues.push(qualityIssue('reading-answer-missing', '缺少答案'))
    if (normalizeWhitespace(row.analysis) === '') issues.push(qualityIssue('reading-analysis-missing', '缺少解析'))
    issues.push(...optionQualityIssues(row, 'reading'))
    return issues
  }

  function clozeQualityIssues (row, passage, rows) {
    const issues = []
    if (!row.passageId) {
      issues.push(qualityIssue('cloze-no-passage', '完形题必须用 passageId 关联文章'))
    } else if (!passage) {
      issues.push(qualityIssue('cloze-unknown-passage', '关联文章不存在：' + row.passageId))
    }
    const blanks = passage ? clozeBlankNumbers(passage) : []
    if (passage && blanks.length < 2) {
      issues.push(qualityIssue('cloze-context-incomplete', '完形文章至少需要 2 个空位（{{1}}…{{n}}），当前 ' + blanks.length + ' 个'))
    }
    const number = Number(row.blank)
    const validNumber = Number.isInteger(number) && number >= 1
    if (!validNumber) {
      issues.push(qualityIssue('cloze-blank-missing', '完形题必须给 blank 空位序号（从 1 开始）'))
    } else if (blanks.length > 0 && !blanks.includes(number)) {
      issues.push(qualityIssue('cloze-blank-unknown', '文章里没有第 ' + number + ' 空（空位：' + blanks.join('/') + '）'))
    }
    const answer = normalizeWhitespace(row.answer)
    if (answer === '') issues.push(qualityIssue('cloze-answer-missing', '第 ' + (validNumber ? number : '?') + ' 空缺少答案'))
    if (normalizeWhitespace(row.analysis) === '') issues.push(qualityIssue('cloze-analysis-missing', '第 ' + (validNumber ? number : '?') + ' 空缺少解析'))
    issues.push(...optionQualityIssues(row, 'cloze'))
    const hasOptions = Array.isArray(row.options) && row.options.length > 0
    if (!hasOptions && answer !== '' && !/^[A-Za-z][A-Za-z'’\-]*(?: [A-Za-z][A-Za-z'’\-]*){0,2}$/.test(answer)) {
      issues.push(qualityIssue('cloze-answer-not-unique', '填空答案需是单一词/短语（不能给多个备选）：' + answer.slice(0, 24)))
    }
    if (row.passageId && validNumber) {
      const siblings = (rows || []).filter(item => item && item.kind === 'cloze' && item.passageId === row.passageId)
      const sameBlank = siblings.filter(item => item.id !== row.id && Number(item.blank) === number)
      if (sameBlank.length > 0) {
        issues.push(qualityIssue('cloze-blank-duplicate', '第 ' + number + ' 空被重复登记（另有 ' + sameBlank.length + ' 题）'))
      }
      if (blanks.length > 0) {
        const present = new Set(siblings.map(item => Number(item.blank)).filter(value => Number.isInteger(value) && value >= 1))
        const missing = blanks.filter(value => !present.has(value))
        if (missing.length > 0) {
          issues.push(qualityIssue('cloze-incomplete', '完形缺空：第 ' + missing.join('、') + ' 空还没有题'))
        }
      }
    }
    return issues
  }

  /** 单题质量校验；非英语阅读/完形返回 checked=false（不拦截）。 */
  /** 写作/翻译 rubric 提示：缺 rubric、分值与题目 points 不一致、评分点太少。 */
  function rubricWarnings (row) {
    const warnings = []
    const rubric = Array.isArray(row && row.rubric) ? row.rubric : []
    if (rubric.length === 0) {
      warnings.push(qualityIssue('rubric-missing', '缺少评分 rubric（评分点 + 分值），批改时无法按点给分'))
      return warnings
    }
    const total = rubricTotal(rubric)
    const points = Number(row.points)
    if (Number.isFinite(points) && points > 0 && Math.abs(total - points) > 0.01) {
      warnings.push(qualityIssue('rubric-points-mismatch', 'rubric 合计 ' + total + ' 分与题目分值 ' + points + ' 分不一致'))
    }
    if (rubric.length < 2) {
      warnings.push(qualityIssue('rubric-too-few', '评分 rubric 只有 1 个评分点，建议至少 2 个'))
    }
    return warnings
  }

  export function evaluateQuestionQuality (row, env = {}) {
    const kind = String((row && row.kind) || '')
    const passText = (issues, warnings) => {
      if (issues.length > 0) return '待修 ' + issues.length + ' 项'
      if (warnings.length > 0) return '通过 · 待补 ' + warnings.length + ' 项'
      return '通过'
    }
    if (isEnglishSubject(row && row.subject)) {
      if (RUBRIC_KINDS.includes(kind)) {
        const warnings = rubricWarnings(row)
        return {
          checked: true,
          ok: true,
          kind,
          label: QUALITY_KIND_LABEL[kind] || kind,
          issues: [],
          warnings,
          text: passText([], warnings),
        }
      }
      if (!ENGLISH_GATED_KINDS.includes(kind)) {
        return { checked: false, ok: true, kind, label: '不适用', issues: [], warnings: [], text: '不适用' }
      }
      const passage = row.passageId && env.passageMap ? env.passageMap.get(row.passageId) : null
      const issues = kind === 'reading'
        ? readingQualityIssues(row, passage)
        : clozeQualityIssues(row, passage, env.rows || [])
      return {
        checked: true,
        ok: issues.length === 0,
        kind,
        label: QUALITY_KIND_LABEL[kind] || kind,
        issues,
        warnings: [],
        text: passText(issues, []),
      }
    }
    // P2-2：数学计算/证明/填空，或显式带独立校验元数据的题
    if (isMathSubject(row && row.subject) && (MATH_QUALITY_KINDS.includes(kind) || (row && row.math))) {
      const report = evaluateMathCheck(row)
      return {
        checked: true,
        ok: report.ok,
        kind,
        label: '数学',
        issues: report.issues,
        warnings: report.warnings,
        text: passText(report.issues, report.warnings),
        math: {
          samples: report.samples,
          passed: report.passed,
          checkedSteps: report.checkedSteps,
          uncheckableSteps: report.uncheckableSteps,
        },
      }
    }
    // P2-3：计算机题的平台/协议/标准版本绑定与知识点依据
    if (isComputerSubject(row && row.subject)) {
      const report = techBinding(row)
      if (report.checked) {
        return {
          checked: true,
          ok: report.ok,
          kind,
          label: '计算机',
          issues: report.issues,
          warnings: report.warnings,
          text: passText(report.issues, report.warnings),
          tech: report.tech,
        }
      }
    }
    // P2-4：C 语言代码题编译环境 + 测试用例 + 静态风险
    if (isCSubject(row && row.subject)) {
      const report = codeBinding(row)
      if (report.checked) {
        return {
          checked: true,
          ok: report.ok,
          kind,
          label: 'C语言',
          issues: report.issues,
          warnings: report.warnings,
          text: passText(report.issues, report.warnings),
          code: report.code,
        }
      }
    }
    return { checked: false, ok: true, kind, label: '不适用', issues: [], warnings: [], text: '不适用' }
  }

  export function buildQualityMap (rows, passages) {
    const passageMap = new Map((passages || []).filter(item => item && item.id).map(item => [item.id, item]))
    const map = new Map()
    for (const row of rows || []) {
      if (!row || !row.id) continue
      map.set(row.id, evaluateQuestionQuality(row, { passageMap, rows }))
    }
    return map
  }

  export function summarizeQuality (map) {
    const summary = { checked: 0, ok: 0, issues: 0, warnings: 0 }
    for (const quality of map.values()) {
      if (!quality || quality.checked !== true) continue
      summary.checked += 1
      if (quality.ok) summary.ok += 1
      else summary.issues += 1
      if (Array.isArray(quality.warnings) && quality.warnings.length > 0) summary.warnings += 1
    }
    return summary
  }
