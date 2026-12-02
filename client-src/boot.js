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
const CLIENT_VERSION = '1.59.0'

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
      '.dsh-study-root :where(button,a,input,select,textarea,[tabindex]):focus-visible{outline:2px solid #006FEE;outline-offset:2px;border-radius:6px}',
      '.dsh-study-root [role="tab"]:focus-visible{outline-offset:-2px}',
      '@keyframes dsh-study-spin{to{transform:rotate(360deg)}}',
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
    // [[PART:crop-image]]
    // [[PART:review-text]]
    // [[PART:mistake-row]]
    // [[PART:crop-picker]]
    // [[PART:detail-panel]]
    // [[PART:overview]]
    function SectionTitle (props) {
      return h('div', { style: styles.sectionTitle }, props.children)
    }

    // P3-3：统一的加载 / 空态 / 错误组件（aria-live 提示，错误可重试）
    function LoadingBlock (props) {
      return h('div', {
        style: { ...styles.empty, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 },
        role: 'status',
        'aria-live': 'polite',
      },
      h('span', {
        'aria-hidden': 'true',
        style: {
          width: 14, height: 14, borderRadius: '50%',
          border: '2px solid rgba(0,111,238,.22)', borderTopColor: '#006FEE',
          display: 'inline-block', animation: 'dsh-study-spin .8s linear infinite',
        },
      }),
      h('span', null, props && props.label ? props.label : '加载中…'))
    }

    function EmptyBlock (props) {
      return h('div', { style: styles.empty, role: 'status' },
        h('div', null, props && props.text ? props.text : '暂无数据'),
        props && props.hint ? h('div', { style: { ...styles.muted, marginTop: 6 } }, props.hint) : null,
        props && props.action ? h('div', { style: { marginTop: 8 } }, props.action) : null)
    }

    function ErrorBlock (props) {
      return h('div', { style: { ...styles.error, display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }, role: 'alert' },
        h('span', null, props && props.text ? props.text : '加载失败'),
        props && props.onRetry
          ? h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: props.onRetry }, props.retryText || '重试')
          : null)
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
    // [[PART:profile-bar]]
    // [[PART:settings]]
    // [[PART:study-page]]
    // [[PART:panel-icon]]
