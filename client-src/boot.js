/**
 * dsh-study — client half（页面半）。SOURCE TEMPLATE。
 *
 * 源文件：client-src/boot.js + client-src/parts/*.js；运行 npm run build:client 生成 client.js。
 * 原因：DSH 浏览器的 ModuleLoader 不支持相对路径 require，客户端插件只能提供一个 client.js，
 * 因此 parts 是共享 factory 作用域的普通函数/常量片段，按 PART 标记注入（标记名与 client-src/parts 文件名一致）。
 * 修改页面请改 client-src（不要直接改 client.js）；node scripts/check-client-build.mjs 校验是否最新。
 */
/**
 * dsh-study — client half（页面半）。
 *
 * 只做展示与录入：读 /dsh-study/api/*，不调模型。
 * 插槽：main（整页）+ sidebar.panellist（左栏入口图标）。
 * 页面挂载时 POST /client/mount —— 这条 beacon 是「插槽真的渲染了」的证据。
 */
window.__ModuleLoader__.load({
  id: 'dsh-study',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PANEL_ID = 'dsh-study'
    const API = '/dsh-study/api'
const CLIENT_VERSION = '1.52.0'

    /**
     * 与市场客户端同一套解析：以 document.baseURI 为基准。
     * 必须保留 query —— 媒体（?path=）和列表（?limit=）都靠它传参，
     * 只取 pathname 会把参数吃掉，媒体就变成 400 破图。
     */
    function api (path) {
      const relative = String(path).replace(/^\/+/, '')
      if (typeof document === 'undefined') return '/' + relative
      try {
        const url = new URL(relative, document.baseURI)
        return url.pathname + url.search
      } catch {
        return '/' + relative
      }
    }

    function fmtTime (value) {
      if (value === null || value === undefined || value === '') return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value).slice(0, 19)
      const pad = (n) => String(n).padStart(2, '0')
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
        ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
    }

    /** 破坏性操作统一确认（2.6 数据安全：删除必须二次确认）。 */
    function confirmThen (label, fn) {
      return () => {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(label)) return
        fn()
      }
    }

    function todayStr () {
      const date = new Date()
      const pad = (n) => String(n).padStart(2, '0')
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    }

    async function getJson (path) {
      const response = await fetch(api(path), { cache: 'no-store' })
      const body = await response.json().catch(() => null)
      if (!response.ok || body === null || body.ok !== true) {
        const detail = body && body.error && body.error.message ? body.error.message : 'HTTP ' + response.status
        throw new Error(detail)
      }
      return body
    }

    async function postJson (path, payload) {
      const response = await fetch(api(path), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok || body === null || body.ok !== true) {
        const detail = body && body.error && body.error.message ? body.error.message : 'HTTP ' + response.status
        throw new Error(detail)
      }
      return body
    }

    const STATUS_TEXT = { pending: '待识别', done: '已识别', 'needs-check': '待校对' }
    const STATUS_COLOR = { pending: '#b45309', done: '#15803d', 'needs-check': '#b91c1c' }
    // SPEC 8.2 批改结论
    const VERDICT_TEXT = {
      'marked-wrong': '老师判错',
      'ai-wrong': 'AI 判错',
      correct: '做对',
      uncertain: '待确认',
      'blank-unknown': '空白·不会',
    }
    const VERDICT_COLOR = {
      'marked-wrong': '#b91c1c',
      'ai-wrong': '#b45309',
      correct: '#15803d',
      uncertain: '#6b7280',
      'blank-unknown': '#6d28d9',
    }
    const SUBTYPE_TEXT = { unknown: '不会', time: '没时间', skip: '跳过' }
    // 数据里存英文键（SPEC 6.5 枚举），界面显示中文
    const TYPE_TEXT = { concept: '概念', calc: '计算', reading: '阅读', method: '方法', careless: '粗心' }
    const ERROR_TEXT = { concept: '概念不清', calc: '算错', reading: '读题错', method: '方法错', careless: '粗心', memorize: '记混/记不全', expression: '表达不规范', uncertain: '原因待确认' }
    const BORDER = '1px solid var(--dsw-border, #e5e7eb)'
// HeroUI 风格 token（primary #006FEE / radius 14 / Inter / soft shadow）
    const PAGE_CSS = [
      '.dsh-study-root *{box-sizing:border-box}',
      '.dsh-study-root, .dsh-study-panel{font-family:Inter,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '.dsh-study-root table{border-collapse:collapse}',
      '.dsh-study-root table tbody tr:hover{background:#f4f4f5}',
      '.dsh-study-root button:disabled{opacity:.5;cursor:default}',
      '.dsh-study-root input:focus,.dsh-study-root select:focus,.dsh-study-root textarea:focus{outline:2px solid rgba(0,111,238,.28);outline-offset:1px;border-color:#006FEE}',
      '.dsh-study-root button:hover:not(:disabled){border-color:rgba(0,111,238,.45)}',
      '.dsh-study-root button:active:not(:disabled){transform:translateY(.5px)}',
      '.dsh-study-root ::-webkit-scrollbar{width:10px;height:10px}',
      '.dsh-study-root ::-webkit-scrollbar-thumb{background:rgba(17,17,17,.18);border-radius:999px}',
      '.dsh-study-root ::-webkit-scrollbar-track{background:transparent}',
      '.dsh-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}',
      '@media (max-width:900px){.dsh-board{grid-template-columns:1fr}}',
      '.dsh-board-card{transition:box-shadow .15s ease, transform .15s ease}',
      '.dsh-board-card:hover{box-shadow:0 6px 20px rgba(17,17,17,.10);transform:translateY(-1px)}',
      '.dsh-study-root table{min-width:520px}',
      '@media (max-width:760px){',
      '.dsh-study-root{flex-direction:column;padding:14px 14px 28px}',
      '.dsh-study-panel{width:100%!important;min-width:0!important;border-left:0!important;border-top:1px solid rgba(17,17,17,.08);max-height:62vh}',
      '.dsh-study-root h1{font-size:19px}',
      '}',
    ].join('')

    const styles = {
      // 字体与文字色必须挂在 shell 上：详情栏是 shell 的兄弟，不在 root 里，
      // 只给 root 设 color 会让右栏继承到主题的浅色文字，白底白字看不见。
      shell: {
        display: 'flex', height: '100%', minHeight: 0,
        background: '#f7f7f8', color: '#11181C',
        font: '14px/1.6 Inter, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        // HeroUI 设计 token：两个半区（root / panel）都从这里继承
        '--hero-primary': '#006FEE',
        '--hero-primary-soft': '#e6f1fe',
        '--hero-content': '#ffffff',
        '--hero-surface': '#f4f4f5',
        '--hero-border': 'rgba(17,17,17,.10)',
        '--hero-text': '#11181C',
        '--hero-muted': '#71717a',
        '--hero-radius': '14px',
        '--hero-radius-sm': '12px',
        '--hero-shadow': '0 1px 2px rgba(0,0,0,.04), 0 4px 14px rgba(17,17,17,.05)',
      },
      root: {
        boxSizing: 'border-box', padding: '18px 28px 48px', height: '100%', overflowY: 'auto',
        flex: '1 1 auto', minWidth: 0, width: '100%', maxWidth: 1180, margin: '0 auto',
        font: '14px/1.6 -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        color: 'var(--hero-text, #11181C)', background: 'transparent',
      },
      header: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 2 },
      title: { fontSize: 22, fontWeight: 750, margin: 0, letterSpacing: -0.2 },
      sub: { fontSize: 12, opacity: 0.65 },
      row: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0' },
      card: {
        flex: '1 1 150px', minWidth: 150, border: '1px solid var(--hero-border, rgba(17,17,17,.1))',
        borderRadius: 'var(--hero-radius, 14px)', padding: '16px 18px',
        background: 'var(--hero-content, #fff)', boxShadow: 'var(--hero-shadow, 0 1px 2px rgba(0,0,0,.04))',
      },
      cardLabel: { fontSize: 12, color: 'var(--hero-muted, #71717a)', marginBottom: 6, letterSpacing: 0.1, fontWeight: 500 },
      cardValue: { fontSize: 24, fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: -0.4, lineHeight: 1.2 },
      toolbar: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '14px 0 10px' },
      input: { border: '1px solid var(--hero-border, rgba(17,17,17,.12))', borderRadius: 'var(--hero-radius-sm, 12px)', padding: '8px 12px', fontSize: 13, minWidth: 220, background: 'var(--hero-content, #fff)', color: 'inherit' },
      select: { border: '1px solid var(--hero-border, rgba(17,17,17,.12))', borderRadius: 'var(--hero-radius-sm, 12px)', padding: '8px 10px', fontSize: 13, background: 'var(--hero-content, #fff)', color: 'inherit', cursor: 'pointer' },
      button: { border: '1px solid var(--hero-border, rgba(17,17,17,.12))', background: 'var(--hero-content, #fff)', color: '#3f3f46', borderRadius: 999, padding: '7px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 500, transition: 'background .15s ease' },
      buttonPrimary: { border: '1px solid #006FEE', background: '#006FEE', color: '#fff', borderRadius: 999, padding: '7px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 600, transition: 'background .15s ease' },
      section: {
        marginTop: 18, background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))',
        borderRadius: 'var(--hero-radius, 14px)', padding: '18px 20px', boxShadow: 'var(--hero-shadow, 0 1px 2px rgba(0,0,0,.04))',
      },
      tabBar: {
        display: 'inline-flex', gap: 2, flexWrap: 'wrap', position: 'sticky', top: 0, zIndex: 4,
        padding: 4, margin: '4px 0 12px', background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999,
      },
      sectionTitle: { fontSize: 16, fontWeight: 650, marginBottom: 10, letterSpacing: -0.2 },
      legend: { fontSize: 12, color: 'var(--hero-muted, #71717a)', margin: '0 0 12px', lineHeight: 1.7 },
      table: { width: '100%', borderCollapse: 'collapse' },
      th: { textAlign: 'left', fontSize: 12, fontWeight: 600, color: 'var(--hero-muted, #71717a)', padding: '10px 8px', borderBottom: '1px solid var(--hero-border, rgba(17,17,17,.08))', background: 'var(--hero-content, #fff)', position: 'sticky', top: 0, zIndex: 1 },
      td: { padding: '10px 8px', borderBottom: '1px solid #f1f3f6', verticalAlign: 'top' },
      pill: { display: 'inline-block', padding: '1px 8px', borderRadius: 999, fontSize: 12, border: '1px solid currentColor' },
      danger: { border: '1px solid rgba(243,36,36,.25)', background: '#fff', color: '#f31260', borderRadius: 999, padding: '7px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 500 },
      muted: { fontSize: 12, opacity: 0.65 },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
      empty: { border: '1px dashed rgba(17,17,17,.14)', borderRadius: 'var(--hero-radius, 14px)', padding: '28px 20px', fontSize: 13, color: 'var(--hero-muted, #71717a)', textAlign: 'center', background: 'var(--hero-surface, #f4f4f5)' },
      error: { border: '1px solid rgba(243,18,96,.24)', background: '#fef2f6', color: '#c20e4d', borderRadius: 'var(--hero-radius-sm, 12px)', padding: '10px 12px', fontSize: 13 },
      // 详情是「在流」的右栏，不是 fixed 浮层：既不压窗口按钮，也不和表格重叠
      panel: {
        flex: '1 1 auto', width: '100%', minWidth: 0,
        background: 'transparent', color: 'var(--hero-text, #11181C)',
        padding: 0,
      },
      panelHead: {
        position: 'sticky', top: 0, zIndex: 1, display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', background: 'var(--dsw-bg, #fff)', padding: '2px 0 8px',
      },
      drawerTitle: { fontSize: 15, fontWeight: 700, margin: 0 },
      kv: { display: 'grid', gridTemplateColumns: '76px 1fr', gap: '6px 10px', fontSize: 13, marginTop: 10 },
      key: { opacity: 0.6 },
    }

    function Stat (props) {
      return h('div', { style: styles.card },
        h('div', { style: styles.cardLabel }, props.label),
        h('div', { style: styles.cardValue }, props.value),
        props.hint ? h('div', { style: styles.muted }, props.hint) : null)
    }

    /** 页面图 + 归一化裁框 → 只显示那一块；没有裁框就退回整页缩略图。 */
    function CropImg (props) {
      const item = props.item
      const size = props.size || 84
      const src = api(API + '/media?path=' + encodeURIComponent(item.file))
      const crop = item.crop
      const rotation = (((Number(item.rotation) || 0) % 360) + 360) % 360
      const box = { borderRadius: 8, border: BORDER, background: '#fff' }
      // 有 L2 题图就直接用（已经是裁好的小图），缩略图优先
      if (item.l2) {
        const l2src = api(API + '/media?path=' + encodeURIComponent(item.l2))
        if (size <= 120 && item.thumb) {
          return h('img', {
            src: api(API + '/media?path=' + encodeURIComponent(item.thumb)),
            alt: item.id, loading: 'lazy',
            style: { ...box, width: size, height: size, objectFit: 'cover' },
          })
        }
        return h('img', {
          src: l2src, alt: item.id, loading: 'lazy',
          style: { ...box, maxWidth: size, maxHeight: size, objectFit: 'contain', background: '#fff' },
        })
      }
      // 整页缩略图支持 90° 旋转（横拍/倒拍摆正）；裁题区是原图坐标，不跟着转
      if (!crop || !item.width || !item.height) {
        const naturalW = item.width || size
        const naturalH = item.height || size
        const quarter = rotation === 90 || rotation === 270
        // 旋转 90/270 后，显示框的宽高互换
        const dispW = quarter ? naturalH : naturalW
        const dispH = quarter ? naturalW : naturalH
        const scale = Math.min(size / dispW, size / dispH)
        const boxW = Math.max(1, Math.round(dispW * scale))
        const boxH = Math.max(1, Math.round(dispH * scale))
        if (rotation === 0 || item.width === null || item.width === undefined) {
          return h('img', {
            src, alt: item.id, loading: 'lazy',
            style: { ...box, width: size, height: size, objectFit: 'cover' },
          })
        }
        return h('div', { style: { ...box, width: boxW, height: boxH, overflow: 'hidden', position: 'relative', display: 'grid', placeItems: 'center' } },
          h('img', {
            src, alt: item.id, loading: 'lazy',
            style: {
              width: Math.round(naturalW * scale), height: Math.round(naturalH * scale),
              maxWidth: 'none', maxHeight: 'none',
              transform: 'rotate(' + rotation + 'deg)', transformOrigin: 'center',
            },
          }))
      }
      const scale = Math.min(size / (crop.w * item.width), size / (crop.h * item.height))
      const boxW = Math.max(1, Math.round(crop.w * item.width * scale))
      const boxH = Math.max(1, Math.round(crop.h * item.height * scale))
      return h('div', { style: { ...box, width: boxW, height: boxH, overflow: 'hidden', position: 'relative' } },
        h('img', {
          src, alt: item.id, loading: 'lazy',
          style: {
            position: 'absolute',
            left: -Math.round(crop.x * item.width * scale),
            top: -Math.round(crop.y * item.height * scale),
            width: Math.round(item.width * scale),
            height: Math.round(item.height * scale),
            maxWidth: 'none', maxHeight: 'none',
          },
        }))
    }

    function reviewText (item) {
      const review = item.review || {}
      const stage = Number(review.stage) || 0
      const next = typeof review.nextAt === 'string' ? review.nextAt : ''
      if (next === '') return { text: '第 ' + stage + ' 轮 · 未排期', overdue: false }
      const overdue = next <= todayStr()
      return { text: '第 ' + stage + ' 轮 · 下次 ' + next.slice(5), overdue }
    }

    function MistakeRow (props) {
      const item = props.item
      const status = item.status || 'pending'
      const review = reviewText(item)
      return h('tr', { style: { cursor: 'pointer' }, onClick: () => props.onOpen(item) },
        h('td', { style: { ...styles.td, width: 96 } }, h(CropImg, { item, size: 84 })),
        h('td', { style: styles.td },
          h('div', { style: { fontWeight: 600 } }, item.stem || '（未识别：等会话转录题干）'),
          h('div', { style: styles.muted },
            [item.point ? '知识点：' + item.point : null, item.type ? '题型：' + (TYPE_TEXT[item.type] || item.type) : null, item.crop ? '裁题区' : '整页'].filter(Boolean).join(' · ')),
          h('div', { style: styles.mono }, item.id + '  ' + item.file)),
        h('td', { style: { ...styles.td, width: 120 } },
          h('span', { style: { ...styles.pill, color: VERDICT_COLOR[item.verdict] || '#444' } }, VERDICT_TEXT[item.verdict] || '待确认'),
          item.subtype ? h('div', { style: styles.muted }, SUBTYPE_TEXT[item.subtype] || item.subtype) : null,
          h('div', { style: { ...styles.muted, marginTop: 2 } }, STATUS_TEXT[status] || status)),
        h('td', { style: { ...styles.td, width: 130 } },
          h('span', { style: { fontSize: 12, color: review.overdue ? '#b91c1c' : 'inherit', opacity: review.overdue ? 1 : 0.7 } }, review.text),
          h('div', null, h('button', {
            style: { ...styles.button, marginTop: 4, padding: '2px 8px', fontSize: 12 },
            onClick: (event) => { event.stopPropagation(); props.onReview(item) },
          }, '复习一轮'))),
        h('td', { style: { ...styles.td, width: 140 } }, h('span', { style: styles.muted }, fmtTime(item.createdAt))))
    }

    const VERDICT_OPTIONS = ['marked-wrong', 'ai-wrong', 'correct', 'uncertain', 'blank-unknown']
    const TYPE_OPTIONS = ['', 'concept', 'calc', 'reading', 'method', 'careless']
    const ERROR_OPTIONS = ['', 'concept', 'calc', 'reading', 'method', 'careless', 'memorize', 'expression', 'uncertain']

    /** 框选拆题：在页面图上拖一个框，直接拆成逐题记录。 */
    function CropPicker (props) {
      const item = props.item
      const src = api(API + '/media?path=' + encodeURIComponent(item.file))
      const [box, setBox] = useState(null)
      const [start, setStart] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

      const norm = (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        return {
          x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
          y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
        }
      }
      const down = (event) => { event.preventDefault(); setStart(norm(event)); setBox(null) }
      const move = (event) => {
        if (!start) return
        const point = norm(event)
        setBox({
          x: Math.min(start.x, point.x), y: Math.min(start.y, point.y),
          w: Math.abs(point.x - start.x), h: Math.abs(point.y - start.y),
        })
      }
      const up = () => setStart(null)
      const split = async () => {
        if (!box || box.w < 0.02 || box.h < 0.01) { setError('框太小，重新拖一个'); return }
        setBusy(true)
        try {
          const result = await postJson(API + '/mistakes/split', {
            file: item.file, subject: item.subject,
            items: [{ crop: box }],
          })
          if (props.onSplit) props.onSplit(result.ids && result.ids[0] ? result.ids[0] : null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      return h('div', null,
        h('div', {
          style: { position: 'relative', userSelect: 'none', cursor: 'crosshair', lineHeight: 0 },
          onMouseDown: down, onMouseMove: move, onMouseUp: up, onMouseLeave: up,
        },
          h('img', { src, alt: item.id, draggable: false, style: { width: '100%', display: 'block', borderRadius: 8, border: BORDER } }),
          box
            ? h('div', {
              style: {
                position: 'absolute', left: (box.x * 100) + '%', top: (box.y * 100) + '%',
                width: (box.w * 100) + '%', height: (box.h * 100) + '%',
                border: '2px solid #2563eb', background: 'rgba(37,99,235,.15)', pointerEvents: 'none',
              },
            })
            : null),
        h('div', { style: { ...styles.muted, marginTop: 6 } }, '在图上按住拖一个框，圈住一道题'),
        box ? h('div', { style: { ...styles.mono, marginTop: 4 } },
          'x ' + box.x.toFixed(3) + ' · y ' + box.y.toFixed(3) + ' · w ' + box.w.toFixed(3) + ' · h ' + box.h.toFixed(3)) : null,
        error ? h('div', { style: { ...styles.error, marginTop: 8 } }, error) : null,
        h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
          h('button', { style: styles.buttonPrimary, onClick: split, disabled: busy || !box }, busy ? '拆分中…' : '拆出这道题'),
          h('button', { style: styles.button, onClick: () => setBox(null) }, '重框')))
    }

    function DetailPanel (props) {
      const item = props.item
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState({})
      const [saving, setSaving] = useState(false)
      const [pickMode, setPickMode] = useState(false)
      const [explain, setExplain] = useState(null)
      const [resTrace, setResTrace] = useState(null)
      const [tutor, setTutor] = useState(null)
      const [tutorNotice, setTutorNotice] = useState('')

      // 换一条错题就退出编辑态，避免把上一题的草稿写到这一题上
      useEffect(() => {
        setEditing(false)
        setDraft({})
        setPickMode(false)
        setTutorNotice('')
        if (props.onEnsureL2) props.onEnsureL2(item)
      }, [item ? item.id : ''])

      useEffect(() => {
        let alive = true
        if (!item || !item.id) return undefined
        getJson(API + '/tutor/status?id=' + encodeURIComponent(item.id))
          .then(data => { if (alive) setTutor(data.tutor) })
          .catch(() => { if (alive) setTutor(null) })
        return () => { alive = false }
      }, [item ? item.id : ''])

      if (!item) return null
      const review = reviewText(item)
      const tutorModeText = { explain: '讲透', socratic: '引导', variant: '变式' }
      const tutorOutcomeText = (value) => {
        const outcome = String(value || '').split('/')[1]
        return outcome === 'mastered' ? '已掌握' : outcome === 'need-help' ? '仍需帮助' : ''
      }
      const sendTutor = async (outcome) => {
        try {
          const result = await postJson(API + '/tutor/feedback', { id: item.id, outcome, mode: (tutor && tutor.lastMode) || 'explain' })
          setTutorNotice(result.line)
          const data = await getJson(API + '/tutor/status?id=' + encodeURIComponent(item.id))
          setTutor(data.tutor)
        } catch (err) {
          setTutorNotice('回写失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const rotation = (((Number(item.rotation) || 0) % 360) + 360) % 360
      const field = (label, value) => [
        h('div', { key: label + '-k', style: styles.key }, label),
        h('div', { key: label + '-v', style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, value === null || value === undefined || value === '' ? '—' : String(value)),
      ]
      const startEdit = () => {
        setDraft({
          stem: item.stem || '',
          studentAnswer: item.studentAnswer || item.myAnswer || '',
          rightAnswer: item.rightAnswer || '',
          analysis: item.analysis || '',
          point: item.point || '',
          verdict: item.verdict || 'uncertain',
          type: item.type || '',
          errorReason: item.errorReason || '',
        })
        setEditing(true)
      }
      const save = async () => {
        setSaving(true)
        try {
          await props.onSave(item, draft)
          setEditing(false)
        } finally {
          setSaving(false)
        }
      }
      const editor = (label, key, multiline) => h('div', { key: 'ed-' + key, style: { marginTop: 10 } },
        h('div', { style: { ...styles.muted, marginBottom: 3 } }, label),
        multiline
          ? h('textarea', {
            value: draft[key] || '', rows: 3,
            style: { ...styles.input, width: '100%', minWidth: 0, resize: 'vertical', fontFamily: 'inherit' },
            onChange: (event) => setDraft({ ...draft, [key]: event.target.value }),
          })
          : h('input', {
            value: draft[key] || '',
            style: { ...styles.input, width: '100%', minWidth: 0 },
            onChange: (event) => setDraft({ ...draft, [key]: event.target.value }),
          }))
      const chooser = (label, key, options, labelOf) => h('div', { key: 'ed-' + key, style: { marginTop: 10 } },
        h('div', { style: { ...styles.muted, marginBottom: 3 } }, label),
        h('select', {
          value: draft[key] || '', style: { ...styles.select, width: '100%' },
          onChange: (event) => setDraft({ ...draft, [key]: event.target.value }),
        }, options.map(value => h('option', { key: value, value }, value === '' ? '（空）' : labelOf(value)))))

      return h('aside', { className: 'dsh-study-panel', style: styles.panel },
        h('div', { style: styles.panelHead },
          h('h2', { style: styles.drawerTitle }, editing ? '编辑错题' : '错题详情'),
          h('button', { style: styles.button, onClick: props.onClose }, '关闭')),
        h('div', { style: { padding: '6px 0 14px' } },
          pickMode && !item.crop
            ? h(CropPicker, { item, onSplit: props.onSplit })
            : h('div', { style: { display: 'flex', justifyContent: 'center' } }, h(CropImg, { item, size: 360 }))),
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
          h('span', { style: { ...styles.pill, color: VERDICT_COLOR[item.verdict] || '#444' } }, VERDICT_TEXT[item.verdict] || '待确认'),
          h('span', { style: { ...styles.pill, color: STATUS_COLOR[item.status] || '#444' } }, STATUS_TEXT[item.status] || item.status),
          item.gradedBy ? h('span', { style: styles.muted }, '判定来源：' + item.gradedBy) : null),
        editing
          ? h('div', null,
            editor('题干', 'stem', true),
            editor('你的答案', 'studentAnswer', false),
            editor('正确答案', 'rightAnswer', true),
            editor('解析', 'analysis', true),
            editor('知识点', 'point', false),
            chooser('判定', 'verdict', VERDICT_OPTIONS, (value) => VERDICT_TEXT[value] || value),
            chooser('题型', 'type', TYPE_OPTIONS, (value) => TYPE_TEXT[value] || value),
            chooser('错误原因', 'errorReason', ERROR_OPTIONS, (value) => ERROR_TEXT[value] || value),
            h('div', { style: { marginTop: 16, display: 'flex', gap: 8 } },
              h('button', { style: styles.buttonPrimary, onClick: save, disabled: saving }, saving ? '保存中…' : '保存'),
              h('button', { style: styles.button, onClick: () => setEditing(false) }, '取消')))
          : h('div', null,
            h('div', { style: styles.kv },
              field('题干', item.stem),
              field('你的答案', item.studentAnswer || item.myAnswer),
              field('正确答案', item.rightAnswer),
              field('解析', item.analysis),
              field('知识点', item.point),
              field('题型', item.type ? (TYPE_TEXT[item.type] || item.type) : null),
              field('错误原因', item.errorReason ? (ERROR_TEXT[item.errorReason] || item.errorReason) : null),
              field('空白类型', item.subtype ? (SUBTYPE_TEXT[item.subtype] || item.subtype) : null),
              field('置信度', typeof item.confidence === 'number' ? item.confidence : null),
              field('复习', review.text),
              field('来源', item.crop ? '裁题区（同一页面的 ' + item.id + '）' : '整页归档'),
              field('文件', item.file),
              field('入库时间', fmtTime(item.createdAt))),
            explain
              ? h('div', { style: { marginTop: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13, lineHeight: 1.8 } },
                explain.error
                  ? '讲解失败：' + explain.error
                  : h('div', null,
                    h('div', { style: { fontWeight: 650, marginBottom: 4 } }, explain.line || ''),
                    explain.reason ? h('div', { style: styles.muted }, explain.reason) : null,
                    h('div', { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' } },
                      [1, 2, 3].map(level => h('button', {
                        key: level,
                        style: { ...styles.button, padding: '2px 8px', fontSize: 11 },
                        onClick: async () => {
                          try {
                            const result = await getJson(API + '/mistakes/explain?id=' + encodeURIComponent(item.id) + '&hint=' + level)
                            setExplain(result)
                          } catch (err) {
                            setExplain({ error: err && err.message ? err.message : String(err) })
                          }
                        },
                      }, '提示 ' + level))),
                    explain.hints && explain.hints.length > 0 && explain.hintLevel > 0
                      ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } },
                        explain.hints.slice(0, explain.hintLevel).map((hint, index) => h('li', { key: index, style: { marginBottom: 4 } }, hint)))
                      : null,
                    explain.steps && explain.steps.length > 0
                      ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } }, explain.steps.map((step, index) => h('li', { key: index }, step)))
                      : null,
                    explain.variants && explain.variants.length > 0
                      ? h('div', { style: { marginTop: 8 } },
                        h('div', { style: { fontWeight: 600 } }, '同知识点变式题（题库）'),
                        explain.variants.map(variant => h('div', { key: variant.id, style: { ...styles.muted, marginTop: 2 } }, '· ' + variant.stem + (variant.kind ? '（' + variant.kind + '）' : ''))))
                      : null,
                    explain.cards && explain.cards.length > 0
                      ? h('div', { style: { marginTop: 8 } }, explain.cards.map(card => h('div', { key: card.id }, '知识卡：' + card.title + ' — ' + String(card.body || '').slice(0, 120))))
                      : null))
              : null,
            resTrace
              ? h('div', { style: { marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13, lineHeight: 1.7 } },
                h('div', { style: { fontWeight: 650 } }, '资料溯源：' + (resTrace.line || '')),
                resTrace.items && resTrace.items.length > 0
                  ? resTrace.items.map(hit => h('div', { key: hit.id, style: { marginTop: 4 } },
                    '· ' + hit.title + (hit.chapter ? '（' + hit.chapter + '）' : '') + ' · 命中：' + hit.matchedBy + (hit.snippet ? ' — ' + hit.snippet : '') + (hit.file ? ' · ' + hit.file : '')))
                  : (resTrace.items ? h('div', { style: styles.muted }, '没有匹配资料：先到「资料」页登记讲义并填关联知识点。') : null))
              : null,
            h('div', { style: { marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)', fontSize: 12.5, lineHeight: 1.8 } },
              h('span', { style: { fontWeight: 650 } }, 'AI 老师闭环'),
              h('span', { style: styles.muted },
                tutor && (tutor.lastMode || tutor.lastResult)
                  ? ' · 上次：' + (tutorModeText[tutor.lastMode] || '未记录') + '（' + fmtTime(tutor.lastAt) + '）' + (tutor.lastResult ? ' · 结果：' + (tutorOutcomeText(tutor.lastResult) || tutor.lastResult) : ' · 还没回写结果')
                  : ' · 还没用过：点「讲透它 / 引导我 / 只出变式」开会话，学完回来点结果'),
              h('div', { style: { marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => sendTutor('mastered') }, '已掌握（复习 +1）'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => sendTutor('need-help') }, '仍需帮助（回第 1 轮）')),
              tutorNotice ? h('div', { style: { ...styles.muted, marginTop: 4 } }, tutorNotice) : null),
            h('div', { style: { marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', { style: styles.buttonPrimary, onClick: () => props.onReview(item) }, '复习一轮'),
              h('button', { style: styles.button, onClick: startEdit }, '编辑'),
              h('button', {
                style: styles.button,
                onClick: async () => {
                  try {
                    setExplain(null)
                    const result = await getJson(API + '/mistakes/explain?id=' + encodeURIComponent(item.id))
                    setExplain(result)
                  } catch (err) {
                    setExplain({ error: err && err.message ? err.message : String(err) })
                  }
                },
              }, 'AI 讲解（本地）'),
              h('button', {
                style: styles.button,
                onClick: async () => {
                  const point = String(item.point || '').trim()
                  if (point === '') {
                    setResTrace({ line: '这条错题没有知识点，先在编辑里补上再查资料', items: [] })
                    return
                  }
                  try {
                    setResTrace(await getJson(API + '/resources/trace?point=' + encodeURIComponent(point)))
                  } catch (err) {
                    setResTrace({ line: '查询失败：' + (err && err.message ? err.message : String(err)), items: [] })
                  }
                },
              }, '查资料'),
              item.crop
                ? null
                : h('button', { style: styles.button, onClick: () => setPickMode(value => !value) }, pickMode ? '退出框选' : '框选拆题'),
              (Number(item.review && item.review.stage) || 0) > 0
                ? h('button', { style: styles.button, onClick: () => props.onReset(item) }, '重置复习')
                : null,
              item.status === 'done'
                ? null
                : h('button', { style: styles.button, onClick: () => props.onSave(item, { status: 'done' }) }, '确认入库'),
              h('button', { style: styles.button, onClick: () => props.onOpenSession('mistakes', item.id, 'explain') }, '讲透它'),
              h('button', { style: styles.button, onClick: () => props.onOpenSession('mistakes', item.id, 'socratic') }, '引导我'),
              h('button', { style: styles.button, onClick: () => props.onOpenSession('mistakes', item.id, 'variant') }, '只出变式'),
              h('button', { style: styles.danger, onClick: confirmThen('确定删除这条错题？删除后不可撤销。', () => props.onRemove('mistakes', item.id)) }, '删除'),
              item.crop
                ? h('span', { style: styles.muted }, '（裁题区不支持旋转，需重新拆分）')
                : h('button', { style: styles.button, onClick: () => props.onSave(item, { rotation: (rotation + 90) % 360 }) }, '旋转 90°' + (rotation === 0 ? '' : '（当前 ' + rotation + '°）')))))
    }

    const SUBJECT_STATUS_TEXT = { 'not-started': '未开始', learning: '进行中', done: '已过完' }
    const SUBJECT_STATUS_COLOR = { 'not-started': '#6b7280', learning: '#b45309', done: '#15803d' }

    /** 总览（SPEC 5.1）：倒计时 + 阶段、四科进度、门槛、今日到期、最近动态。 */
    // [[PART:overview]]
    function SectionTitle (props) {
      return h('div', { style: styles.sectionTitle }, props.children)
    }

    /** 测评：录分 → 达成率/门槛/趋势。 */
    function subjectLabel (subjects, key) {
      const hit = (subjects || []).find(item => item.key === key)
      return hit ? hit.name : key
    }

    // [[PART:assessments]]
    // [[PART:papers]]
    // [[PART:plan]]
    // [[PART:words]]
    // [[PART:sprint]]
    function mmddLabel (value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      return String(date.getMonth() + 1).padStart(2, '0') + '.' + String(date.getDate()).padStart(2, '0')
    }

    function relTime (iso) {
      if (!iso) return ''
      const diff = Date.now() - new Date(iso).getTime()
      if (!Number.isFinite(diff) || diff < 0) return ''
      const minutes = Math.floor(diff / 60000)
      if (minutes < 60) return minutes <= 1 ? '刚刚' : minutes + ' 分钟前'
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return hours + ' 小时前'
      return Math.floor(hours / 24) + ' 天前'
    }

    // [[PART:feed]]
    function PageHeader (props) {
      return h('div', { style: { marginBottom: 12 } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
          h('h2', { style: { margin: 0, fontSize: 19, fontWeight: 750, letterSpacing: -0.3 } }, props.title),
          props.actions || null),
        props.desc ? h('div', { style: { marginTop: 4, fontSize: 12.5, color: 'var(--hero-muted, #71717a)' } }, props.desc) : null)
    }

    // [[PART:typing]]
    // [[PART:practice]]
    // [[PART:questions]]
    // [[PART:resources]]
    function speakWord (word) {
      if (!speechSupported || !word) return false
      try {
        window.speechSynthesis.cancel()
        const utterance = new window.SpeechSynthesisUtterance(String(word))
        utterance.lang = 'en-US'
        utterance.rate = 0.9
        window.speechSynthesis.speak(utterance)
        return true
      } catch {
        return false
      }
    }

    function loadImage (src) {
      return new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('图片加载失败：' + src))
        image.src = src
      })
    }

    /** 页面画布生成 L2 题图（长边 ≤1200，JPEG 0.75）与 200px 缩略图，交给宿主落盘。 */
    async function makeVariants (item) {
      const src = api(API + '/media?path=' + encodeURIComponent(item.file))
      const image = await loadImage(src)
      const naturalW = image.naturalWidth || image.width
      const naturalH = image.naturalHeight || image.height
      let sx = 0
      let sy = 0
      let sw = naturalW
      let sh = naturalH
      if (item.crop && item.width && item.height) {
        sx = item.crop.x * naturalW
        sy = item.crop.y * naturalH
        sw = item.crop.w * naturalW
        sh = item.crop.h * naturalH
      }
      const draw = (maxEdge) => {
        const scale = Math.min(1, maxEdge / Math.max(sw, sh))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(sw * scale))
        canvas.height = Math.max(1, Math.round(sh * scale))
        const context = canvas.getContext('2d')
        context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/jpeg', 0.75)
      }
      const l2 = draw(1200)
      const thumb = draw(200)
      await postJson(API + '/media', { id: item.id, kind: 'l2', dataUrl: l2 })
      await postJson(API + '/media', { id: item.id, kind: 'thumb', dataUrl: thumb })
      return true
    }

    /** 顶栏：档案切换 + 新建档案 + 刷新。 */
    function ProfileBar (props) {
      const [profiles, setProfiles] = useState(null)
      const [open, setOpen] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [form, setForm] = useState({ id: '', name: '', template: 'zhuan-sheng-ben-anhui-cs', examDate: '', libraryRoot: '' })

      const load = useCallback(async () => {
        try {
          setProfiles(await getJson(API + '/profiles'))
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const switchTo = async (id) => {
        if (!id || !profiles || id === profiles.active) return
        setBusy(true)
        try {
          await postJson(API + '/profiles/switch', { id })
          window.location.reload()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
          setBusy(false)
        }
      }

      const create = async () => {
        setBusy(true)
        try {
          await postJson(API + '/profiles', form)
          window.location.reload()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
          setBusy(false)
        }
      }

      return h('div', null,
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          h('span', { style: styles.muted }, '档案'),
          h('select', {
            style: { ...styles.select, minWidth: 180 },
            value: profiles ? profiles.active : '',
            disabled: busy || !profiles,
            onChange: (event) => switchTo(event.target.value),
          }, ((profiles && profiles.items) || []).map(item => h('option', { key: item.id, value: item.id }, item.name + (item.examDate ? '（' + item.examDate + '）' : '')))),
          h('button', { style: styles.button, onClick: () => setOpen(value => !value) }, open ? '收起' : '新建档案'),
          h('button', { style: styles.button, onClick: props.onRefresh, disabled: props.busy }, props.busy ? '刷新中…' : '刷新')),
        open
          ? h('div', { style: { ...styles.card, marginTop: 10, maxWidth: 560 } },
            h('div', { style: styles.cardLabel }, '新建档案（不影响现有档案的数据）'),
            h('div', { style: { display: 'grid', gap: 8, marginTop: 8 } },
              h('input', { style: styles.input, placeholder: 'id：小写字母数字连字符，如 kaoyan-2027', value: form.id, onChange: e => setForm({ ...form, id: e.target.value }) }),
              h('input', { style: styles.input, placeholder: '显示名，如 2027 考研', value: form.name, onChange: e => setForm({ ...form, name: e.target.value }) }),
              h('select', { style: styles.select, value: form.template, onChange: e => setForm({ ...form, template: e.target.value }) },
                ['zhuan-sheng-ben-anhui-cs', 'kaoyan-generic', 'cet4', 'final-exam'].map(id => h('option', { key: id, value: id }, id))),
              h('input', { style: styles.input, type: 'date', value: form.examDate, onChange: e => setForm({ ...form, examDate: e.target.value }) }),
              h('input', { style: styles.input, placeholder: '库根目录，如 C:/Users/你/Desktop/edu/错题集', value: form.libraryRoot, onChange: e => setForm({ ...form, libraryRoot: e.target.value }) }),
              h('div', null, h('button', { style: styles.buttonPrimary, onClick: create, disabled: busy }, busy ? '创建中…' : '创建并切换'))))
          : null,
        error ? h('div', { style: { ...styles.error, marginTop: 8 } }, error) : null)
    }


    /** 兜底：页面任何渲染异常都显示错误信息，而不是整页空白。 */
    class PageBoundary extends React.Component {
      constructor (props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError (error) {
        return { error }
      }

      componentDidCatch (error, info) {
        try { console.error('[dsh-study] render error', error, info) } catch { /* 忽略 */ }
      }

      render () {
        if (this.state.error) {
          return h('div', { style: { padding: 24, fontFamily: 'Inter, sans-serif' } },
            h('div', { style: { fontSize: 16, fontWeight: 700, marginBottom: 8 } }, '页面渲染出错（已兜底，不再是白屏）'),
            h('div', { style: { fontSize: 13, color: '#f31260', whiteSpace: 'pre-wrap' } },
              String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)),
            h('button', {
              style: { marginTop: 12, padding: '6px 14px', borderRadius: 999, border: '1px solid #006FEE', background: '#006FEE', color: '#fff', cursor: 'pointer' },
              onClick: () => this.setState({ error: null }),
            }, '重试'))
        }
        return this.props.children
      }
    }

    const StudyPageSafe = (props) => h(PageBoundary, null, h(StudyPage, props))

    // [[PART:settings]]
    function StudyPage () {
      const [health, setHealth] = useState(null)
      const [list, setList] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const [mounted, setMounted] = useState(null)
      const [roundTrip, setRoundTrip] = useState(null)
      const [query, setQuery] = useState('')
      const [appliedQuery, setAppliedQuery] = useState('')
      const [subject, setSubject] = useState('')
      const [statusFilter, setStatusFilter] = useState('')
      const [selected, setSelected] = useState(null)
      const [notice, setNotice] = useState('')
      const [tab, setTab] = useState('overview')
      const [refreshKey, setRefreshKey] = useState(0)
      const [l2Tried, setL2Tried] = useState({})

      const load = useCallback(async (nextQuery, nextSubject, nextStatus) => {
        setBusy(true)
        setError(null)
        const startedAt = Date.now()
        const q = nextQuery === undefined ? appliedQuery : nextQuery
        const s = nextSubject === undefined ? subject : nextSubject
        const st = nextStatus === undefined ? statusFilter : nextStatus
        try {
          const nextHealth = await getJson(API + '/health')
          setHealth(nextHealth)
          setRoundTrip(Date.now() - startedAt)
          setRefreshKey(key => key + 1)
          if (q !== '') {
            const found = await getJson(API + '/mistakes/search?limit=20&q=' + encodeURIComponent(q) + (s ? '&subject=' + encodeURIComponent(s) : ''))
            // 已拆页的整页记录不再出现在搜索结果里：它的每道题都是独立记录
            const hits = found.items.filter(item => !item.splitAt)
            setList({ items: hits, total: hits.length, search: true })
          } else {
            const rows = await getJson(API + '/mistakes?limit=100&hideSplit=1' + (s ? '&subject=' + encodeURIComponent(s) : '') + (st ? '&status=' + encodeURIComponent(st) : ''))
            setList(rows)
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [appliedQuery, subject, statusFilter])

      useEffect(() => {
        let alive = true
        load('', '')
        postJson(API + '/client/mount', {
          slot: 'main',
          userAgent: typeof navigator === 'undefined' ? '' : String(navigator.userAgent || '').slice(0, 180),
        })
          .then(result => { if (alive) setMounted(result) })
          .catch(() => {})
        return () => { alive = false }
      }, [])

      const runSearch = () => {
        setAppliedQuery(query)
        setNotice(query === '' ? '' : '搜索：' + query)
        load(query, subject)
      }

      const changeSubject = (value) => {
        setSubject(value)
        load(appliedQuery, value)
      }

      const review = async (item) => {
        try {
          const result = await postJson(API + '/mistakes/review', { id: item.id })
          setNotice('已推进到第 ' + result.stage + ' 轮，下次 ' + result.nextAt)
          if (selected && selected.id === item.id) setSelected(result.item)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const resetReview = async (item) => {
        try {
          const result = await postJson(API + '/mistakes/review', { id: item.id, reset: true })
          setNotice('复习已归零：第 ' + result.stage + ' 轮，下次 ' + result.nextAt)
          setSelected(result.item)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const save = async (item, patch) => {
        try {
          const result = await postJson(API + '/mistakes/update', { id: item.id, ...patch })
          setNotice('已保存：' + item.id)
          setSelected(result.item)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // HeroUI 的 Tabs（solid 变体）：灰色胶囊底 + 白色选中块
      const [mistakesView, setMistakesView] = useState('board')
      // 中英切换：字典从 /locale 取，缺键回落中文
      const [lang, setLang] = useState(() => {
        try { return localStorage.getItem('dsh-study-lang') || 'zh' } catch { return 'zh' }
      })
      const [dict, setDict] = useState({})
      useEffect(() => {
        let alive = true
        getJson(API + '/locale?lang=' + encodeURIComponent(lang))
          .then(result => { if (alive) setDict(result.dict || {}) })
          .catch(() => { if (alive) setDict({}) })
        try { localStorage.setItem('dsh-study-lang', lang) } catch { /* 隐私模式忽略 */ }
        return () => { alive = false }
      }, [lang])
      const t = (key, fallback) => (dict && dict[key]) || fallback

      const tabButton = (key, label) => h('button', {
        key,
        style: {
          border: '1px solid transparent',
          background: tab === key ? '#fff' : 'transparent',
          color: tab === key ? '#11181C' : 'var(--hero-muted, #71717a)',
          borderRadius: 10,
          padding: '8px 12px',
          width: '100%',
          textAlign: 'left',
          justifyContent: 'flex-start',
          fontSize: 13,
          fontWeight: tab === key ? 600 : 500,
          cursor: 'pointer',
          boxShadow: tab === key ? '0 1px 2px rgba(0,0,0,.08), 0 2px 6px rgba(17,17,17,.06)' : 'none',
          transition: 'background .15s ease, color .15s ease',
        },
        onClick: () => setTab(key),
      }, label)

      // 详情打开时按需生成 L2 + 缩略图（用浏览器画布编码，宿主只负责落盘）
      const ensureL2 = async (item) => {
        if (!item || item.l2 || l2Tried[item.id]) return
        setL2Tried(prev => ({ ...prev, [item.id]: true }))
        try {
          await makeVariants(item)
          setNotice('已生成 L2 题图与缩略图：' + item.id)
          await load()
        } catch (err) {
          setNotice('L2 生成跳过：' + (err && err.message ? err.message : String(err)))
        }
      }

      const openInSession = async (kind, id, mode) => {
        try {
          const result = await postJson(API + '/session/import', { kind, id, mode })
          setNotice(result.line)
          // 讲透/引导：等模型回复落盘后，把讲解回写到错题解析里（联网靠会话，回写靠这里）
          if (kind === 'mistakes' && id) {
            let written = false
            for (let attempt = 0; attempt < 40 && !written; attempt += 1) {
              await new Promise(resolve => setTimeout(resolve, 3000))
              try {
                const latest = await getJson(API + '/session/latest?id=' + encodeURIComponent(result.sessionId))
                if (latest.reply && latest.reply.length > 40) {
                  const baseItem = selected && selected.id === id ? selected : null
                  const base = baseItem && baseItem.analysis ? String(baseItem.analysis) : ''
                  const merged = (base ? base + '\n\n' : '') + '【AI 讲解】\n' + latest.reply.slice(0, 4000)
                  await postJson(API + '/mistakes/update', { id, analysis: merged })
                  setNotice('已把 AI 讲解写回这条错题（约 ' + latest.reply.length + ' 字）')
                  await load()
                  written = true
                }
              } catch { /* 还没生成好，继续等 */ }
            }
            if (!written) setNotice('讲解已生成在会话里，但还没落盘；稍后到会话里查看，或重试一次')
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const removeRecord = async (kind, id) => {
        try {
          const result = await postJson(API + '/remove', { kind, id })
          setNotice(result.line)
          setSelected(null)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const splitFromPanel = async (newId) => {
        setNotice(newId ? '已拆出 ' + newId + '，可以点它继续编辑题干' : '已拆分')
        setSelected(null)
        await load()
        if (newId) setTab('mistakes')
      }

      const counts = health && health.mistakes ? health.mistakes : { total: 0, bySubject: {}, byStatus: {}, dueReview: 0 }
      const subjectText = useMemo(() => {
        const entries = Object.entries(counts.bySubject || {})
        return entries.length === 0 ? '—' : entries.map(([key, value]) => key + ' ' + value).join(' · ')
      }, [counts.bySubject])

      return h('div', { className: 'dsh-study-root', style: styles.shell },
        h('style', null, PAGE_CSS),
        h('div', { style: { ...styles.root, display: 'flex', gap: 18, alignItems: 'flex-start', background: 'radial-gradient(1200px 480px at 12% -8%, rgba(0,111,238,.10), transparent 62%), radial-gradient(900px 420px at 96% 0%, rgba(23,201,100,.10), transparent 60%), #f7f8fa', borderRadius: 20, padding: 16 } },
        h('aside', { style: { flex: '0 0 178px', position: 'sticky', top: 8, display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 10px', borderRadius: 16, background: 'rgba(255,255,255,.8)', backdropFilter: 'blur(10px)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))' } },
          h('div', { style: { padding: '0 8px 8px' } },
            h('div', { style: { fontSize: 17, fontWeight: 780, letterSpacing: -0.2 } }, t('app.name', '学习')),
            h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)', marginTop: 2 } }, health ? health.profileName : '正在连接宿主…')),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
          tabButton('overview', t('tab.overview', '总览')),
          tabButton('feed', t('tab.feed', '推荐')),
          tabButton('sprint', t('tab.sprint', '冲刺')),
          tabButton('mistakes', t('tab.mistakes', '错题')),
          tabButton('assessments', t('tab.assessments', '测评')),
          tabButton('papers', t('tab.papers', '试卷')),
          tabButton('plan', t('tab.plan', '计划')),
          tabButton('words', t('tab.words', '单词')),
          tabButton('resources', t('tab.resources', '资料')),
          tabButton('bank', t('tab.bank', '题库')),
          tabButton('practice', '练习'),
            tabButton('typing', t('tab.typing', '打字')),
            tabButton('settings', '设置'))),
          h('div', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { style: styles.sub }, health ? '库根 ' + health.libraryRoot + (health.libraryExists ? '' : '（目录还不存在）') + ' · v' + health.version : ''),
            h('div', { style: { marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
              h(ProfileBar, { busy, onRefresh: () => load() }),
              h('div', { style: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 } },
                [['zh', '中文'], ['en', 'English']].map(pair => h('button', {
                  key: pair[0],
                  style: {
                    border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
                    background: lang === pair[0] ? '#fff' : 'transparent',
                    color: lang === pair[0] ? '#11181C' : 'var(--hero-muted, #71717a)',
                    fontWeight: lang === pair[0] ? 600 : 500,
                    boxShadow: lang === pair[0] ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
                  },
                  onClick: () => setLang(pair[0]),
                }, pair[1])))),
            h('div', { style: { height: 10 } }),
        h('div', { style: { display: tab === 'overview' ? 'block' : 'none' } },
          h(OverviewSection, { refreshKey, onOpenMistakes: () => setTab('mistakes'), onGoTab: (key) => setTab(key), t })),
        h('div', { style: { display: tab === 'feed' ? 'block' : 'none' } }, h(FeedTab, { refreshKey, t, onGoTab: (key) => setTab(key) })),
        h('div', { style: { display: tab === 'sprint' ? 'block' : 'none' } }, h(SprintTab, { refreshKey, onGoTab: (key) => setTab(key) })),
        h('div', { style: { display: tab === 'mistakes' ? 'block' : 'none' } },
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, 'API 不可用：' + error) : null,
        h('div', { style: styles.row },
          h(Stat, { label: '错题总数', value: String(counts.total), hint: '含已拆页的逐题记录' }),
          h(Stat, { label: '今日到期', value: String(counts.dueReview || 0), hint: '复习到期的错题' }),
          h(Stat, { label: '按科目', value: subjectText }),
          h(Stat, { label: '待识别', value: String((counts.byStatus && counts.byStatus.pending) || 0) }),
          h(Stat, {
            label: '页面挂载 beacon', value: mounted ? '已上报' : '未上报',
            hint: mounted ? '第 ' + mounted.count + ' 次 · ' + fmtTime(mounted.at) : 'POST /client/mount',
          })),
        h('div', { style: styles.toolbar },
          h('input', {
            style: styles.input, placeholder: '搜索题干 / 知识点（回车）', value: query,
            onChange: (event) => setQuery(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') runSearch() },
          }),
          h('button', { style: styles.buttonPrimary, onClick: runSearch }, '搜索'),
          appliedQuery !== '' ? h('button', { style: styles.button, onClick: () => { setQuery(''); setAppliedQuery(''); setNotice(''); load('', subject) } }, '清空') : null,
          h('select', { style: styles.select, value: subject, onChange: (event) => changeSubject(event.target.value) },
            h('option', { value: '' }, '全部科目'),
            ((health && health.subjects) || []).map(s => h('option', { key: s.key, value: s.key }, s.name))),
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 } },
            h('input', {
              type: 'checkbox',
              checked: statusFilter === 'pending',
              // 原生 checkbox 在深色主题里是黑块；这里自己画白底方块
              style: {
                appearance: 'none', WebkitAppearance: 'none', width: 15, height: 15, margin: 0,
                borderRadius: 4, cursor: 'pointer',
                border: '1px solid ' + (statusFilter === 'pending' ? '#1f6feb' : '#9aa4b2'),
                background: statusFilter === 'pending' ? '#1f6feb' : '#fff',
                boxShadow: statusFilter === 'pending' ? 'inset 0 0 0 3px #fff' : 'none',
              },
              onChange: (event) => {
                const value = event.target.checked ? 'pending' : ''
                setStatusFilter(value)
                load(appliedQuery, subject, value)
              },
            }),
            '只看待确认'),
          h('button', { style: styles.button, onClick: () => load(), disabled: busy }, busy ? '刷新中…' : '刷新'),
          h('div', { style: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 } },
            ['board', 'list'].map(kind => h('button', {
              key: kind,
              style: {
                border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
                background: mistakesView === kind ? '#fff' : 'transparent',
                color: mistakesView === kind ? '#11181C' : 'var(--hero-muted, #71717a)',
                fontWeight: mistakesView === kind ? 600 : 500,
                boxShadow: mistakesView === kind ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
              },
              onClick: () => setMistakesView(kind),
            }, kind === 'board' ? '看板' : '列表'))),

          h('span', { style: styles.muted }, roundTrip === null ? '' : 'health ' + roundTrip + ' ms' + (health ? ' · v' + health.version : ''))),
        notice ? h('div', { style: { ...styles.muted, marginBottom: 6 } }, notice) : null,
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, appliedQuery === '' ? '错题（最近 100 条）' : '搜索结果（' + ((list && list.items) || []).length + ' 条）'),
          h('div', { style: styles.legend },
            '判定口径：老师判错 = 图上有红叉或订正笔迹（就是这题你做错了，信老师）；AI 判错 = 图上没标记但我独立算出来和你不一样；做对 = 没标记且和我一致（默认不入错题本）；待确认 = 字迹或答案读不准；空白·不会 = 空着不会，入库时必须配解析。点任意一行看详情。'),
          !list || list.items.length === 0
            ? h('div', { style: styles.empty },
              appliedQuery !== '' ? '没搜到。换个关键词，或清空搜索看全部。'
                : '还没有逐题记录。流程：会话读页面图 → 按题框出裁题区 → POST /dsh-study/api/mistakes/split 生成逐题记录 → 回显确认。')
            : mistakesView === 'board'
              ? h('div', { className: 'dsh-board' }, (() => {
                const items = (list && list.items) || []
                const today = new Date().toLocaleDateString('sv')
                const bucketOf = (item) => item.status === 'pending' ? 'todo' : (item.review && item.review.nextAt && item.review.nextAt <= today ? 'due' : 'done')
                const columns = [
                  { key: 'todo', title: '待确认', hint: '还没回显或没确认入库' },
                  { key: 'due', title: '待复习', hint: '复习到期了' },
                  { key: 'done', title: '已完成', hint: '已入库，未到期' },
                ]
                const subjName = (key) => {
                  const found = ((health && health.subjects) || []).find(entry => entry.key === key)
                  return found ? found.name : (key || '—')
                }
                return columns.map(col => {
                  const columnItems = items.filter(item => bucketOf(item) === col.key)
                  return h('div', { key: col.key, style: { background: 'var(--hero-surface, #f4f4f5)', borderRadius: 16, padding: 12, minHeight: 140 } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, padding: '0 2px' } },
                      h('span', { style: { fontWeight: 650, fontSize: 13 } }, col.title),
                      h('span', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)' } }, String(columnItems.length))),
                    h('div', { style: { display: 'grid', gap: 8 } },
                      columnItems.length === 0
                        ? h('div', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)', padding: '10px 2px' } }, col.hint)
                        : columnItems.map(item => h('div', {
                          key: item.id,
                          className: 'dsh-board-card',
                          onClick: () => setSelected(item),
                          style: {
                            background: '#fff', border: '1px solid var(--hero-border, rgba(17,17,17,.08))',
                            borderRadius: 12, padding: '10px 12px', cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,.04)',
                          },
                        },
                        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' } },
                          h('span', { style: { fontSize: 11, fontWeight: 600, padding: '1px 8px', borderRadius: 999, background: 'var(--hero-primary-soft, #e6f1fe)', color: '#006FEE' } }, subjName(item.subject)),
                          h('span', { style: { fontSize: 11, color: VERDICT_COLOR[item.verdict] || '#71717a' } }, VERDICT_TEXT[item.verdict] || '待确认')),
                        h('div', {
                          style: {
                            fontSize: 13, lineHeight: 1.5, color: 'var(--hero-text, #11181C)',
                            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                          },
                        }, item.stem || '（只有题图）'),
                        h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)', marginTop: 6 } },
                          item.crop ? '已拆题' : '整页', ' · ',
                          item.review && item.review.nextAt ? '下次 ' + item.review.nextAt : '未安排复习')))
                    ))
                })
              })())
              : h('div', { style: { overflowX: 'auto' } },
              h('table', { style: { ...styles.table, minWidth: 560 } },
                h('thead', null, h('tr', null,
                  h('th', { style: styles.th }, '题图'),
                  h('th', { style: styles.th }, '题目'),
                  h('th', { style: styles.th }, '判定'),
                  h('th', { style: styles.th }, '复习'),
                  h('th', { style: styles.th }, '入库时间'))),
                h('tbody', null, list.items.map(item => h(MistakeRow, {
                  key: item.id, item, onOpen: setSelected, onReview: review,
                })))))),
        health && health.hostsSeen && health.hostsSeen.length > 0
          ? h('div', { style: { ...styles.muted, marginTop: 18 } }, '见过的 Host：' + health.hostsSeen.join(' , '))
          : null),
        h('div', { style: { display: tab === 'assessments' ? 'block' : 'none' } }, h(AssessmentsTab, { subjects: (health && health.subjects) || [] })),
        h('div', { style: { display: tab === 'papers' ? 'block' : 'none' } }, h(PapersTab, { subjects: (health && health.subjects) || [], refreshKey })),
        h('div', { style: { display: tab === 'plan' ? 'block' : 'none' } }, h(PlanTab, { refreshKey })),
        h('div', { style: { display: tab === 'words' ? 'block' : 'none' } }, h(WordsTab, {})),
        h('div', { style: { display: tab === 'resources' ? 'block' : 'none' } }, h(ResourcesTab, { subjects: (health && health.subjects) || [], refreshKey })),
        h('div', { style: { display: tab === 'bank' ? 'block' : 'none' } }, h(QuestionsTab, { subjects: (health && health.subjects) || [], refreshKey })),
        h('div', { style: { display: tab === 'practice' ? 'block' : 'none' } }, h(PracticeTab, { subjects: (health && health.subjects) || [], refreshKey })),
        h('div', { style: { display: tab === 'typing' ? 'block' : 'none' } }, h(TypingTab, { refreshKey, t })),
        h('div', { style: { display: tab === 'settings' ? 'block' : 'none' } }, h(SettingsTab, { refreshKey }))),
        selected
          ? h('div', {
            style: {
              position: 'fixed', top: 56, left: 236, right: 0, bottom: 0, zIndex: 60,
              background: '#f4f5f7', overflowY: 'auto', padding: '18px 22px 48px',
            },
          },
          h('div', {
            style: {
              maxWidth: 900, margin: '0 auto', background: 'var(--hero-content, #fff)',
              borderRadius: 16, padding: '18px 22px 28px', boxShadow: '0 1px 3px rgba(17,17,17,.06)',
            },
          }, h(DetailPanel, { item: selected, onClose: () => setSelected(null), onReview: review, onSave: save, onReset: resetReview, onEnsureL2: ensureL2, onSplit: splitFromPanel, onOpenSession: openInSession, onRemove: removeRecord })))
          : null))
    }

    function PanelIcon () {
      return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M4 5.5A1.5 1.5 0 0 1 5.5 4H11l2 2h5.5A1.5 1.5 0 0 1 20 7.5v10A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z' }),
        h('path', { d: 'M8 12h8M8 15h5' }))
    }

    module.exports.inject = ['slots']

    module.exports.apply = (ctx) => {
      const slots = ctx.slots ?? ctx.get?.('slots', false)
      if (!slots) {
        console.warn('[dsh-study] slots service unavailable; client page not mounted')
        return
      }
      ctx.effect(() => slots.inject('main', () => slots.register({
        name: 'main',
        key: PANEL_ID,
      }, StudyPageSafe)), 'dsh-study: main page')

      ctx.effect(() => slots.inject('sidebar.panellist', () => slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 30,
        label: () => '学习',
      }, PanelIcon)), 'dsh-study: panellist entry')
    }

    return module.exports
  },
})
