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
const CLIENT_VERSION = '1.88.0'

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

    // 批量导出：把 JSON 直接下载到本机（离线可用，不依赖服务端写文件）
    function downloadJson (filename, data) {
      try {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        return true
      } catch (error) {
        return false
      }
    }

    const STATUS_TEXT = { pending: '待识别', done: '已识别', 'needs-check': '待校对' }
    const STATUS_COLOR = { pending: 'var(--hero-warn)', done: 'var(--hero-success)', 'needs-check': 'var(--hero-danger)' }
    // SPEC 8.2 批改结论
    const VERDICT_TEXT = {
      'marked-wrong': '老师判错',
      'ai-wrong': 'AI 判错',
      correct: '做对',
      uncertain: '待确认',
      'blank-unknown': '空白·不会',
    }
    const VERDICT_COLOR = {
      'marked-wrong': 'var(--hero-danger)',
      'ai-wrong': 'var(--hero-warn)',
      correct: 'var(--hero-success)',
      uncertain: 'var(--hero-muted, #6b7280)',
      'blank-unknown': '#8b5cf6',
    }
    const SUBTYPE_TEXT = { unknown: '不会', time: '没时间', skip: '跳过' }
    // 数据里存英文键（SPEC 6.5 枚举），界面显示中文
    const TYPE_TEXT = { concept: '概念', calc: '计算', reading: '阅读', method: '方法', careless: '粗心' }
    const ERROR_TEXT = { concept: '概念不清', calc: '算错', reading: '读题错', method: '方法错', careless: '粗心', memorize: '记混/记不全', expression: '表达不规范', uncertain: '原因待确认' }
    const BORDER = '1px solid var(--hero-border, rgba(17,17,17,.14))'
// HeroUI 风格 token（primary #006FEE / radius 14 / Inter / soft shadow）
    const PAGE_CSS = [
      '.dsh-study-root *{box-sizing:border-box}',
      '.dsh-study-root, .dsh-study-panel{font-family:Inter,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '.dsh-study-root table{border-collapse:collapse}',
      '.dsh-study-root table tbody tr:hover{background:var(--hero-surface, #f4f4f5)}',
      '.dsh-study-root button:disabled{opacity:.5;cursor:default}',
      '.dsh-study-root input:focus,.dsh-study-root select:focus,.dsh-study-root textarea:focus{outline:2px solid color-mix(in srgb, var(--hero-primary, #006FEE) 30%, transparent);outline-offset:1px;border-color:var(--hero-primary, #006FEE)}',
      '.dsh-study-root :where(button,a,input,select,textarea,[tabindex]):focus-visible{outline:2px solid var(--hero-primary, #006FEE);outline-offset:2px;border-radius:6px}',
      '.dsh-study-root [role="tab"]:focus-visible{outline-offset:-2px}',
      '@keyframes dsh-study-spin{to{transform:rotate(360deg)}}',
      '.dsh-study-root button:hover:not(:disabled){border-color:color-mix(in srgb,var(--hero-primary) 55%,transparent)}',
      '.dsh-study-root button:active:not(:disabled){transform:translateY(.5px)}',
      '.dsh-study-root ::-webkit-scrollbar{width:10px;height:10px}',
      '.dsh-study-root ::-webkit-scrollbar-thumb{background:color-mix(in srgb, var(--hero-text, #11181C) 18%, transparent);border-radius:999px}',
      '.dsh-study-root ::-webkit-scrollbar-track{background:transparent}',
      '.dsh-study-layout{display:flex;gap:18px;align-items:flex-start}',
      '@media (max-width:1180px){.dsh-study-layout{gap:12px!important}.dsh-study-nav{flex-basis:152px!important;padding:10px 8px!important}.dsh-study-nav button{font-size:12.5px!important}}',
      '@media (max-width:980px){',
      '.dsh-study-layout{flex-direction:column!important}',
      '.dsh-study-nav{flex-basis:auto!important;width:100%!important;position:static!important;flex-direction:row!important;align-items:center!important;overflow-x:auto;padding:8px!important}',
      '.dsh-study-nav>div:first-child{min-width:96px;padding:0 8px!important}',
      '.dsh-study-nav>div[role="tablist"]{flex-direction:row!important;gap:4px;align-items:center}',
      '.dsh-study-nav>div[role="tablist"]>div{display:flex!important;flex-direction:row!important;gap:4px;margin-top:0!important}',
      '.dsh-study-nav>div[role="tablist"]>div>div[aria-hidden="true"]{display:none!important}',
      '.dsh-study-nav>div[role="tablist"] button{white-space:nowrap}',
      '.dsh-study-content{width:100%!important}',
      '.dsh-study-detail{left:0!important;top:0!important}',
      '}',
      '@media (max-width:900px){.dsh-board{grid-template-columns:1fr!important}.dsh-ui-modal{width:min(96vw,640px)!important}.dsh-ui-drawer{width:min(96vw,520px)!important}}',
      '.dsh-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}',
      '@media (max-width:900px){.dsh-board{grid-template-columns:1fr}}',
      '.dsh-board-card{transition:box-shadow .15s ease, transform .15s ease}',
      '.dsh-board-card:hover{box-shadow:0 6px 20px rgba(17,17,17,.10);transform:translateY(-1px)}',
      '.dsh-study-root table{min-width:520px}',
      '@media (max-width:760px){',
      '.dsh-study-root{flex-direction:column;padding:14px 14px 28px}',
      '.dsh-study-panel{width:100%!important;min-width:0!important;border-left:0!important;border-top:1px solid var(--hero-border,rgba(17,17,17,.08));max-height:62vh}',
      '.dsh-study-root h1{font-size:19px}',
      '}',
      '.dsh-ui-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--hero-border);background:var(--hero-content);color:var(--hero-text);border-radius:999px;padding:7px 16px;font-size:13px;font-weight:500;cursor:pointer;transition:background .12s ease,border-color .12s ease,box-shadow .12s ease,transform .12s ease,opacity .12s ease}',
      '.dsh-study-root .dsh-ui-btn:hover:not(:disabled){border-color:color-mix(in srgb,var(--hero-primary) 58%,var(--hero-border))}',
      '.dsh-study-root .dsh-ui-btn--ghost:hover:not(:disabled){border-color:color-mix(in srgb,var(--hero-primary) 32%,transparent);background:color-mix(in srgb,var(--hero-primary) 8%,transparent)}',
      '.dsh-study-root .dsh-ui-btn:focus-visible{outline:2px solid var(--hero-primary);outline-offset:2px;box-shadow:0 0 0 2px var(--hero-content)}',
      '.dsh-study-root .dsh-ui-btn:active:not(:disabled){transform:translateY(1px)}',
      '.dsh-ui-btn:disabled{opacity:.5;cursor:default}',
      '.dsh-ui-btn--primary{background:linear-gradient(180deg,color-mix(in srgb,var(--hero-primary) 86%,#fff) 0%,var(--hero-primary) 100%);border-color:color-mix(in srgb,var(--hero-primary) 90%,#000 10%);color:var(--hero-on-primary,#fff);box-shadow:0 1px 2px color-mix(in srgb,#000 14%,transparent),0 4px 14px color-mix(in srgb,var(--hero-primary) 28%,transparent)}',
      '.dsh-study-root .dsh-ui-btn--primary:hover:not(:disabled){border-color:color-mix(in srgb,var(--hero-primary) 94%,#000 6%)}',
      '.dsh-ui-btn--danger{background:var(--hero-content);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 35%,transparent);color:var(--dsw-alias-state-error-primary,#f31260)}',
      '.dsh-study-root .dsh-ui-btn--danger:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 62%,var(--hero-border));background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 7%,var(--hero-content))}',
      '.dsh-ui-btn--ghost{background:transparent;border-color:transparent}',
      '.dsh-ui-spinner{width:12px;height:12px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:dsh-study-spin .7s linear infinite;display:inline-block}',
      '.dsh-ui-input{width:100%;border:1px solid var(--hero-border);border-radius:10px;padding:8px 12px;font-size:13px;background:var(--hero-content);color:var(--hero-text);transition:border-color .12s ease,box-shadow .12s ease,background .12s ease,outline-color .12s ease}',
      '.dsh-ui-input:hover:not(:disabled){border-color:color-mix(in srgb,var(--hero-primary) 42%,var(--hero-border))}',
      '.dsh-study-root .dsh-ui-input:focus{outline:2px solid color-mix(in srgb,var(--hero-primary,#006FEE) 30%,transparent);outline-offset:1px;border-color:var(--hero-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--hero-primary,#006FEE) 16%,transparent)}',
      '.dsh-study-root .dsh-ui-input[aria-invalid="true"]{border-color:var(--dsw-alias-state-error-primary,#f31260)}',
      '.dsh-study-root .dsh-ui-input[aria-invalid="true"]:focus{outline:2px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 30%,transparent);outline-offset:1px;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 16%,transparent)}',
      '.dsh-ui-toasts{position:fixed;right:18px;bottom:18px;z-index:300;display:flex;flex-direction:column;gap:8px;width:min(360px,calc(100vw - 36px));pointer-events:none}',
      '@keyframes dsh-ui-toast-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}',
      '.dsh-ui-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid var(--hero-border);border-left:3px solid var(--hero-border);background:var(--hero-content);color:var(--hero-text);box-shadow:0 1px 2px color-mix(in srgb,#000 14%,transparent),0 8px 22px color-mix(in srgb,#000 16%,transparent),0 20px 44px color-mix(in srgb,#000 12%,transparent);font-size:13px;line-height:1.5;animation:dsh-ui-toast-in .15s ease-out both}',
      '.dsh-ui-toast--success{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a36a) 34%,var(--hero-border));border-left-color:var(--dsw-alias-state-success-primary,#16a36a);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a36a) 8%,var(--hero-content))}',
      '.dsh-ui-toast--error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 34%,var(--hero-border));border-left-color:var(--dsw-alias-state-error-primary,#f31260);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f31260) 8%,var(--hero-content))}',
      '.dsh-ui-toast--warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d98a19) 34%,var(--hero-border));border-left-color:var(--dsw-alias-state-warn-primary,#d98a19);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d98a19) 8%,var(--hero-content))}',
      '.dsh-ui-toast--info{border-left-color:var(--hero-primary);background:color-mix(in srgb,var(--hero-primary) 7%,var(--hero-content))}',
      '@media (prefers-reduced-motion: reduce){.dsh-ui-toast{animation:none}}',
      '.dsh-ui-toast__text{flex:1 1 auto;word-break:break-word}',
      '.dsh-ui-toast__action,.dsh-ui-toast__close{border:0;background:transparent;color:var(--hero-primary);cursor:pointer;font-size:12px;padding:2px 4px}',
      '.dsh-ui-toast__close{color:var(--hero-muted);font-size:16px;line-height:1}',
      '.dsh-ui-overlay{position:fixed;inset:0;z-index:290;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(9,9,11,.45)}',
      '.dsh-ui-modal{display:flex;flex-direction:column;max-height:86vh;overflow:hidden;background:var(--hero-content);color:var(--hero-text);border:1px solid var(--hero-border);border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.35)}',
      '.dsh-ui-modal__head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--hero-border)}',
      '.dsh-ui-modal__body{padding:16px;overflow:auto;font-size:13px;line-height:1.7}',
      '.dsh-ui-modal__foot{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:1px solid var(--hero-border)}',
      '.dsh-ui-modal__close{border:0;background:transparent;color:var(--hero-muted);font-size:20px;line-height:1;padding:2px 6px;cursor:pointer}',
      '.dsh-ui-overlay--drawer{align-items:stretch;justify-content:flex-end;padding:0}',
      '.dsh-ui-drawer{display:flex;flex-direction:column;width:min(520px,94vw);background:var(--hero-content);color:var(--hero-text);border-left:1px solid var(--hero-border);box-shadow:-18px 0 50px rgba(0,0,0,.35)}',
      '.dsh-cmd-overlay{position:fixed;inset:0;z-index:300;display:flex;align-items:flex-start;justify-content:center;padding:10vh 16px 16px;background:rgba(9,9,11,.45)}',
      '.dsh-cmd{display:flex;flex-direction:column;width:min(680px,96vw);max-height:70vh;overflow:hidden;background:var(--hero-content);color:var(--hero-text);border:1px solid var(--hero-border);border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.4)}',
      '.dsh-cmd__input{border:0;border-bottom:1px solid var(--hero-border);background:transparent;color:inherit;font-size:15px;padding:14px 16px;outline:none}',
      '.dsh-cmd__list{overflow:auto;padding:6px}',
      '.dsh-cmd__group{padding:8px 10px 4px;font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:var(--hero-muted)}',
      '.dsh-cmd__item{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:0;background:transparent;color:inherit;padding:8px 10px;border-radius:10px;cursor:pointer;font-size:13px}',
      '.dsh-cmd__item--active{background:var(--hero-surface)}',
      '.dsh-cmd__meta{margin-left:auto;font-size:11px;color:var(--hero-muted);white-space:nowrap}',
      '.dsh-cmd__empty{padding:18px 12px;font-size:12.5px;color:var(--hero-muted)}',
      '.dsh-cmd__foot{display:flex;gap:14px;align-items:center;border-top:1px solid var(--hero-border);padding:8px 12px;font-size:11px;color:var(--hero-muted)}',
      '.dsh-cmd__kbd{border:1px solid var(--hero-border);border-radius:6px;padding:1px 6px;font-size:10.5px}',
      // ROI 3：侧栏折叠（仅 >980px 生效；≤980px 是顶部横向页签条，按钮隐藏、折叠态不改变布局）
      '.dsh-study-nav__head{display:flex;align-items:flex-start;justify-content:space-between;gap:6px}',
      '.dsh-study-nav__toggle{flex:0 0 auto;white-space:nowrap}',
      '.dsh-study-nav__badge{display:none}',
      '@media (max-width:980px){.dsh-study-nav__toggle{display:none!important}}',
      '@media (min-width:981px){',
      '.dsh-study-nav--collapsed{flex-basis:64px!important;width:64px!important;padding:10px 6px!important;gap:4px!important}',
      '.dsh-study-nav--collapsed .dsh-study-nav__head{justify-content:center!important;padding:0 0 6px!important}',
      '.dsh-study-nav--collapsed .dsh-study-nav__brand{display:none!important}',
      '.dsh-study-nav--collapsed .dsh-study-nav__group-title{display:none!important}',
      '.dsh-study-nav--collapsed .dsh-study-nav__toggle{padding:2px 4px!important;font-size:11px!important}',
      '.dsh-study-nav--collapsed .dsh-study-nav__label{display:none!important}',
      '.dsh-study-nav--collapsed .dsh-study-nav__badge{display:inline-flex!important;align-items:center;justify-content:center;width:100%;height:34px;padding:0 2px;font-size:11px;font-weight:650;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.2px}',
      '.dsh-study-nav--collapsed [role="tab"]{padding:0!important;height:34px;min-height:34px;justify-content:center!important;text-align:center!important;border-radius:10px!important}',
      '.dsh-study-nav--collapsed [role="tablist"]{gap:3px!important}',
      '.dsh-study-nav--collapsed [role="tablist"]>div+div{margin-top:6px!important;padding-top:6px;border-top:1px solid var(--hero-border, rgba(17,17,17,.08))}',
      '}',
      '@media (prefers-reduced-motion: reduce){.dsh-study-root *{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}}',
    ].join('')

    const styles = {
      // 字体与文字色必须挂在 shell 上：详情栏是 shell 的兄弟，不在 root 里，
      // 只给 root 设 color 会让右栏继承到主题的浅色文字，白底白字看不见。
      shell: {
        display: 'flex', height: '100%', minHeight: 0,
        background: 'var(--dsw-alias-bg-base, #f7f7f8)', color: 'var(--dsw-alias-label-primary, #11181C)',
        colorScheme: 'light dark',
        font: '14px/1.6 Inter, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        // 设计 token：优先跟随宿主主题（浅/深自动），fallback 保持现有浅色
        '--hero-primary': 'var(--dsw-alias-brand-primary, #006FEE)',
        '--hero-primary-soft': 'color-mix(in srgb, var(--dsw-alias-brand-primary, #006FEE) 12%, transparent)',
        '--hero-content': 'var(--dsw-alias-bg-layer-1, #ffffff)',
        '--hero-surface': 'var(--dsw-alias-bg-layer-2, #f4f4f5)',
        '--hero-border': 'var(--dsw-alias-border-l1, rgba(17,17,17,.10))',
        '--hero-text': 'var(--dsw-alias-label-primary, #11181C)',
        '--hero-muted': 'var(--dsw-alias-label-secondary, #71717a)',
        '--hero-on-primary': 'var(--dsw-alias-bg-base, #fff)',
        '--hero-success': 'var(--dsw-alias-state-success-primary, #15803d)',
        '--hero-warn': 'var(--dsw-alias-state-warn-primary, #b45309)',
        '--hero-danger': 'var(--dsw-alias-state-error-primary, #b91c1c)',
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
      sub: { fontSize: 12, opacity: 0.78 },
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
      button: { border: '1px solid var(--hero-border, rgba(17,17,17,.12))', background: 'var(--hero-content, #fff)', color: 'var(--hero-text, #3f3f46)', borderRadius: 999, padding: '7px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 500, transition: 'background .15s ease' },
      buttonPrimary: { border: '1px solid var(--hero-primary, #006FEE)', background: 'var(--hero-primary, #006FEE)', color: 'var(--hero-on-primary, #fff)', borderRadius: 999, padding: '7px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 600, transition: 'background .15s ease' },
      section: {
        marginTop: 18, background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))',
        borderRadius: 'var(--hero-radius, 14px)', padding: '18px 20px', boxShadow: 'var(--hero-shadow, 0 1px 2px rgba(0,0,0,.04))',
      },
      tabBar: {
        display: 'inline-flex', gap: 2, flexWrap: 'wrap', position: 'sticky', top: 0, zIndex: 4,
        padding: 4, margin: '4px 0 12px', background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999,
      },
      sectionTitle: { fontSize: 16, fontWeight: 650, marginBottom: 10, letterSpacing: -0.2 },
      legend: { fontSize: 12, color: 'color-mix(in srgb, var(--hero-text, #11181C) 80%, transparent)', margin: '0 0 12px', lineHeight: 1.7 },
      table: { width: '100%', borderCollapse: 'collapse' },
      th: { textAlign: 'left', fontSize: 12, fontWeight: 600, color: 'var(--hero-muted, #71717a)', padding: '10px 8px', borderBottom: '1px solid var(--hero-border, rgba(17,17,17,.08))', background: 'var(--hero-content, #fff)', position: 'sticky', top: 0, zIndex: 1 },
      td: { padding: '10px 8px', borderBottom: '1px solid var(--hero-border, #f1f3f6)', verticalAlign: 'top' },
      pill: { display: 'inline-block', padding: '1px 8px', borderRadius: 999, fontSize: 12, border: '1px solid currentColor' },
      danger: { border: '1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #f31260) 32%, transparent)', background: 'var(--hero-content, #fff)', color: 'var(--dsw-alias-state-error-primary, #f31260)', borderRadius: 999, padding: '7px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 500 },
      muted: { fontSize: 12, opacity: 0.8 },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
      empty: { border: '1px dashed var(--hero-border, rgba(17,17,17,.14))', borderRadius: 'var(--hero-radius, 14px)', padding: '28px 20px', fontSize: 13, color: 'var(--hero-muted, #71717a)', textAlign: 'center', background: 'var(--hero-surface, #f4f4f5)' },
      error: { border: '1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #f31260) 30%, transparent)', background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary, #f31260) 8%, var(--hero-content, #fff))', color: 'var(--dsw-alias-state-error-primary, #c20e4d)', borderRadius: 'var(--hero-radius-sm, 12px)', padding: '10px 12px', fontSize: 13 },
      // 详情是「在流」的右栏，不是 fixed 浮层：既不压窗口按钮，也不和表格重叠
      panel: {
        flex: '1 1 auto', width: '100%', minWidth: 0,
        background: 'transparent', color: 'var(--hero-text, #11181C)',
        padding: 0,
      },
      panelHead: {
        position: 'sticky', top: 0, zIndex: 1, display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', background: 'var(--hero-content, #fff)', padding: '2px 0 8px',
      },
      drawerTitle: { fontSize: 15, fontWeight: 700, margin: 0 },
      kv: { display: 'grid', gridTemplateColumns: '76px 1fr', gap: '6px 10px', fontSize: 13, marginTop: 10 },
      key: { opacity: 0.6 },
      // 列表分组（科目 → 知识点）：题库 / 错题列表 / 资料共用
      groupSwitch: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 },
      groupSwitchIdle: { border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer', background: 'transparent', color: 'var(--hero-muted, #71717a)', fontWeight: 500 },
      groupSwitchActive: { border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer', background: 'var(--hero-content, #fff)', color: 'var(--hero-text, #11181C)', fontWeight: 600, boxShadow: '0 1px 2px rgba(0,0,0,.08)' },
      groupCell: { padding: 0, background: 'var(--hero-surface, #f4f4f5)', borderBottom: '1px solid var(--hero-border, rgba(17,17,17,.08))' },
      groupBar: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '7px 10px' },
      groupToggle: { border: '1px solid transparent', background: 'transparent', color: 'var(--hero-text, #11181C)', font: 'inherit', fontSize: 13, fontWeight: 650, cursor: 'pointer', padding: '1px 2px', textAlign: 'left', borderRadius: 8 },
      groupCount: { fontSize: 12, color: 'var(--hero-muted, #71717a)', fontVariantNumeric: 'tabular-nums' },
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
          border: '2px solid color-mix(in srgb, var(--hero-primary) 25%, transparent)', borderTopColor: 'var(--hero-primary)',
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

    // ── 列表分组：科目 → 知识点（题库 / 错题列表 / 资料共用）──────────────
    // 只做前端归类：不改服务端接口与数据结构，列表数据原样保留、操作不变。
    const GROUP_VIEW_STORAGE = {
      questions: 'dsh-study-view-questions',
      mistakes: 'dsh-study-view-mistakes',
      resources: 'dsh-study-view-resources',
    }
    const GROUP_POINT_EMPTY = '未标注知识点'
    const GROUP_SUBJECT_EMPTY = '未分科目'

    /** 读取用户上次选的列表视图（grouped|flat）；读不到按默认分组。 */
    function readGroupView (page) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return 'grouped'
        const saved = window.localStorage.getItem(GROUP_VIEW_STORAGE[page] || '')
        return saved === 'flat' || saved === 'grouped' ? saved : 'grouped'
      } catch { return 'grouped' }
    }

    /** 记住列表视图选择（隐私模式 / 禁用 localStorage 时静默忽略）。 */
    function writeGroupView (page, value) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(GROUP_VIEW_STORAGE[page] || '', value === 'flat' ? 'flat' : 'grouped')
      } catch { /* 忽略 */ }
    }

    /** 去换行 / 连续空白：列表行只显示一行文本。 */
    function oneLineText (value) {
      return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim()
    }

    /** 单行截断：超过 max 字加「…」，max 默认 80。 */
    function clippedText (value, max) {
      const text = oneLineText(value)
      const limit = Number(max) > 0 ? Number(max) : 80
      return text.length > limit ? text.slice(0, limit) + '…' : text
    }

    /** 代码类题干：含 #include 或原本带换行（避免大段代码把列表撑乱）。 */
    function isCodeStem (stem) {
      const text = String(stem === null || stem === undefined ? '' : stem)
      return text.indexOf('#include') >= 0 || text.indexOf('\n') >= 0 || text.indexOf('\r') >= 0
    }

    /** 题库列表题干预览：代码题只留首行 + 提示；其余去换行并 80 字截断。 */
    function stemPreview (stem) {
      if (isCodeStem(stem)) {
        const firstLine = String(stem).split(/\r?\n/)[0] || ''
        return clippedText(firstLine, 80) + '（代码题，点详情查看）'
      }
      return clippedText(stem, 80)
    }

    /**
     * 按「科目 → 知识点」分桶。
     * - 科目顺序 = props.subjects 的 key 顺序；不在 subjects 里的科目排在后面并按名称排序；
     * - 知识点按中文 localeCompare 排序，空 point 归「未标注知识点」并放最后；
     * - pointOf 可覆盖取知识点的方式（资料用 points[0]），默认取 item.point。
     */
    function groupedCatalog (items, subjects, pointOf, chapterOf) {
      const list = Array.isArray(items) ? items : []
      const subjectList = Array.isArray(subjects) ? subjects : []
      const order = new Map()
      const names = new Map()
      subjectList.forEach((entry, index) => {
        if (!entry || entry.key === null || entry.key === undefined) return
        order.set(String(entry.key), index)
        names.set(String(entry.key), entry.name || String(entry.key))
      })
      const pickPoint = typeof pointOf === "function" ? pointOf : (item => item && item.point)
      const pickChapter = typeof chapterOf === "function" ? chapterOf : (item => item && item.chapter)
      const buckets = new Map()
      list.forEach(item => {
        const subjectKey = item && item.subject !== null && item.subject !== undefined ? String(item.subject) : ""
        const rawChapter = pickChapter(item)
        const chapter = rawChapter === null || rawChapter === undefined ? "" : String(rawChapter).trim()
        const rawPoint = pickPoint(item)
        const point = rawPoint === null || rawPoint === undefined ? "" : String(rawPoint).trim()
        if (!buckets.has(subjectKey)) buckets.set(subjectKey, new Map())
        const chapterMap = buckets.get(subjectKey)
        if (!chapterMap.has(chapter)) chapterMap.set(chapter, new Map())
        const pointMap = chapterMap.get(chapter)
        if (!pointMap.has(point)) pointMap.set(point, [])
        pointMap.get(point).push(item)
      })
      const subjectKeys = Array.from(buckets.keys()).sort((a, b) => {
        const rankA = order.has(a) ? order.get(a) : Number.MAX_SAFE_INTEGER
        const rankB = order.has(b) ? order.get(b) : Number.MAX_SAFE_INTEGER
        if (rankA !== rankB) return rankA - rankB
        return a.localeCompare(b, "zh")
      })
      const groups = []
      subjectKeys.forEach(subjectKey => {
        const chapterMap = buckets.get(subjectKey)
        const chapterKeys = Array.from(chapterMap.keys()).sort((a, b) => {
          if (a === "") return 1
          if (b === "") return -1
          return a.localeCompare(b, "zh")
        })
        chapterKeys.forEach(chapter => {
          const pointMap = chapterMap.get(chapter)
          const points = Array.from(pointMap.keys()).sort((a, b) => {
            if (a === "") return 1
            if (b === "") return -1
            return a.localeCompare(b, "zh")
          })
          points.forEach(point => {
            groups.push({
              key: subjectKey + "\u0001" + chapter + "\u0001" + point,
              subjectKey,
              subjectName: names.get(subjectKey) || subjectKey || GROUP_SUBJECT_EMPTY,
              chapter,
              chapterLabel: chapter || "未分章",
              point,
              pointLabel: point || GROUP_POINT_EMPTY,
              items: pointMap.get(point),
            })
          })
        })
      })
      return groups
    }

    /** 「分组 / 平铺」切换按钮（三个列表页共用）。 */
    function GroupViewSwitch (props) {
      const value = props.value === 'flat' ? 'flat' : 'grouped'
      return h('div', { style: styles.groupSwitch, role: 'group', 'aria-label': props.label || '列表视图' },
        [['grouped', '分组'], ['flat', '平铺']].map(option => h('button', {
          key: option[0],
          type: 'button',
          'aria-pressed': value === option[0] ? 'true' : 'false',
          style: value === option[0] ? styles.groupSwitchActive : styles.groupSwitchIdle,
          onClick: () => { if (typeof props.onChange === 'function') props.onChange(option[0]) },
        }, option[1])))
    }

    /** 全局折叠开关：任一组展开时显示「全部收起」，全部收起后显示「全部展开」。 */
    function GroupAllToggle (props) {
      const groups = Array.isArray(props.groups) ? props.groups.filter(Boolean) : []
      if (groups.length === 0) return null
      const collapsed = props.collapsed && typeof props.collapsed === 'object' ? props.collapsed : {}
      const anyExpanded = groups.some(group => !collapsed[group.key])
      return h('button', {
        type: 'button',
        style: { ...(props.style || styles.button), padding: '2px 10px', fontSize: 12 },
        'aria-label': anyExpanded ? '全部收起所有分组' : '全部展开所有分组',
        title: anyExpanded ? '一键收起全部 ' + groups.length + ' 个分组' : '一键展开全部 ' + groups.length + ' 个分组',
        onClick: () => {
          if (typeof props.onChange !== 'function') return
          if (anyExpanded) {
            const next = {}
            groups.forEach(group => { next[group.key] = true })
            props.onChange(next)
          } else {
            props.onChange({})
          }
        },
      }, anyExpanded ? '全部收起' : '全部展开')
    }

    // 折叠状态跨刷新记忆：按页面键存 localStorage（不写服务端）
    function readCollapsedGroups (pageKey) {
      try {
        const raw = localStorage.getItem('dsh-study-collapsed-' + pageKey)
        const parsed = raw ? JSON.parse(raw) : {}
        return parsed && typeof parsed === 'object' ? parsed : {}
      } catch { return {} }
    }

    function writeCollapsedGroups (pageKey, value) {
      try { localStorage.setItem('dsh-study-collapsed-' + pageKey, JSON.stringify(value || {})) } catch { /* 隐私模式忽略 */ }
    }

    /** 「收起其他」：收起除 keepKey 外的所有组（并展开 keepKey）。 */
    function collapsedOthers (groups, keepKey) {
      const next = {}
      ;(Array.isArray(groups) ? groups : []).forEach(group => { if (group) next[group.key] = group.key !== keepKey })
      return next
    }

    /** 组头右侧的「收起其他」小按钮。 */
    function GroupOtherButton (props) {
      return h('button', {
        type: 'button',
        style: { ...styles.button, padding: '2px 8px', fontSize: 11 },
        title: '收起其他分组，只看这一组',
        onClick: props.onClick,
      }, '收起其他')
    }

    /** 组头：科目名 · 知识点 + 计数；点它就折叠 / 展开。 */
    function GroupBar (props) {
      const group = props.group || { subjectName: '', pointLabel: '', items: [] }
      const collapsed = props.collapsed === true
      const parts = [group.subjectName || '']
      if (!props.hideEmpty || group.chapter) parts.push(group.chapterLabel || group.chapter || '')
      if (!props.hideEmpty || group.point) parts.push(group.pointLabel || group.point || '')
      const label = parts.filter(Boolean).join(' · ')
      return h('div', { className: 'dsh-study-group', style: styles.groupBar },
        h('button', {
          type: 'button',
          className: 'dsh-study-group__toggle',
          style: styles.groupToggle,
          'aria-expanded': collapsed ? 'false' : 'true',
          title: collapsed ? '展开本组' : '折叠本组',
          onClick: () => { if (typeof props.onToggle === 'function') props.onToggle() },
        }, (collapsed ? '▸ ' : '▾ ') + label),
        h('span', { style: styles.groupCount }, String((group.items || []).length) + (props.unit || '')),
        props.extra || null)
    }

    /** 表格里的组头行（colSpan 撑满当前表的列数）。 */
    function GroupTableRow (props) {
      return h('tr', { key: 'group:' + (props.group && props.group.key), className: 'dsh-study-group-row' },
        h('td', { colSpan: props.colSpan, style: styles.groupCell },
          h(GroupBar, { group: props.group, collapsed: props.collapsed, onToggle: props.onToggle, unit: props.unit, extra: props.extra, hideEmpty: props.hideEmpty })))
    }

    /** 把分组摊平成 <tbody> 子节点；折叠的组只出组头。 */
    function groupedTableNodes (props) {
      const nodes = []
      const groups = Array.isArray(props.groups) ? props.groups : []
      groups.forEach(group => {
        const collapsed = !!(props.collapsed && props.collapsed[group.key])
        nodes.push(h(GroupTableRow, {
          key: 'group:' + group.key,
          group,
          colSpan: props.colSpan,
          collapsed,
          unit: props.unit,
          extra: typeof props.extraFor === 'function' ? props.extraFor(group) : null,
          onToggle: () => { if (typeof props.onToggle === 'function') props.onToggle(group.key) },
        }))
        if (!collapsed) group.items.forEach(item => nodes.push(props.rowFor(item)))
      })
      return nodes
    }

    // ── 设计系统基础组件（v1.64）────────────────────────────
    // Button / Input / Toast：统一 token、状态与键盘行为；页面逐步迁移。
    function Button (props) {
      const variant = props.variant || 'secondary'
      const className = ['dsh-ui-btn', variant !== 'secondary' ? 'dsh-ui-btn--' + variant : '', props.className || ''].filter(Boolean).join(' ')
      return h('button', {
        type: props.type || 'button',
        className,
        disabled: props.disabled === true || props.loading === true,
        onClick: props.onClick,
        title: props.title,
        'aria-busy': props.loading ? 'true' : undefined,
        style: props.style,
      },
      props.loading ? h('span', { className: 'dsh-ui-spinner', 'aria-hidden': 'true' }) : null,
      props.children)
    }

    function Input (props) {
      const { invalid, className, ...rest } = props
      return h('input', {
        ...rest,
        className: ['dsh-ui-input', className || ''].filter(Boolean).join(' '),
        'aria-invalid': invalid === true ? 'true' : undefined,
      })
    }

    const toastBus = { items: [], listeners: new Set(), seq: 0 }
    function notify (kind, text, options) {
      const item = {
        id: ++toastBus.seq,
        kind: kind || 'info',
        text: String(text || ''),
        action: options && options.action ? options.action : null,
        duration: options && Number.isFinite(options.duration) ? options.duration : 4200,
      }
      toastBus.items = toastBus.items.concat(item).slice(-4)
      toastBus.listeners.forEach(listener => listener(toastBus.items))
      if (item.duration > 0) setTimeout(() => dismissToast(item.id), item.duration)
      return item.id
    }
    function dismissToast (id) {
      toastBus.items = toastBus.items.filter(item => item.id !== id)
      toastBus.listeners.forEach(listener => listener(toastBus.items))
    }
    function ToastHost () {
      const [items, setItems] = useState(toastBus.items)
      useEffect(() => {
        const listener = next => setItems(next)
        toastBus.listeners.add(listener)
        return () => { toastBus.listeners.delete(listener) }
      }, [])
      if (items.length === 0) return null
      return h('div', { className: 'dsh-ui-toasts', role: 'status', 'aria-live': 'polite' },
        items.map(item => h('div', { key: item.id, className: 'dsh-ui-toast dsh-ui-toast--' + item.kind },
          h('span', { className: 'dsh-ui-toast__text' }, item.text),
          item.action
            ? h('button', {
              className: 'dsh-ui-toast__action',
              onClick: () => { try { item.action.onClick() } finally { dismissToast(item.id) } },
            }, item.action.label)
            : null,
          h('button', { className: 'dsh-ui-toast__close', 'aria-label': '关闭通知', onClick: () => dismissToast(item.id) }, '×'))))
    }

    // ── Modal / Drawer（v1.65，自研；Esc 关闭、点遮罩关闭、标题栏可读）──
    function Modal (props) {
      const open = props.open === true
      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape' && typeof props.onClose === 'function') { event.preventDefault(); props.onClose() } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open, props.onClose])
      if (!open) return null
      return h('div', { className: 'dsh-ui-overlay', onClick: typeof props.onClose === 'function' ? props.onClose : undefined, role: 'presentation' },
        h('div', {
          className: 'dsh-ui-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title || '对话框',
          style: { width: 'min(' + (Number(props.width) || 720) + 'px, 94vw)' },
          onClick: (event) => event.stopPropagation(),
        },
        h('div', { className: 'dsh-ui-modal__head' },
          h('strong', null, props.title || ''),
          h('button', { className: 'dsh-ui-modal__close', 'aria-label': '关闭', onClick: props.onClose }, '×')),
        h('div', { className: 'dsh-ui-modal__body' }, props.children),
        props.footer ? h('div', { className: 'dsh-ui-modal__foot' }, props.footer) : null))
    }

    function Drawer (props) {
      const open = props.open === true
      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape' && typeof props.onClose === 'function') { event.preventDefault(); props.onClose() } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open, props.onClose])
      if (!open) return null
      return h('div', { className: 'dsh-ui-overlay dsh-ui-overlay--drawer', onClick: typeof props.onClose === 'function' ? props.onClose : undefined, role: 'presentation' },
        h('div', {
          className: 'dsh-ui-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title || '详情',
          onClick: (event) => event.stopPropagation(),
        },
        h('div', { className: 'dsh-ui-modal__head' },
          h('strong', null, props.title || ''),
          h('button', { className: 'dsh-ui-modal__close', 'aria-label': '关闭', onClick: props.onClose }, '×')),
        h('div', { className: 'dsh-ui-modal__body' }, props.children),
        props.footer ? h('div', { className: 'dsh-ui-modal__foot' }, props.footer) : null))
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
    // [[PART:command-palette]]
    // [[PART:import-center]]
    // [[PART:retest]]
    // [[PART:focus]]
    // [[PART:today]]
    // [[PART:inbox]]
    // [[PART:mock]]
    // [[PART:study-page]]
    // [[PART:panel-icon]]
