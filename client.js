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
    function CropImg (props) {
      const item = props.item
      const size = props.size || 84
      const src = api(API + '/media?path=' + encodeURIComponent(item.file))
      const crop = item.crop
      const rotation = (((Number(item.rotation) || 0) % 360) + 360) % 360
      const box = { borderRadius: 8, border: BORDER, background: 'var(--hero-content, #fff)' }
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
          style: { ...box, maxWidth: size, maxHeight: size, objectFit: 'contain', background: 'var(--hero-content, #fff)' },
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
      const selectionMode = props.selectionMode === true
      const selected = selectionMode && Array.isArray(props.selectedIds) && props.selectedIds.includes(item.id)
      return h('tr', { style: { cursor: 'pointer' }, onClick: () => (selectionMode ? props.onToggle(item) : props.onOpen(item)) },
        selectionMode
          ? h('td', { style: { ...styles.td, width: 34 } },
            h('input', { type: 'checkbox', checked: selected, onChange: () => props.onToggle(item) }))
          : null,
        h('td', { style: { ...styles.td, width: 96 } }, h(CropImg, { item, size: 84 })),
        h('td', { style: styles.td },
          h('div', { style: { fontWeight: 600 } }, item.stem || '（未识别：等会话转录题干）'),
          h('div', { style: styles.muted },
            [item.point ? '知识点：' + item.point : null, item.type ? '题型：' + (TYPE_TEXT[item.type] || item.type) : null, item.crop ? '裁题区' : '整页'].filter(Boolean).join(' · ')),
          h('div', { style: styles.mono }, item.id + '  ' + item.file)),
        h('td', { style: { ...styles.td, width: 120 } },
          h('span', { style: { ...styles.pill, color: VERDICT_COLOR[item.verdict] || 'var(--hero-text, #444)' } }, VERDICT_TEXT[item.verdict] || '待确认'),
          item.subtype ? h('div', { style: styles.muted }, SUBTYPE_TEXT[item.subtype] || item.subtype) : null,
          h('div', { style: { ...styles.muted, marginTop: 2 } }, STATUS_TEXT[status] || status)),
        h('td', { style: { ...styles.td, width: 130 } },
          h('span', { style: { fontSize: 12, color: review.overdue ? 'var(--hero-danger)' : 'inherit', opacity: review.overdue ? 1 : 0.7 } }, review.text),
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
      const [explainMode, setExplainMode] = useState('full')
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
          sourceNote: (item.source && item.source.note) || '',
          verdict: item.verdict || 'uncertain',
          type: item.type || '',
          errorReason: item.errorReason || '',
        })
        setEditing(true)
      }
      const loadExplain = async (mode) => {
        setExplainMode(mode)
        setExplain(null)
        try {
          const suffix = mode === 'guide' ? '&hint=1' : ''
          const result = await getJson(API + '/mistakes/explain?id=' + encodeURIComponent(item.id) + suffix)
          setExplain(result)
        } catch (err) {
          setExplain({ error: err && err.message ? err.message : String(err) })
        }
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
          h('span', { style: { ...styles.pill, color: VERDICT_COLOR[item.verdict] || 'var(--hero-text, #444)' } }, VERDICT_TEXT[item.verdict] || '待确认'),
          h('span', { style: { ...styles.pill, color: STATUS_COLOR[item.status] || 'var(--hero-text, #444)' } }, STATUS_TEXT[item.status] || item.status),
          item.gradedBy ? h('span', { style: styles.muted }, '判定来源：' + item.gradedBy) : null),
        editing
          ? h('div', null,
            editor('题干', 'stem', true),
            editor('你的答案', 'studentAnswer', false),
            editor('正确答案', 'rightAnswer', true),
            editor('解析', 'analysis', true),
            editor('知识点', 'point', false),
            editor('来源说明', 'sourceNote', false),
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
              field('来源说明', item.source && item.source.note), 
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
                    h('div', { style: { fontWeight: 650, marginBottom: 4 } }, (explainMode === 'guide' ? '引导模式 · ' : explainMode === 'variant' ? '变式模式 · ' : '讲解模式 · ') + (explain.line || '')),
                    explain.reason ? h('div', { style: styles.muted }, explain.reason) : null,
                    explainMode !== 'variant' ? h('div', { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' } },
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
                      }, '提示 ' + level))) : null,
                    explainMode !== 'variant' && explain.hints && explain.hints.length > 0 && explain.hintLevel > 0
                      ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } },
                        explain.hints.slice(0, explain.hintLevel).map((hint, index) => h('li', { key: index, style: { marginBottom: 4 } }, hint)))
                      : null,
                    explainMode === 'full' && explain.steps && explain.steps.length > 0
                      ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } }, explain.steps.map((step, index) => h('li', { key: index }, step)))
                      : null,
                    explainMode !== 'guide' && explain.variants && explain.variants.length > 0
                      ? h('div', { style: { marginTop: 8 } },
                        h('div', { style: { fontWeight: 600 } }, '同知识点变式题（题库）'),
                        explain.variants.map(variant => h('div', { key: variant.id, style: { ...styles.muted, marginTop: 2 } }, '· ' + variant.stem + (variant.kind ? '（' + variant.kind + '）' : ''))))
                      : null,
                    explainMode === 'full' && explain.cards && explain.cards.length > 0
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
                  : ' · 点下方「讲透它 / 引导我 / 只出变式」可在本地展开（不跳会话）'),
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
              h('button', { style: styles.button, onClick: () => loadExplain('full') }, '讲透它'),
              h('button', { style: styles.button, onClick: () => loadExplain('guide') }, '引导我'),
              h('button', { style: styles.button, onClick: () => loadExplain('variant') }, '只出变式'),
              h('button', { style: styles.danger, onClick: confirmThen('确定删除这条错题？删除后不可撤销。', () => props.onRemove('mistakes', item.id)) }, '删除'),
              item.crop
                ? h('span', { style: styles.muted }, '（裁题区不支持旋转，需重新拆分）')
                : h('button', { style: styles.button, onClick: () => props.onSave(item, { rotation: (rotation + 90) % 360 }) }, '旋转 90°' + (rotation === 0 ? '' : '（当前 ' + rotation + '°）')))))
    }

    const SUBJECT_STATUS_TEXT = { 'not-started': '未开始', learning: '进行中', done: '已过完' }
    const SUBJECT_STATUS_COLOR = { 'not-started': 'var(--hero-muted, #6b7280)', learning: 'var(--hero-warn)', done: 'var(--hero-success)' }

    /** 总览（SPEC 5.1）：倒计时 + 阶段、四科进度、门槛、今日到期、最近动态。 */
    function OverviewSection (props) {
      const [view, setView] = useState(null)
      const [tasks, setTasks] = useState(null)
      const [mastery, setMastery] = useState(null)
      const [modules, setModules] = useState(null)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState(null)
      const [editing, setEditing] = useState('')
      const [draft, setDraft] = useState({ chapter: '', status: 'not-started' })
      const [saving, setSaving] = useState(false)

      const exportDoc = async (kind) => {
        try {
          const result = await postJson(API + '/export/' + kind, {})
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const load = useCallback(async () => {
        try {
          const [data, taskData, masteryData, wordsData, typingData, bankData] = await Promise.all([
            getJson(API + '/overview'), getJson(API + '/tasks'), getJson(API + '/mastery'),
            getJson(API + '/words'), getJson(API + '/typing/stats'), getJson(API + '/questions?limit=1'),
          ])
          setView(data)
          setTasks(taskData)
          setMastery(masteryData)
          setModules({ words: wordsData, typing: typingData, bank: bankData })
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => {
        load()
      }, [load, props.refreshKey])

      const startEdit = (subject) => {
        setEditing(subject.key)
        setDraft({ chapter: subject.chapter || '', status: subject.status || 'not-started' })
      }
      const save = async (subject) => {
        setSaving(true)
        try {
          await postJson(API + '/state', {
            subject: subject.key,
            chapter: draft.chapter,
            status: draft.status,
            source: 'page',
          })
          setEditing('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      if (!view) return error
        ? h(ErrorBlock, { text: '总览读取失败：' + error, onRetry: load })
        : h(LoadingBlock, { label: '正在加载总览…' })

      return h('div', null,
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.modules', '能力面板') : '能力面板'),
          h('div', { style: styles.legend }, '四个模块各自独立推进：错题复习、单词听写、打字速度、题库组卷。点卡片右下按钮直达。'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 } },
            [
              {
                key: 'mistakes', title: '错题',
                value: ((view && view.dueToday ? view.dueToday.mistakes : 0)) + ' 道到期',
                hint: '看板 / 复习 / 框选拆题', tab: 'mistakes', action: '去复习',
              },
              {
                key: 'words', title: '单词',
                value: (modules && modules.words ? modules.words.deckSize : 0) + ' 词 · 今日包',
                hint: '到期 ' + (modules && modules.words ? modules.words.due : 0) + ' · 全表 ' + (modules && modules.words ? modules.words.total : 0),
                tab: 'words', action: '去听写',
              },
              {
                key: 'typing', title: '打字',
                value: modules && modules.typing && modules.typing.bestCpm !== null ? modules.typing.bestCpm + ' CPM' : '还没练',
                hint: '近 10 次均 ' + (modules && modules.typing && modules.typing.avgCpm !== null ? modules.typing.avgCpm : '—')
                  + ' · 准确率 ' + (modules && modules.typing && modules.typing.avgAccuracy !== null ? Math.round(modules.typing.avgAccuracy * 100) + '%' : '—'),
                tab: 'typing', action: '开练',
              },
              {
                key: 'bank', title: '题库',
                value: (modules && modules.bank ? modules.bank.total : 0) + ' 题',
                hint: '按知识点抽题组卷', tab: 'bank', action: '去组卷',
              },
            ].map(card => h('div', {
              key: card.key,
              style: { border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '12px 14px', background: 'var(--hero-content, #fff)' },
            },
            h('div', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)', marginBottom: 6 } }, card.title),
            h('div', { style: { fontSize: 18, fontWeight: 700, letterSpacing: -0.2 } }, card.value),
            h('div', { style: { fontSize: 12, color: 'var(--hero-muted, #71717a)', marginTop: 4, minHeight: 18 } }, card.hint),
            h('div', { style: { marginTop: 8, textAlign: 'right' } },
              h('button', {
                style: { ...styles.button, padding: '3px 10px', fontSize: 12 },
                onClick: () => props.onGoTab && props.onGoTab(card.tab),
              }, card.action)))))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '指标口径（可解释）'),
          h('div', { style: styles.legend }, '每个数字都能说明怎么算、样本来自哪里、统计窗口多长；掌握度与达成率的口径如下。'),
          (view && view.metrics
            ? Object.entries(view.metrics).map(([key, item]) => h('div', {
              key,
              style: { fontSize: 12, color: 'color-mix(in srgb, var(--hero-text, #11181C) 78%, transparent)', lineHeight: 1.65, marginTop: 4 },
            }, h('b', { style: { color: 'var(--hero-text, #11181C)' } }, item.definition + '：'), item.formula + '（样本：' + item.sample + '；窗口：' + item.window + '）'))
            : null),
          view && view.events
            ? h('div', { style: { ...styles.muted, marginTop: 8 } },
              '近 ' + view.events.days + ' 天学习事件 ' + view.events.total + ' 个'
              + (Object.keys(view.events.byAction || {}).length > 0
                ? '（' + Object.entries(view.events.byAction).map(([action, count]) => action + ' ' + count).join(' · ') + '）'
                : '（还没有事件：复习/背词/打字/测评后自动记录）'))
            : null),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '掌握度与证据'),
          h('div', { style: styles.legend }, '趋势取最近 6 次测评（条形=达成率）；薄弱点取掌握度最低 5 个，证据 id 可回错题本核对。'),
          (view && view.masteryTrend && view.masteryTrend.length > 0)
            ? h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-end', height: 110, marginTop: 8 } },
              view.masteryTrend.map((item, index) => h('div', { key: index, style: { flex: '0 0 62px', textAlign: 'center' } },
                h('div', { style: { height: 78, display: 'flex', alignItems: 'flex-end' } },
                  h('div', {
                    style: {
                      width: '100%', height: Math.max(4, Math.round((item.rate || 0) * 100)) + '%',
                      background: item.rate >= 0.85 ? '#17c964' : (item.rate >= 0.6 ? '#f5a524' : '#f31260'), borderRadius: 6,
                    },
                    title: item.subject + ' ' + item.kind + ' ' + item.score + '/' + item.target,
                  })),
                h('div', { style: { ...styles.muted, marginTop: 4, fontSize: 11 } }, String(item.date || '').slice(5)),
                h('div', { style: { fontSize: 11 } }, Math.round((item.rate || 0) * 100) + '%'))))
            : h('div', { style: styles.empty }, '还没有测评：录一次阶段/模考后看趋势。'),
          (view && view.weakestPoints && view.weakestPoints.length > 0)
            ? h('div', { style: { display: 'grid', gap: 4, marginTop: 10 } },
              view.weakestPoints.map(item => h('div', { key: item.subject + '|' + item.point, style: { fontSize: 12.5, lineHeight: 1.7 } },
                '· ' + item.point + '（掌握度 ' + Math.round(item.mastery * 100) + '% · ' + item.level + '）'
                + (item.evidence && item.evidence.length > 0 ? ' · 证据 ' + item.evidence.slice(0, 3).join(' / ') : '')
                + (item.lastAt ? ' · ' + String(item.lastAt).slice(0, 10) : ''))))
            : null),
        h('div', { style: { ...styles.row, alignItems: 'stretch' } },
          h('div', { style: { ...styles.card, flex: '1 1 200px' } },
            h('div', { style: styles.cardLabel }, '距考试'),
            h('div', { style: { fontSize: 32, fontWeight: 800, lineHeight: 1.1 } }, view && view.daysLeft !== null && view.daysLeft !== undefined ? 'D-' + view.daysLeft : '—'),
            h('div', { style: styles.muted }, (view && view.examDate ? view.examDate : '考试日未设置'))),
          h('div', { style: { ...styles.card, flex: '1 1 240px' } },
            h('div', { style: styles.cardLabel }, '当前阶段'),
            h('div', { style: styles.cardValue }, view && view.phase ? view.phase.name : '未进入任何阶段'),
            h('div', { style: styles.muted }, view && view.phase ? view.phase.start + ' → ' + view.phase.end : ''),
            view && view.nextPhase ? h('div', { style: styles.muted }, '下一阶段：' + view.nextPhase.name + '（' + view.nextPhase.start + '）') : null),
          h('div', { style: { ...styles.card, flex: '1 1 200px' } },
            h('div', { style: styles.cardLabel }, '今日到期'),
            h('div', { style: styles.cardValue }, (view && view.dueToday ? view.dueToday.mistakes : 0) + ' 道错题'),
            h('div', { style: styles.muted }, '单词 ' + (view && view.dueToday ? view.dueToday.words : 0) + ' 个（未建词表）'),
            h('button', { style: { ...styles.button, marginTop: 6, padding: '2px 8px', fontSize: 12 }, onClick: props.onOpenMistakes }, '去错题页'))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.todayTasks', '今日任务') : '今日任务'),
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('span', { style: styles.legend }, '规则引擎按「到期 / 待确认 / 薄弱点 / 门槛」算出来的，不是模型编的。'),
            h('div', { style: { display: 'flex', gap: 8 } },
              h('button', { style: styles.button, onClick: () => exportDoc('mistakes') }, '导出错题本（Word）'),
              h('button', { style: styles.button, onClick: () => exportDoc('weekly') }, '导出周报（Word）'))),
          notice ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, notice) : null,
          (tasks && tasks.tasks && tasks.tasks.length > 0)
            ? h('div', { style: { display: 'grid', gap: 8 } },
              tasks.tasks.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 10, padding: '10px 12px', background: 'var(--hero-surface, #fbfcfd)' } },
                h('div', null,
                  h('div', { style: { fontWeight: 600 } }, task.title),
                  h('div', { style: styles.muted }, task.detail || '')),
                task.tab ? h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab(task.tab) }, '去做') : null)))
            : h('div', { style: styles.empty }, tasks ? '今天没有硬任务，按计划推进即可' : '正在计算…')),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.mastery', '知识点掌握度') : '知识点掌握度'),
          h('div', { style: styles.legend }, '本地算的：测评得分率 − 错题惩罚 + 复习稳定性；没数据的点不算 0 分，标「未测」。'),
          mastery && mastery.points && mastery.points.length > 0
            ? h('div', { style: { display: 'grid', gap: 8 } },
              mastery.points.slice(0, 6).map(item => h('div', {
                key: String(item.subject) + '|' + item.point,
                style: { display: 'grid', gridTemplateColumns: 'minmax(120px, 1.3fr) 2fr 58px', gap: 10, alignItems: 'center' },
              },
                h('span', { style: { fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                  item.point + (item.wrong > 0 ? '（错 ' + item.wrong + '）' : '')),
                h('div', { style: { height: 8, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999, overflow: 'hidden' } },
                  h('div', {
                    style: {
                      width: Math.round((item.mastery === null ? 0 : item.mastery) * 100) + '%', height: '100%', borderRadius: 999,
                      background: item.level === '薄弱' ? '#f31260' : item.level === '不稳' ? '#f5a524' : item.level === '稳' ? '#17c964' : '#d4d4d8',
                    },
                  })),
                h('span', { style: { ...styles.muted, textAlign: 'right' } }, item.mastery === null ? '未测' : Math.round(item.mastery * 100) + '%'))))
            : h('div', { style: styles.empty }, '还没有知识点数据：确认几条错题、录一次测评就会出来。')),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, props.t ? props.t('section.subjects', '四科进度') : '四科进度'),
          h('div', { style: styles.legend }, '点卡片可改「学到哪一章 / 状态」；达成率需要测评数据，目前还没有测评，所以显示「未测」而不是编一个数。'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 } },
            ((view && view.subjects) || []).map(subject => h('div', { key: subject.key, style: { border: BORDER, borderRadius: 10, padding: '10px 12px', background: 'var(--dsw-surface, #fafafa)' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
                h('div', { style: { fontWeight: 700 } }, subject.name),
                h('span', { style: { ...styles.pill, color: SUBJECT_STATUS_COLOR[subject.status] || 'var(--hero-text, #444)' } }, SUBJECT_STATUS_TEXT[subject.status] || subject.status)),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '章节：' + (subject.chapter || '未填')),
              h('div', { style: styles.muted }, '目标 ' + subject.target + ' / 保底 ' + subject.floor + ' / 满分 ' + subject.full),
              h('div', { style: styles.muted },
                '错题 ' + subject.wrong + ' 条 · 达成率 '
                + (typeof subject.attainment === 'number' ? Math.round(subject.attainment * 100) + '%' : '未测')
                + (subject.attainmentDate ? '（' + subject.attainmentDate + '）' : '')),
              editing === subject.key
                ? h('div', { style: { marginTop: 8 } },
                  h('input', {
                    style: { ...styles.input, width: '100%', minWidth: 0, marginBottom: 6 },
                    placeholder: '章节名，如 函数、极限与连续',
                    value: draft.chapter,
                    onChange: (event) => setDraft({ ...draft, chapter: event.target.value }),
                  }),
                  h('select', {
                    style: { ...styles.select, width: '100%', marginBottom: 6 },
                    value: draft.status,
                    onChange: (event) => setDraft({ ...draft, status: event.target.value }),
                  },
                  h('option', { value: 'not-started' }, '未开始'),
                  h('option', { value: 'learning' }, '进行中'),
                  h('option', { value: 'done' }, '已过完')),
                  h('div', { style: { display: 'flex', gap: 8 } },
                    h('button', { style: styles.buttonPrimary, disabled: saving, onClick: () => save(subject) }, saving ? '保存中…' : '保存'),
                    h('button', { style: styles.button, onClick: () => setEditing('') }, '取消')))
                : h('button', { style: { ...styles.button, marginTop: 8, padding: '2px 8px', fontSize: 12 }, onClick: () => startEdit(subject) }, '编辑进度'))))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '阶段门槛'),
          ((view && view.gates) || []).length === 0
            ? h('div', { style: styles.empty }, '档案里没有配门槛。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '门槛'),
                h('th', { style: styles.th }, '阶段'),
                h('th', { style: styles.th }, '状态'))),
              h('tbody', null, view.gates.map((gate, index) => h('tr', { key: gate.label + index },
                h('td', { style: styles.td }, gate.label),
                h('td', { style: { ...styles.td, width: 80 } }, String(gate.phase)),
                h('td', { style: { ...styles.td, width: 90 } }, h('span', { style: { ...styles.pill, color: 'var(--hero-muted, #6b7280)' } }, gate.status))))))),

        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '最近动态'),
          ((view && view.recent) || []).length === 0
            ? h('div', { style: styles.empty }, '还没有动态。去错题页看一眼，或在会话里说一句「高数第 1 章学完了」。')
            : h('ul', { style: { margin: 0, paddingLeft: 18 } },
              view.recent.map((item, index) => h('li', { key: index, style: { marginBottom: 4, fontSize: 13 } },
                h('span', { style: styles.muted }, fmtTime(item.at) + '  '),
                item.text)))))
    }

    const KIND_TEXT = { diagnostic: '诊断', phase: '阶段', weekly: '周测', mock: '模考', mini: '小测', chapter: '章节', special: '专项', variant: '变式' }
    const SUMMATIVE_KINDS = ['diagnostic', 'phase', 'mock']
    const CATEGORY_TEXT = { formative: '形成性', summative: '总结性' }
    const categoryOfKind = (kind) => (SUMMATIVE_KINDS.includes(String(kind || '')) ? 'summative' : 'formative')
    const SOURCE_TEXT = {
      official_exam: '官方真题', public_practice: '公开练习',
      ai_generated: 'AI 原创练习', user_uploaded: '用户上传', unknown: '来源待核实',
    }
    const PAPER_STATUS_TEXT = { todo: '未做', done: '已做', graded: '已批改' }
    const TIER_KEYS = ['choice', 'fill', 'calc']
    const TIER_TEXT = { choice: '选择/判断', fill: '填空', calc: '计算' }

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

    function AssessmentsTab (props) {
      const subjects = props.subjects || []
      const [report, setReport] = useState(null)
      const [rows, setRows] = useState([])
      const [error, setError] = useState(null)
      const [subject, setSubject] = useState(subjects[0] ? subjects[0].key : 'cs')
      const [kind, setKind] = useState('weekly')
      const [date, setDate] = useState(todayStr())
      const [scores, setScores] = useState({ choice: ['', ''], fill: ['', ''], calc: ['', ''] })
      const [saving, setSaving] = useState(false)
      const [remediateBusy, setRemediateBusy] = useState(false)
      const [remediateNote, setRemediateNote] = useState('')

      const load = useCallback(async () => {
        try {
          const [rep, list] = await Promise.all([
            getJson(API + '/assessments/report'),
            getJson(API + '/assessments?limit=20'),
          ])
          setReport(rep)
          setRows(list.items || [])
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const remediate = async () => {
        setRemediateBusy(true)
        setRemediateNote('')
        try {
          const result = await postJson(API + '/assessments/remediate', { subject: subject || undefined })
          setRemediateNote(result.line)
          notify('success', result.line)
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          setRemediateNote(message)
          notify('error', '补救生成失败：' + message)
        } finally {
          setRemediateBusy(false)
        }
      }

      const submit = async () => {
        setSaving(true)
        try {
          const items = TIER_KEYS
            .map(type => ({ type, score: Number(scores[type][0]) || 0, full: Number(scores[type][1]) || 0 }))
            .filter(item => item.full > 0)
          if (items.length === 0) throw new Error('至少填一个题型的满分')
          await postJson(API + '/assessments', { subject, kind, date, items })
          setScores({ choice: ['', ''], fill: ['', ''], calc: ['', ''] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const attainment = (report && report.attainment) || {}
      const gates = (report && report.gates) || []
      const subjectOptions = subjects.length > 0
        ? subjects.map(item => ({ key: item.key, label: item.name }))
        : Object.keys(attainment).map(key => ({ key, label: key }))

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '测评接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '录一次测评'),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('select', { style: styles.select, value: subject, onChange: e => setSubject(e.target.value) },
              subjectOptions.length === 0
                ? h('option', { value: 'cs' }, 'cs')
                : subjectOptions.map(item => h('option', { key: item.key, value: item.key }, item.label))),
            h('select', { style: styles.select, value: kind, onChange: e => setKind(e.target.value) },
              ['diagnostic', 'phase', 'weekly', 'mock', 'mini'].map(value => h('option', { key: value, value }, KIND_TEXT[value] + '（' + CATEGORY_TEXT[categoryOfKind(value)] + '）'))),
            h('input', { type: 'date', style: styles.input, value: date, onChange: e => setDate(e.target.value) })),
          h('div', { style: { display: 'grid', gap: 8, maxWidth: 520 } },
            TIER_KEYS.map(type => h('div', { key: type, style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('span', { style: { width: 88, fontSize: 13, opacity: 0.75 } }, TIER_TEXT[type]),
              h('input', {
                style: { ...styles.input, minWidth: 80, width: 90 }, placeholder: '得分', value: scores[type][0],
                onChange: e => setScores({ ...scores, [type]: [e.target.value, scores[type][1]] }),
              }),
              h('span', { style: styles.muted }, '/'),
              h('input', {
                style: { ...styles.input, minWidth: 80, width: 90 }, placeholder: '满分', value: scores[type][1],
                onChange: e => setScores({ ...scores, [type]: [scores[type][0], e.target.value] }),
              })))),
          h('div', { style: { marginTop: 10 } },
            h('button', { style: styles.buttonPrimary, onClick: submit, disabled: saving }, saving ? '保存中…' : '保存测评'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '达成率与门槛'),
          h('div', { style: styles.legend }, '达成率只取总结性测评（诊断/阶段/模考）；形成性（小测/周测）只记录过程与错因，不参与门槛。'),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 } },
            h('button', { style: styles.button, onClick: remediate, disabled: remediateBusy }, remediateBusy ? '生成中…' : '按最薄弱点生成补救任务'),
            remediateNote ? h('span', { style: styles.muted }, remediateNote) : null),
          report && report.categories
            ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, '已录：总结性 ' + report.categories.summative + ' 次 · 形成性 ' + report.categories.formative + ' 次')
            : null,
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 } },
            Object.keys(attainment).map(key => {
              const row = attainment[key]
              return h('div', { key, style: styles.card },
                h('div', { style: styles.cardLabel }, key),
                h('div', { style: styles.cardValue }, row ? Math.round(row.rate * 100) + '%' : '未测'),
                h('div', { style: styles.muted }, row ? row.score + ' / 目标 ' + row.target + '（' + row.date + '）' : '还没有测评'))
            })),
          gates.length === 0
            ? null
            : h('table', { style: { ...styles.table, marginTop: 12 } },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '门槛'),
                h('th', { style: styles.th }, '当前'),
                h('th', { style: styles.th }, '状态'))),
              h('tbody', null, gates.map((gate, index) => h('tr', { key: gate.label + index },
                h('td', { style: styles.td }, gate.label),
                h('td', { style: { ...styles.td, width: 90 } }, gate.current === null ? '—' : (gate.unit === 'rate' ? Math.round(gate.current * 100) + '%' : gate.current)),
                h('td', { style: { ...styles.td, width: 80 } },
                  h('span', { style: { ...styles.pill, color: gate.status === '通过' ? 'var(--hero-success)' : (gate.status === '未达' ? 'var(--hero-danger)' : 'var(--hero-muted)') } }, gate.status))))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '历史测评'),
          rows.length === 0
            ? h('div', { style: styles.empty }, '还没有测评记录。上方录一次就有达成率了。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '日期'),
                h('th', { style: styles.th }, '科目'),
                h('th', { style: styles.th }, '类型'),
                h('th', { style: styles.th }, '类别'),
                h('th', { style: styles.th }, '得分'),
                h('th', { style: styles.th }, '按题型'))),
              h('tbody', null, rows.map(row => h('tr', { key: row.id },
                h('td', { style: styles.td }, row.date),
                h('td', { style: styles.td }, subjectLabel(subjects, row.subject)),
                h('td', { style: styles.td }, KIND_TEXT[row.kind] || row.kind),
                h('td', { style: styles.td },
                  h('span', {
                    style: {
                      ...styles.pill,
                      color: categoryOfKind(row.kind) === 'summative' ? 'var(--hero-primary)' : 'var(--hero-muted)',
                      borderColor: categoryOfKind(row.kind) === 'summative' ? 'color-mix(in srgb, var(--hero-primary) 45%, transparent)' : undefined,
                    },
                  }, CATEGORY_TEXT[categoryOfKind(row.kind)])),
                h('td', { style: styles.td }, row.totalScore + ' / ' + row.fullScore),
                h('td', { style: { ...styles.td, ...styles.muted } }, (row.items || []).map(item => item.type + ' ' + item.score + '/' + item.full).join(' · ') || '—')))))))
    }

    /** 试卷：登记、状态、录分（录分生成测评）。 */
    function PapersTab (props) {
      const subjects = props.subjects || []
      const [rows, setRows] = useState([])
      const [error, setError] = useState(null)
      const [gradingId, setGradingId] = useState('')
      const [notice, setNotice] = useState('')
      const [total, setTotal] = useState('')
      const [blueprint, setBlueprint] = useState(null)
      const [genBusy, setGenBusy] = useState(false)
      const [generated, setGenerated] = useState(null)
      const [preview, setPreview] = useState('')
      const [genSubject, setGenSubject] = useState('all')
      const [genStrict, setGenStrict] = useState(false)
      const [genTemplate, setGenTemplate] = useState('exam')
      const [bpAudit, setBpAudit] = useState(null)
      const [mockPaperId, setMockPaperId] = useState('')

      const load = useCallback(async () => {
        try {
          // ROI-6：列表只要摘要（不带 sections 快照）；录分只用 id/fullScore，不需要完整卷
          const [list, blueprintData, auditData] = await Promise.all([getJson(API + '/papers?summary=1'), getJson(API + '/papers/blueprint'), getJson(API + '/blueprints/audit')])
          setBlueprint(blueprintData)
          setBpAudit(auditData)
          setRows(list.items || [])
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const openSession = async (id) => {
        try { const result = await postJson(API + '/session/import', { kind: 'papers', id }); setNotice(result.line) }
        catch (err) { setError(err && err.message ? err.message : String(err)) }
      }
      const removePaper = async (id) => {
        try { await postJson(API + '/remove', { kind: 'papers', id }); await load() }
        catch (err) { setError(err && err.message ? err.message : String(err)) }
      }

      const setStatus = async (id, status) => {
        try {
          await postJson(API + '/papers/status', { id, status })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 按考纲蓝图在插件内组卷：直接出 Word + 在线预览，不跳会话
      const generateByBlueprint = async () => {
        setGenBusy(true)
        try {
          const result = await postJson(API + '/papers/generate', { ...(genSubject === 'all' ? {} : { subject: genSubject }), strict: genStrict === true, template: genTemplate })
          setGenerated(result)
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setGenBusy(false)
        }
      }

      // P3-2：试卷 JSON/CSV 导出
      const exportPapers = async (format) => {
        try {
          const result = await getJson(API + '/export/papers?format=' + format)
          setNotice(result.line)
          window.open(API + '/media?path=' + encodeURIComponent(result.file), '_blank')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const exportTemplate = async (id, template) => {
        try {
          const result = await postJson(API + '/papers/docx', { id, template })
          setNotice(result.line)
          window.open(result.fileUrl, '_blank')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const grade = async (paper) => {
        try {
          const score = Number(total)
          if (!Number.isFinite(score) || score < 0) throw new Error('先填总分')
          await postJson(API + '/papers/grade', {
            id: paper.id,
            totalScore: score,
            items: [{ type: 'overall', score, full: paper.fullScore }],
          })
          setGradingId('')
          setTotal('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      return h('div', null,
        mockPaperId ? h(MockExam, { paperId: mockPaperId, onClose: () => setMockPaperId('') }) : null,
        preview
          ? h('div', { style: { position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(17,17,17,.45)', display: 'flex', padding: 24 } },
            h('div', { style: { flex: '1 1 auto', background: 'var(--hero-content, #fff)', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #eee' } },
                h('strong', null, '试卷预览'),
                h('button', { style: styles.button, onClick: () => setPreview('') }, '关闭')),
              h('iframe', { src: preview, style: { flex: '1 1 auto', border: 'none', width: '100%' } })))
          : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
      error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '试卷接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '按考纲组卷（安徽专升本 · 合肥大学计算机） · 客户端 ' + CLIENT_VERSION),
          blueprint
            ? h('div', { style: styles.legend }, blueprint.label + ' · 满分 ' + blueprint.total + '：' + blueprint.subjects.map(subject => subject.name + ' ' + subject.full).join(' / '))
            : null,
          blueprint ? h('div', { style: { ...styles.muted, marginTop: 4 } },
            '考试年份 ' + (blueprint.examYear || '未注明') + ' · 考纲 ' + (blueprint.syllabusVersion || '未注明'),
            (blueprint.sourceRefs || []).slice(0, 3).map(ref => h('a', { key: ref.url, href: ref.url, target: '_blank', rel: 'noreferrer', style: { color: 'var(--hero-primary)', fontSize: 12, marginLeft: 8 } }, ref.title))) : null,
          blueprint ? h('div', { style: { ...styles.muted, marginTop: 4 } }, blueprint.note || '') : null,
          bpAudit && bpAudit.problems && bpAudit.problems.length > 0
            ? h('div', { style: { ...styles.muted, marginTop: 4, color: 'var(--hero-warn)' } }, '蓝图校验：' + bpAudit.problems.join('；'))
            : (bpAudit ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '蓝图校验通过 · 考试年份 ' + (bpAudit.examYear || '未注明') + ' · 依据 ' + ((bpAudit.sourceRefs || []).length) + ' 条') : null),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 } },
            h('select', { style: styles.select, value: genSubject, onChange: event => setGenSubject(event.target.value) },
              h('option', { value: 'all' }, '全科（600 分）'),
              h('option', { value: 'english' }, '英语（150 分）'),
              h('option', { value: 'math' }, '高等数学（150 分）'),
              h('option', { value: 'cs' }, '计算机专业基础（150 分）'),
              h('option', { value: 'c' }, 'C 语言（150 分）')),
            h('select', { style: styles.select, value: genTemplate, onChange: event => setGenTemplate(event.target.value) },
              h('option', { value: 'exam' }, '真实考试模板（无答案）'),
              h('option', { value: 'daily' }, '日常训练模板（带答案解析）'),
              h('option', { value: 'answer' }, '答案解析模板')),
            h('label', { style: { fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' } },
              h('input', { type: 'checkbox', checked: genStrict, onChange: event => setGenStrict(event.target.checked) }),
              '缺题即取消（不改卷面结构）'),
            h('button', { style: styles.buttonPrimary, onClick: generateByBlueprint, disabled: genBusy }, genBusy ? '组卷中…' : '生成这张卷（Word）'),
            h('button', { style: styles.button, onClick: () => exportPapers('json') }, '导出试卷 JSON'),
            h('button', { style: styles.button, onClick: () => exportPapers('csv') }, '导出 CSV')),
          generated
            ? h('div', { style: { ...styles.muted, marginTop: 8 } },
              generated.paper.title + ' · ' + generated.paper.itemCount + ' 题 · 实得 ' + generated.paper.realScore + ' 分' + (generated.paper.gapCount > 0 ? '（缺 ' + generated.paper.gapCount + ' 题）' : ''),
              generated.paper.gaps && generated.paper.gaps.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4, color: 'var(--hero-warn)' } },
                  '缺题明细：' + generated.paper.gaps.map(gap => gap.subjectName + '·' + gap.section + ' 缺 ' + gap.missing).join('；'))
                : null,
              h('div', { style: { display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' } },
                h('button', { style: styles.buttonPrimary, onClick: () => setPreview(generated.previewUrl) }, '在线预览'),
                h('a', { href: generated.fileUrl, download: '', style: { ...styles.button, textDecoration: 'none', display: 'inline-block' } }, '下载 Word'),
                h('span', { style: styles.muted }, generated.paper.file || '')),
              h('div', { style: { display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' } },
                h('span', { style: styles.muted }, '重新导出模板：'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => exportTemplate(generated.paper.id, 'exam') }, '真实考试'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => exportTemplate(generated.paper.id, 'daily') }, '日常训练'),
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => exportTemplate(generated.paper.id, 'answer') }, '答案解析')),
              generated.paper.coverage
                ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '覆盖：知识点 ' + Object.keys(generated.paper.coverage.points || {}).length + ' 个 · 难度 易 ' + (generated.paper.coverage.difficulty.easy || 0) + ' / 中 ' + (generated.paper.coverage.difficulty.medium || 0) + ' / 难 ' + (generated.paper.coverage.difficulty.hard || 0))
                : null,
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '预览在插件内打开；Word 下载后用本地 Word 打开（也在库根/出卷/下）。'))
            : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '试卷'),
          h('div', { style: styles.legend }, '按考纲组卷直接出 Word；这里可预览/下载/录分，录分会在测评页生成一条记录。'),
          rows.length === 0
            ? h('div', { style: styles.empty }, '还没有试卷。会话里说「出一张计基周测卷」即可，我会调 study_paper_save 登记。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '卷名'),
                h('th', { style: styles.th }, '科目'),
                h('th', { style: styles.th }, '类型'),
                h('th', { style: styles.th }, '题数'),
                h('th', { style: styles.th }, '状态'),
                h('th', { style: styles.th }, '操作'))),
              h('tbody', null, rows.map(paper => h('tr', { key: paper.id },
                h('td', { style: styles.td }, paper.title),
                h('td', { style: styles.td }, subjectLabel(subjects, paper.subject)),
                h('td', { style: styles.td }, KIND_TEXT[paper.kind] || paper.kind),
                h('td', { style: styles.td }, String(paper.itemCount || 0)),
                h('td', { style: styles.td }, h('span', { style: { ...styles.pill, color: paper.status === 'graded' ? 'var(--hero-success)' : 'var(--hero-warn)' } }, PAPER_STATUS_TEXT[paper.status] || paper.status)),
                h('td', { style: styles.td },
                  paper.status === 'todo' ? h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => setStatus(paper.id, 'done') }, '标已做') : null,
                  paper.status === 'graded' ? h('span', { style: styles.muted }, '已生成测评') : null,
                  gradingId === paper.id
                    ? h('span', { style: { marginLeft: 6 } },
                      h('input', { style: { ...styles.input, width: 70, minWidth: 0 }, placeholder: '总分', value: total, onChange: e => setTotal(e.target.value) }),
                      h('button', { style: { ...styles.buttonPrimary, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => grade(paper) }, '存'))
                    : h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => { setGradingId(paper.id); setTotal('') } }, '录分'),
                  paper.kind === 'blueprint'
                    ? h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => setPreview(API + '/papers/preview?id=' + encodeURIComponent(paper.id)) }, '预览')
                    : null,
                  paper.file
                    ? h('a', { href: API + '/media?path=' + encodeURIComponent(paper.file), download: '', style: { ...styles.button, textDecoration: 'none', marginLeft: 6, padding: '2px 8px', fontSize: 12 } }, 'Word')
                    : null,
                  h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => setMockPaperId(paper.id) }, '模考'),
                  h('button', { style: { ...styles.danger, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: confirmThen('确定删除这张试卷？', () => removePaper(paper.id)) }, '删除'))))))))
    }

    /** 计划：阶段时间线 + 任务勾选 + 调整历史。 */
    function PlanTab (props) {
      const [plan, setPlan] = useState(null)
      const [error, setError] = useState(null)
      const [label, setLabel] = useState('')
      const [reason, setReason] = useState('')

      // 阶段日期与考试日可以自己调，不再只吃档案模板
      const [phaseDraft, setPhaseDraft] = useState({})
      const [examDraft, setExamDraft] = useState('')
      const [draftReady, setDraftReady] = useState(false)
      const [wizardMinutes, setWizardMinutes] = useState(120)
      const [wizardSubjects, setWizardSubjects] = useState('')
      const [wizardPreview, setWizardPreview] = useState(null)
      const [wizardNotice, setWizardNotice] = useState('')
      const [adaptive, setAdaptive] = useState(null)
      const [adaptiveNotice, setAdaptiveNotice] = useState('')
      const [preview, setPreview] = useState(null)

      useEffect(() => {
        if (!plan || draftReady) return
        const next = {}
        for (const phase of plan.phases || []) next[phase.id] = { start: phase.start || '', end: phase.end || '' }
        setPhaseDraft(next)
        setExamDraft(plan.examDate || '')
        setDraftReady(true)
      }, [plan, draftReady])

      const saveSchedule = async () => {
        try {
          const phases = Object.keys(phaseDraft).map(key => ({ id: Number(key), ...phaseDraft[key] }))
          const result = await postJson(API + '/plan', { phases, examDate: examDraft, reason })
          setReason('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const resetSchedule = async () => {
        try {
          await postJson(API + '/plan', { resetPhases: true, resetExam: true, reason: '恢复默认排期' })
          setDraftReady(false)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const patchTask = async (id, patch) => {
        try {
          await postJson(API + '/plan', { updateTasks: [{ id, ...patch }] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const shiftTask = async (task, days) => {
        const base = task.date ? new Date(task.date + 'T00:00:00') : new Date()
        base.setDate(base.getDate() + days)
        const next = base.toISOString().slice(0, 10)
        await patchTask(task.id, { date: next })
      }

      const removeTask = async (id) => {
        try {
          await postJson(API + '/plan', { removeTasks: [id] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const [newDate, setNewDate] = useState('')

      const load = useCallback(async () => {
        try {
          const [data, adaptiveData] = await Promise.all([getJson(API + '/plan'), getJson(API + '/plan/adaptive')])
          setPlan(data)
          setAdaptive(adaptiveData)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load, props.refreshKey])

      const addTask = async () => {
        try {
          await postJson(API + '/plan', { addTasks: [{ label, date: newDate }], reason })
          setLabel('')
          setNewDate('')
          setReason('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const toggle = async (id) => {
        try {
          await postJson(API + '/plan', { toggleTasks: [id] })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const applySuggestion = async (id, accept) => {
        try {
          const result = await postJson(API + '/plan/adaptive/apply', { id, accept })
          setAdaptiveNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const runWizard = async (apply) => {
        try {
          const subjects = wizardSubjects.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
            const parts = line.split(/[|｜\t]/).map(item => item.trim())
            return { book: parts[0] || '', progress: parts.slice(1).join(' · ') }
          })
          const result = await postJson(API + '/plan/generate', {
            examDate: examDraft || (plan && plan.examDate) || '',
            dailyMinutes: Number(wizardMinutes) || 120,
            subjects,
            apply: apply === true,
          })
          setWizardNotice(result.line)
          setWizardPreview(result)
          if (apply === true) await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const phases = (plan && plan.phases) || []
      const tasks = (plan && plan.tasks) || []
      const phaseValue = (id, field) => (phaseDraft[id] && phaseDraft[id][field]) || ''
      const setPhaseValue = (id, field, value) => setPhaseDraft(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }))
      const todayIso = new Date().toLocaleDateString('sv')
      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '计划接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '计划向导（按进度自动排周计划）'),
          h('div', { style: styles.legend }, '填考试日 + 每天可用分钟 + 每科“书/资料 | 学到哪”，按 基础→强化→真题→冲刺 切成周任务；生成后仍可在下面逐条改。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('input', { style: { ...styles.input, width: 170 }, type: 'date', value: examDraft, onChange: event => setExamDraft(event.target.value) }),
            h('input', { style: { ...styles.input, width: 130 }, type: 'number', min: 20, max: 720, value: wizardMinutes, onChange: event => setWizardMinutes(event.target.value) }),
            h('span', { style: styles.muted }, '每天分钟')),
          h('textarea', {
            style: { ...styles.input, width: '100%', minWidth: 0, height: 88, fontFamily: 'inherit', marginTop: 8 },
            placeholder: '每行一科：科目书/资料 | 学到哪（例：高数 同济第七版 | 第 3 章，刚开始\n英语 专升本 3500 词 | 背到 1200）',
            value: wizardSubjects,
            onChange: event => setWizardSubjects(event.target.value),
          }),
          h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('button', { style: styles.button, onClick: () => runWizard(false) }, '生成预览'),
            h('button', { style: styles.buttonPrimary, onClick: () => runWizard(true) }, '生成并应用'),
            wizardNotice ? h('span', { style: styles.muted }, wizardNotice) : null),
          wizardPreview
            ? h('div', { style: { ...styles.muted, marginTop: 8 } },
              wizardPreview.weeks + ' 周 / ' + wizardPreview.taskCount + ' 项任务 · ' + (wizardPreview.phases || []).map(phase => phase.name + ' ' + phase.weeks + ' 周').join(' · '))
            : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '排期（可自己调）'),
          h('div', { style: styles.legend }, '这些日期默认来自档案模板；改了只存在本档案的计划里，不影响模板，随时能恢复默认。'),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('span', { style: { fontSize: 13 } }, '考试日'),
            h('input', { style: { ...styles.input, minWidth: 165 }, type: 'date', value: examDraft, onChange: event => setExamDraft(event.target.value) }),
            plan && plan.examDate !== plan.examDateDefault
              ? h('span', { style: styles.muted }, '默认 ' + (plan.examDateDefault || '未设置'))
              : null,
            h('input', { style: styles.input, placeholder: '调整原因（可空）', value: reason, onChange: event => setReason(event.target.value) }),
            h('button', { style: styles.buttonPrimary, onClick: saveSchedule }, '保存排期'),
            h('button', { style: styles.button, onClick: resetSchedule }, '恢复默认')),
          h('div', { style: { display: 'grid', gap: 8, marginTop: 12 } },
            phases.map(phase => h('div', { key: phase.id, style: { ...styles.card, display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' } },
              h('div', { style: { minWidth: 140 } },
                h('div', { style: { fontWeight: 600 } }, phase.id + ' · ' + phase.name),
                h('div', { style: styles.muted }, phase.adjusted ? '已调整' : '默认')),
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
                h('input', { style: { ...styles.input, minWidth: 148 }, type: 'date', value: phaseValue(phase.id, 'start'), onChange: event => setPhaseValue(phase.id, 'start', event.target.value) }),
                h('span', { style: styles.muted }, '→'),
                h('input', { style: { ...styles.input, minWidth: 148 }, type: 'date', value: phaseValue(phase.id, 'end'), onChange: event => setPhaseValue(phase.id, 'end', event.target.value) })))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '自适应建议'),
          h('div', { style: styles.legend }, '按门槛 / 到期错题 / 掌握度 / 近 7 天事件 / 计划负载本地算出的调整建议；接受会写进计划，忽略也会留记录。'),
          adaptiveNotice ? h('div', { style: { ...styles.muted, marginTop: 6 } }, adaptiveNotice) : null,
          preview
            ? h('div', { style: { ...styles.card, padding: '10px 12px', marginTop: 8, borderColor: 'color-mix(in srgb, var(--hero-primary) 45%, transparent)' } },
              h('div', { style: { fontWeight: 650 } }, '确认加入计划？'),
              h('div', { style: styles.muted }, '新增任务：' + ((preview.addTasks && preview.addTasks[0] && preview.addTasks[0].label) || '（无）') + ' · 理由：' + preview.reason),
              h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                h('button', { style: styles.buttonPrimary, onClick: () => { const id = preview.id; setPreview(null); applySuggestion(id, true) } }, '确认加入'),
                h('button', { style: styles.button, onClick: () => setPreview(null) }, '取消')))
            : null,
          !adaptive || adaptive.suggestions.length === 0
            ? h('div', { style: styles.empty }, adaptive ? adaptive.line : '正在计算…')
            : h('div', { style: { display: 'grid', gap: 8 } },
              adaptive.suggestions.map(item => h('div', { key: item.id, style: { ...styles.card, padding: '10px 12px' } },
                h('div', { style: { fontWeight: 650 } }, item.title),
                h('div', { style: { ...styles.muted, marginTop: 4, lineHeight: 1.7 } }, item.reason),
                h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                  item.addTasks && item.addTasks.length > 0
                    ? h('button', { style: { ...styles.buttonPrimary, padding: '3px 10px', fontSize: 12 }, onClick: () => setPreview(item) }, '加入计划')
                    : null,
                  h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => applySuggestion(item.id, false) }, '忽略')))),
          adaptive && adaptive.snapshot
            ? h('div', { style: { ...styles.muted, marginTop: 8 } }, '现状：门槛未达 ' + adaptive.snapshot.gatesUnmet + ' 项 · 到期错题 ' + adaptive.snapshot.dueMistakes + ' 道 · 未完成任务 ' + adaptive.snapshot.openTasks + ' 项 · 近 7 天事件 ' + adaptive.snapshot.events7d + ' 个')
            : null)),
        h('div', { style: styles.section },
          h(SectionTitle, null, '任务'),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('input', { style: styles.input, placeholder: '新任务，如 高数计算 15 题', value: label, onChange: e => setLabel(e.target.value) }),
            h('input', { style: { ...styles.input, minWidth: 155 }, type: 'date', value: newDate, onChange: e => setNewDate(e.target.value) }),
            h('button', { style: styles.buttonPrimary, onClick: addTask }, '加入')),
          tasks.length === 0
            ? h('div', { style: styles.empty }, '还没有任务。会话里说「今晚排 3 个任务」或在这里手动加。')
            : h('div', { style: { display: 'grid', gap: 8 } },
              tasks.slice().sort((left, right) => String(left.date || '9999-12-31').localeCompare(String(right.date || '9999-12-31'))).map(task => h('div', { key: task.id, style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, flexWrap: 'wrap' } },
                h('input', { type: 'checkbox', checked: task.done === true, onChange: () => toggle(task.id) }),
                h('span', { style: { flex: '1 1 200px', textDecoration: task.done ? 'line-through' : 'none', opacity: task.done ? 0.55 : 1 } }, task.label),
                h('input', {
                  style: { ...styles.input, minWidth: 148 }, type: 'date', value: task.date || '',
                  onChange: event => patchTask(task.id, { date: event.target.value }),
                }),
                task.date && task.date < todayIso && task.done !== true
                  ? h('span', { style: { ...styles.pill, color: 'var(--hero-danger)', borderColor: 'color-mix(in srgb, var(--hero-danger) 45%, transparent)' } }, '已过期')
                  : null,
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => shiftTask(task, 1) }, '顺延 1 天'),
                h('button', { style: { ...styles.danger, padding: '3px 10px', fontSize: 12 }, onClick: () => removeTask(task.id) }, '删除'))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '调整历史'),
          (plan && plan.adjustments && plan.adjustments.length > 0)
            ? h('ul', { style: { margin: 0, paddingLeft: 18 } },
              plan.adjustments.slice(-10).reverse().map((item, index) => h('li', { key: index, style: { fontSize: 13, marginBottom: 4 } },
                h('span', { style: styles.muted }, fmtTime(item.at) + '  '),
                item.reason + '（' + item.before + ' → ' + item.after + '）')))
            : h('div', { style: styles.empty }, '还没有调整记录。')))
    }

    /** 单词：批量录入 + 播放（听写只播放不判分）+ 标记。 */
    function WordsTab () {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [text, setText] = useState('')
      const [notice, setNotice] = useState('')
      const [wordFile, setWordFile] = useState('')
      const [bankUrl, setBankUrl] = useState('')
      const [bank, setBank] = useState(null)
      const [playing, setPlaying] = useState(false)
      const [cursor, setCursor] = useState(0)
      const [reveal, setReveal] = useState(false)
      const [intervalSec, setIntervalSec] = useState(4)
      const [playedCount, setPlayedCount] = useState(0)
      const [groups, setGroups] = useState([])
      const [groupFilter, setGroupFilter] = useState('')
      const [groupNotice, setGroupNotice] = useState('')
      const [practiceMode, setPracticeMode] = useState('spell')
      const [practiceInput, setPracticeInput] = useState('')
      const [practiceNotice, setPracticeNotice] = useState('')
      const [practiceCursor, setPracticeCursor] = useState(0)
      const [practiceSource, setPracticeSource] = useState('today')
      const [bankItems, setBankItems] = useState([])

      const load = useCallback(async () => {
        try {
          const [list, groupData, bankData] = await Promise.all([getJson(API + '/words'), getJson(API + '/words/groups'), getJson(API + '/words/bank')])
          setData(list)
          setGroups((groupData && groupData.groups) || [])
          setBank(bankData)
          if (list.intervalSec) setIntervalSec(list.intervalSec)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const items = (data && data.items) || []
      const labelOf = (item) => item.group || mmddLabel(item.createdAt) || '未分组'
      const visibleItems = groupFilter === '' ? items : items.filter(item => labelOf(item) === groupFilter)

      const generateGroups = async () => {
        try {
          const result = await postJson(API + '/words/group', {})
          setGroupNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }
      const currentWord = items[cursor] ? items[cursor].word : ''
      // 播放：每换一个词念一次；朗读失败（没有英文语音包）时给出提示，不再静默
      useEffect(() => {
        if (!playing || currentWord === '') return
        const ok = speakWord(currentWord)
        if (!ok) setError('这台机器没有可用的朗读引擎（Web Speech API 不可用），只能看拼写')
      }, [playing, cursor, currentWord])
      useEffect(() => {
        if (!playing || items.length === 0) return undefined
        const timer = setInterval(() => {
          setCursor(value => (value + 1) % items.length)
          setPlayedCount(value => value + 1)
          setReveal(false)
        }, intervalSec * 1000)
        return () => clearInterval(timer)
      }, [playing, items.length, intervalSec])

      const nextWord = () => {
        if (items.length === 0) return
        setCursor(value => (value + 1) % items.length)
        setPlayedCount(value => value + 1)
        setReveal(false)
      }

      const rebuildDeck = async () => {
        try {
          const result = await postJson(API + '/words/deck', {})
          setNotice(result.line)
          setCursor(0)
          setPlayedCount(0)
          setPlaying(false)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 导入「词库」：3500 词这类大词表只进词库，不直接污染今日词本
      const importBank = async () => {
        try {
          const result = await postJson(API + '/words/bank/import', {
            path: wordFile.trim(),
            url: bankUrl.trim(),
            source: '词库',
          })
          setNotice(result.line)
          setWordFile('')
          setBankUrl('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 从词库抽 20 个进「今日词本」，并带上当天分组
      const pickBank = async () => {
        try {
          const result = await postJson(API + '/words/bank/pick', { count: 20 })
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const addWords = async () => {
        try {
          const lines = text.split(/[\r\n]+/).map(line => line.trim()).filter(Boolean)
          const words = lines.map(line => {
            const parts = line.split(/[\t|,，]+/)
            return { word: parts[0], meaning: parts.slice(1).join(' ') }
          })
          if (words.length === 0) throw new Error('先贴几个单词，一行一个')
          await postJson(API + '/words', { words })
          setText('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const mark = async (id, known) => {
        try {
          await postJson(API + '/words/mark', { id, known })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const removeWord = async (id) => {
        try {
          await postJson(API + '/remove', { kind: 'words', id })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const exportDictation = async () => {
        try {
          const result = await postJson(API + '/export/dictation', { count: 20 })
          setNotice(result.line + ' → ' + result.file)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const current = items[cursor] || null
      const practiceList = practiceSource === 'bank' ? bankItems : items
      const practice = practiceList[practiceCursor] || practiceList[0] || null
      const practiceBlanked = practice && practice.example
        ? String(practice.example).replace(new RegExp(String(practice.word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '____')
        : ''
      const trimMeaning = (text) => {
        const parts = String(text || '').split(/[；;]/).map(item => item.trim()).filter(Boolean)
        const joined = parts.length > 2 ? parts.slice(0, 2).join('；') : (parts.join('；') || String(text || ''))
        return joined.slice(0, 60)
      }
      const practiceChoices = (() => {
        if (!practice || !practice.meaning) return []
        const others = practiceList
          .filter(item => item.id !== practice.id && item.meaning && item.meaning !== practice.meaning)
          .slice(0, 3)
          .map(item => trimMeaning(item.meaning))
        const list = [trimMeaning(practice.meaning), ...new Set(others)].slice(0, 4)
        const offset = practiceCursor % list.length
        return list.slice(offset).concat(list.slice(0, offset))
      })()
      const nextPractice = () => setPracticeCursor(value => (practiceList.length === 0 ? 0 : (value + 1) % practiceList.length))
      const loadBankPractice = async () => {
        try {
          const data = await getJson(API + '/words/bank?limit=200')
          setBankItems(data.items || [])
          setPracticeSource('bank')
          setPracticeCursor(0)
          setPracticeNotice('')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }
      const submitPractice = async (choice) => {
        if (!practice) return
        try {
          const payload = { id: practice.id, mode: practiceMode }
          if (practiceMode === 'choice') payload.correct = choice === trimMeaning(practice.meaning)
          else payload.answer = practiceInput
          const result = await postJson(API + '/words/check', payload)
          setPracticeNotice(result.line)
          setPracticeInput('')
          await load()
          if (practiceSource === 'bank') {
            const bankData = await getJson(API + '/words/bank?limit=200')
            setBankItems(bankData.items || [])
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }
      return h('div', null,
        error ? h(ErrorBlock, { text: '单词接口出错：' + error, onRetry: load }) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '词库（大词表只进这里，不进今日词本）'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
            h('input', {
              style: { ...styles.input, flex: '1 1 280px', minWidth: 200 },
              placeholder: '词表路径：txt / csv / json / .zip / .zpk（百词斩词书备份）',
              value: wordFile,
              onChange: event => setWordFile(event.target.value),
            }),
            h('input', {
              style: { ...styles.input, flex: '1 1 220px', minWidth: 180 },
              placeholder: '或词表下载链接（http/https）',
              value: bankUrl,
              onChange: event => setBankUrl(event.target.value),
            }),
            h('button', { style: styles.buttonPrimary, onClick: importBank }, '导入词库'),
            h('button', { style: styles.button, onClick: loadBankPractice }, '练习词库（不写入今日词本）')),
          bank
            ? h('div', { style: { ...styles.muted, marginBottom: 10 } },
              '词库 ' + bank.total + ' 词 · 未取 ' + bank.unpicked + (bank.sources && bank.sources.length > 0 ? ' · 来源：' + bank.sources.map(item => item.source + ' ' + item.count).join(' / ') : ''))
            : null,
          h(SectionTitle, null, '批量录入（一行一个，可写 word | 释义）→ 进今日词本，用来记录今天背了多少'),
          h('textarea', {
            style: { ...styles.input, width: '100%', minWidth: 0, height: 90, fontFamily: 'inherit' },
            value: text, onChange: e => setText(e.target.value),
          }),
          h('div', { style: { marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('button', { style: styles.buttonPrimary, onClick: addWords }, '加入词表'),
            h('button', { style: styles.button, onClick: exportDictation }, '导出听写纸（Word）'),
            h('span', { style: styles.muted }, '共 ' + (data ? data.total : 0) + ' 词，今日到期 ' + (data ? data.due : 0))),
          notice ? h('div', { style: { ...styles.muted, marginTop: 6 } }, notice) : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '听写播放（今日词本 · 只放你自己录入的词）'),
          h('div', { style: { ...styles.card, padding: '18px 16px' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8, flexWrap: 'wrap' } },
              h('span', { style: styles.muted }, '今日词包 ' + items.length + ' 个'
                + (data && data.rest > 0 ? '（词表共 ' + data.total + '，今天只播这一包）' : '')),
              h('span', { style: { ...styles.muted, fontVariantNumeric: 'tabular-nums' } }, (items.length === 0 ? 0 : cursor + 1) + ' / ' + items.length)),
            h('div', { style: { height: 8, borderRadius: 999, background: 'var(--hero-surface, #eef1f5)', overflow: 'hidden', marginBottom: 16 } },
              h('div', {
                style: {
                  height: '100%', borderRadius: 999, background: 'linear-gradient(90deg,#2563eb,#60a5fa)',
                  width: (items.length === 0 ? 0 : Math.round(((cursor + 1) / items.length) * 100)) + '%',
                  transition: 'width .25s ease',
                },
              })),
            h('div', { style: { textAlign: 'center', padding: '4px 0 12px' } },
              h('div', { style: { fontSize: 30, fontWeight: 750, letterSpacing: 2, minHeight: 42 } }, current ? (reveal ? current.word : '• • •') : '（今天的词都听完了）'),
              h('div', { style: { ...styles.muted, marginTop: 6 } }, reveal && current ? (current.phonetic || '') + ' ' + (current.meaning || '') : '播放时只念词，不显示拼写'),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, current ? '第 ' + ((Number(current.stage) || 0) + 1) + ' 轮 · 答对 ' + ((current.stats && current.stats.right) || 0) + ' 次' : '')),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' } },
              h('button', { style: styles.buttonPrimary, onClick: () => setPlaying(value => !value), disabled: items.length === 0 }, playing ? '暂停' : '开始播放'),
              h('button', { style: styles.button, onClick: nextWord, disabled: items.length === 0 }, '下一个'),
              h('button', { style: styles.button, onClick: () => speakWord(currentWord), disabled: !current }, '再念一遍'),
              h('button', { style: styles.button, onClick: () => setReveal(value => !value) }, reveal ? '隐藏拼写' : '显示拼写'),
              h('button', { style: styles.button, onClick: rebuildDeck }, '换一组'),
              h('select', { style: styles.select, value: String(intervalSec), onChange: event => setIntervalSec(Number(event.target.value)) },
                [3, 4, 6, 8].map(sec => h('option', { key: sec, value: String(sec) }, sec + ' 秒'))),
),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' } },
              h('button', { style: styles.button, onClick: () => current && mark(current.id, true) }, '认识 · 推进一轮'),
              h('button', { style: styles.button, onClick: () => current && mark(current.id, false) }, '不认识 · 回第一轮'),
              h('button', { style: styles.button, onClick: () => { setCursor(0); setPlayedCount(0); setReveal(false) } }, '重听本组')),
            h('div', { style: { ...styles.muted, marginTop: 10, textAlign: 'center' } },
              '已听 ' + playedCount + ' 次 · ' + (speechSupported ? '朗读走系统语音' : '当前环境不支持语音朗读')))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '多模式练习'),
          h('div', { style: styles.legend }, '拼写 / 听写 / 例句 / 选择四种模式；今日词本只放你自己录入的词，词库是导入的大词表——两边分开练。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' } },
            h('span', { style: styles.muted }, '练习来源'),
            h('button', {
              style: { ...styles.button, padding: '2px 10px', fontSize: 12, background: practiceSource === 'today' ? 'var(--hero-primary)' : undefined, color: practiceSource === 'today' ? 'var(--hero-on-primary)' : undefined },
              onClick: () => { setPracticeSource('today'); setPracticeCursor(0); setPracticeNotice('') },
            }, '今日词本（自输入）'),
            h('button', {
              style: { ...styles.button, padding: '2px 10px', fontSize: 12, background: practiceSource === 'bank' ? 'var(--hero-primary)' : undefined, color: practiceSource === 'bank' ? 'var(--hero-on-primary)' : undefined },
              onClick: loadBankPractice,
            }, '词库（导入）')),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' } },
            [['spell', '拼写'], ['dictation', '听写'], ['example', '例句'], ['choice', '选择']].map(([value, label]) => h('button', {
              key: value,
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, background: practiceMode === value ? 'var(--hero-primary)' : undefined, color: practiceMode === value ? 'var(--hero-on-primary)' : undefined },
              onClick: () => { setPracticeMode(value); setPracticeInput(''); setPracticeNotice('') },
            }, label)),
            data && data.modeStats
              ? h('span', { style: styles.muted }, '分模式成绩：' + [['spell', '拼写'], ['dictation', '听写'], ['example', '例句'], ['choice', '选择']].map(([key, label]) => {
                const bucket = data.modeStats[key] || { right: 0, wrong: 0 }
                return label + ' ' + bucket.right + '/' + (bucket.right + bucket.wrong)
              }).join(' · '))
              : null),
          practice
            ? h('div', { style: { ...styles.card, padding: '16px 14px', marginTop: 8 } },
              h('div', { style: styles.muted }, '第 ' + (practiceCursor + 1) + ' / ' + items.length + ' 个 · 第 ' + ((Number(practice.stage) || 0) + 1) + ' 轮'),
              practiceMode === 'spell'
                ? h('div', { style: { fontSize: 22, fontWeight: 700, margin: '6px 0' } }, practice.meaning || '（无释义，按拼写）')
                : null,
              practiceMode === 'dictation'
                ? h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0' } },
                  h('button', { style: styles.button, onClick: () => speakWord(practice.word) }, '播放'),
                  h('span', { style: styles.muted }, practice.phonetic || '听发音后拼写'))
                : null,
              practiceMode === 'example'
                ? h('div', { style: { fontSize: 15, lineHeight: 1.8, margin: '6px 0' } }, practiceBlanked || ('（没有例句）' + (practice.meaning || '')))
                : null,
              practiceMode === 'choice'
                ? (practiceChoices.length >= 2
                  ? h('div', null,
                    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 6, flexWrap: 'wrap' } },
                      h('span', { style: { fontSize: 28, fontWeight: 750, letterSpacing: 0.5 } }, practice.word),
                      practice.phonetic ? h('span', { style: styles.muted }, practice.phonetic) : null,
                      h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => speakWord(practice.word) }, '播放')),
                    h('div', { style: { ...styles.muted, marginTop: 4 } }, '从下面四个释义里选出正确的一个'),
                    h('div', { style: { display: 'grid', gap: 6, marginTop: 8 } },
                      practiceChoices.map(option => h('button', {
                        key: option,
                        style: { ...styles.button, textAlign: 'left', justifyContent: 'flex-start' },
                        onClick: () => submitPractice(option),
                      }, option))))
                  : h('div', { style: styles.empty }, '词里至少要有 2 个带释义的词才能做选择题'))
                : h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
                  h('input', {
                    style: { ...styles.input, flex: '1 1 220px', minWidth: 180 },
                    placeholder: practiceMode === 'dictation' ? '听完拼写（回车提交）' : '拼写（回车提交）',
                    value: practiceInput,
                    onChange: event => setPracticeInput(event.target.value),
                    onKeyDown: event => { if (event.key === 'Enter') submitPractice() },
                  }),
                  h('button', { style: styles.buttonPrimary, onClick: () => submitPractice() }, '提交'),
                  h('button', { style: styles.button, onClick: nextPractice }, '下一个')),
              practiceNotice ? h('div', { style: { ...styles.muted, marginTop: 8 } }, practiceNotice) : null)
            : h('div', { style: styles.empty }, '今日词包是空的：先在下面批量录入或从词库取 20 个。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '词表'),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 } },
            h('button', {
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, background: groupFilter === '' ? 'var(--hero-primary)' : undefined, color: groupFilter === '' ? 'var(--hero-on-primary)' : undefined },
              onClick: () => setGroupFilter(''),
            }, '全部 ' + items.length),
            groups.map(group => h('button', {
              key: group.label,
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, background: groupFilter === group.label ? 'var(--hero-primary)' : undefined, color: groupFilter === group.label ? 'var(--hero-on-primary)' : undefined },
              onClick: () => setGroupFilter(group.label),
            }, group.label + ' · ' + group.count)),
            h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: generateGroups }, '生成今日分组')),
          groupNotice ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, groupNotice) : null,
          visibleItems.length === 0
            ? h('div', { style: styles.empty }, '还没有单词。把阅读里遇到的词贴进来就行。')
            : h('table', { style: styles.table },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '分组'),
                h('th', { style: styles.th }, '单词'),
                h('th', { style: styles.th }, '释义'),
                h('th', { style: styles.th }, '轮次'),
                h('th', { style: styles.th }, '下次'),
                h('th', { style: styles.th }, '标记'))),
              h('tbody', null, visibleItems.map(item => h('tr', { key: item.id },
                h('td', { style: styles.td }, labelOf(item)),
                h('td', { style: styles.td }, h('strong', null, item.word), h('span', { style: styles.muted }, ' ' + (item.phonetic || ''))),
                h('td', { style: styles.td }, item.meaning || '—'),
                h('td', { style: styles.td }, String(item.stage)),
                h('td', { style: styles.td }, item.nextAt || '—'),
                h('td', { style: styles.td },
                  h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => mark(item.id, true) }, '已掌握'),
                  h('button', { style: { ...styles.button, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: () => mark(item.id, false) }, '易错'),
                  h('button', { style: { ...styles.danger, marginLeft: 6, padding: '2px 8px', fontSize: 12 }, onClick: confirmThen('确定删除这个词？', () => removeWord(item.id)) }, '删除'))))))))
    }





    /** 冲刺模式：倒计时 + 高频薄弱点 + 今日一套。 */
    function SprintTab (props) {
      const [view, setView] = useState(null)
      const [mastery, setMastery] = useState(null)
      const [tasks, setTasks] = useState(null)
      const [sprint, setSprint] = useState(null)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState(null)
      const [blockMin, setBlockMin] = useState(25)
      const [running, setRunning] = useState(false)
      const [elapsed, setElapsed] = useState(0)
      const plannedSec = blockMin * 60
      const mmss = (sec) => String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')

      useEffect(() => {
        let alive = true
        Promise.all([getJson(API + '/overview'), getJson(API + '/mastery'), getJson(API + '/tasks'), getJson(API + '/sprint')])
          .then(([overview, masteryData, taskData, sprintData]) => {
            if (!alive) return
            setView(overview); setMastery(masteryData); setTasks(taskData); setSprint(sprintData); setError(null)
          })
          .catch(err => { if (alive) setError(err && err.message ? err.message : String(err)) })
        return () => { alive = false }
      }, [props.refreshKey])

      useEffect(() => {
        if (!running) return undefined
        const timer = setInterval(() => setElapsed(value => value + 1), 1000)
        return () => clearInterval(timer)
      }, [running])

      const reloadSprint = async () => {
        try {
          setSprint(await getJson(API + '/sprint'))
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const postSprint = async (result) => {
        try {
          const out = await postJson(API + '/sprint/record', { targetType: 'free', plannedSec, actualSec: elapsed, result })
          setNotice(out.line)
          setRunning(false)
          if (result !== 'paused') setElapsed(0)
          await reloadSprint()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const days = view && view.daysLeft !== null && view.daysLeft !== undefined ? view.daysLeft : null
      const weak = ((mastery && mastery.points) || [])
        .filter(item => item.mastery !== null && item.mastery < 0.7)
        .sort((left, right) => left.mastery - right.mastery)
        .slice(0, 5)
      const taskList = (tasks && tasks.tasks) || []

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, error) : null,
        h('div', { style: styles.section },
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 40, fontWeight: 800, letterSpacing: -1 } }, days === null ? 'D-?' : 'D-' + days),
            h('div', { style: styles.muted }, days === null ? '考试日未设置' : (days <= 30 ? '最后冲刺：只做高频题和错题' : '按计划推进，薄弱点优先')),
            view && view.phase ? h('span', { style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-primary) 35%, transparent)', color: 'var(--hero-primary)' } }, view.phase.name) : null),
          h('div', { style: styles.legend }, '冲刺逻辑：分低的知识点先补，错题到期先做，其余按计划推进。不做新东西。')),
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '冲刺学习块（计时）'),
          h('div', { style: styles.legend }, '选一个时长开始计时：完成 / 跳过 / 暂停都会留痕，实际用时进入学习事件与今日冲刺统计。'),
          notice ? h('div', { style: { ...styles.muted, marginTop: 6 } }, notice) : null,
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 } },
            [15, 25, 45].map(min => h('button', {
              key: min,
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, borderColor: blockMin === min ? 'var(--hero-primary)' : undefined },
              onClick: () => { if (!running) { setBlockMin(min); setElapsed(0) } },
            }, min + ' 分钟')),
            h('span', { style: { fontSize: 26, fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: 96, textAlign: 'center' } }, mmss(Math.max(0, plannedSec - elapsed))),
            running
              ? h('button', { style: styles.button, onClick: () => { setRunning(false); postSprint('paused') } }, '暂停并记录')
              : h('button', { style: styles.buttonPrimary, onClick: () => setRunning(true) }, elapsed > 0 ? '继续' : '开始'),
            h('button', { style: { ...styles.button, opacity: elapsed > 0 ? 1 : 0.5 }, onClick: () => { if (elapsed > 0) postSprint('done') } }, '完成'),
            h('button', { style: { ...styles.button, opacity: elapsed > 0 ? 1 : 0.5 }, onClick: () => { if (elapsed > 0) postSprint('skipped') } }, '跳过')),
          sprint ? h('div', { style: { ...styles.muted, marginTop: 8 } }, sprint.line) : null),
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '高频薄弱点（前 5）'),
          weak.length === 0
            ? h('div', { style: styles.empty }, '还没有可算掌握度的数据，先做一套题或标几条错因。')
            : h('div', { style: { display: 'grid', gap: 8 } },
              weak.map(item => h('div', {
                key: String(item.subject) + '|' + item.point,
                style: { border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '10px 12px', background: 'var(--hero-content, #fff)' },
              },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8 } },
                h('span', { style: { fontWeight: 650 } }, item.point),
                h('span', { style: { ...styles.muted, fontVariantNumeric: 'tabular-nums' } }, Math.round(item.mastery * 100) + '%')),
              h('div', { style: { height: 6, borderRadius: 999, background: 'var(--hero-surface, #f4f4f5)', marginTop: 6, overflow: 'hidden' } },
                h('div', { style: { height: '100%', width: Math.max(3, Math.round(item.mastery * 100)) + '%', background: item.mastery < 0.5 ? '#f31260' : '#f5a524', borderRadius: 999 } })),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, (item.subjectName || item.subject) + ' · 错过 ' + item.wrong + ' 道'))))),
        h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '今日一套'),
          taskList.length === 0
            ? h('div', { style: styles.empty }, '今天没有硬任务。可以抽一套卷子（试卷页）或复习到期错题。')
            : h('div', { style: { display: 'grid', gap: 8 } },
              taskList.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '10px 12px', background: 'var(--hero-content, #fff)' } },
                h('div', null,
                  h('div', { style: { fontWeight: 600 } }, task.title),
                  h('div', { style: styles.muted }, task.detail || '')),
                task.tab ? h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab(task.tab) }, '去做') : null))),
          h('div', { style: { marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('button', { style: styles.button, onClick: () => props.onGoTab && props.onGoTab('mistakes') }, '刷到期错题'),
            h('button', { style: styles.button, onClick: () => props.onGoTab && props.onGoTab('bank') }, '抽一套卷子'),
            h('button', { style: styles.button, onClick: () => props.onGoTab && props.onGoTab('words') }, '过今日单词'))))
    }

    /** 推荐：每天不同的知识点 / 单词 / 一题 / 写作句型 / 热门快讯。 */
    /** 日期分组标签：11.30 */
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

    function FeedTab (props) {
      const t = props.t || ((key, fallback) => fallback)
      const [feed, setFeed] = useState(null)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [reveal, setReveal] = useState(false)
      const [article, setArticle] = useState(null)

      const load = useCallback(async (fresh) => {
        try {
          const result = await getJson(API + '/feed' + (fresh ? '?fresh=1' : ''))
          setFeed(result)
          setReveal(false)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load(false) }, [load, props.refreshKey])

      const sendFeedback = async (item, action) => {
        try {
          const result = await postJson(API + '/feed/feedback', {
            itemId: item.id,
            itemType: item.type,
            subject: item.subject || '',
            point: item.point || (item.type === 'point' ? item.title : ''),
            action,
          })
          setNotice(result.line)
          await load(false)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const feedbackRow = (item) => h('div', { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' } },
        item.reason ? h('span', { style: { ...styles.muted, flex: '1 1 260px' } }, '推荐理由：' + item.reason) : h('span', { style: { flex: '1 1 260px' } }),
        [['irrelevant', '不相关'], ['mastered', '已掌握'], ['later', '稍后']].map(([action, label]) =>
          h('button', {
            key: action,
            style: { ...styles.button, padding: '2px 8px', fontSize: 11 },
            onClick: () => sendFeedback(item, action),
          }, label)))

      const items = (feed && feed.items) || []
      const points = items.filter(item => item.type === 'point')
      const words = items.find(item => item.type === 'words')
      const question = items.find(item => item.type === 'question')
      const pattern = items.find(item => item.type === 'pattern')
      const news = items.filter(item => item.type === 'news')
      const tones = ['#006FEE', '#f31260', '#17c964', '#f5a524', '#9353d3', '#06b7db']

      const cardStyle = { border: '1px solid var(--hero-border, rgba(17,17,17,.08))', borderRadius: 12, padding: '12px 14px', background: 'var(--hero-content, #fff)' }

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '推荐接口出错：' + error) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
        h('div', { style: styles.section },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: styles.sectionTitle }, t('section.feed', '今日推荐') + (feed ? ' · ' + feed.date : '')),
            h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
              h('span', { style: styles.muted }, feed ? (feed.newsOnline ? '含热门快讯' : '离线模式') : '加载中…'),
              h('button', { style: styles.button, onClick: () => load(true) }, t('feed.shuffle', '换一批')))),
          h('div', { style: styles.legend }, '按日期做种子：同一天稳定、第二天自动换一批；知识点取你「薄弱（<70%）」的科目各一个。'),
          h('div', { style: { display: 'grid', gap: 10 } },
            points.map(item => h('div', { key: item.id, style: cardStyle },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 } },
                h('span', { style: { fontSize: 12, color: tones[item.subject.length % tones.length], fontWeight: 650 } }, item.subjectName || item.subject),
                h('span', { style: styles.muted }, item.detail || '')),
              h('div', { style: { fontSize: 17, fontWeight: 720, marginTop: 4, letterSpacing: -0.2 } }, item.title),
              item.brief ? h('div', { style: { fontSize: 13.5, lineHeight: 1.85, marginTop: 8, color: 'var(--hero-text, #3f3f46)' } }, item.brief) : null,
              item.steps && item.steps.length > 0
                ? h('ul', { style: { margin: '8px 0 0', paddingLeft: 18 } },
                  item.steps.map((step, index) => h('li', { key: index, style: { fontSize: 13, lineHeight: 1.75, color: 'var(--hero-muted, #52525b)', marginBottom: 4 } }, step)))
                : null,
              feedbackRow(item),
              h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab('mistakes') }, '去看错题'),
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab('bank') }, '去练一道')))))),
        words ? h('div', { style: { ...styles.section } },
          h('div', { style: styles.sectionTitle }, words.title),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            words.words.map(word => h('span', { key: word.word, style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-primary) 40%, transparent)', color: 'var(--hero-primary)' } }, word.word + (word.meaning ? ' ' + word.meaning : '')))),
          feedbackRow(words),
          h('div', { style: { marginTop: 10 } },
            h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => props.onGoTab && props.onGoTab('words') }, '去听写'),
            h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12, marginLeft: 8 }, onClick: () => props.onGoTab && props.onGoTab('typing') }, '去打一遍'))) : null,
        question ? h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, question.title),
          h('div', { style: { fontSize: 14, lineHeight: 1.7 } }, question.stem || '（题干为空）'),
          reveal && question.answer ? h('div', { style: { marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13 } },
            '答案：' + question.answer + (question.analysis ? ' · ' + question.analysis : '')) : null,
          feedbackRow(question),
          h('div', { style: { marginTop: 10 } },
            h('button', { style: styles.buttonPrimary, onClick: () => setReveal(value => !value) }, reveal ? t('feed.hide', '隐藏答案') : t('feed.answer', '显示答案')),
            h('button', { style: { ...styles.button, marginLeft: 8 }, onClick: () => props.onGoTab && props.onGoTab('bank') }, '去题库'))) : null,
        pattern ? h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, pattern.title),
          h('div', { style: { fontSize: 15, fontStyle: 'italic', lineHeight: 1.9 } }, '“' + pattern.detail + '”'),
          pattern.cn ? h('div', { style: { fontSize: 14, marginTop: 6, color: 'var(--hero-muted, #52525b)' } }, pattern.cn) : null,
          pattern.usage ? h('div', { style: { ...styles.muted, marginTop: 6 } }, '用法：' + pattern.usage) : null,
          pattern.source ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '出处：' + pattern.source) : null,
          feedbackRow(pattern)) : null,        news.length > 0 ? h('div', { style: styles.section },
          h('div', { style: styles.sectionTitle }, '热门快讯'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 } },
            news.map(item => h('div', {
              key: item.id,
              role: 'button',
              tabIndex: 0,
              title: '在本地查看摘要',
              onClick: () => setArticle(item),
              onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setArticle(item) } },
              style: { display: 'flex', flexDirection: 'column', borderRadius: 14, overflow: 'hidden', border: '1px solid var(--hero-border, rgba(17,17,17,.08))', background: 'var(--hero-content, #fff)', boxShadow: '0 1px 2px rgba(17,17,17,.04)', transition: 'transform .16s ease, box-shadow .16s ease', cursor: 'pointer' },
            },
            h('div', { style: { position: 'relative' } },
              item.image
                ? h('img', { src: item.image, alt: '', loading: 'lazy', style: { width: '100%', height: 160, objectFit: 'cover', display: 'block' } })
                : h('div', { style: { height: 160, background: 'linear-gradient(135deg,' + tones[(item.tone || 0) % tones.length] + ', rgba(0,0,0,.35))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 26, letterSpacing: 2 } }, (item.source || '热')[0]),
              h('span', { style: { position: 'absolute', left: 10, top: 10, padding: '2px 8px', borderRadius: 999, background: 'rgba(17,17,17,.55)', color: '#fff', fontSize: 11 } }, item.source || '资讯')),
            
            h('div', { style: { padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 auto' } },
              h('div', { style: { fontSize: 14.5, fontWeight: 660, lineHeight: 1.6, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, item.title),
              item.summary ? h('div', { style: { ...styles.muted, fontSize: 13, lineHeight: 1.65, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, item.summary) : null,
              h('div', { style: { display: 'flex', gap: 10, marginTop: 'auto', paddingTop: 4, alignItems: 'center' } },
                h('span', { style: styles.muted }, relTime(item.at)),
                item.url ? h('a', { href: item.url, target: '_blank', rel: 'noreferrer', onClick: (event) => event.stopPropagation(), style: { fontSize: 12, color: 'var(--hero-primary, #006FEE)', textDecoration: 'none' } }, '原文') : null)))))) : null,
        article
          ? h('div', {
            style: { position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(17,17,17,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 },
            onClick: () => setArticle(null),
            role: 'presentation',
          },
          h('div', {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': '快讯内容',
            style: { width: 'min(720px, 94vw)', maxHeight: '84vh', overflow: 'auto', background: 'var(--hero-content, #fff)', borderRadius: 16, padding: '18px 20px', boxShadow: '0 12px 40px rgba(0,0,0,.22)' },
            onClick: (event) => event.stopPropagation(),
          },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' } },
            h('div', null,
              h('div', { style: styles.muted }, (article.source || '资讯') + ' · ' + relTime(article.at)),
              h('h2', { style: { margin: '4px 0 0', fontSize: 19, lineHeight: 1.5 } }, article.title)),
            h('button', { style: styles.button, onClick: () => setArticle(null) }, '关闭')),
          article.image ? h('img', { src: article.image, alt: '', style: { width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 10, marginTop: 12, display: 'block' } }) : null,
          h('div', { style: { marginTop: 12, fontSize: 14, lineHeight: 1.9, whiteSpace: 'pre-wrap', color: 'var(--hero-text, #3f3f46)' } },
            article.summary || '这条快讯暂时只有标题；可点下方「打开原文」查看完整内容。'),
          article.reason ? h('div', { style: { ...styles.muted, marginTop: 10 } }, article.reason) : null,
          h('div', { style: { marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' } },
            article.url
              ? h('a', { href: article.url, target: '_blank', rel: 'noreferrer', style: { fontSize: 13, color: 'var(--hero-primary)', textDecoration: 'underline', padding: '8px 4px' } }, '打开原文')
              : h('span', { style: styles.muted }, '（这条没有原文链接）'),
            h('button', { style: styles.buttonPrimary, onClick: () => setArticle(null) }, '留在本地'))))
          : null)
    }

    /** 打字练习：拿今日词包练，统计 CPM / 准确率 / 薄弱词（借鉴 monkeytype、keybr）。 */
    /** 统一页头：标题 + 一句说明 + 右侧操作。 */
    function PageHeader (props) {
      return h('div', { style: { marginBottom: 12 } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
          h('h2', { style: { margin: 0, fontSize: 19, fontWeight: 750, letterSpacing: -0.3 } }, props.title),
          props.actions || null),
        props.desc ? h('div', { style: { marginTop: 4, fontSize: 12.5, color: 'var(--hero-muted, #71717a)' } }, props.desc) : null)
    }

    function TypingTab (props) {
      const t = props.t || ((key, fallback) => fallback)
      const [queue, setQueue] = useState([])
      const [stats, setStats] = useState(null)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [running, setRunning] = useState(false)
      const [index, setIndex] = useState(0)
      const [input, setInput] = useState('')
      const [startAt, setStartAt] = useState(0)
      const [tick, setTick] = useState(0)
      const [duration, setDuration] = useState(60)
      const [correctChars, setCorrectChars] = useState(0)
      const [totalChars, setTotalChars] = useState(0)
      const [errors, setErrors] = useState([])
      const [summary, setSummary] = useState(null)
      const inputRef = useRef(null)

      const loadWords = useCallback(async () => {
        try {
          const result = await getJson(API + '/words')
          setQueue((result.items || []).map(item => item.word).filter(Boolean))
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      const loadStats = useCallback(async () => {
        try { setStats(await getJson(API + '/typing/stats')) } catch { /* 统计失败不影响练习 */ }
      }, [])

      useEffect(() => { loadWords(); loadStats() }, [loadWords, loadStats, props.refreshKey])

      useEffect(() => {
        if (!running) return undefined
        const timer = setInterval(() => setTick(value => value + 1), 250)
        return () => clearInterval(timer)
      }, [running])

      const elapsedSec = running ? Math.max(0, (Date.now() - startAt) / 1000) : 0
      const accuracy = totalChars > 0 ? correctChars / totalChars : 1
      const cpm = running ? Math.round((correctChars / Math.max(0.5, elapsedSec)) * 60) : 0
      const progressPct = Math.min(100, Math.round((elapsedSec / duration) * 100))

      const finish = useCallback(async () => {
        if (!running) return
        const seconds = Math.max(1, (Date.now() - startAt) / 1000)
        const cpmValue = Math.round((correctChars / seconds) * 60)
        const accuracyValue = totalChars > 0 ? correctChars / totalChars : 1
        setRunning(false)
        setSummary({ cpm: cpmValue, accuracy: accuracyValue, words: index, durationSec: seconds })
        try {
          const result = await postJson(API + '/typing', {
            mode: 'time', durationSec: seconds, chars: Math.max(1, totalChars),
            correctChars: Math.max(0, correctChars), words: index, errors: errors.slice(-40),
          })
          setNotice(result.line)
          await loadStats()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [running, startAt, correctChars, totalChars, index, errors, loadStats])

      useEffect(() => {
        if (!running) return
        if ((Date.now() - startAt) / 1000 >= duration) finish()
      }, [tick, running, startAt, duration, finish])

      const start = () => {
        if (queue.length === 0) { setError('词表还是空的：先去「单词」页加词'); return }
        setRunning(true); setStartAt(Date.now()); setIndex(0); setInput('')
        setCorrectChars(0); setTotalChars(0); setErrors([]); setSummary(null); setNotice('')
        setTimeout(() => { if (inputRef.current) inputRef.current.focus() }, 0)
      }

      const submitWord = () => {
        if (!running) return
        const expected = String(queue[index % Math.max(1, queue.length)] || '')
        const typed = input
        const same = typed.trim().toLowerCase() === expected.toLowerCase()
        const correct = same ? expected.length : Math.min(expected.length, typed.length)
        setTotalChars(value => value + Math.max(typed.length, expected.length))
        setCorrectChars(value => value + correct)
        if (!same) setErrors(list => [...list, { expected, typed }])
        setInput('')
        setIndex(value => value + 1)
      }

      const target = queue.length > 0 ? String(queue[index % queue.length] || '') : ''
      return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(0, 1fr)', gap: 14, alignItems: 'start' } },
        error ? h('div', { style: { ...styles.error, marginTop: 12, gridColumn: '1 / -1' } }, error) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 8, textAlign: 'center', gridColumn: '1 / -1' } }, notice) : null,
        h('div', { style: styles.section },
          h(PageHeader, { title: t('section.typing', '打字练习'), desc: '拿「今日词包」的词练；空格/回车提交一个词，时间到自动结算，打错的词会进「最常打错」。' }),
          h('div', { style: { textAlign: 'center', padding: '12px 0 8px' } },
            h('div', { style: { fontSize: 34, fontWeight: 750, letterSpacing: 1.5, minHeight: 48 } },
              running ? target : (summary ? '本轮结束' : '准备好就开始')),
            h('div', { style: { ...styles.muted, marginTop: 6, minHeight: 18 } },
              queue.slice(index + 1, index + 5).join(' · '))),
          h('input', {
            ref: inputRef,
            style: { ...styles.input, width: '100%', textAlign: 'center', fontSize: 18, fontFamily: 'ui-monospace, Consolas, monospace' },
            value: input,
            disabled: !running,
            placeholder: running ? '照着上面的词打，空格/回车提交' : '点「开始」',
            onChange: event => setInput(event.target.value),
            onKeyDown: event => {
              if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); submitWord() }
            },
          }),
          h('div', { style: { display: 'flex', gap: 18, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums', fontSize: 13 } },
            h('span', null, t('typing.time', '时间') + ' ' + Math.floor(elapsedSec) + 's'),
            h('span', null, 'CPM ' + cpm),
            h('span', null, t('typing.accuracy', '准确率') + ' ' + Math.round(accuracy * 100) + '%'),
            h('span', null, '词 ' + index)),
          h('div', { style: { height: 6, borderRadius: 999, background: 'var(--hero-surface, #f4f4f5)', overflow: 'hidden', marginTop: 10 } },
            h('div', { style: { height: '100%', width: progressPct + '%', background: 'var(--hero-primary)', borderRadius: 999, transition: 'width .25s ease' } })),
          h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' } },
            running
              ? h('button', { style: styles.buttonPrimary, onClick: finish }, t('typing.stop', '结束'))
              : h('button', { style: styles.buttonPrimary, onClick: start, disabled: queue.length === 0 }, t('typing.start', '开始')),
            h('button', { style: styles.button, onClick: start }, t('typing.restart', '重来')),
            h('button', { style: styles.button, onClick: loadWords }, t('typing.newWords', '换一组')),
            h('select', { style: styles.select, value: String(duration), onChange: event => setDuration(Number(event.target.value)) },
              [30, 60, 120].map(sec => h('option', { key: sec, value: String(sec) }, sec + 's')))),
          summary
            ? h('div', { style: { marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--hero-surface, #f4f4f5)', fontSize: 13, textAlign: 'center' } },
              '本轮：' + summary.cpm + ' CPM · 准确率 ' + Math.round(summary.accuracy * 100) + '% · ' + summary.words + ' 词 / ' + Math.round(summary.durationSec) + 's')
            : null),
        h('div', { style: styles.section },
          h(PageHeader, { title: t('typing.stats', '打字统计'), desc: '本地记录，只存在你自己的数据目录里。' }),
          stats && stats.total > 0
            ? h('div', null,
              h('div', { style: styles.row },
                h(Stat, { label: t('typing.best', '最佳'), value: String(stats.bestCpm || 0) + ' CPM' }),
                h(Stat, { label: t('typing.avg', '近 10 次'), value: String(stats.avgCpm || 0) + ' CPM' }),
                h(Stat, { label: t('typing.accuracy', '准确率'), value: Math.round((stats.avgAccuracy || 0) * 100) + '%' }),
                h(Stat, { label: t('typing.total', '总次数'), value: String(stats.total) })),
              stats.weakWords && stats.weakWords.length > 0
                ? h('div', { style: { marginTop: 10 } },
                  h('div', { style: styles.legend }, t('typing.weakest', '最常打错')),
                  h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                    stats.weakWords.map(item => h('span', { key: item.word, style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-danger) 40%, transparent)', color: 'var(--hero-danger)' } }, item.word + ' ×' + item.count))))
                : null,
              h('div', { style: { ...styles.muted, marginTop: 10 } }, stats.line))
            : h('div', { style: styles.empty }, '还没有打字记录，完成一轮就会出现在这里。')))
    }

    /** 题库：整卷识别沉淀下来的题目，可按知识点抽题组卷。 */
    const PRACTICE_KIND_TEXT = { fill: '填空', reading: '阅读理解', set: '题组' }

    /** P2-5 互动练习：填空 / 阅读理解 / 题组；本地判分 + 续学。 */
    function PracticeTab (props) {
      const subjects = props.subjects || []
      const [status, setStatus] = useState(null)
      const [papers, setPapers] = useState([])
      const [session, setSession] = useState(null)
      const [question, setQuestion] = useState(null)
      const [pendingNext, setPendingNext] = useState(null)
      const [feedback, setFeedback] = useState(null)
      const [value, setValue] = useState('')
      const [kind, setKind] = useState('fill')
      const [subject, setSubject] = useState('')
      const [count, setCount] = useState('10')
      const [paperId, setPaperId] = useState('')
      const [onlyAudited, setOnlyAudited] = useState(false)
      const [settingsDraft, setSettingsDraft] = useState({ kinds: ['fill', 'reading'], count: 10, subjects: [], onlyAudited: false })
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [settingsBusy, setSettingsBusy] = useState(false)
      const [settingsError, setSettingsError] = useState(null)
      const settingsLoaded = useRef(false)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState(false)
      const [lookup, setLookup] = useState(null)
      const [lexicon, setLexicon] = useState(null)

      const load = useCallback(async () => {
        try {
          const [practiceData, paperData, lexiconData] = await Promise.all([getJson(API + '/practice?limit=10'), getJson(API + '/papers'), getJson(API + '/lexicon?limit=20')])
          setStatus(practiceData)
          setPapers(paperData.items || [])
          setLexicon(lexiconData)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load, props.refreshKey])

      // ROI-5 练习设置：挂载时读一次（只初始化一次），把默认题型/题量/科目/是否只抽已审核题带到工具条
      useEffect(() => {
        if (settingsLoaded.current) return
        settingsLoaded.current = true
        let cancelled = false
        ;(async () => {
          try {
            const data = await getJson(API + '/practice/settings')
            if (cancelled || !data || !data.settings) return
            applySettings(data.settings)
          } catch (err) {
            if (!cancelled) setSettingsError(err && err.message ? err.message : String(err))
          }
        })()
        return () => { cancelled = true }
      }, [])

      const applySettings = (settings) => {
        if (!settings) return
        const nextKinds = Array.isArray(settings.kinds) && settings.kinds.length > 0 ? settings.kinds : ['fill', 'reading']
        const nextSubjects = Array.isArray(settings.subjects) ? settings.subjects : []
        setSettingsDraft({ kinds: nextKinds, count: settings.count || 10, subjects: nextSubjects, onlyAudited: settings.onlyAudited === true })
        setOnlyAudited(settings.onlyAudited === true)
        setKind(current => (nextKinds.includes(current) ? current : nextKinds[0]))
        setCount(String(settings.count || 10))
        setSubject(nextSubjects.length === 1 ? nextSubjects[0] : '')
      }

      const toggleDraftKind = (value) => {
        setSettingsDraft(current => ({
          ...current,
          kinds: current.kinds.includes(value) ? current.kinds.filter(item => item !== value) : [...current.kinds, value],
        }))
      }

      const toggleDraftSubject = (value) => {
        setSettingsDraft(current => ({
          ...current,
          subjects: current.subjects.includes(value) ? current.subjects.filter(item => item !== value) : [...current.subjects, value],
        }))
      }

      const saveSettings = async () => {
        setSettingsBusy(true)
        setSettingsError(null)
        try {
          const result = await postJson(API + '/practice/settings', {
            kinds: settingsDraft.kinds,
            count: Number(settingsDraft.count) || 0,
            subjects: settingsDraft.subjects,
            onlyAudited: settingsDraft.onlyAudited === true,
          })
          applySettings(result.settings)
          setSettingsOpen(false)
          notify('success', result.line || '练习设置已保存')
        } catch (err) {
          setSettingsError(err && err.message ? err.message : String(err))
        } finally {
          setSettingsBusy(false)
        }
      }

      const begin = async (payloadOverride) => {
        setBusy(true)
        setError(null)
        try {
          const payload = payloadOverride || (kind === 'set'
            ? { kind: 'set', paperId: paperId || undefined, onlyAudited }
            : { kind, subject: subject || undefined, count: Number(count) || 10, onlyAudited })
          const result = await postJson(API + '/practice/start', payload)
          setSession(result.session)
          setQuestion(result.question)
          setPendingNext(null)
          setFeedback(null)
          setValue('')
          setNotice(result.line)
          await load()
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          if (message.indexOf('只抽已审核题') >= 0 || message.indexOf('empty-practice-audited') >= 0) {
            setError(null)
            notify('warn', '只抽已审核题时没有可用题目：去「练习设置」里关闭「只抽已审核题」，或先在题库审核通过一些题。')
          } else {
            setError(message)
          }
        } finally {
          setBusy(false)
        }
      }

      const resume = () => {
        if (!status || !status.active) return
        setSession(status.active)
        setQuestion(status.activeQuestion)
        setPendingNext(null)
        setFeedback(null)
        setValue('')
        setNotice('继续上次练习：第 ' + (status.active.index + 1) + ' / ' + status.active.total + ' 题')
      }

      const submit = async () => {
        if (!session) return
        if (String(value || '').trim() === '') { setError('先写答案再提交'); return }
        setBusy(true)
        setError(null)
        try {
          const result = await postJson(API + '/practice/answer', { id: session.id, answer: value })
          setSession(result.session)
          setPendingNext(result.nextQuestion)
          setFeedback({ correct: result.correct, expected: result.expected, analysis: result.analysis })
          setValue('')
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const next = () => {
        setFeedback(null)
        setValue('')
        if (pendingNext) {
          setQuestion(pendingNext)
          setPendingNext(null)
        } else {
          setQuestion(null)
        }
      }

      const reset = () => {
        setSession(null)
        setQuestion(null)
        setPendingNext(null)
        setFeedback(null)
        setValue('')
        setError(null)
        setLookup(null)
      }

      // LWT 风格：在文章里点词 → 查义 → 标记生词/在学/已会 → 回收进今日词本
      const sentenceOf = (text, word) => {
        const source = String(text || '')
        const index = source.toLowerCase().indexOf(String(word || '').toLowerCase())
        if (index < 0) return ''
        let start = index
        while (start > 0 && !/[.!?。！？\n]/.test(source[start - 1])) start -= 1
        let end = index
        while (end < source.length && !/[.!?。！？\n]/.test(source[end])) end += 1
        return source.slice(start, Math.min(end + 1, source.length)).trim().slice(0, 300)
      }

      const refreshLexicon = async () => {
        try { setLexicon(await getJson(API + '/lexicon?limit=20')) } catch { /* 保留旧列表 */ }
      }

      const openLookup = async (word) => {
        const context = question && question.passage ? sentenceOf(question.passage, word) : ''
        try {
          const result = await postJson(API + '/lexicon/lookup', {
            word,
            context,
            ...(question && question.passageId ? { passageId: question.passageId } : {}),
            remember: true,
          })
          setLookup(result)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const markLookup = async (status) => {
        if (!lookup) return
        try {
          const result = await postJson(API + '/lexicon/mark', {
            word: lookup.word,
            status,
            ...(question && question.passageId ? { passageId: question.passageId } : {}),
            ...(lookup.contexts && lookup.contexts[0] && lookup.contexts[0].text ? { context: lookup.contexts[0].text } : {}),
          })
          setLookup({ ...lookup, status: result.item.status, statusText: result.item.status === 'new' ? '生词' : (result.item.status === 'learning' ? '在学' : '已会') })
          setNotice(result.line)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const recycleWord = async (word) => {
        try {
          const result = await postJson(API + '/lexicon/recycle', { word, limit: 1 })
          setNotice(result.line)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const recycleBatch = async () => {
        try {
          const result = await postJson(API + '/lexicon/recycle', { limit: 10 })
          setNotice(result.line)
          await refreshLexicon()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const renderPassage = (text) => h('div', { style: { ...styles.muted, marginTop: 8, background: 'var(--hero-surface, #f7f8fa)', padding: '8px 10px', borderRadius: 8, lineHeight: 1.9, whiteSpace: 'pre-wrap' } },
        String(text || '').split(/(\s+)/).map((token, index) => {
          const match = /^([^A-Za-z']*)([A-Za-z][A-Za-z'-]*)([^A-Za-z']*)$/.exec(token)
          if (!match) return token
          return h('span', { key: 'tok' + index },
            match[1],
            h('a', {
              style: { color: 'var(--hero-primary, #0369a1)', cursor: 'pointer', borderBottom: '1px dotted currentColor' },
              title: '点击查词',
              onClick: () => openLookup(match[2]),
            }, match[2]),
            match[3])
        }))

      const active = status && status.active ? status.active : null
      const historyRows = status && Array.isArray(status.sessions) ? status.sessions : []

      const startPanel = h('div', { style: styles.section },
        h(SectionTitle, null, '互动练习'),
        h('div', { style: styles.legend }, '本地判分，不调模型：填空题 / 阅读理解 / 题组（试卷）。作答前不显示答案，完成后写 practice.answer / practice.complete 学习事件；未完成的练习可随时续学。'),
        h('div', { style: { ...styles.toolbar, marginTop: 8 } },
          h('select', { style: styles.select, value: kind, onChange: event => setKind(event.target.value) },
            h('option', { value: 'fill' }, '填空题'),
            h('option', { value: 'reading' }, '阅读理解'),
            h('option', { value: 'set' }, '题组（试卷）')),
          kind === 'set'
            ? h('select', { style: styles.select, value: paperId, onChange: event => setPaperId(event.target.value) },
              h('option', { value: '' }, '最近一张试卷'),
              papers.slice(0, 10).map(paper => h('option', { key: paper.id, value: paper.id }, String(paper.title || paper.id).slice(0, 40))))
            : h('select', { style: styles.select, value: subject, onChange: event => setSubject(event.target.value) },
              h('option', { value: '' }, '全部科目'),
              subjects.map(item => h('option', { key: item.key, value: item.key }, item.name))),
          kind === 'set'
            ? null
            : h('input', { style: { ...styles.input, width: 80 }, type: 'number', min: 1, max: 50, value: count, onChange: event => setCount(event.target.value) }),
          h('button', { style: styles.buttonPrimary, onClick: () => begin(), disabled: busy }, busy ? '准备中…' : '开始练习'),
          active ? h('button', { style: styles.button, onClick: resume }, '继续：' + active.title + '（' + (active.index + 1) + '/' + active.total + '）') : null,
          h('button', { style: styles.button, onClick: () => setSettingsOpen(true) }, onlyAudited ? '练习设置 · 只抽已审核' : '练习设置')),
        !settingsOpen && settingsError ? h('div', { style: { ...styles.error, marginTop: 8 } }, '练习设置读取失败：' + settingsError) : null)

      const feedbackPanel = feedback
        ? h('div', { style: { marginTop: 10, padding: '8px 10px', borderRadius: 8, background: feedback.correct ? 'color-mix(in srgb, var(--hero-success) 15%, var(--hero-content))' : 'color-mix(in srgb, var(--hero-danger) 15%, var(--hero-content))' } },
          h('strong', { style: { color: feedback.correct ? 'var(--hero-success)' : 'var(--hero-danger)' } }, feedback.correct ? '✓ 答对了' : '✗ 答错了'),
          h('div', { style: { marginTop: 4, fontSize: 13 } }, '参考答案：' + (feedback.expected || '—')),
          feedback.analysis ? h('div', { style: { ...styles.muted, marginTop: 2 } }, '解析：' + feedback.analysis) : null)
        : null

      const questionPanel = session && question
        ? h('div', { style: { ...styles.card, marginTop: 12, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
            h('strong', null, session.title),
            h('span', { style: styles.muted }, '第 ' + (session.index + 1) + ' / ' + session.total + ' 题 · 已答 ' + session.answered + ' · 正确 ' + session.correct)),
          question.passage
            ? renderPassage(question.passage)
            : null,
          lookup
            ? h('div', { style: { marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'color-mix(in srgb, var(--hero-primary) 10%, var(--hero-content))', border: '1px solid color-mix(in srgb, var(--hero-primary) 30%, transparent)' } },
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
                h('strong', null, lookup.word),
                lookup.phonetic ? h('span', { style: styles.muted }, lookup.phonetic) : null,
                h('span', { style: styles.pill }, lookup.statusText || '未收录')),
              h('div', { style: { marginTop: 4 } }, lookup.meaning || '（本地暂无释义，可标记后回收再补）'),
              h('div', { style: { ...styles.muted, marginTop: 2 } },
                (lookup.sources && lookup.sources.length > 0 ? '来源：' + lookup.sources.join(' / ') : '未在本地词库')
                + (lookup.inToday ? ' · 已在今日词本' : '')),
              h('div', { style: { display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' } },
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => markLookup('new') }, '生词'),
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => markLookup('learning') }, '在学'),
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => markLookup('known') }, '已会'),
                h('button', { style: { ...styles.buttonPrimary, padding: '2px 8px', fontSize: 12 }, onClick: () => recycleWord(lookup.word) }, '回收进今日词本'),
                h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => setLookup(null) }, '关闭')))
            : null,
          h('div', { style: { marginTop: 10, fontSize: 15, fontWeight: 600 } }, (question.kind === 'fill' ? '填空：' : '') + question.stem),
          (question.options || []).length > 0
            ? h('div', { style: { display: 'grid', gap: 6, marginTop: 8 } },
              question.options.map((option, index) => {
                const letter = String.fromCharCode(65 + index)
                return h('button', {
                  key: letter,
                  style: { ...styles.button, textAlign: 'left', background: value === letter ? 'var(--hero-primary-soft)' : undefined, borderColor: value === letter ? 'var(--hero-primary)' : undefined },
                  onClick: () => { if (!feedback) setValue(letter) },
                }, letter + '. ' + option)
              }))
            : h('input', {
              style: { ...styles.input, width: '100%', marginTop: 8 },
              placeholder: '写下答案后按 Enter 或点提交',
              value,
              onChange: event => setValue(event.target.value),
              onKeyDown: event => { if (event.key === 'Enter' && !feedback) submit() },
              disabled: Boolean(feedback),
            }),
          feedbackPanel,
          h('div', { style: { marginTop: 10, display: 'flex', gap: 8 } },
            feedback
              ? h('button', { style: styles.buttonPrimary, onClick: next }, pendingNext ? '下一题' : '完成')
              : h('button', { style: styles.buttonPrimary, onClick: submit, disabled: busy || String(value || '').trim() === '' }, busy ? '判分中…' : '提交答案'),
            h('button', { style: styles.button, onClick: reset }, '结束这组')))
        : null

      const donePanel = session && session.status === 'done' && !question
        ? h('div', { style: { ...styles.card, marginTop: 12 } },
          h('strong', null, '这组练习已完成'),
          h('div', { style: { ...styles.muted, marginTop: 6 } }, '正确 ' + session.correct + ' / ' + session.total + ' · 正确率 ' + (session.accuracy ?? 0) + '%'),
          h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
            h('button', { style: styles.buttonPrimary, onClick: () => { reset(); begin() } }, '再练一组'),
            h('button', { style: styles.button, onClick: reset }, '关闭')))
        : null

      const activePanel = !session && active
        ? h('div', { style: { ...styles.card, marginTop: 12 } },
          h('strong', null, '上次练习未完成'),
          h('div', { style: { ...styles.muted, marginTop: 4 } }, active.title + ' · 第 ' + (active.index + 1) + ' / ' + active.total + ' 题'),
          h('button', { style: { ...styles.buttonPrimary, marginTop: 8 }, onClick: resume }, '继续练习'))
        : null

      const historyPanel = h('div', { style: styles.section },
        h(SectionTitle, null, '练习记录'),
        historyRows.length === 0
          ? h(EmptyBlock, { text: '还没有练习记录', hint: '先开始一组填空或阅读理解。' })
          : h('div', { style: { overflowX: 'auto', marginTop: 8 } },
            h('table', { style: { ...styles.table, minWidth: 620 } },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '类型'),
                h('th', { style: styles.th }, '标题'),
                h('th', { style: styles.th }, '正确 / 题数'),
                h('th', { style: styles.th }, '正确率'),
                h('th', { style: styles.th }, '状态'),
                h('th', { style: styles.th }, '时间'))),
              h('tbody', null, historyRows.map(item => h('tr', { key: item.id },
                h('td', { style: styles.td }, PRACTICE_KIND_TEXT[item.kind] || item.kind),
                h('td', { style: styles.td }, String(item.title || '').slice(0, 40)),
                h('td', { style: styles.td }, item.correct + ' / ' + item.total),
                h('td', { style: styles.td }, (item.accuracy ?? 0) + '%'),
                h('td', { style: styles.td }, item.status === 'done' ? '已完成' : '进行中'),
                h('td', { style: styles.td }, fmtTime(item.updatedAt))))))))

      const lexiconCounts = (lexicon && lexicon.counts) || { new: 0, learning: 0, known: 0, total: 0 }
      const lexiconRows = lexicon && Array.isArray(lexicon.items) ? lexicon.items : []
      const lexiconPanel = h('div', { style: styles.section },
        h(SectionTitle, null, '上下文生词本'),
        h('div', { style: styles.legend }, '阅读/练习里点词查询会记到这里；标记「生词 / 在学 / 已会」，回收后进入今日词本，用拼写/听写复习。'),
        h('div', { style: { ...styles.muted, marginTop: 4, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' } },
          h('span', null, '生词 ' + lexiconCounts.new + ' · 在学 ' + lexiconCounts.learning + ' · 已会 ' + lexiconCounts.known),
          h('button', { style: { ...styles.buttonPrimary, padding: '2px 10px', fontSize: 12 }, onClick: recycleBatch }, '回收 10 个进今日词本')),
        lexiconRows.length === 0
          ? h(EmptyBlock, { text: '还没有上下文生词', hint: '在阅读理解题的文章里点一个单词试试。' })
          : h('div', { style: { overflowX: 'auto', marginTop: 8 } },
            h('table', { style: { ...styles.table, minWidth: 620 } },
              h('thead', null, h('tr', null,
                h('th', { style: styles.th }, '单词'),
                h('th', { style: styles.th }, '状态'),
                h('th', { style: styles.th }, '释义'),
                h('th', { style: styles.th }, '上下文'),
                h('th', { style: styles.th }, '操作'))),
              h('tbody', null, lexiconRows.map(item => h('tr', { key: item.id },
                h('td', { style: styles.td }, item.word),
                h('td', { style: styles.td }, item.status === 'new' ? '生词' : (item.status === 'learning' ? '在学' : '已会')),
                h('td', { style: styles.td }, item.meaning || '—'),
                h('td', { style: { ...styles.td, maxWidth: 260 } }, String((item.contexts && item.contexts[0] && item.contexts[0].text) || '').slice(0, 60) || '—'),
                h('td', { style: styles.td },
                  h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => recycleWord(item.word) }, '回收'))))))))

      const settingsModal = h(Modal, {
        open: settingsOpen,
        title: '练习设置',
        width: 660,
        onClose: () => setSettingsOpen(false),
        footer: h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
          h('button', { style: styles.button, onClick: () => setSettingsOpen(false) }, '取消'),
          h('button', { style: styles.buttonPrimary, onClick: saveSettings, disabled: settingsBusy }, settingsBusy ? '保存中…' : '保存')),
      },
      h('div', { style: { display: 'grid', gap: 14 } },
        settingsError ? h('div', { style: styles.error }, '练习设置出错：' + settingsError) : null,
        h('div', null,
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '题型（可多选，至少选一个）'),
          h('div', { style: { display: 'flex', gap: 14, flexWrap: 'wrap' } },
            ['fill', 'reading', 'set'].map(value => h('label', { key: value, style: { display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' } },
              h('input', { type: 'checkbox', checked: settingsDraft.kinds.includes(value), onChange: () => toggleDraftKind(value) }),
              PRACTICE_KIND_TEXT[value])))),
        h('div', null,
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '默认题量（1-50）'),
          h('input', {
            style: { ...styles.input, width: 120 },
            type: 'number',
            min: 1,
            max: 50,
            value: settingsDraft.count,
            onChange: event => setSettingsDraft(current => ({ ...current, count: event.target.value })),
          })),
        h('div', null,
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '来源科目（不选 = 全部科目）'),
          subjects.length === 0
            ? h('div', { style: styles.muted }, '当前档案还没有科目，先在设置里建科目')
            : h('div', { style: { display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } },
              subjects.map(item => h('label', { key: item.key, style: { display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: settingsDraft.subjects.includes(item.key), onChange: () => toggleDraftSubject(item.key) }),
                item.name)))),
        h('label', { style: { display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' } },
          h('input', { type: 'checkbox', checked: settingsDraft.onlyAudited, onChange: event => setSettingsDraft(current => ({ ...current, onlyAudited: event.target.checked })) }),
          h('span', null, '只抽已审核题（来源更稳，题会少一些）')),
        h('div', { style: styles.muted }, '只抽已审核题时，填空/阅读理解只从「可正式组卷」的题里抽；题组只保留试卷快照里「已审核」的题。')))

      return h('div', null,
        settingsModal,
        error ? h(ErrorBlock, { text: '练习接口出错：' + error, onRetry: load }) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
        startPanel,
        questionPanel,
        donePanel,
        activePanel,
        lexiconPanel,
        historyPanel)
    }
    function QuestionsTab (props) {
      const subjects = props.subjects || []
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState('')
      const [subject, setSubject] = useState('')
      const [keyword, setKeyword] = useState('')
      const [applied, setApplied] = useState('')
      const [title, setTitle] = useState('')
      const [count, setCount] = useState('20')
      const [importUrl, setImportUrl] = useState('')
      const [importText, setImportText] = useState('')
      const [importSubject, setImportSubject] = useState('cs')
      const [importParsed, setImportParsed] = useState(null)
      const [importBusy, setImportBusy] = useState(false)
      const [auditFilter, setAuditFilter] = useState('')
      const [verifyFilter, setVerifyFilter] = useState('')
      const [verifyTarget, setVerifyTarget] = useState(null)
      const [verifyForm, setVerifyForm] = useState({ institution: '', examYear: '', title: '', url: '', file: '' })
      const [verifyBusy, setVerifyBusy] = useState(false)
      const [onlyReviewed, setOnlyReviewed] = useState(false)
      const [editTarget, setEditTarget] = useState(null)
      const [editForm, setEditForm] = useState(null)
      const [editBase, setEditBase] = useState(null)
      const [editBusy, setEditBusy] = useState(false)
      const [transferPreview, setTransferPreview] = useState(null)
      const [viewMode, setViewMode] = useState('compact')
      const [selectedIds, setSelectedIds] = useState([])
      const [detailId, setDetailId] = useState(null)
      const [detailFull, setDetailFull] = useState(null)
      const [operations, setOperations] = useState(null)
      const [operationsOpen, setOperationsOpen] = useState(false)
      const [operationsBusy, setOperationsBusy] = useState(false)
      const sortRef = useRef('')
      // 列表分组：默认「分组」，选择记 localStorage；折叠状态只记在本页内存里。
      const [groupView, setGroupView] = useState(() => readGroupView('questions'))
      const [collapsedGroups, setCollapsedGroupsState] = useState(() => readCollapsedGroups('questions'))
      // 折叠状态跨刷新记忆（按页签存），并兼容全部收起/展开的整对象更新
      const setCollapsedGroups = (next) => {
        if (typeof next === 'function') {
          setCollapsedGroupsState(prev => {
            const value = next(prev)
            writeCollapsedGroups('questions', value)
            return value
          })
        } else {
          writeCollapsedGroups('questions', next)
          setCollapsedGroupsState(next)
        }
      }
      const changeGroupView = (next) => { setGroupView(next); writeGroupView('questions', next) }
      const toggleGroup = (key) => setCollapsedGroups(prev => ({ ...prev, [key]: !prev[key] }))
      const collapseOtherGroups = (keepKey) => setCollapsedGroups(collapsedOthers(groups, keepKey))

      const runImport = async (apply) => {
        setImportBusy(true)
        try {
          const result = await postJson(API + '/questions/import-public', {
            url: importUrl.trim(),
            text: importText,
            subject: importSubject,
            sourceNote: importUrl.trim() !== '' ? '公开网页 ' + importUrl.trim() : '粘贴文本',
            apply: apply === true,
          })
          setImportParsed(result)
          setNotice(result.line)
          if (apply === true) {
            setImportText('')
            await load(applied, subject, auditFilter, verifyFilter)
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setImportBusy(false)
        }
      }

      const load = useCallback(async (nextKeyword, nextSubject, nextAudit, nextVerify) => {
        try {
          const params = []
          if (nextSubject) params.push('subject=' + encodeURIComponent(nextSubject))
          if (nextKeyword) params.push('q=' + encodeURIComponent(nextKeyword))
          if (nextAudit) params.push('audit=' + encodeURIComponent(nextAudit))
          if (nextVerify) params.push('verify=' + encodeURIComponent(nextVerify))
          if (sortRef.current) params.push('sort=' + encodeURIComponent(sortRef.current))
          // ROI-6：列表走字段白名单（只回列表页需要的字段；答案/解析/正文/证据不下发，编辑与详情按 id 补全）
          params.push('fields=list')
          const result = await getJson(API + '/questions' + (params.length > 0 ? '?' + params.join('&') : ''))
          setData(result)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load('', '', '', '') }, [load, props.refreshKey])

      const remove = async (id) => {
        try {
          const result = await postJson(API + '/questions/remove', { id })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const review = async (id, status) => {
        try {
          const result = await postJson(API + '/questions/review', { id, status })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const setLifecycle = async (id, status) => {
        try {
          const result = await postJson(API + '/questions/lifecycle', { id, status })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const checkQuality = async (id) => {
        try {
          const result = await postJson(API + '/questions/quality', { id })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const verifySource = async (id, payload) => {
        setVerifyBusy(true)
        try {
          const result = await postJson(API + '/questions/verify-source', { id, ...payload })
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setVerifyBusy(false)
        }
      }

      const openVerifyForm = (item) => {
        setVerifyTarget(item.id)
        setVerifyForm({
          institution: (item.sourceMeta && item.sourceMeta.publisher) || '',
          examYear: (item.sourceMeta && item.sourceMeta.examYear) || '',
          title: (item.sourceMeta && item.sourceMeta.title) || '',
          url: (item.sourceMeta && item.sourceMeta.url) || '',
          file: '',
        })
        setError(null)
      }

      const submitVerify = async () => {
        if (verifyTarget === null) return
        const evidence = {
          institution: verifyForm.institution.trim(),
          examYear: verifyForm.examYear.trim(),
          title: verifyForm.title.trim(),
          url: verifyForm.url.trim(),
          file: verifyForm.file.trim(),
        }
        try {
          await verifySource(verifyTarget, { status: 'verified', official: true, evidence, note: '题库页人工核验' })
          setVerifyTarget(null)
        } catch {
          /* verifySource 已设置 error */
        }
      }

      const build = async () => {
        try {
          const result = await postJson(API + '/questions/paper', {
            title: title.trim() || undefined,
            subject: subject || undefined,
            count: Number(count) || 20,
            auditPolicy: onlyReviewed ? 'verified-only' : undefined,
          })
          setNotice(result.line + '，去「试卷」页可以看到它')
          setTitle('')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // P3-2：题目 JSON/CSV 导入导出（导出文件落到库根/导出，导入先预演再确认）
      const exportBank = async (format) => {
        setImportBusy(true)
        try {
          const result = await getJson(API + '/export/questions?format=' + format)
          setNotice(result.line)
          window.open(API + '/media?path=' + encodeURIComponent(result.file), '_blank')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setImportBusy(false)
        }
      }

      const pickImportFile = async (event) => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        try {
          const content = await file.text()
          const format = /\.csv$/i.test(file.name) ? 'csv' : 'json'
          const result = await postJson(API + '/import/questions', { format, text: content, apply: false })
          setTransferPreview({ ...result, content, format, name: file.name })
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const applyTransfer = async () => {
        if (!transferPreview) return
        setImportBusy(true)
        try {
          const result = await postJson(API + '/import/questions', { format: transferPreview.format, text: transferPreview.content, apply: true })
          setTransferPreview(null)
          setNotice(result.line)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setImportBusy(false)
        }
      }

      // ROI-6：列表是精简数据，编辑需要的 passage/evidence/math/tech/code 原文按 id 再拉一次；失败退回列表行数据并提示
      const fetchFullQuestion = async (id) => {
        try {
          const full = await getJson(API + '/questions?id=' + encodeURIComponent(id))
          return (full && full.item) || null
        } catch (err) {
          setNotice('完整题目读取失败，已退回列表数据编辑：' + (err && err.message ? err.message : String(err)))
          return null
        }
      }

      // 列表字段白名单（fields=list）不带 options/answer/analysis；打开详情时按 id 补全完整字段（失败退回列表行数据）
      useEffect(() => {
        let alive = true
        if (!detailId) {
          setDetailFull(null)
          return () => { alive = false }
        }
        fetchFullQuestion(detailId).then(full => { if (alive && full) setDetailFull(full) })
        return () => { alive = false }
      }, [detailId])

      // P0-3：编辑题目 = 生成新版本；只提交有变化的字段（后端对无变化返回 400 no-change）
      const openEditForm = async (item) => {
        const full = await fetchFullQuestion(item.id)
        const source = full || item
        setEditBase(source)
        setEditTarget(source.id)
        setEditForm({
          stem: source.stem || '',
          options: (source.options || []).join('\n'),
          answer: source.answer || '',
          analysis: source.analysis || '',
          point: source.point || '',
          difficulty: String(source.difficulty || 3),
          kind: source.kind || 'choice',
          // P2-1b：写作/翻译评分 rubric，一行「评分点|分值|说明」
          rubric: (Array.isArray(source.rubric) ? source.rubric : [])
            .map(entry => entry.point + '|' + entry.points + (entry.detail ? '|' + entry.detail : ''))
            .join('\n'),
          // P2-2：数学独立校验元数据（JSON）
          math: source.math ? JSON.stringify(source.math, null, 2) : '',
          // P2-3：计算机适用版本/知识点依据（JSON）
          tech: source.tech ? JSON.stringify(source.tech, null, 2) : '',
          // P2-4：C 语言代码题编译环境与测试用例（JSON）
          code: source.code ? JSON.stringify(source.code, null, 2) : '',
        })
        setError(null)
      }

      const submitEdit = async () => {
        if (editTarget === null || editForm === null) return
        setEditBusy(true)
        try {
          const current = editBase || items.find(row => row.id === editTarget) || {}
          const rubric = String(editForm.rubric || '').split(/\n+/)
            .map(line => line.trim())
            .filter(Boolean)
            .map(line => {
              const parts = line.split('|').map(part => part.trim())
              const points = Number(parts[1])
              return {
                point: parts[0] || '',
                points: Number.isFinite(points) ? points : 0,
                ...(parts[2] ? { detail: parts[2] } : {}),
              }
            })
            .filter(entry => entry.point !== '' && entry.points > 0)
          // P2-2：数学独立校验元数据（JSON 文本）
          let math = null
          const mathText = String(editForm.math || '').trim()
          if (mathText !== '') {
            try {
              math = JSON.parse(mathText)
            } catch {
              throw new Error('数学独立校验 JSON 格式不对（需要 { answerExpr, samples:[{x, expected}], steps? }）')
            }
          }
          // P2-3：计算机题适用版本/知识点依据（JSON 文本）
          let tech = null
          const techText = String(editForm.tech || '').trim()
          if (techText !== '') {
            try {
              tech = JSON.parse(techText)
            } catch {
              throw new Error('计算机适用版本 JSON 格式不对（需要 { product, version, basis, asOf? }）')
            }
          }
          // P2-4：C 语言代码题编译环境与测试用例（JSON 文本）
          let code = null
          const codeText = String(editForm.code || '').trim()
          if (codeText !== '') {
            try {
              code = JSON.parse(codeText)
            } catch {
              throw new Error('C 语言环境 JSON 格式不对（需要 { standard, compiler, platform, inputs:[{stdin, expected}] }）')
            }
          }
          const candidate = {
            stem: editForm.stem.trim(),
            options: String(editForm.options || '').split(/\n+/).map(line => line.trim()).filter(Boolean),
            answer: editForm.answer.trim(),
            analysis: editForm.analysis.trim(),
            point: editForm.point.trim(),
            difficulty: Number(editForm.difficulty) || 3,
            kind: editForm.kind.trim() || 'choice',
            rubric,
            math,
            tech,
            code,
          }
          const payload = { id: editTarget }
          for (const key of Object.keys(candidate)) {
            const oldValue = current[key] !== undefined ? current[key] : (key === 'options' ? [] : key === 'difficulty' ? 3 : '')
            if (JSON.stringify(oldValue) !== JSON.stringify(candidate[key])) payload[key] = candidate[key]
          }
          if (Object.keys(payload).length === 1) throw new Error('没有修改任何字段')
          const result = await postJson(API + '/questions/edit', payload)
          setNotice(result.line)
          setEditTarget(null)
          setEditForm(null)
          setEditBase(null)
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setEditBusy(false)
        }
      }

      const items = (data && data.items) || []
      const points = (data && data.points) || []
      // 科目顺序 = props.subjects 顺序；知识点按中文排序，空知识点归「未标注知识点」
      const groups = groupedCatalog(items, subjects)
      const subjectName = (key) => {
        const found = subjects.find(entry => entry.key === key)
        return found ? found.name : (key || '—')
      }

      const detailItem = detailId ? ((detailFull && detailFull.id === detailId ? detailFull : items.find(item => item.id === detailId)) || null) : null
      const toggleSelected = (id) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(entry => entry !== id) : prev.concat(id)) }
      // 组头「全选本组」：只把本组题目并入已选，不动其他组
      const selectGroup = (group) => { setSelectedIds(prev => Array.from(new Set(prev.concat(((group && group.items) || []).map(item => item.id))))) }
      const allVisibleSelected = items.length > 0 && items.every(item => selectedIds.includes(item.id))
      const toggleSelectAll = () => { setSelectedIds(allVisibleSelected ? [] : items.map(item => item.id)) }
      // 分组时把「组头 + 组内行」摊平成 tbody 子节点；平铺时就是原列表
      const displayRows = (() => {
        if (groupView !== 'grouped') return items
        const rows = []
        groups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedGroups[group.key]) group.items.forEach(item => rows.push(item))
        })
        return rows
      })()
      const loadOperations = async () => {
        setOperationsBusy(true)
        try {
          setOperations(await getJson(API + '/operations?limit=20'))
        } catch (err) {
          notify('error', '读取操作记录失败：' + (err && err.message ? err.message : String(err)))
        } finally {
          setOperationsBusy(false)
        }
      }
      const openOperations = () => { setOperationsOpen(true); loadOperations() }
      // UX13/UX18：批量操作可撤销——成功 toast 带「撤销」，操作记录弹层也能撤销
      const undoOperation = async (operationId) => {
        try {
          const result = await postJson(API + '/operations/undo', { id: operationId })
          notify('success', result.line)
          await load(applied, subject, auditFilter, verifyFilter)
          if (operationsOpen) await loadOperations()
        } catch (err) {
          notify('error', '撤销失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const batchRun = async (action, status) => {
        if (selectedIds.length === 0) return
        try {
          const result = await postJson(API + '/records/batch', { kind: 'questions', ids: selectedIds, action, status })
          if (action === 'export') downloadJson('dsh-study-题库.json', result.items)
          if (result.operationId && (action === 'delete' || action === 'status')) {
            notify('success', result.line, {
              duration: 9000,
              action: { label: '撤销', onClick: () => undoOperation(result.operationId) },
            })
          } else {
            notify('success', result.line)
          }
          setSelectedIds([])
          await load(applied, subject, auditFilter, verifyFilter)
        } catch (err) {
          notify('error', '批量操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const qualitySummary = (item) => {
        if (!item.quality || !item.quality.checked) return '未校验'
        const issues = (item.quality.issues || []).length
        const warnings = (item.quality.warnings || []).length
        return item.quality.ok ? (warnings > 0 ? '通过 · 待补 ' + warnings : '通过') : '待修 ' + issues
      }
      const auditLabel = { unreviewed: '未审', reviewed: '已审', disputed: '存疑' }
      const verifyLabel = { unverified: '未核验', pending: '待核验', verified: '已核验', rejected: '已拒绝' }
      const lifecycleLabel = { practice: '可练习', pending: '待审核', eligible: '可组卷', disabled: '停用' }
      const compactTable = h('div', { style: { overflowX: 'auto', marginTop: 10 } },
        h('table', { style: { ...styles.table, minWidth: 560 } },
          h('thead', null, h('tr', null,
            h('th', { style: { ...styles.th, width: 34 } },
              h('input', { type: 'checkbox', checked: allVisibleSelected, onChange: toggleSelectAll, title: '全选当前页' })),
            h('th', { style: styles.th }, '题干'),
            h('th', { style: styles.th }, '科目 / 知识点'),
            h('th', { style: styles.th }, '状态'),
            h('th', { style: styles.th }, '更新'),
            h('th', { style: styles.th }, '操作'))),
          h('tbody', null, displayRows.map(item => item && item.__group
            ? h(GroupTableRow, {
              key: 'group:' + item.__group.key, group: item.__group, colSpan: 6, unit: ' 题',
              collapsed: !!collapsedGroups[item.__group.key],
              extra: h('span', { style: { display: 'inline-flex', gap: 6 } },
                h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => selectGroup(item.__group) }, '全选本组'),
                h(GroupOtherButton, { onClick: () => collapseOtherGroups(item.__group.key) })),
              onToggle: () => toggleGroup(item.__group.key),
            })
            : h('tr', { key: item.id },
            h('td', { style: { ...styles.td, width: 34 } },
              h('input', { type: 'checkbox', checked: selectedIds.includes(item.id), onChange: () => toggleSelected(item.id) })),
            h('td', { style: { ...styles.td, maxWidth: 360, cursor: 'pointer' }, onClick: () => setDetailId(item.id), title: oneLineText(item.stem) },
              stemPreview(item.stem),
              item.version
                ? h('span', { style: { ...styles.pill, marginLeft: 6, borderColor: 'color-mix(in srgb, var(--hero-primary) 45%, transparent)', color: 'var(--hero-primary)' } }, 'v' + item.version)
                : null),
            h('td', { style: styles.td },
              h('div', null, subjectName(item.subject)),
              h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)' } }, item.point || '—')),
            h('td', { style: styles.td },
              h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: item.audit && item.audit.status === 'reviewed' ? 'var(--hero-success)' : (item.audit && item.audit.status === 'disputed' ? 'var(--hero-warn)' : 'var(--hero-muted)') } },
                  auditLabel[(item.audit && item.audit.status) || 'unreviewed']),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: (item.sourceVerify && item.sourceVerify.status) === 'verified' ? 'var(--hero-success)' : 'var(--hero-muted)' } },
                  verifyLabel[(item.sourceVerify && item.sourceVerify.status) || 'unverified']),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: item.quality && item.quality.checked && !item.quality.ok ? 'var(--hero-warn)' : 'var(--hero-success)' } },
                  qualitySummary(item)))),
            h('td', { style: { ...styles.td, whiteSpace: 'nowrap' } }, String(item.updatedAt || '').slice(0, 10) || '—'),
            h('td', { style: styles.td },
              h('div', { style: { display: 'flex', gap: 6, whiteSpace: 'nowrap' } },
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => setDetailId(item.id) }, '详情'),
                h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => openEditForm(item) }, '编辑'))))))))

      const detailDrawer = h(Drawer, { open: detailItem !== null, title: '题目详情', onClose: () => setDetailId(null) },
        detailItem
          ? h('div', { style: { display: 'grid', gap: 10 } },
            h('div', { style: { fontWeight: 600, lineHeight: 1.6, fontSize: 14 } }, detailItem.stem || '（无题干）'),
            Array.isArray(detailItem.options) && detailItem.options.length > 0
              ? h('ol', { style: { margin: 0, paddingLeft: 18 } }, detailItem.options.map((option, index) => h('li', { key: index }, option)))
              : null,
            h('div', null, h('b', null, '答案：'), detailItem.answer || '—'),
            detailItem.analysis ? h('div', null, h('b', null, '解析：'), detailItem.analysis) : null,
            h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12.5, color: 'var(--hero-muted, #71717a)' } },
              h('div', null, '科目：' + subjectName(detailItem.subject)),
              h('div', null, '知识点：' + (detailItem.point || '—')),
              h('div', null, '题型：' + (detailItem.kind || '—')),
              h('div', null, '难度：' + String(detailItem.difficulty || 3)),
              h('div', null, '来源：' + (SOURCE_TEXT[detailItem.sourceType] || '待核实')),
              h('div', null, '版本：v' + (detailItem.version || 1)),
              h('div', { style: { gridColumn: '1 / -1' } }, '来源说明：' + ((detailItem.source && (detailItem.source.note || detailItem.source.paperId)) || '—')),
              h('div', { style: { gridColumn: '1 / -1' } }, '质量：' + qualitySummary(detailItem) + ' · 生命周期：' + (lifecycleLabel[detailItem.lifecycle] || '可练习'))),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 } },
              h('button', { style: styles.button, onClick: () => { setDetailId(null); openEditForm(detailItem) } }, '编辑'),
              h('button', { style: styles.button, onClick: () => openVerifyForm(detailItem) }, '核验来源'),
              h('button', { style: styles.button, onClick: () => checkQuality(detailItem.id) }, '校验质量'),
              h('button', { style: styles.danger, onClick: confirmThen('确定删除这道题？删除前会先自动备份题库。', () => { setDetailId(null); remove(detailItem.id) }) }, '删除')),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 } },
              h('span', { style: styles.muted }, '内容审核'),
              h('select', {
                style: styles.select, value: (detailItem.audit && detailItem.audit.status) || 'unreviewed',
                onChange: event => review(detailItem.id, event.target.value),
              },
                h('option', { value: 'unreviewed' }, '未审核'),
                h('option', { value: 'reviewed' }, '已审核'),
                h('option', { value: 'disputed' }, '存疑')),
              h('span', { style: styles.muted }, '生命周期'),
              h('select', {
                style: styles.select, value: detailItem.lifecycle === 'pending' ? 'pending' : (detailItem.lifecycle === 'disabled' ? 'disabled' : 'practice'),
                onChange: event => setLifecycle(detailItem.id, event.target.value),
              },
                h('option', { value: 'practice' }, '可练习'),
                h('option', { value: 'pending' }, '待审核'),
                h('option', { value: 'disabled' }, '停用')),
              h('span', { style: styles.muted }, '来源核验'),
              h('select', {
                style: styles.select, value: (detailItem.sourceVerify && detailItem.sourceVerify.status) || 'unverified',
                onChange: event => { if (event.target.value === 'verified') openVerifyForm(detailItem); else verifySource(detailItem.id, { status: event.target.value }) },
              },
                h('option', { value: 'unverified' }, '未核验'),
                h('option', { value: 'pending' }, '待核验'),
                h('option', { value: 'rejected' }, '已拒绝'),
                h('option', { value: 'verified' }, '已核验…'))))
          : null)

      const OPERATION_KIND_LABEL = { mistakes: '错题', questions: '题目', resources: '资料' }
      const OPERATION_ACTION_LABEL = { delete: '删除', mark: '标记已入库', status: '改生命周期' }
      const operationsModal = h(Modal, {
        open: operationsOpen,
        title: '操作记录（最近 20 条）',
        width: 780,
        onClose: () => setOperationsOpen(false),
      },
      h('div', { style: { display: 'grid', gap: 10 } },
        h('div', { style: styles.legend }, '批量删除 / 标记 / 改生命周期会在这里留一条记录（含操作前的完整快照）；每条只能撤销一次。'),
        operationsBusy && !operations
          ? h(LoadingBlock, { label: '读取操作记录…' })
          : !operations || (operations.items || []).length === 0
            ? h(EmptyBlock, { text: '还没有批量操作记录', hint: '在题库里批量删除或改生命周期之后，可以回到这里一键撤销。' })
            : h('div', { style: { overflowX: 'auto' } },
              h('table', { style: styles.table },
                h('thead', null, h('tr', null,
                  h('th', { style: styles.th }, '时间'),
                  h('th', { style: styles.th }, '对象'),
                  h('th', { style: styles.th }, '操作'),
                  h('th', { style: styles.th }, '数量'),
                  h('th', { style: styles.th }, '状态'),
                  h('th', { style: styles.th }, '撤销'))),
                h('tbody', null, operations.items.map(item => h('tr', { key: item.id },
                  h('td', { style: { ...styles.td, whiteSpace: 'nowrap' } }, String(item.at || '').replace('T', ' ').slice(0, 16) || '—'),
                  h('td', { style: styles.td }, OPERATION_KIND_LABEL[item.kind] || item.kind),
                  h('td', { style: styles.td }, (OPERATION_ACTION_LABEL[item.action] || item.action) + (item.status ? '（' + item.status + '）' : '')),
                  h('td', { style: styles.td }, String(item.count || 0)),
                  h('td', { style: styles.td }, item.undone
                    ? h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted, #71717a)' } }, '已撤销 ' + String(item.undoneAt || '').slice(0, 10))
                    : h('span', { style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-success) 45%, transparent)', color: 'var(--hero-success)' } }, '可撤销')),
                  h('td', { style: styles.td }, item.undone
                    ? null
                    : h('button', {
                      style: { ...styles.button, padding: '2px 10px', fontSize: 12 },
                      onClick: () => undoOperation(item.id),
                    }, '撤销'))))))),
        h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
          h('button', { style: styles.button, onClick: loadOperations, disabled: operationsBusy }, operationsBusy ? '刷新中…' : '刷新'),
          h('button', { style: styles.button, onClick: () => setOperationsOpen(false) }, '关闭'))))

      return h('div', null,
        detailDrawer,
        operationsModal,
        error ? h(ErrorBlock, { text: '题库接口出错：' + error, onRetry: () => load(applied, subject, auditFilter, verifyFilter) }) : null,
        notice ? h('div', { style: { ...styles.muted, marginTop: 12 } }, notice) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '公开资料导入（已停用）'),
          h('div', { style: styles.legend }, '公开网页抓取 / 粘贴导入已按用户决策停用（第二轮整改 R2-07）：默认关闭，未经重新授权不启用、不扩展。题目入库请用会话工具 study_question_add，来源会标注为 AI 原创 / 用户上传 / 待核实；官方真题需在题库页人工核验来源。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '题库'),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: -4, marginBottom: 6, flexWrap: 'wrap' } },
            h(GroupViewSwitch, { value: groupView, onChange: changeGroupView, label: '题库列表视图' }),
            groupView === 'grouped' ? h(GroupAllToggle, { groups, collapsed: collapsedGroups, onChange: setCollapsedGroups }) : null,
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setViewMode(viewMode === 'compact' ? 'full' : 'compact') }, viewMode === 'compact' ? '显示完整列' : '精简列'),
            h('span', { style: styles.muted }, viewMode === 'compact' ? '精简模式：点题干或「详情」打开抽屉，审核/核验/质量在抽屉里操作' : '完整模式：所有列内联编辑'),
            h('span', { style: styles.muted }, groupView === 'grouped' ? '分组：按科目 · 知识点归类，点组头折叠/展开' : '平铺：按接口返回顺序显示')),
          h('div', { style: styles.legend }, '来源类型（官方真题 / 公开练习 / AI 原创练习 / 用户上传 / 待核实）与两种审核分开：「内容审核」只管答案/解析（答案+解析都审过才算已审核，单审一项显示「部分」）；「来源核验」只管来源真实性，官方真题必须人工核验并填写证据。AI 原创不会标成真题。'),
          h('div', { style: { ...styles.muted, marginTop: 4 } },
            '内容审核：未审核 ' + ((data && data.auditCounts && data.auditCounts.unreviewed) || 0)
            + ' · 已审核 ' + ((data && data.auditCounts && data.auditCounts.reviewed) || 0)
            + ' · 存疑 ' + ((data && data.auditCounts && data.auditCounts.disputed) || 0)
            + '　｜　来源核验：未核验 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.unverified) || 0)
            + ' · 待核验 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.pending) || 0)
            + ' · 已核验 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.verified) || 0)
            + ' · 已拒绝 ' + ((data && data.sourceVerifyCounts && data.sourceVerifyCounts.rejected) || 0)),
          h('div', { style: { ...styles.toolbar, marginTop: 0 } },
            h('input', {
              style: styles.input, placeholder: '搜题干 / 知识点（回车）', value: keyword,
              onChange: event => setKeyword(event.target.value),
              onKeyDown: event => { if (event.key === 'Enter') { setApplied(keyword); load(keyword, subject, auditFilter, verifyFilter) } },
            }),
            h('button', { style: styles.buttonPrimary, onClick: () => { setApplied(keyword); load(keyword, subject, auditFilter, verifyFilter) } }, '搜索'),
            applied !== '' ? h('button', { style: styles.button, onClick: () => { setKeyword(''); setApplied(''); load('', subject, auditFilter, verifyFilter) } }, '清空') : null,
            h('select', { style: styles.select, value: subject, onChange: event => { setSubject(event.target.value); load(applied, event.target.value, auditFilter, verifyFilter) } },
              h('option', { value: '' }, '全部科目'),
              subjects.map(entry => h('option', { key: entry.key, value: entry.key }, entry.name))),
            h('select', {
              style: styles.select, value: auditFilter, title: '按内容审核状态筛选',
              onChange: event => { setAuditFilter(event.target.value); load(applied, subject, event.target.value, verifyFilter) },
            },
              h('option', { value: '' }, '内容审核：全部'),
              h('option', { value: 'unreviewed' }, '未审核'),
              h('option', { value: 'reviewed' }, '已审核'),
              h('option', { value: 'disputed' }, '存疑')),
            h('select', {
              style: styles.select, value: verifyFilter, title: '按来源核验状态筛选',
              onChange: event => { setVerifyFilter(event.target.value); load(applied, subject, auditFilter, event.target.value) },
            },
              h('option', { value: '' }, '来源核验：全部'),
              h('option', { value: 'unverified' }, '未核验'),
              h('option', { value: 'pending' }, '待核验'),
              h('option', { value: 'verified' }, '已核验'),
              h('option', { value: 'rejected' }, '已拒绝')),
            h('button', {
              style: styles.button,
              onClick: () => {
                sortRef.current = sortRef.current === 'risk' ? '' : 'risk'
                load(applied, subject, auditFilter, verifyFilter)
              },
            }, sortRef.current === 'risk' ? '风险优先 ✓' : '按风险排序')),
          h('div', { style: { ...styles.toolbar, margin: '10px 0 0' } },
            h('input', { style: styles.input, placeholder: '组卷标题（可空）', value: title, onChange: event => setTitle(event.target.value) }),
            h('input', { style: { ...styles.input, minWidth: 90, width: 90 }, type: 'number', min: 1, value: count, onChange: event => setCount(event.target.value) }),
            h('span', { style: styles.muted }, '题'),
            h('label', { style: { ...styles.muted, display: 'flex', alignItems: 'center', gap: 4 } },
              h('input', { type: 'checkbox', checked: onlyReviewed, onChange: event => setOnlyReviewed(event.target.checked) }),
              '仅用已审核题'),
            h('button', { style: styles.button, onClick: build }, '从题库组卷')),
          h('div', { style: { ...styles.toolbar, margin: '10px 0 0' } },
            h('button', { style: styles.button, onClick: () => exportBank('json'), disabled: importBusy }, '导出 JSON'),
            h('button', { style: styles.button, onClick: () => exportBank('csv'), disabled: importBusy }, '导出 CSV'),
            h('button', { style: styles.button, onClick: openOperations }, '操作记录'),
            h('label', { style: { ...styles.button, display: 'inline-flex', alignItems: 'center', cursor: 'pointer' } },
              importBusy ? '处理中…' : '导入 JSON/CSV',
              h('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', style: { display: 'none' }, onChange: pickImportFile }))),
          transferPreview
            ? h('div', { style: { ...styles.card, marginTop: 8, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
              h('div', { style: styles.cardLabel }, '导入预演「' + transferPreview.name + '」：可导入 ' + transferPreview.valid + ' · 重复 ' + transferPreview.duplicates + ' · 错误 ' + transferPreview.invalid
                + (transferPreview.officialDemoted > 0 ? ' · 官方真题降级 ' + transferPreview.officialDemoted : '')),
              transferPreview.errors && transferPreview.errors.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4 } }, transferPreview.errors.map(item => '第 ' + item.row + ' 行：' + item.message).join('；'))
                : null,
              transferPreview.preview && transferPreview.preview.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4 } }, '示例：' + transferPreview.preview.map(item => item.subject + '/' + item.kind + ' · ' + item.stem).join('；'))
                : null,
              h('div', { style: { display: 'flex', gap: 8, marginTop: 6 } },
                h('button', { style: styles.buttonPrimary, onClick: applyTransfer, disabled: importBusy || transferPreview.valid === 0 }, importBusy ? '导入中…' : '确认导入'),
                h('button', { style: styles.button, onClick: () => setTransferPreview(null) }, '取消')))
            : null,
          points.length > 0
            ? h('div', { style: { ...styles.muted, marginTop: 10 } }, '按知识点：' + points.slice(0, 8).map(item => item.point + '×' + item.count).join(' · '))
            : null,
          verifyTarget !== null
            ? h('div', { style: { ...styles.card, marginTop: 10, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
              h('div', { style: styles.cardLabel }, '人工核验来源（仅人工操作；证据不全会拒绝）'),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 } },
                h('input', { style: { ...styles.input, minWidth: 200 }, placeholder: '机构/院校（必填）', value: verifyForm.institution, onChange: event => setVerifyForm({ ...verifyForm, institution: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 110, width: 120 }, placeholder: '考试年份（必填）', value: verifyForm.examYear, onChange: event => setVerifyForm({ ...verifyForm, examYear: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 220, flex: '1 1 220px' }, placeholder: '资料标题（必填）', value: verifyForm.title, onChange: event => setVerifyForm({ ...verifyForm, title: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 240, flex: '1 1 240px' }, placeholder: '官方 URL（与原始文件二选一）', value: verifyForm.url, onChange: event => setVerifyForm({ ...verifyForm, url: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 200 }, placeholder: '原始文件标识（可选）', value: verifyForm.file, onChange: event => setVerifyForm({ ...verifyForm, file: event.target.value }) })),
              h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                h('button', { style: styles.buttonPrimary, onClick: submitVerify, disabled: verifyBusy }, verifyBusy ? '核验中…' : '确认核验并标记官方真题'),
                h('button', { style: styles.button, onClick: () => setVerifyTarget(null) }, '取消')))
            : null,
          editTarget !== null && editForm !== null
            ? h('div', { style: { ...styles.card, marginTop: 10, border: '1px solid color-mix(in srgb, var(--hero-primary) 40%, transparent)' } },
              h('div', { style: styles.cardLabel }, '编辑题目（保存为新版本；历史试卷保持原快照，内容变化会把审核打回未审核）'),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'inherit', marginTop: 6 },
                placeholder: '题干（必填）', value: editForm.stem,
                onChange: event => setEditForm({ ...editForm, stem: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'inherit', marginTop: 6 },
                placeholder: '选项（每行一个；判断题/填空题留空）', value: editForm.options,
                onChange: event => setEditForm({ ...editForm, options: event.target.value }),
              }),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 } },
                h('input', { style: { ...styles.input, minWidth: 220, flex: '1 1 220px' }, placeholder: '答案', value: editForm.answer, onChange: event => setEditForm({ ...editForm, answer: event.target.value }) }),
                h('input', { style: { ...styles.input, minWidth: 160 }, placeholder: '知识点', value: editForm.point, onChange: event => setEditForm({ ...editForm, point: event.target.value }) }),
                h('input', { style: { ...styles.input, width: 90 }, placeholder: '难度 1-5', value: editForm.difficulty, onChange: event => setEditForm({ ...editForm, difficulty: event.target.value }) })),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 48, fontFamily: 'inherit', marginTop: 8 },
                placeholder: '解析', value: editForm.analysis,
                onChange: event => setEditForm({ ...editForm, analysis: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 56, fontFamily: 'inherit', marginTop: 8 },
                placeholder: '评分 rubric（写作/翻译用；每行一个：评分点|分值|说明，如 内容切题|10|覆盖题目要求）', value: editForm.rubric,
                onChange: event => setEditForm({ ...editForm, rubric: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 84, fontFamily: 'monospace', fontSize: 12, marginTop: 8 },
                placeholder: '数学独立校验（JSON，可空）：{"answerExpr":"2x-1","samples":[{"x":0,"expected":-1},{"x":2,"expected":3}],"steps":["y\'=2x"],"domain":{"min":0,"max":3}}', value: editForm.math,
                onChange: event => setEditForm({ ...editForm, math: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'monospace', fontSize: 12, marginTop: 8 },
                placeholder: '计算机适用版本/依据（JSON，可空）：{"product":"Windows","version":"10","basis":"《大学计算机基础》第 3 章","asOf":"2026-09-01"}', value: editForm.tech,
                onChange: event => setEditForm({ ...editForm, tech: event.target.value }),
              }),
              h('textarea', {
                style: { ...styles.input, width: '100%', minWidth: 0, height: 64, fontFamily: 'monospace', fontSize: 12, marginTop: 8 },
                placeholder: 'C 语言编译环境/测试用例（JSON，可空）：{"standard":"C99","compiler":"GCC 13.2","platform":"Linux x86-64","inputs":[{"stdin":"3","expected":"6"}]}', value: editForm.code,
                onChange: event => setEditForm({ ...editForm, code: event.target.value }),
              }),
              h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                h('button', { style: styles.buttonPrimary, onClick: submitEdit, disabled: editBusy }, editBusy ? '保存中…' : '保存为新版本'),
                h('button', { style: styles.button, onClick: () => { setEditTarget(null); setEditForm(null) } }, '取消')))
            : null,
          selectedIds.length > 0
            ? h('div', {
              style: {
                display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
                position: 'sticky', top: 0, zIndex: 6, padding: '6px 10px', borderRadius: 10,
                background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border)',
                boxShadow: '0 2px 10px rgba(0,0,0,.08)',
              },
            },
            h('span', { style: { ...styles.muted, marginRight: 4 } }, '已选 ' + selectedIds.length + ' 题'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('status', 'practice') }, '标记可练习'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('status', 'disabled') }, '标记停用'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('export') }, '导出选中'),
            h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, onClick: confirmThen('确定删除选中的 ' + selectedIds.length + ' 道题？删除前会自动备份题库。', () => batchRun('delete')) }, '删除选中'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setSelectedIds([]) }, '取消选择'))
            : null,
          items.length === 0
            ? h(EmptyBlock, { text: '题库还是空的', hint: '把整卷图片交给会话，我按题识别后用 study_question_add 批量入库。' })
            : h('div', { style: { overflowX: 'auto', marginTop: 10 } },
              viewMode === 'full' ? h('table', { style: { ...styles.table, minWidth: 720 } },
                h('thead', null, h('tr', null,
                  h('th', { style: styles.th }, '题干'),
                  h('th', { style: styles.th }, '知识点'),
                  h('th', { style: styles.th }, '题型'),
                  h('th', { style: styles.th }, '难度'),
                  h('th', { style: styles.th }, '来源类型'),
                  h('th', { style: styles.th }, '来源核验'),
                  h('th', { style: styles.th }, '内容审核'),
                  h('th', { style: styles.th }, '质量'),
                  h('th', { style: styles.th }, '生命周期'),
                  h('th', { style: styles.th }, '来源'),
                  h('th', { style: styles.th }, '操作'))),
                h('tbody', null, displayRows.map(item => item && item.__group
                  ? h(GroupTableRow, {
                    key: 'group:' + item.__group.key, group: item.__group, colSpan: 11, unit: ' 题',
                    collapsed: !!collapsedGroups[item.__group.key],
                    extra: h(GroupOtherButton, { onClick: () => collapseOtherGroups(item.__group.key) }),
                    onToggle: () => toggleGroup(item.__group.key),
                  })
                  : h('tr', { key: item.id },
                  h('td', { style: { ...styles.td, maxWidth: 320 }, title: oneLineText(item.stem) },
                    stemPreview(item.stem),
                    item.version
                      ? h('span', { style: { ...styles.pill, marginLeft: 6, borderColor: 'color-mix(in srgb, var(--hero-primary) 45%, transparent)', color: 'var(--hero-primary)' }, title: '题目版本（编辑生成新版本）' }, 'v' + item.version)
                      : null),
                  h('td', { style: styles.td }, item.point || '—'),
                  h('td', { style: styles.td }, item.kind || '—'),
                  h('td', { style: styles.td }, String(item.difficulty || 3)),
                  h('td', { style: styles.td },
                    h('span', { style: { ...styles.pill, borderColor: item.sourceType === 'ai_generated' ? 'color-mix(in srgb, var(--hero-warn) 50%, transparent)' : 'color-mix(in srgb, var(--hero-primary) 45%, transparent)', color: item.sourceType === 'ai_generated' ? 'var(--hero-warn)' : 'var(--hero-primary)' } },
                      SOURCE_TEXT[item.sourceType] || '来源待核实')),
                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                      h('select', {
                        style: { ...styles.select, padding: '2px 6px', fontSize: 12 },
                        value: (item.sourceVerify && item.sourceVerify.status) || 'unverified',
                        title: '来源核验（人工）：已核验需填写证据',
                        onChange: event => {
                          if (event.target.value === 'verified') openVerifyForm(item)
                          else verifySource(item.id, { status: event.target.value })
                        },
                      },
                        h('option', { value: 'unverified' }, '未核验'),
                        h('option', { value: 'pending' }, '待核验'),
                        h('option', { value: 'rejected' }, '已拒绝'),
                        h('option', { value: 'verified' }, '已核验…')),
                      h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => openVerifyForm(item) }, '核验官方'))),
                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                      h('select', {
                        style: { ...styles.select, padding: '2px 6px', fontSize: 12 },
                        value: (item.audit && item.audit.status) || 'unreviewed',
                        title: '内容审核：答案 ' + (item.audit && item.audit.answer === 'reviewed' ? '已审核' : '未审核')
                          + ' · 解析 ' + (item.audit && item.audit.analysis === 'reviewed' ? '已审核' : '未审核')
                          + (item.audit && item.audit.reviewedAt ? ' · 最近审核 ' + String(item.audit.reviewedAt).slice(0, 16).replace('T', ' ') : '')
                          + (item.audit && item.audit.note ? ' · ' + item.audit.note : ''),
                        onChange: event => review(item.id, event.target.value),
                      },
                        h('option', { value: 'unreviewed' }, '未审核'),
                        h('option', { value: 'reviewed' }, '已审核'),
                        h('option', { value: 'disputed' }, '存疑')),
                      item.audit && item.audit.status !== 'reviewed' && (item.audit.answer === 'reviewed' || item.audit.analysis === 'reviewed')
                        ? h('span', { style: { ...styles.pill, borderColor: 'color-mix(in srgb, var(--hero-warn) 50%, transparent)', color: 'var(--hero-warn)' } }, '部分')
                        : null)),
                  h('td', { style: styles.td },
                    item.quality && item.quality.checked
                      ? (() => {
                          const warnings = item.quality.warnings || []
                          const issues = item.quality.issues || []
                          const rubric = Array.isArray(item.rubric) ? item.rubric : []
                          const rubricSum = Math.round(rubric.reduce((sum, entry) => sum + Number(entry.points || 0), 0) * 10) / 10
                          const pass = item.quality.ok
                          const label = !pass ? '待修 ' + issues.length : (warnings.length > 0 ? '通过 · 待补' : '通过')
                          const detail = !pass
                            ? '未过：' + issues.map(issue => issue.message).join('；') + '。未通过不能标记已审核，也不能进入可正式组卷。'
                            : (warnings.length > 0
                              ? '提示：' + warnings.map(warning => warning.message).join('；')
                              : '通过（文章/证据段落/答案/解析齐全）')
                          return h('div', null,
                            h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                              h('span', {
                                style: { ...styles.pill, color: pass ? (warnings.length > 0 ? 'var(--hero-warn)' : 'var(--hero-success)') : 'var(--hero-warn)', borderColor: pass ? (warnings.length > 0 ? 'color-mix(in srgb, var(--hero-warn) 50%, transparent)' : 'color-mix(in srgb, var(--hero-success) 45%, transparent)') : 'color-mix(in srgb, var(--hero-warn) 50%, transparent)' },
                                title: '内容质量校验：' + detail,
                              }, label),
                              h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => checkQuality(item.id) }, '校验')),
                            rubric.length > 0
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-warn)', marginTop: 3 },
                                  title: '评分 rubric：' + rubric.map(entry => entry.point + ' ' + entry.points + ' 分' + (entry.detail ? '（' + entry.detail + '）' : '')).join('；'),
                                }, 'rubric ' + rubricSum + ' 分 · ' + rubric.length + ' 点')
                              : null,
                            item.quality.math && item.quality.math.samples > 0
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-primary)', marginTop: 3 },
                                  title: '数学独立校验：抽样 ' + item.quality.math.passed + '/' + item.quality.math.samples + ' 一致'
                                    + (item.quality.math.checkedSteps > 0 ? '，推导等式复核 ' + item.quality.math.checkedSteps + ' 步' : ''),
                                }, '抽样 ' + item.quality.math.passed + '/' + item.quality.math.samples)
                              : null,
                            item.quality.tech && (item.quality.tech.product || item.quality.tech.version || item.quality.tech.basis)
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-success)', marginTop: 3 },
                                  title: '适用版本/依据：' + [item.quality.tech.product, item.quality.tech.version].filter(Boolean).join(' ')
                                    + (item.quality.tech.basis ? ' · ' + item.quality.tech.basis : '')
                                    + (item.quality.tech.asOf ? ' · 截至 ' + item.quality.tech.asOf : ''),
                                }, '适用 ' + ([item.quality.tech.product, item.quality.tech.version].filter(Boolean).join(' ') || '—')
                                  + (item.quality.tech.basis ? ' · 依据' : ''))
                              : null,
                            item.quality.code && (item.quality.code.standard || item.quality.code.compiler || item.quality.code.platform || (item.quality.code.inputs || []).length > 0)
                              ? h('div', {
                                  style: { fontSize: 11, color: 'var(--hero-primary)', marginTop: 3 },
                                  title: 'C 语言编译环境：' + [item.quality.code.standard, item.quality.code.compiler, item.quality.code.platform].filter(Boolean).join(' · ')
                                    + ((item.quality.code.inputs || []).length > 0
                                      ? ' · 测试用例：' + item.quality.code.inputs.map((entry, entryIndex) => (entryIndex + 1) + ') ' + (entry.stdin ? '输入 ' + entry.stdin + ' → ' : '') + '期望输出 ' + entry.expected).join('；')
                                      : ''),
                                }, [item.quality.code.standard, item.quality.code.compiler].filter(Boolean).join(' · ') || '编译环境'
                                  + ((item.quality.code.inputs || []).length > 0 ? ' · 用例 ' + item.quality.code.inputs.length : ''))
                              : null)
                        })()
                      : h('span', { style: { color: 'var(--hero-muted, #9ca3af)', fontSize: 12 } }, '—')),
                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' } },
                      h('span', {
                        style: { ...styles.pill, color: item.lifecycle === 'eligible' ? 'var(--hero-success)' : (item.lifecycle === 'disabled' ? 'var(--hero-danger)' : (item.lifecycle === 'pending' ? 'var(--hero-warn)' : 'var(--hero-muted)')), borderColor: 'var(--hero-border, rgba(0,0,0,.12))' },
                        title: '生命周期：可练习 / 待审核 / 可正式组卷 / 停用（可正式组卷只能由内容审核 + 来源合规自动产生）'
                          + (item.quality && item.quality.checked && !item.quality.ok ? '。本题未过英语质量闸门，不能进入可正式组卷' : ''),
                      }, ({ practice: '可练习', pending: '待审核', eligible: '可正式组卷', disabled: '停用' })[item.lifecycle] || '可练习'),
                      item.lifecycle === 'eligible'
                        ? null
                        : h('select', {
                          style: { ...styles.select, padding: '2px 6px', fontSize: 12 },
                          value: item.lifecycle === 'pending' ? 'pending' : (item.lifecycle === 'disabled' ? 'disabled' : 'practice'),
                          onChange: event => setLifecycle(item.id, event.target.value),
                        },
                          h('option', { value: 'practice' }, '可练习'),
                          h('option', { value: 'pending' }, '待审核'),
                          h('option', { value: 'disabled' }, '停用')))),
                  h('td', { style: styles.td }, (item.source && item.source.note) || (item.source && item.source.paperId) || '—'),                  h('td', { style: styles.td },
                    h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                      h('button', { style: { ...styles.button, padding: '3px 10px', fontSize: 12 }, onClick: () => openEditForm(item) }, '编辑'),
                      h('button', { style: { ...styles.danger, padding: '3px 10px', fontSize: 12 }, onClick: confirmThen('确定删除这道题？删除前会先自动备份题库。', () => remove(item.id)) }, '删除'))))))) : compactTable)))
    }

    /** 资料 + 知识卡。 */
    function ResourcesTab (props) {
      const subjects = props.subjects || []
      const [cardSubject, setCardSubject] = useState(subjects[0] ? subjects[0].key : 'cs')
      const [resources, setResources] = useState([])
      const [cards, setCards] = useState([])
      const [error, setError] = useState(null)
      const [title, setTitle] = useState('')
      const [file, setFile] = useState('')
      const [summary, setSummary] = useState('')
      const [cardTitle, setCardTitle] = useState('')
      const [cardPoint, setCardPoint] = useState('')
      const [cardBody, setCardBody] = useState('')
      const [folder, setFolder] = useState('')
      const [studyFolder, setStudyFolder] = useState(null)
      const [notice, setNotice] = useState('')
      const [pageInput, setPageInput] = useState('')
      const [paragraphInput, setParagraphInput] = useState('')
      const [quoteInput, setQuoteInput] = useState('')
      const [pointsInput, setPointsInput] = useState('')
      const [chapterInput, setChapterInput] = useState('')
      const [tracePoint, setTracePoint] = useState('')
      const [traceResult, setTraceResult] = useState(null)
      // T01 联网检索 / T02 资料解析
      const [researchStatus, setResearchStatus] = useState(null)
      const [researchQuery, setResearchQuery] = useState('')
      const [researchResults, setResearchResults] = useState([])
      const [researchBusy, setResearchBusy] = useState('')
      const [researchPoint, setResearchPoint] = useState('')
      const [parsePath, setParsePath] = useState('')
      const [parsed, setParsed] = useState(null)
      const [parseBusy, setParseBusy] = useState(false)
      // 资料 / 知识卡列表分组：默认分组，选择记 localStorage，折叠只记本页。
      const [resourcesGroupView, setResourcesGroupView] = useState(() => readGroupView('resources'))
      const [collapsedResourceGroups, setCollapsedResourceGroupsState] = useState(() => readCollapsedGroups('resources'))
      const [collapsedCardGroups, setCollapsedCardGroupsState] = useState(() => readCollapsedGroups('cards'))
      // 折叠状态跨刷新记忆：资料与知识卡分别存
      const makeGroupSetter = (setState, pageKey) => (next) => {
        if (typeof next === 'function') {
          setState(prev => {
            const value = next(prev)
            writeCollapsedGroups(pageKey, value)
            return value
          })
        } else {
          writeCollapsedGroups(pageKey, next)
          setState(next)
        }
      }
      const setCollapsedResourceGroups = makeGroupSetter(setCollapsedResourceGroupsState, 'resources')
      const setCollapsedCardGroups = makeGroupSetter(setCollapsedCardGroupsState, 'cards')
      const changeResourcesGroupView = (next) => { setResourcesGroupView(next); writeGroupView('resources', next) }
      const toggleResourceGroup = (key) => setCollapsedResourceGroups(prev => ({ ...prev, [key]: !prev[key] }))
      const toggleCardGroup = (key) => setCollapsedCardGroups(prev => ({ ...prev, [key]: !prev[key] }))

      const load = useCallback(async () => {
        try {
          const [r, c, s] = await Promise.all([getJson(API + '/resources'), getJson(API + '/cards'), getJson(API + '/study-folder')])
          setResources(r.items || [])
          setCards(c.items || [])
          setStudyFolder(s)
          if (s && s.dir) setFolder(current => current || s.dir)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])

      const loadResearchStatus = useCallback(async () => {
        try { setResearchStatus(await getJson(API + '/research/status')) } catch { setResearchStatus(null) }
      }, [])
      useEffect(() => { loadResearchStatus() }, [loadResearchStatus])

      const searchResearch = async () => {
        const query = researchQuery.trim()
        if (query === '') return
        setResearchBusy('search')
        try {
          const result = await postJson(API + '/research/search', { query, maxResults: 6 })
          setResearchResults(result.results || [])
          setNotice(result.line || '')
          setError(null)
          await loadResearchStatus()
        } catch (err) { setError(err && err.message ? err.message : String(err)) } finally { setResearchBusy('') }
      }

      const saveResearch = async (item) => {
        setResearchBusy(item.url)
        try {
          const result = await postJson(API + '/research/save', {
            url: item.url, title: item.title, subject: subjects[0] ? subjects[0].key : 'cs', point: researchPoint.trim(), publishedAt: item.publishedAt,
          })
          setNotice(result.line || '')
          setError(null)
          await load()
          await loadResearchStatus()
        } catch (err) { setError(err && err.message ? err.message : String(err)) } finally { setResearchBusy('') }
      }

      const parsePreviewFile = async () => {
        const target = parsePath.trim()
        if (target === '') return
        setParseBusy(true)
        try {
          const result = await postJson(API + '/parse/preview', { path: target })
          setParsed(result)
          setNotice(result.line || '')
          setError(null)
        } catch (err) { setParsed(null); setError(err && err.message ? err.message : String(err)) } finally { setParseBusy(false) }
      }

      const saveParsedResource = async () => {
        if (!parsed) return
        const text = (parsed.blocks || []).map(block => block.text || '').join('\n').slice(0, 800)
        try {
          const result = await postJson(API + '/resources', {
            title: (parsePath.split(/[\\/]/).pop() || '解析资料').replace(/\.[^.]+$/, ''),
            subject: subjects[0] ? subjects[0].key : null,
            sourcePath: parsePath.trim(),
            summary: text.slice(0, 400),
            source: { type: 'user_uploaded', title: parsePath.split(/[\\/]/).pop(), file: parsePath.trim() },
          })
          setNotice(result.line || '已登记资料')
          setParsed(null)
          await load()
        } catch (err) { setError(err && err.message ? err.message : String(err)) }
      }

      // 设定「学习文件夹」：资料/词表只从这里读
      const saveFolder = async () => {
        try {
          const result = await postJson(API + '/study-folder', { dir: folder.trim() })
          setNotice(result.line)
          setError(null)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 网盘客户端下好文件后，直接指向那个文件夹批量登记
      const importFolder = async () => {
        try {
          const result = await postJson(API + '/resources/folder', folder.trim() === '' ? {} : { dir: folder.trim(), subject: cardSubject })
          setNotice(result.line)
          setFolder('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const addResource = async () => {
        try {
          if (title.trim() === '') throw new Error('先填标题')
          const points = pointsInput.split(/[,，;；、]+/).map(item => item.trim()).filter(Boolean)
          const loc = { page: Number(pageInput) || 0, paragraph: paragraphInput.trim(), quote: quoteInput.trim() }
          const payload = file.trim() !== '' && /^[a-zA-Z]:[\\/]|^\//.test(file.trim())
            ? { title, summary, points, chapter: chapterInput.trim(), ...loc, sourcePath: file.trim() }
            : { title, summary, points, chapter: chapterInput.trim(), ...loc, file: file.trim() }
          await postJson(API + '/resources', payload)
          setTitle(''); setFile(''); setSummary(''); setPointsInput(''); setChapterInput(''); setPageInput(''); setParagraphInput(''); setQuoteInput('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const [selectedIds, setSelectedIds] = useState([])

      const toggleSelected = (id) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(entry => entry !== id) : prev.concat(id)) }
      const toggleSelectAll = () => { setSelectedIds(resources.every(item => selectedIds.includes(item.id)) ? [] : resources.map(item => item.id)) }
      // UX13/UX18：批量删除可撤销（服务端留操作记录）
      const undoOperation = async (operationId) => {
        try {
          const result = await postJson(API + '/operations/undo', { id: operationId })
          notify('success', result.line)
          await load()
        } catch (err) {
          notify('error', '撤销失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const batchRun = async (action) => {
        if (selectedIds.length === 0) return
        try {
          const result = await postJson(API + '/records/batch', { kind: 'resources', ids: selectedIds, action })
          if (action === 'export') downloadJson('dsh-study-资料.json', result.items)
          if (result.operationId && action !== 'export') {
            notify('success', result.line, {
              duration: 9000,
              action: { label: '撤销', onClick: () => undoOperation(result.operationId) },
            })
          } else {
            notify('success', result.line)
          }
          setSelectedIds([])
          await load()
        } catch (err) {
          notify('error', '批量操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      const practiceFrom = async (item) => {
        try {
          const result = await postJson(API + '/resources/practice', { id: item.id })
          notify('success', result.line)
          if (typeof props.onGoTab === 'function') props.onGoTab('practice')
        } catch (err) {
          notify('error', '生成练习失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      const traceResource = async () => {
        try {
          if (tracePoint.trim() === '') throw new Error('先填知识点或关键词')
          setTraceResult(await getJson(API + '/resources/trace?point=' + encodeURIComponent(tracePoint.trim())))
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const openSession = async (kind, id) => {
        try {
          const result = await postJson(API + '/session/import', { kind, id })
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const removeRow = async (kind, id) => {
        try {
          await postJson(API + '/remove', { kind, id })
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      const addCard = async () => {
        try {
          if (cardTitle.trim() === '' || cardBody.trim() === '') throw new Error('知识卡要有标题和正文')
          await postJson(API + '/cards', { subject: cardSubject, point: cardPoint, title: cardTitle, body: cardBody, fromChat: true })
          setCardTitle(''); setCardPoint(''); setCardBody('')
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 资料分组：一条资料可能挂多个知识点，归到第一个；知识卡用自身 point。
      const resourceGroups = groupedCatalog(resources, subjects, item => (Array.isArray(item.points) && item.points.length > 0 ? item.points[0] : ''))
      const cardGroups = groupedCatalog(cards, subjects)
      const resourceDisplayRows = (() => {
        if (resourcesGroupView !== 'grouped') return resources
        const rows = []
        resourceGroups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedResourceGroups[group.key]) group.items.forEach(item => rows.push(item))
        })
        return rows
      })()
      const cardDisplayRows = (() => {
        if (resourcesGroupView !== 'grouped') return cards
        const rows = []
        cardGroups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedCardGroups[group.key]) group.items.forEach(card => rows.push(card))
        })
        return rows
      })()

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '资料接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '资源获取（联网检索 · 只存来源，不自动出题）'),
          researchStatus
            ? h('div', { style: { ...styles.muted, marginBottom: 8 } }, researchStatus.line + (researchStatus.usedToday !== undefined ? '（今日已用 ' + researchStatus.usedToday + '/' + researchStatus.dailyBudget + '）' : ''))
            : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('input', { style: { ...styles.input, flex: '1 1 320px' }, placeholder: '检索关键词，如 安徽专升本 2026 英语 考试说明', value: researchQuery, onChange: e => setResearchQuery(e.target.value), onKeyDown: e => { if (e.key === 'Enter') searchResearch() } }),
            h('input', { style: { ...styles.input, width: 180 }, placeholder: '入库知识点（可选）', value: researchPoint, onChange: e => setResearchPoint(e.target.value) }),
            h('button', { style: styles.buttonPrimary, onClick: searchResearch, disabled: researchBusy === 'search' || !researchStatus || !researchStatus.available }, researchBusy === 'search' ? '检索中…' : '检索')),
          researchResults.length > 0
            ? h('div', { style: { display: 'grid', gap: 8, marginTop: 10 } }, researchResults.map(item => h('div', { key: item.url, style: { border: BORDER, borderRadius: 10, padding: '8px 10px' } },
              h('div', { style: { fontWeight: 650 } }, clippedText(item.title || item.url, 90)),
              h('div', { style: { ...styles.muted, fontSize: 12, wordBreak: 'break-all' } }, item.url + (item.publishedAt ? ' · ' + item.publishedAt : '')),
              item.snippet ? h('div', { style: { ...styles.muted, marginTop: 4, fontSize: 12 } }, clippedText(item.snippet, 160)) : null,
              h('div', { style: { marginTop: 6 } }, h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, disabled: researchBusy === item.url, onClick: () => saveResearch(item) }, researchBusy === item.url ? '抓取中…' : '抓正文并保存来源')))))
            : null,
          h('div', { style: { ...styles.legend, marginTop: 10 } }, '解析资料：支持 txt/md/csv/json/docx/pdf/图片（PDF 需 PyMuPDF，图片走 Windows OCR）'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 } },
            h('input', { style: { ...styles.input, flex: '1 1 360px' }, placeholder: '磁盘绝对路径，如 C:/Users/.../英语参考卷.pdf', value: parsePath, onChange: e => setParsePath(e.target.value) }),
            h('button', { style: styles.button, onClick: parsePreviewFile, disabled: parseBusy }, parseBusy ? '解析中…' : '解析预览')),
          parsed
            ? h('div', { style: { ...styles.card, marginTop: 8, padding: '10px 12px' } },
              h('div', { style: { fontWeight: 650 } }, (parsed.kind || '资料') + ' · ' + (parsed.meta && parsed.meta.chars ? parsed.meta.chars + ' 字符' : '') + (parsed.meta && parsed.meta.pages ? ' · ' + parsed.meta.pages + ' 页' : '')),
              h('div', { style: { marginTop: 6, maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 12 } }, (parsed.blocks || []).slice(0, 8).map((block, index) => (block.text || '').slice(0, 300)).join('\n---\n')),
              h('div', { style: { marginTop: 8 } }, h('button', { style: styles.buttonPrimary, onClick: saveParsedResource }, '登记为资料（复制文件进库根）')))
            : null),

        h('div', { style: styles.section },
          h(SectionTitle, null, '资料'),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 10px' } },
            h(GroupViewSwitch, { value: resourcesGroupView, onChange: changeResourcesGroupView, label: '资料列表视图' }),
            resourcesGroupView === 'grouped'
              ? h(GroupAllToggle, {
                groups: resourceGroups.concat(cardGroups),
                collapsed: { ...collapsedResourceGroups, ...collapsedCardGroups },
                onChange: (next) => { setCollapsedResourceGroups(next); setCollapsedCardGroups(next) },
              })
              : null,
            h('span', { style: styles.muted }, resourcesGroupView === 'grouped' ? '分组：按科目 · 知识点归类，点组头折叠/展开' : '平铺：按登记顺序显示全部资料')),
          h('div', { style: { display: 'grid', gap: 8, maxWidth: 620 } },
            h('input', { style: styles.input, placeholder: '标题，如 计算机应用基础教程', value: title, onChange: e => setTitle(e.target.value) }),
            h('input', { style: styles.input, placeholder: '磁盘绝对路径（会话里上传的 PDF 可直接贴），会自动复制进 库根/资料/', value: file, onChange: e => setFile(e.target.value) }),
            h('textarea', { style: { ...styles.input, width: '100%', minWidth: 0, height: 60, fontFamily: 'inherit' }, placeholder: '摘要（会话抽完 PDF 后贴进来）', value: summary, onChange: e => setSummary(e.target.value) }),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('input', { style: { ...styles.input, flex: '1 1 260px' }, placeholder: '关联知识点（逗号分隔，如 原码/反码/补码, 数制转换）', value: pointsInput, onChange: e => setPointsInput(e.target.value) }),
              h('input', { style: { ...styles.input, width: 180 }, placeholder: '章节（如 第 1 章）', value: chapterInput, onChange: e => setChapterInput(e.target.value) })),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('input', { style: { ...styles.input, width: 100 }, type: 'number', placeholder: '页码', value: pageInput, onChange: e => setPageInput(e.target.value) }),
              h('input', { style: { ...styles.input, width: 140 }, placeholder: '段落（如 第 3 段）', value: paragraphInput, onChange: e => setParagraphInput(e.target.value) }),
              h('input', { style: { ...styles.input, flex: '1 1 240px' }, placeholder: '原句摘录（可空）', value: quoteInput, onChange: e => setQuoteInput(e.target.value) })),
            h('div', null, h('button', { style: styles.buttonPrimary, onClick: addResource }, '登记资料'))),
          h('div', { style: { ...styles.card, marginTop: 12, padding: '12px 14px' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
              h('div', { style: { fontWeight: 650 } }, '学习文件夹'),
              h('span', { style: styles.muted }, studyFolder && studyFolder.dir ? (studyFolder.exists ? '已设置 · 存在' : '已设置 · 路径不存在') : '未设置')),
            h('div', { style: styles.legend }, '只从这里读资料和词表；你下载完自己把文件移进来，插件不碰网盘目录。'),
            h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
              h('input', {
                style: { ...styles.input, flex: '1 1 320px', minWidth: 200 },
                placeholder: 'D:/BaiduNetdiskDownload/学习资料',
                value: folder,
                onChange: event => setFolder(event.target.value),
              }),
              h('button', { style: styles.button, onClick: saveFolder }, '保存文件夹'),
              h('button', { style: styles.buttonPrimary, onClick: importFolder }, '扫描导入资料')),
            studyFolder && studyFolder.dir
              ? h('div', { style: { ...styles.muted, marginTop: 6, ...styles.mono } }, studyFolder.dir)
              : null),
          notice ? h('div', { style: { ...styles.muted, marginTop: 8 } }, notice) : null,
          selectedIds.length > 0
            ? h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 } },
              h('span', { style: styles.muted }, '已选 ' + selectedIds.length + ' 条'),
              h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => batchRun('export') }, '导出选中'),
              h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, onClick: confirmThen('确定删除选中的 ' + selectedIds.length + ' 条资料？', () => batchRun('delete')) }, '删除选中'),
              h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setSelectedIds([]) }, '取消选择'))
            : null,
          resources.length === 0
            ? h('div', { style: { ...styles.empty, marginTop: 10 } }, '还没有资料。')
            : h('div', { style: { overflowX: 'auto' } },
              h('table', { style: { ...styles.table, marginTop: 10, tableLayout: 'fixed', minWidth: 680 } },
                h('colgroup', null,
                  h('col', { style: { width: '4%' } }),
                  h('col', { style: { width: '26%' } }),
                  h('col', { style: { width: '15%' } }),
                  h('col', { style: { width: '11%' } }),
                  h('col', { style: { width: '28%' } }),
                  h('col', { style: { width: '16%' } })),
                h('thead', null, h('tr', null,
                h('th', { style: { ...styles.th, width: 34 } },
                  h('input', { type: 'checkbox', checked: resources.length > 0 && resources.every(item => selectedIds.includes(item.id)), onChange: toggleSelectAll, title: '全选' })),
                h('th', { style: styles.th }, '标题'),
                h('th', { style: styles.th }, '知识点 / 章节'),
                h('th', { style: styles.th }, '文件'),
                h('th', { style: styles.th }, '摘要'),
                h('th', { style: styles.th }, '操作'))),
              h('tbody', null, resourceDisplayRows.map(item => item && item.__group
                ? h(GroupTableRow, { key: 'group:' + item.__group.key, group: item.__group, hideEmpty: true, colSpan: 6, unit: ' 份', collapsed: !!collapsedResourceGroups[item.__group.key], extra: h(GroupOtherButton, { onClick: () => setCollapsedResourceGroups(collapsedOthers(resourceGroups, item.__group.key)) }), onToggle: () => toggleResourceGroup(item.__group.key) })
                : h('tr', { key: item.id },
                h('td', { style: { ...styles.td, width: 34 } },
                  h('input', { type: 'checkbox', checked: selectedIds.includes(item.id), onChange: () => toggleSelected(item.id) })),
                h('td', { style: styles.td, title: oneLineText(item.title) },
                  h('div', { style: { fontWeight: 600, lineHeight: 1.45, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, clippedText(item.title, 80))),
                h('td', { style: styles.td },
                  (Array.isArray(item.points) && item.points.length > 0)
                    ? h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
                      item.points.map(point => h('span', { key: point, style: { ...styles.pill, fontSize: 11, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' } }, point)))
                    : h('span', { style: styles.muted }, '—'),
                  item.chapter ? h('div', { style: { ...styles.muted, marginTop: 4 } }, item.chapter) : null),
                h('td', { style: { ...styles.td, ...styles.mono, fontSize: 11, wordBreak: 'break-all', overflowWrap: 'anywhere' }, title: item.file || item.sourcePath || '' },
                  clippedText(item.file || (item.sourcePath ? '外部：' + item.sourcePath : '—'), 60)),
                h('td', { style: styles.td, title: String(item.summary || '') },
                  h('div', { style: { lineHeight: 1.5, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, String(item.summary || '').slice(0, 120))),
                h('td', { style: { ...styles.td, verticalAlign: 'top' } },
                  h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 4 } },
                    h('button', { style: { ...styles.buttonPrimary, padding: '2px 8px', fontSize: 12 }, onClick: () => practiceFrom(item) }, '去练习'),
                    h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => openSession('resources', item.id) }, '在会话里打开'),
                    h('button', { style: { ...styles.danger, padding: '2px 8px', fontSize: 12 }, onClick: confirmThen('确定删除这条资料索引？', () => removeRow('resources', item.id)) }, '删除'))))))))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '资料溯源'),
          h('div', { style: styles.legend }, '按知识点或关键词反查：哪些资料讲到它、命中在哪一节 / 哪段摘要，支撑「每个结论可追溯」。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('input', {
              style: { ...styles.input, flex: '1 1 320px', minWidth: 200 },
              placeholder: '知识点或关键词，如 原码/反码/补码',
              value: tracePoint,
              onChange: e => setTracePoint(e.target.value),
              onKeyDown: event => { if (event.key === 'Enter') traceResource() },
            }),
            h('button', { style: styles.buttonPrimary, onClick: traceResource }, '查资料')),
          traceResult
            ? (traceResult.items && traceResult.items.length > 0
              ? h('div', { style: { display: 'grid', gap: 8, marginTop: 10 } },
                traceResult.items.map(hit => h('div', { key: hit.id, style: { border: BORDER, borderRadius: 10, padding: '10px 12px' } },
                  h('div', { style: { fontWeight: 650 } }, hit.title + (hit.chapter ? ' · ' + hit.chapter : '')),
                  h('div', { style: styles.muted }, '命中：' + hit.matchedBy + (hit.subject ? ' · ' + hit.subject : '') + (hit.page ? ' · 第 ' + hit.page + ' 页' : '') + (hit.paragraph ? ' · ' + hit.paragraph : '') + (hit.quote ? ' · 「' + hit.quote + '」' : '') + (hit.file ? ' · ' + hit.file : '')),
                  hit.snippet ? h('div', { style: { marginTop: 4, fontSize: 13, lineHeight: 1.7 } }, hit.snippet) : null)))
              : h('div', { style: { ...styles.empty, marginTop: 10 } }, traceResult.line || '没有匹配资料'))
            : null),
        h('div', { style: styles.section },
          h(SectionTitle, null, '知识卡'),
          h('div', { style: styles.legend }, '知识卡与上方「资料」共用「分组 / 平铺」选择。'),
          h('div', { style: { display: 'grid', gap: 8, maxWidth: 620 } },
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('select', { style: styles.select, value: cardSubject, onChange: e => setCardSubject(e.target.value) },
                subjects.map(item => h('option', { key: item.key, value: item.key }, item.name))),
              h('input', { style: styles.input, placeholder: '知识点，如 原码/反码/补码', value: cardPoint, onChange: e => setCardPoint(e.target.value) }),
              h('input', { style: styles.input, placeholder: '卡片标题', value: cardTitle, onChange: e => setCardTitle(e.target.value) })),
            h('textarea', { style: { ...styles.input, width: '100%', minWidth: 0, height: 70, fontFamily: 'inherit' }, placeholder: '思路、易错点、例题', value: cardBody, onChange: e => setCardBody(e.target.value) }),
            h('div', null, h('button', { style: styles.buttonPrimary, onClick: addCard }, '存知识卡'))),
          cards.length === 0
            ? h('div', { style: { ...styles.empty, marginTop: 10 } }, '还没有知识卡。')
            : h('div', { style: { display: 'grid', gap: 10, marginTop: 10 } },
              cardDisplayRows.map(card => card && card.__group
                ? h(GroupBar, { key: 'group:' + card.__group.key, group: card.__group, hideEmpty: true, unit: ' 张', collapsed: !!collapsedCardGroups[card.__group.key], extra: h(GroupOtherButton, { onClick: () => setCollapsedCardGroups(collapsedOthers(cardGroups, card.__group.key)) }), onToggle: () => toggleCardGroup(card.__group.key) })
                : h('div', { key: card.id, style: { border: BORDER, borderRadius: 10, padding: '10px 12px' } },
                h('div', { style: { fontWeight: 700 }, title: oneLineText(card.title) }, clippedText(card.title, 80)),
                h('div', { style: styles.muted }, card.subject + ' · ' + card.point),
                h('div', { style: { whiteSpace: 'pre-wrap', marginTop: 6, fontSize: 13 } }, card.body),
                h('div', { style: { marginTop: 8, display: 'flex', gap: 8 } },
                  h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => openSession('cards', card.id) }, '在会话里打开'),
                  h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, onClick: confirmThen('确定删除这张知识卡？', () => removeRow('cards', card.id)) }, '删除')))))))
    }

    const speechSupported = typeof window !== 'undefined'
      && typeof window.speechSynthesis !== 'undefined'
      && typeof window.SpeechSynthesisUtterance !== 'undefined'

    /** 朗读一个英文单词（Web Speech API，Electron 自带，不需要音频文件）。 */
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
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => { load() }, [load])
      // 宿主重载后服务可能还没起来：失败后自动重试一次，避免红条长期残留
      useEffect(() => {
        if (!error) return undefined
        const timer = setTimeout(() => { load() }, 4000)
        return () => clearTimeout(timer)
      }, [error, load])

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
            h('div', { style: { fontSize: 13, color: 'var(--hero-danger)', whiteSpace: 'pre-wrap' } },
              String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)),
            h('button', {
              style: { marginTop: 12, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--hero-primary, #006FEE)', background: 'var(--hero-primary, #006FEE)', color: 'var(--hero-on-primary, #fff)', cursor: 'pointer' },
              onClick: () => this.setState({ error: null }),
            }, '重试'))
        }
        return this.props.children
      }
    }

    const StudyPageSafe = (props) => h(PageBoundary, null, h(StudyPage, props))

    function SettingsTab (props) {
      const [plan, setPlan] = useState(null)
      const [config, setConfig] = useState({ dailyLimit: 20, intervalSec: 4 })
      const [folder, setFolder] = useState('')
      const [notice, setNotice] = useState('')
      const [error, setError] = useState(null)
      const [saving, setSaving] = useState(false)
      const [wizardRows, setWizardRows] = useState('')
      const [wizardDaily, setWizardDaily] = useState(120)
      const [wizardFolder, setWizardFolder] = useState('')
      const [wizardBusy, setWizardBusy] = useState(false)
      const [metrics, setMetrics] = useState(null)
      const [network, setNetwork] = useState(true)

      const load = useCallback(async () => {
        try {
          const [planData, wordData, folderData, healthData, metricsData] = await Promise.all([
            getJson(API + '/plan'),
            getJson(API + '/words/config'),
            getJson(API + '/study-folder'),
            getJson(API + '/health'),
            getJson(API + '/metrics'),
          ])
          setMetrics(metricsData)
          setNetwork(healthData.network !== false)
          setPlan(planData)
          if (wordData && wordData.config) setConfig(wordData.config)
          const currentFolder = (folderData && (folderData.folder || folderData.dir)) || ''
          setFolder(currentFolder)
          if (currentFolder !== '') setWizardFolder(prev => (prev === '' ? currentFolder : prev))
          if (healthData && Array.isArray(healthData.subjects)) {
            setWizardRows(prev => (prev !== '' ? prev : healthData.subjects.map(subject => subject.key + '|' + subject.name + '|150|').join('\n')))
          }
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])
      useEffect(() => { load() }, [load, props.refreshKey])

      const saveNetwork = async () => {
        try {
          const result = await postJson(API + '/settings/network', { enabled: network })
          setNotice(result.line)
          notify('success', result.line)
          setError(null)
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          setError(message)
          notify('error', '联网设置保存失败：' + message)
        }
      }

      const saveWords = async () => {
        setSaving(true)
        try {
          const result = await postJson(API + '/words/config', {
            dailyLimit: Number(config.dailyLimit) || 20,
            intervalSec: Number(config.intervalSec) || 4,
          })
          setConfig(result.config)
          setNotice(result.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const saveExam = async (value) => {
        try {
          const result = await postJson(API + '/profile/update', { examDate: value })
          setNotice(result.line)
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }

      // 首次向导：一次配好考试日/科目目标分/学习文件夹，可选直接生成计划
      const runWizard = async (withPlan) => {
        setWizardBusy(true)
        try {
          const subjects = wizardRows.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
            const parts = line.split(/[|｜\t]/).map(item => item.trim())
            return { key: parts[0], name: parts[1] || parts[0], full: Number(parts[2]) || 150, target: Number(parts[3]) || 0 }
          })
          const profileResult = await postJson(API + '/profile/update', {
            examDate: (plan && plan.examDate) || '',
            subjects,
          })
          let folderLine = ''
          if (wizardFolder.trim() !== '') {
            const folderResult = await postJson(API + '/study-folder', { dir: wizardFolder.trim() })
            folderLine = folderResult.line || ''
          }
          let planLine = ''
          if (withPlan) {
            const planResult = await postJson(API + '/plan/generate', {
              examDate: (plan && plan.examDate) || '',
              dailyMinutes: Number(wizardDaily) || 120,
              subjects: subjects.map(subject => ({ key: subject.key, book: subject.name, progress: '' })),
              apply: true,
            })
            planLine = planResult.line || ''
          }
          setNotice([profileResult.line, folderLine, planLine].filter(Boolean).join('；'))
          await load()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setWizardBusy(false)
        }
      }

      const backup = async () => {
        try {
          const result = await postJson(API + '/export/backup', {})
          const line = result.line || '已导出备份'
          setNotice(line)
          notify('success', line)
        } catch (err) {
          const message = err && err.message ? err.message : String(err)
          setError(message)
          notify('error', '导出备份失败：' + message)
        }
      }

      return h('div', null,
        error ? h('div', { style: { ...styles.error, marginTop: 12 } }, '设置接口出错：' + error) : null,
        h('div', { style: styles.section },
          h(SectionTitle, null, '首次向导（3 步一次填完）'),
          h('div', { style: styles.legend }, '① 考试日（选好日期）② 每科 key|名称|满分|目标分 ③ 学习文件夹；点一次配好档案，还能顺手生成周计划。'),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 } },
            h('span', { style: styles.muted }, '每天可用分钟'),
            h(Input, {
              style: { width: 100 }, type: 'number', min: 20, max: 720,
              value: wizardDaily, onChange: event => setWizardDaily(event.target.value),
            })),
          h('textarea', {
            style: { ...styles.input, width: '100%', minWidth: 0, height: 96, fontFamily: 'inherit' },
            placeholder: '每行一科：key|名称|满分|目标分（例：math|高等数学|150|85）',
            value: wizardRows, onChange: event => setWizardRows(event.target.value),
          }),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 } },
            h('input', {
              style: { ...styles.input, flex: '1 1 320px', minWidth: 220 },
              placeholder: '学习文件夹（资料/词表放这里，可空）',
              value: wizardFolder, onChange: event => setWizardFolder(event.target.value),
            }),
            h('button', { style: styles.button, onClick: () => runWizard(false), disabled: wizardBusy }, '只保存档案'),
            h('button', { style: styles.buttonPrimary, onClick: () => runWizard(true), disabled: wizardBusy }, wizardBusy ? '生成中…' : '保存并生成计划'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '学习节奏'),
          h('div', { style: styles.legend }, '每日词包数量与听写播放间隔；改完立即生效，第二天按新设置生成词包。'),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' } },
            h('span', { style: styles.muted }, '每天单词'),
            h('input', {
              style: { ...styles.input, width: 90 }, type: 'number', min: 1, max: 200,
              value: config.dailyLimit,
              onChange: event => setConfig(prev => ({ ...prev, dailyLimit: event.target.value })),
            }),
            h('span', { style: styles.muted }, '播放间隔（秒）'),
            h('input', {
              style: { ...styles.input, width: 90 }, type: 'number', min: 2, max: 15,
              value: config.intervalSec,
              onChange: event => setConfig(prev => ({ ...prev, intervalSec: event.target.value })),
            }),
            h('button', { style: styles.buttonPrimary, onClick: saveWords, disabled: saving }, saving ? '保存中…' : '保存'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '档案'),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' } },
            h('span', { style: styles.muted }, '考试日'),
            h(Input, {
              style: { width: 170 }, type: 'date',
              value: (plan && plan.examDate) || '',
              onChange: event => setPlan(prev => ({ ...(prev || {}), examDate: event.target.value })),
            }),
            h('button', {
              style: styles.button,
              onClick: () => saveExam((plan && plan.examDate) || ''),
            }, '保存考试日')),
          h('div', { style: styles.legend }, '科目与目标分在新建档案时确定；这里只调考试日，改完计划排期会按新日期重算。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '学习文件夹'),
          h('div', { style: { fontSize: 13, lineHeight: 1.7 } }, folder || '未设置（资料与词表默认从库根读取）'),
          h('div', { style: styles.legend }, '你自己把下载的资料/词表移进这个文件夹，插件只读不搬。')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '隐私与联网'),
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 } },
            h('input', { type: 'checkbox', checked: network, onChange: event => setNetwork(event.target.checked) }),
            '允许联网抓取（快讯 / 文章摘要 / 词表链接）'),
          h('div', { style: styles.legend }, '关闭后只读本地数据；也可设环境变量 DSH_STUDY_OFFLINE=1 全局禁用。公开页导入/词表链接会直接拒绝。'),
          h('div', { style: { marginTop: 8 } }, h(Button, { variant: 'primary', onClick: saveNetwork }, '保存联网设置'))),
        h('div', { style: styles.section },
          h(SectionTitle, null, '运行指标'),
          metrics
            ? h('div', null,
              h('div', { style: styles.muted }, '近 ' + metrics.days + ' 天 ' + metrics.events.total + ' 个学习事件（' + Object.keys(metrics.events.byCategory || {}).length + ' 类）'
                + (metrics.events.lastAt ? ' · 最近 ' + fmtTime(metrics.events.lastAt) : '')),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '题库 ' + metrics.data.questions.total + ' 题（可组卷 ' + (metrics.data.questions.lifecycle.eligible || 0) + '） · 错题 ' + metrics.data.mistakes + ' · 单词 ' + metrics.data.words.total + '（到期 ' + metrics.data.words.due + '） · 练习 ' + metrics.data.practice.total + ' 组（进行中 ' + metrics.data.practice.active + '）'),
              metrics.events.unknownActions && metrics.events.unknownActions.length > 0
                ? h('div', { style: { ...styles.muted, marginTop: 4, color: 'var(--hero-warn)' } }, '未登记事件名：' + metrics.events.unknownActions.join('、'))
                : null)
            : h('div', { style: styles.muted }, '正在统计…')),
        h('div', { style: styles.section },
          h(SectionTitle, null, '数据'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h(Button, { onClick: backup }, '导出备份（zip）')),
          h('div', { style: styles.legend }, '备份落在库根下的「备份」目录，含全部索引与 manifest；卸载插件不会删数据。'),
          notice ? h('div', { style: { ...styles.muted, marginTop: 8 } }, notice) : null))
    }

    // ── 命令面板（Phase 1B / C-01+C-02）────────────────────────────
    // Ctrl/⌘+K 打开；动作注册表 + 最近使用 + /search 聚合；键盘上下/Esc/Enter。
    // 输入法组合期（isComposing）一律不拦键，避免中文回车误执行。
    const CMD_RECENT_KEY = 'dsh-study.command.recent'

    function readCmdRecent () {
      try {
        const raw = window.localStorage.getItem(CMD_RECENT_KEY)
        const parsed = JSON.parse(raw || '[]')
        return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string').slice(0, 5) : []
      } catch (error) { return [] }
    }

    function rememberCmd (id) {
      try {
        const next = [id].concat(readCmdRecent().filter(item => item !== id)).slice(0, 5)
        window.localStorage.setItem(CMD_RECENT_KEY, JSON.stringify(next))
        return next
      } catch (error) { return [] }
    }

    function CommandPalette (props) {
      const [open, setOpen] = useState(false)
      const [query, setQuery] = useState('')
      const [cursor, setCursor] = useState(0)
      const [results, setResults] = useState(null)
      const [loading, setLoading] = useState(false)
      const [recent, setRecent] = useState(readCmdRecent)
      const [helpOpen, setHelpOpen] = useState(false)
      const inputRef = useRef(null)
      const restoreRef = useRef(null)
      const navigate = props.onNavigate

      const close = useCallback(() => {
        setOpen(false)
        setQuery('')
        setCursor(0)
        setResults(null)
        setLoading(false)
        const node = restoreRef.current
        restoreRef.current = null
        if (node && typeof node.focus === 'function') { try { node.focus() } catch (error) {} }
      }, [])

      const show = useCallback(() => {
        if (typeof document !== 'undefined') restoreRef.current = document.activeElement
        setOpen(true)
        setQuery('')
        setCursor(0)
        setResults(null)
      }, [])

      useEffect(() => {
        const onKey = (event) => {
          if (event.isComposing) return
          if ((event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 'k') {
            event.preventDefault()
            if (open) close(); else show()
            return
          }
          if (event.key === 'Escape' && open && !helpOpen) { event.preventDefault(); close() }
        }
        const onOpen = () => show()
        window.addEventListener('keydown', onKey)
        window.addEventListener('dsh-study:command', onOpen)
        return () => {
          window.removeEventListener('keydown', onKey)
          window.removeEventListener('dsh-study:command', onOpen)
        }
      }, [open, helpOpen, close, show])

      useEffect(() => { if (open && inputRef.current) inputRef.current.focus() }, [open])

      // 250ms 防抖；关闭后丢弃迟到的响应，避免覆盖新状态
      useEffect(() => {
        if (!open) return undefined
        const text = query.trim()
        if (text === '') { setResults(null); setLoading(false); return undefined }
        let alive = true
        setLoading(true)
        const timer = setTimeout(() => {
          getJson(API + '/search?q=' + encodeURIComponent(text) + '&limit=5')
            .then(data => { if (alive) { setResults(data); setLoading(false) } })
            .catch(() => { if (alive) { setResults({ groups: [] }); setLoading(false) } })
        }, 250)
        return () => { alive = false; clearTimeout(timer) }
      }, [open, query])

      const actions = useMemo(() => {
        const go = (tab, payload) => () => { if (typeof navigate === 'function') navigate(tab, payload || null) }
        return [
          { id: 'nav:overview', label: '总览', hint: '页面', keywords: 'overview 首页 指标', run: go('overview') },
          { id: 'nav:inbox', label: '收件箱', hint: '页面', keywords: 'inbox 收件箱 待办 聚合', run: go('inbox') },
          { id: 'nav:feed', label: '推荐', hint: '页面', keywords: 'feed 推荐 快讯', run: go('feed') },
          { id: 'nav:sprint', label: '冲刺', hint: '页面', keywords: 'sprint 冲刺 计时', run: go('sprint') },
          { id: 'nav:plan', label: '计划', hint: '页面', keywords: 'plan 计划 周计划', run: go('plan') },
          { id: 'nav:words', label: '单词', hint: '页面', keywords: 'words 单词 听写 背词', run: go('words') },
          { id: 'nav:practice', label: '练习', hint: '页面', keywords: 'practice 练习 做题', run: go('practice') },
          { id: 'nav:typing', label: '打字', hint: '页面', keywords: 'typing 打字', run: go('typing') },
          { id: 'nav:mistakes', label: '错题', hint: '页面', keywords: 'mistakes 错题 复习', run: go('mistakes') },
          { id: 'nav:bank', label: '题库', hint: '页面', keywords: 'bank questions 题库 组卷', run: go('bank') },
          { id: 'nav:resources', label: '资料', hint: '页面', keywords: 'resources 资料 讲义', run: go('resources') },
          { id: 'nav:assessments', label: '测评', hint: '页面', keywords: 'assessment 测评 分数', run: go('assessments') },
          { id: 'nav:papers', label: '试卷', hint: '页面', keywords: 'papers 试卷 出卷', run: go('papers') },
          { id: 'nav:settings', label: '设置', hint: '页面', keywords: 'settings 设置 档案 备份', run: go('settings') },
          { id: 'act:practice', label: '开始练习', hint: '动作', keywords: 'practice start 做题 练习', run: go('practice') },
          { id: 'act:mistakes', label: '添加错题（导入图片）', hint: '动作', keywords: 'mistake add import 错题 图片', run: go('mistakes') },
          { id: 'act:resources', label: '导入资料', hint: '动作', keywords: 'resource import 资料 登记', run: go('resources') },
          { id: 'act:assessments', label: '记录测评', hint: '动作', keywords: 'assessment 测评 录分', run: go('assessments') },
          { id: 'act:import', label: '导入中心（多文件）', hint: '动作', keywords: 'import 导入 资料 词表 题目 图片', run: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:import')) } },
          { id: 'act:help', label: '键盘快捷键', hint: '帮助', keywords: 'help shortcut 键盘 快捷键 帮助', run: () => setHelpOpen(true) },
        ]
      }, [navigate])

      const filteredActions = useMemo(() => {
        const text = query.trim().toLowerCase()
        const picked = actions.filter(action => text === '' || (action.label + ' ' + (action.keywords || '')).toLowerCase().indexOf(text) >= 0)
        if (text !== '') return picked
        const order = new Map(recent.map((id, index) => [id, index]))
        return picked.slice().sort((left, right) => (order.has(left.id) ? order.get(left.id) : 99) - (order.has(right.id) ? order.get(right.id) : 99))
      }, [actions, query, recent])

      const rows = useMemo(() => {
        const list = []
        filteredActions.forEach(action => list.push({
          id: action.id, label: action.label, meta: action.hint, group: query.trim() === '' && recent.includes(action.id) ? '最近使用' : '命令', run: action.run,
        }))
        const groups = (results && Array.isArray(results.groups)) ? results.groups : []
        groups.forEach(group => (group.items || []).forEach(item => list.push({
          id: group.type + ':' + item.id,
          label: item.title || '（无标题）',
          meta: [group.label, item.subject, item.meta].filter(Boolean).join(' · '),
          group: group.label,
          run: () => {
            if (typeof navigate !== 'function') return
            if (group.type === 'mistakes' || group.type === 'cards') navigate('mistakes', { query: item.title })
            else navigate(group.tab, { query: item.title })
          },
        })))
        return list
      }, [filteredActions, results, navigate, query, recent])

      useEffect(() => { setCursor(0) }, [query, results])

      const activeIndex = rows.length === 0 ? -1 : Math.min(cursor, rows.length - 1)
      const groups = []
      rows.forEach((row, index) => {
        const last = groups[groups.length - 1]
        if (last && last.title === row.group) last.items.push({ row, index })
        else groups.push({ title: row.group, items: [{ row, index }] })
      })

      const runRow = (row) => {
        setRecent(rememberCmd(row.id))
        close()
        try { row.run() } catch (error) { notify('error', '命令执行失败：' + (error && error.message ? error.message : String(error))) }
      }

      const help = h(Modal, { open: helpOpen, title: '键盘快捷键', width: 520, onClose: () => setHelpOpen(false) },
        h('div', { style: { display: 'grid', gap: 8 } },
          [['Ctrl / ⌘ + K', '打开或关闭命令面板'], ['↑ / ↓', '选择命令或搜索结果'], ['Enter', '执行选中项'], ['Esc', '关闭面板'],
            ['Tab / Shift+Tab', '在页签之间移动（页面内）']].map(pair => h('div', { key: pair[0], style: { display: 'flex', justifyContent: 'space-between', gap: 16 } },
            h('span', null, pair[1]), h('span', { className: 'dsh-cmd__kbd' }, pair[0])))))

      if (!open) return help

      return h('div', null,
        h('div', { className: 'dsh-cmd-overlay', onMouseDown: (event) => { if (event.target === event.currentTarget) close() } },
          h('div', { className: 'dsh-cmd', role: 'dialog', 'aria-modal': 'true', 'aria-label': '命令面板' },
            h('input', {
              ref: inputRef, className: 'dsh-cmd__input', value: query,
              placeholder: '搜索错题 / 题库 / 资料 / 单词，或输入命令…', 'aria-label': '搜索或命令',
              onChange: (event) => setQuery(event.target.value),
              onKeyDown: (event) => {
                if (event.isComposing) return
                if (event.key === 'ArrowDown') { event.preventDefault(); setCursor(activeIndex < 0 ? 0 : (activeIndex + 1) % rows.length) }
                else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor(activeIndex < 0 ? 0 : (activeIndex - 1 + rows.length) % rows.length) }
                else if (event.key === 'Enter') { event.preventDefault(); const row = rows[activeIndex]; if (row) runRow(row) }
                else if (event.key === 'Escape') { event.preventDefault(); close() }
              },
            }),
            h('div', { className: 'dsh-cmd__list', role: 'listbox' },
              groups.length === 0
                ? h('div', { className: 'dsh-cmd__empty' }, loading ? '搜索中…' : '没有匹配的命令或结果。试试「错题」「资料」，或直接输入关键词。')
                : groups.map(group => h('div', { key: group.title },
                  h('div', { className: 'dsh-cmd__group' }, group.title),
                  group.items.map(entry => h('button', {
                    key: entry.row.id,
                    type: 'button',
                    role: 'option',
                    'aria-selected': entry.index === activeIndex,
                    className: 'dsh-cmd__item' + (entry.index === activeIndex ? ' dsh-cmd__item--active' : ''),
                    onMouseEnter: () => setCursor(entry.index),
                    onClick: () => runRow(entry.row),
                  },
                  h('b', null, entry.row.label),
                  h('span', { className: 'dsh-cmd__meta' }, entry.row.meta || ''))))),
              loading ? h('div', { className: 'dsh-cmd__empty' }, '搜索中…') : null),
            h('div', { className: 'dsh-cmd__foot' },
              h('span', { className: 'dsh-cmd__kbd' }, 'Ctrl/⌘ K'),
              h('span', null, '打开'),
              h('span', { className: 'dsh-cmd__kbd' }, '↑ ↓'),
              h('span', null, '选择'),
              h('span', { className: 'dsh-cmd__kbd' }, 'Enter'),
              h('span', null, '执行'),
              h('span', { className: 'dsh-cmd__kbd' }, 'Esc'),
              h('span', null, '关闭'),
              results ? h('span', { style: { marginLeft: 'auto' } }, '搜索 ' + (results.tookMs || 0) + ' ms') : null))),
        help)
    }
    // ── 导入中心（Phase 3）：多文件预览 → 勾选导入 → 失败重试 ──────
    const IMPORT_KIND_TEXT = { resource: '资料', words: '词表', questions: '题目', mistakes: '错题图片' }

    function ImportCenter (props) {
      const [open, setOpen] = useState(false)
      const [paths, setPaths] = useState('')
      const [subject, setSubject] = useState('')
      const [preview, setPreview] = useState(null)
      const [selected, setSelected] = useState({})
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [result, setResult] = useState(null)
      const [uploads, setUploads] = useState([])
      const [uploadSelected, setUploadSelected] = useState({})
      const [uploadBusy, setUploadBusy] = useState(false)
      const [dragging, setDragging] = useState(false)
      const fileInput = useRef(null)
      const subjects = props.subjects || []

      const openPanel = useCallback(() => {
        setOpen(true)
        setPreview(null)
        setResult(null)
        setError('')
      }, [])

      useEffect(() => {
        const handler = () => openPanel()
        window.addEventListener('dsh-study:import', handler)
        return () => window.removeEventListener('dsh-study:import', handler)
      }, [openPanel])

      const itemsOf = (value) => String(value).split(/\n/).map(line => line.trim()).filter(Boolean).map(line => ({ path: line }))

      const [noticeText, setNoticeText] = useState('')

      const runPreview = async () => {
        const list = itemsOf(paths)
        if (list.length === 0) { setError('先粘贴至少一个文件路径（一行一个）'); return }
        setBusy(true)
        setError('')
        setResult(null)
        try {
          const data = await postJson(API + '/import/preview', { items: list, subject })
          setPreview(data)
          const next = {}
          ;(data.items || []).forEach(item => { next[item.index] = item.status !== 'error' })
          setSelected(next)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const toBase64 = async (file) => {
        const buffer = await file.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        let binary = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
        return btoa(binary)
      }

      const kindOf = (name) => {
        const ext = (String(name).split('.').pop() || '').toLowerCase()
        if (['json', 'csv'].includes(ext)) return 'questions'
        if (ext === 'txt') return 'words'
        if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) return 'mistakes'
        return 'resource'
      }

      const addFiles = async (fileList) => {
        const files = Array.from(fileList || []).slice(0, 10)
        if (files.length === 0) return
        setUploadBusy(true)
        setError('')
        const next = []
        for (const file of files) {
          const kind = kindOf(file.name)
          const row = { id: file.name + ':' + file.size + ':' + Math.random().toString(36).slice(2, 7), name: file.name, size: file.size, kind, base64: '', parsed: null, status: 'ok', note: '' }
          try {
            row.base64 = await toBase64(file)
            const parsed = await postJson(API + '/parse/upload', { name: file.name, base64: row.base64 })
            row.parsed = parsed
            row.note = (parsed.meta && parsed.meta.chars ? parsed.meta.chars + ' 字符' : '') + (parsed.meta && parsed.meta.pages ? ' · ' + parsed.meta.pages + ' 页' : '')
          } catch (err) {
            row.status = 'error'
            row.note = err && err.message ? err.message : String(err)
          }
          next.push(row)
        }
        setUploads(prev => [...prev, ...next])
        setUploadSelected(prev => {
          const value = { ...prev }
          for (const row of next) value[row.id] = row.status !== 'error'
          return value
        })
        setUploadBusy(false)
      }

      const applyUploads = async () => {
        const chosen = uploads.filter(row => uploadSelected[row.id])
        if (chosen.length === 0) { setError('没有勾选可导入文件'); return }
        setUploadBusy(true)
        setError('')
        try {
          const lines = []
          for (const row of chosen) {
            try {
              const summary = (row.parsed && row.parsed.blocks ? row.parsed.blocks.map(block => block.text || '').join('\n') : '').slice(0, 800)
              if (row.kind === 'resource') {
                const saved = await postJson(API + '/resources/upload', { name: row.name, base64: row.base64, subject, summary })
                lines.push('✓ ' + row.name + '：' + (saved.line || '已登记资料'))
              } else if (row.kind === 'questions' || row.kind === 'words') {
                const bytes = row.base64 ? Uint8Array.from(atob(row.base64), ch => ch.charCodeAt(0)) : new Uint8Array()
                const text = new TextDecoder('utf-8').decode(bytes)
                const data = await postJson(API + '/import/apply', { items: [{ text, kind: row.kind }], subject })
                lines.push('✓ ' + row.name + '：' + (data.line || '已导入'))
              } else {
                lines.push('✗ ' + row.name + '：错题图片请用下方「路径导入」保持原图归档')
              }
            } catch (err) {
              lines.push('✗ ' + row.name + '：' + (err && err.message ? err.message : String(err)))
            }
          }
          setUploads(prev => prev.map(row => uploadSelected[row.id] ? { ...row, status: lines.some(line => line.startsWith('✗') && line.includes(row.name)) ? 'error' : 'ok' } : row))
          setNoticeText(lines.join('\n'))
          if (typeof props.onImported === 'function') props.onImported()
        } finally {
          setUploadBusy(false)
        }
      }

      const runApply = async () => {
        const list = itemsOf(paths).filter((item, index) => selected[index])
        if (list.length === 0) { setError('没有勾选可导入项'); return }
        setBusy(true)
        setError('')
        try {
          const data = await postJson(API + '/import/apply', { items: list, subject })
          setResult(data)
          setPreview(null)
          notify('success', data.line)
          if (typeof props.onImported === 'function') props.onImported()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      if (!open) return null
      const statusText = (item) => item.status === 'error' ? '失败' : (item.status === 'confirm' ? '有重复' : '可导入')
      const statusColor = (item) => item.status === 'error' ? 'var(--hero-danger, #b91c1c)' : (item.status === 'confirm' ? 'var(--hero-warn, #b45309)' : 'var(--hero-success, #15803d)')

      return h(Modal, { open: true, title: '导入中心', width: 760, onClose: () => setOpen(false) },
        h('div', { style: { display: 'grid', gap: 10 } },
          h('div', { style: styles.muted }, '选择或拖入文件（最多 10 个）：自动识别资料 / 词表(.txt) / 题目(.json/.csv) / 图片；先解析预览，再勾选导入。路径粘贴保留在下方“高级”里。'),
          h('div', {
            style: { border: '1px dashed ' + (dragging ? 'var(--hero-primary)' : 'var(--hero-border)'), borderRadius: 12, padding: '14px 16px', textAlign: 'center', background: dragging ? 'var(--hero-primary-bg, #eef5ff)' : 'var(--hero-bg-soft, #fafafa)', cursor: 'pointer' },
            onClick: () => { if (fileInput.current) fileInput.current.click() },
            onDragOver: event => { event.preventDefault(); setDragging(true) },
            onDragLeave: () => setDragging(false),
            onDrop: event => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) },
          },
            h('input', { ref: fileInput, type: 'file', multiple: true, style: { display: 'none' }, onChange: event => { addFiles(event.target.files); event.target.value = '' } }),
            h('div', { style: { fontWeight: 600 } }, uploadBusy ? '读取/解析中…' : '点击选择文件，或把文件拖到这里'),
            h('div', { style: { ...styles.muted, marginTop: 4 } }, '支持 pdf / docx / txt / md / csv / json / 图片；PDF 需本机 PyMuPDF，图片需 Windows OCR')),
          uploads.length > 0
            ? h('div', { style: { display: 'grid', gap: 6 } }, uploads.map(row => h('label', { key: row.id, style: { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5 } },
              h('input', { type: 'checkbox', checked: uploadSelected[row.id] === true, disabled: row.status === 'error', onChange: event => setUploadSelected(prev => ({ ...prev, [row.id]: event.target.checked })) }),
              h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, IMPORT_KIND_TEXT[row.kind] || row.kind),
              h('span', { style: { flex: '1 1 auto', wordBreak: 'break-all' } }, row.name + (row.note ? ' · ' + row.note : '') + (row.parsed && row.parsed.blocks && row.parsed.blocks[0] ? ' — ' + String(row.parsed.blocks[0].text || '').slice(0, 60) : '')),
              h('span', { style: { color: row.status === 'error' ? 'var(--hero-danger, #b91c1c)' : 'var(--hero-success, #15803d)', whiteSpace: 'nowrap' } }, row.status === 'error' ? '失败' : '可导入'))))
            : null,
          noticeText ? h('div', { style: { ...styles.muted, whiteSpace: 'pre-wrap' } }, noticeText) : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('button', { style: styles.buttonPrimary, onClick: applyUploads, disabled: uploadBusy || uploads.length === 0 }, uploadBusy ? '处理中…' : '导入选中文件'),
            h('button', { style: styles.button, onClick: () => { setUploads(prev => prev.filter(row => row.status === 'error')); setNoticeText('') } }, '只保留失败项')),
          h('div', { style: { ...styles.legend, marginTop: 4 } }, '高级：粘贴文件绝对路径（错误项可单独重试）'),
          h('div', { style: styles.muted }, '粘贴文件绝对路径，一行一个：自动识别资料 / 词表(.txt) / 题目(.json/.csv) / 错题图片。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h('select', { style: styles.select, value: subject, onChange: event => setSubject(event.target.value) },
              h('option', { value: '' }, '科目（错题/资料用，可空）'),
              subjects.map(item => h('option', { key: item.key, value: item.key }, item.name))),
            h('button', { style: styles.button, onClick: runPreview, disabled: busy }, busy ? '预览中…' : '预览'),
            h('button', { style: styles.buttonPrimary, onClick: runApply, disabled: busy || !preview }, '导入选中'),
            h('span', { style: { ...styles.muted, marginLeft: 'auto' } }, preview ? preview.line : '')),
          h('textarea', {
            style: { ...styles.input, width: '100%', minHeight: 92, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12 },
            placeholder: 'C:\\Users\\you\\Desktop\\错题-01.jpg\nC:\\Users\\you\\Desktop\\words.txt\nC:\\Users\\you\\Desktop\\questions.json',
            value: paths,
            onChange: event => setPaths(event.target.value),
          }),
          error ? h('div', { style: styles.error }, error) : null,
          preview
            ? h('div', { style: { display: 'grid', gap: 6 } },
              (preview.items || []).map(item => h('label', { key: item.index, style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5 } },
                h('input', {
                  type: 'checkbox', checked: selected[item.index] === true, disabled: item.status === 'error',
                  onChange: event => setSelected(prev => ({ ...prev, [item.index]: event.target.checked })),
                }),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, IMPORT_KIND_TEXT[item.kind] || item.kind),
                h('span', { style: { flex: '1 1 auto', wordBreak: 'break-all' } }, item.title + (item.note ? ' · ' + item.note : '')),
                h('span', { style: { color: statusColor(item), whiteSpace: 'nowrap' } }, statusText(item)))))
            : null,
          result
            ? h('div', { style: { display: 'grid', gap: 6 } },
              h('div', null, result.line),
              (result.items || []).map(item => h('div', { key: item.index, style: { fontSize: 12.5 } },
                (item.result && item.result.ok ? '✓ ' : '✗ ') + item.title + '：'
                + (item.result && item.result.ok ? (item.result.line || '已导入') : ((item.result && item.result.error) || item.note)))),
              h('div', { style: { display: 'flex', gap: 8 } },
                h('button', {
                  style: styles.button,
                  onClick: () => {
                    const failed = (result.items || []).filter(item => !item.result || !item.result.ok).map(item => item.path).filter(Boolean)
                    setPaths(failed.join('\n'))
                    setResult(null)
                    setPreview(null)
                  },
                }, '只保留失败项重试'),
                h('button', { style: styles.button, onClick: () => { setPaths(''); setResult(null); setPreview(null) } }, '清空')))
            : null))
    }

    // ── 错题复测（Phase 3 闭环）：抽题 → 自写答案 → 看解析 → 自评回写 ──
    function RetestModal (props) {
      const [open, setOpen] = useState(false)
      const [subject, setSubject] = useState('')
      const [data, setData] = useState(null)
      const [index, setIndex] = useState(0)
      const [answer, setAnswer] = useState('')
      const [revealed, setRevealed] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [graded, setGraded] = useState([])
      const subjects = props.subjects || []

      const openPanel = useCallback(() => {
        setOpen(true)
        setData(null)
        setIndex(0)
        setAnswer('')
        setRevealed(false)
        setGraded([])
        setError('')
      }, [])

      useEffect(() => {
        const handler = () => openPanel()
        window.addEventListener('dsh-study:retest', handler)
        return () => window.removeEventListener('dsh-study:retest', handler)
      }, [openPanel])

      const start = async () => {
        setBusy(true)
        setError('')
        try {
          const result = await postJson(API + '/mistakes/retest/start', { subject: subject || undefined, count: 5 })
          setData(result)
          setIndex(0)
          setAnswer('')
          setRevealed(false)
          setGraded([])
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const grade = async (correct) => {
        const item = data && data.items ? data.items[index] : null
        if (!item) return
        setBusy(true)
        try {
          const result = await postJson(API + '/mistakes/retest/grade', { id: item.id, correct })
          notify(correct ? 'success' : 'warn', result.line)
          const nextGraded = graded.concat({ id: item.id, correct })
          setGraded(nextGraded)
          if (index + 1 < data.items.length) {
            setIndex(index + 1)
            setAnswer('')
            setRevealed(false)
          } else {
            setIndex(data.items.length)
            setData({ ...data, finished: true })
          }
          if (typeof props.onGraded === 'function') props.onGraded()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const close = () => setOpen(false)
      if (!open) return null
      const item = data && data.items ? data.items[index] : null
      const finished = Boolean(data && (data.finished || (data.items && index >= data.items.length)))

      return h(Modal, { open: true, title: '错题复测', width: 640, onClose: close },
        h('div', { style: { display: 'grid', gap: 10 } },
          !data
            ? h('div', { style: { display: 'grid', gap: 10 } },
              h('div', { style: styles.muted }, '按到期优先抽 5 道已入库错题；先自己写答案，再看解析并自评。答对推进复习轮次，答错会更早再出现。'),
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('select', { style: styles.select, value: subject, onChange: event => setSubject(event.target.value) },
                  h('option', { value: '' }, '全部科目'),
                  subjects.map(entry => h('option', { key: entry.key, value: entry.key }, entry.name))),
                h('button', { style: styles.buttonPrimary, onClick: start, disabled: busy }, busy ? '抽题中…' : '开始复测')),
              error ? h('div', { style: styles.error }, error) : null)
            : finished
              ? h('div', { style: { display: 'grid', gap: 8 } },
                h('div', { style: { fontSize: 15, fontWeight: 650 } }, '本轮完成'),
                h('div', { style: styles.muted }, '答对 ' + graded.filter(entry => entry.correct).length + ' / ' + graded.length),
                h('div', { style: { display: 'flex', gap: 8 } },
                  h('button', { style: styles.buttonPrimary, onClick: start }, '再来一组'),
                  h('button', { style: styles.button, onClick: close }, '关闭')))
              : h('div', { style: { display: 'grid', gap: 10 } },
                h('div', { style: styles.muted }, '第 ' + (index + 1) + ' / ' + data.items.length + ' 题'
                  + (item.subject ? ' · ' + item.subject : '') + (item.point ? ' · ' + item.point : '')),
                h('div', { style: { fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' } }, item.stem),
                h('textarea', {
                  style: { ...styles.input, width: '100%', minHeight: 64 },
                  placeholder: '先自己写答案，再看解析自评', value: answer,
                  disabled: revealed, onChange: event => setAnswer(event.target.value),
                }),
                revealed
                  ? h('div', { style: { display: 'grid', gap: 6, padding: '10px 12px', borderRadius: 10, background: 'var(--hero-surface, #f4f4f5)' } },
                    h('div', null, h('b', null, '参考答案：'), item.answer || '—'),
                    item.analysis ? h('div', null, h('b', null, '解析：'), item.analysis) : null)
                  : h('div', { style: { display: 'flex', gap: 8 } },
                    h('button', { style: styles.button, onClick: () => setRevealed(true), disabled: busy }, '看答案')),
                revealed
                  ? h('div', { style: { display: 'flex', gap: 8 } },
                    h('button', { style: styles.buttonPrimary, onClick: () => grade(true), disabled: busy }, '我答对了'),
                    h('button', { style: styles.button, onClick: () => grade(false), disabled: busy }, '没答对'))
                  : null,
                error ? h('div', { style: styles.error }, error) : null)))
    }

    // ── 专注模式（Phase 4）：全屏计时 + 单任务 ───────────────────
    function FocusMode (props) {
      const [open, setOpen] = useState(false)
      const [task, setTask] = useState('')
      const [minutes, setMinutes] = useState(25)
      const [remaining, setRemaining] = useState(0)
      const [running, setRunning] = useState(false)
      const [done, setDone] = useState(false)
      const [saved, setSaved] = useState(false)

      const openPanel = useCallback(() => {
        setOpen(true)
        setTask('')
        setMinutes(25)
        setRemaining(0)
        setRunning(false)
        setDone(false)
        setSaved(false)
      }, [])

      useEffect(() => {
        const handler = (event) => { openPanel(); if (event && event.detail && event.detail.task) setTask(String(event.detail.task).slice(0, 80)) }
        window.addEventListener('dsh-study:focus', handler)
        return () => window.removeEventListener('dsh-study:focus', handler)
      }, [openPanel])

      useEffect(() => {
        if (!running) return undefined
        const id = setInterval(() => setRemaining(prev => Math.max(0, prev - 1)), 1000)
        return () => clearInterval(id)
      }, [running])

      const complete = async () => {
        if (saved) return
        setSaved(true)
        try {
          const result = await postJson(API + '/focus/complete', { minutes: Math.max(1, Math.round(Number(minutes) || 25)), task })
          notify('success', result.line)
        } catch (err) {
          notify('error', '记录专注失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      useEffect(() => {
        if (!open || !running || remaining !== 0) return
        setRunning(false)
        setDone(true)
        complete()
      }, [open, running, remaining])

      if (!open) return null
      const total = Math.max(1, Number(minutes) || 25) * 60
      const elapsed = Math.max(0, total - remaining)
      const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
      const ss = String(remaining % 60).padStart(2, '0')
      const pct = Math.min(100, Math.round((elapsed / total) * 100))
      const setup = remaining === 0 && !done

      return h('div', {
        style: {
          position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(9, 12, 20, .72)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
        },
        role: 'dialog', 'aria-modal': 'true', 'aria-label': '专注模式',
      },
      h('div', {
        style: {
          width: 'min(560px, 100%)', borderRadius: 20, padding: '22px 24px 24px',
          background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border)',
          boxShadow: '0 20px 60px rgba(0,0,0,.35)',
        },
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h('div', { style: { fontSize: 15, fontWeight: 700 } }, '专注模式'),
        h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => setOpen(false) }, '关闭')),
      h('div', { style: { fontSize: 13, color: 'var(--hero-muted, #71717a)', marginTop: 6 } }, '一次只做一件事；计时结束自动记一条学习事件。'),
      setup
        ? h('div', { style: { display: 'grid', gap: 10, marginTop: 14 } },
          h(Input, { placeholder: '这一轮做什么（可空），如 复习原码/反码/补码', value: task, onChange: event => setTask(event.target.value) }),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            [15, 25, 45, 60].map(value => h('button', {
              key: value,
              style: { ...(Number(minutes) === value ? styles.buttonPrimary : styles.button), padding: '4px 12px', fontSize: 12 },
              onClick: () => setMinutes(value),
            }, value + ' 分钟'))),
          h('button', { style: { ...styles.buttonPrimary, marginTop: 4 }, onClick: () => { setRemaining(Math.max(1, Number(minutes) || 25) * 60); setRunning(true); setDone(false) } }, '开始专注'))
        : h('div', { style: { display: 'grid', gap: 14, marginTop: 16, justifyItems: 'center' } },
          h('div', { style: { fontSize: 56, fontWeight: 760, letterSpacing: 2, fontVariantNumeric: 'tabular-nums' } }, mm + ':' + ss),
          h('div', { style: { width: '100%', height: 8, borderRadius: 999, background: 'var(--hero-surface, #f4f4f5)' } },
            h('div', { style: { width: pct + '%', height: '100%', borderRadius: 999, background: 'var(--hero-primary)' } })),
          task ? h('div', { style: { fontSize: 13, color: 'var(--hero-muted, #71717a)' } }, task) : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' } },
            running
              ? h('button', { style: styles.button, onClick: () => setRunning(false) }, '暂停')
              : h('button', { style: styles.buttonPrimary, onClick: () => setRunning(true), disabled: done }, done ? '已完成' : '继续'),
            h('button', { style: styles.button, onClick: () => { setRemaining(0); setRunning(false); setDone(true); complete() } }, '提前完成'),
            h('button', { style: styles.button, onClick: () => { setRemaining(0); setRunning(false); setDone(false); setMinutes(25) } }, '重新开始')))))
    }

    // ── 今天（Phase 2 工作台：一屏回答「现在做什么」）──────────────
    function TodayTab (props) {
      const [data, setData] = useState(null)
      const [dash, setDash] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const [dialog, setDialog] = useState(null)

      const load = useCallback(async () => {
        setBusy(true)
        try {
          const [result, dashboard] = await Promise.all([getJson(API + '/today'), getJson(API + '/dashboard').catch(() => null)])
          setData(result)
          setDash(dashboard)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const go = (tab) => { if (typeof props.onGoTab === 'function' && tab) props.onGoTab(tab) }

      const defer = async (task, mode, reason) => {
        if (!task) return
        try {
          const result = await postJson(API + '/today/feedback', { id: task.id, mode, reason, subject: task.subject })
          notify('success', result.line)
          setDialog(null)
          await load()
        } catch (err) {
          notify('error', '操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }

      const openQuick = (action) => {
        if (!action) return
        if (action.id === 'practice') { go(action.tab); return }
        setDialog({ mode: action.id === 'assessments' ? 'assessment' : (action.id === 'resources' ? 'resource' : 'mistake') })
      }

      if (error) return h(ErrorBlock, { text: '今天接口出错：' + error, onRetry: load })
      if (!data) return h(LoadingBlock, { label: '正在准备今天的安排…' })

      const meta = [data.date, data.weekday, data.daysLeft === null || data.daysLeft === undefined ? '' : 'D-' + data.daysLeft]
        .filter(Boolean).join(' · ')
      const tasks = data.tasks || []
      const planTasks = data.planTasks || []
      const recent = data.recent || []
      const quick = data.quickActions || []
      const cardStyle = {
        flex: '1 1 260px', minWidth: 240, border: '1px solid var(--hero-border, rgba(17,17,17,.1))',
        borderRadius: 'var(--hero-radius, 14px)', background: 'var(--hero-content, #fff)', padding: '12px 14px',
      }

      const renderDashboard = () => {
        if (!dash) return null
        const active = dash.subjects[0] || null
        const card = { border: '1px solid var(--hero-border)', borderRadius: 12, padding: '12px 14px', flex: '1 1 240px', minWidth: 200 }
        const activeRows = active ? h('div', null, h('div', { style: { fontWeight: 650, marginTop: 6 } }, active.name), h('div', { style: styles.muted }, '章节：' + (active.chapter || '未设置')), h('div', { style: styles.muted }, '错题 ' + active.wrong + ' 道 · 知识点 ' + active.measuredPoints + '/' + active.totalPoints)) : h('div', { style: styles.muted }, '先设置章节')
        const abilityRows = dash.subjects.map(subject => h('div', { key: subject.key, style: { display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4 } }, h('span', null, subject.name), h('span', { style: styles.muted }, subject.ability.label)))
        return h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap', margin: '12px 0' } },
          h('div', { style: card }, h('div', { style: { fontWeight: 700 } }, '自学课程'), activeRows),
          h('div', { style: card }, h('div', { style: { fontWeight: 700 } }, '能力等级'), h('div', { style: { fontSize: 26, fontWeight: 800 } }, dash.overallAbility.label), h('div', { style: styles.muted }, dash.overallAbility.hint), h('div', { style: { display: 'grid', gap: 4, marginTop: 6 } }, abilityRows)),
          h('div', { style: card }, h('div', { style: { fontWeight: 700 } }, '学习活跃度'), h('div', { style: { fontSize: 24, fontWeight: 800 } }, dash.streak + ' 天'), h('div', { style: styles.muted }, '近 14 天有动作：' + dash.activity.filter(day => day.count > 0).length + ' 天'))
        )
      }
      return h('div', null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 4 } },
          h('div', null,
            h('h2', { style: { margin: 0, fontSize: 24, fontWeight: 780, letterSpacing: -0.4 } }, (dash && dash.greeting ? dash.greeting + '，' : '') + ((data.profile && data.profile.name && data.profile.name.length <= 10) ? data.profile.name : '同学') + '！'),
            h('div', { style: { ...styles.muted, marginTop: 2 } }, meta + (data.profile && data.profile.name ? ' · ' + data.profile.name : ''))),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' }, title: '今天已产生多少条学习事件' }, '今日动作 ' + ((data.progress && data.progress.todayActions) || 0) + ' · 待办 ' + tasks.length + ' · 专注'),
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' } }, '连续 ' + ((dash && dash.streak) || 0) + ' 天'),
            (data.progress && data.progress.skippedToday) ? h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted)' } }, '已跳过 ' + data.progress.skippedToday) : null,
            h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:focus')) } }, '专注'),
            h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: load, disabled: busy }, busy ? '刷新中…' : '刷新'))),

        data.suggestion
          ? h('div', {
            style: {
              margin: '10px 0 14px', padding: '12px 14px', borderRadius: 14,
              border: '1px solid color-mix(in srgb, var(--hero-primary) 35%, transparent)',
              background: 'color-mix(in srgb, var(--hero-primary) 8%, var(--hero-content, #fff))',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap',
            },
          },
          h('div', null,
            h('div', { style: { fontSize: 13.5, fontWeight: 650 } }, data.suggestion.text),
            h('div', { style: { ...styles.muted, marginTop: 2 } }, data.suggestion.reason || '')),
          h('button', { style: styles.buttonPrimary, onClick: () => go(data.suggestion.tab) }, '开始'))
          : null,

        dash ? renderDashboard() : null,
        tasks.length === 0
          ? h('div', { style: styles.empty }, '今天没有硬任务。可以按计划推进，或做一组错题复习保持手感。')
          : h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap' } },
            tasks.filter(task => !dash || task.id !== dash.priorityId).map(task => h('div', { key: task.id, style: cardStyle },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' } },
                h('div', { style: { fontSize: 14, fontWeight: 650, lineHeight: 1.5 } }, task.title),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted)', whiteSpace: 'nowrap' } }, '约 ' + task.estMin + ' 分钟')),
              h('div', { style: { ...styles.muted, marginTop: 6 } }, task.reason || ''),
              task.detail ? h('div', { style: { fontSize: 12.5, marginTop: 4, opacity: 0.9 } }, task.detail) : null,
              task.finish ? h('div', { style: { ...styles.muted, marginTop: 6 } }, '完成标准：' + task.finish) : null,
              h('div', { style: { marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('button', { style: { ...styles.buttonPrimary, padding: '4px 12px', fontSize: 12 }, onClick: () => go(task.tab) }, '开始'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => defer(task, 'later') }, '稍后'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:focus', { detail: { task: task.title } })) } }, '专注'),
                h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: () => setDialog({ kind: 'skip', task }) }, '跳过'))))),
        dash && dash.weakRoutes && dash.weakRoutes.length > 0
          ? h('div', { style: { ...styles.section, marginTop: 12 } },
            h(SectionTitle, null, 'AI 老师课程（按最薄弱知识点生成路线）'),
            h('div', { style: { display: 'grid', gap: 6 } }, dash.weakRoutes.map(route => h('div', { key: route.subject + route.point, style: { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 } },
              h('span', null, route.label + ' · ' + route.level + '（' + Math.round(route.mastery * 100) + '%）'),
              h('button', { style: { ...styles.button, padding: '2px 8px', fontSize: 12 }, onClick: () => go('practice') }, '去练')))))
          : null,
        h('div', { style: { height: 14 } }),

        h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap' } },
          h('div', { style: { ...styles.section, flex: '1 1 320px', marginTop: 0 } },
            h(SectionTitle, null, '待复习'),
            h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap' } },
              h('div', { style: { flex: '1 1 140px' } },
                h('div', { style: { fontSize: 20, fontWeight: 720 } }, String((data.due && data.due.mistakes) || 0)),
                h('div', { style: styles.muted }, '到期错题'),
                h('button', { style: { ...styles.button, marginTop: 6, padding: '3px 10px', fontSize: 12 }, onClick: () => go('mistakes') }, '去复习')),
              h('div', { style: { flex: '1 1 140px' } },
                h('div', { style: { fontSize: 20, fontWeight: 720 } }, String((data.due && data.due.words) || 0)),
                h('div', { style: styles.muted }, '到期单词'),
                h('button', { style: { ...styles.button, marginTop: 6, padding: '3px 10px', fontSize: 12 }, onClick: () => go('words') }, '去听写')))),
          h('div', { style: { ...styles.section, flex: '1 1 320px', marginTop: 0 } },
            h(SectionTitle, null, '计划提醒'),
            planTasks.length === 0
              ? h('div', { style: styles.muted }, '没有今天或过期的计划任务。')
              : h('div', { style: { display: 'grid', gap: 6 } },
                planTasks.map(task => h('div', { key: task.id, style: { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 } },
                  h('span', null, task.label),
                  h('span', { style: { ...styles.muted, color: task.overdue ? 'var(--hero-warn)' : undefined } }, task.overdue ? '已过期' : '今天')))),
            h('button', { style: { ...styles.button, marginTop: 8, padding: '3px 10px', fontSize: 12 }, onClick: () => go('plan') }, '打开计划'))),

        h('div', { style: styles.section },
          h(SectionTitle, null, '最近记录'),
          recent.length === 0
            ? h('div', { style: styles.muted }, '还没有学习事件，做完一件事就会出现在这里。')
            : h('div', { style: { display: 'grid', gap: 6 } },
              recent.map((item, index) => h('div', { key: (item.at || '') + index, style: { fontSize: 12.5, display: 'flex', gap: 10 } },
                h('span', { style: { ...styles.muted, minWidth: 120 } }, String(item.at || '').slice(5, 16).replace('T', ' ')),
                h('span', null, item.text || item.action || ''))))),

        h('div', { style: styles.section },
          h(SectionTitle, null, '快捷操作'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            quick.map(action => h('button', { key: action.id, style: styles.button, onClick: () => openQuick(action) }, action.label)))),
        h(SkipDialog, {
          open: Boolean(dialog && dialog.kind === 'skip'),
          task: dialog ? dialog.task : null,
          onClose: () => setDialog(null),
          onPick: reason => defer(dialog ? dialog.task : null, 'skip', reason),
        }),
        h(QuickForm, {
          open: Boolean(dialog && dialog.mode),
          mode: dialog ? dialog.mode : null,
          subjects: props.subjects || [],
          onClose: () => setDialog(null),
          onDone: () => { setDialog(null); load() },
        }))
    }

    // 跳过原因：写回计划调整，今天不再提示
    function SkipDialog (props) {
      const reasons = [['没时间', '时间不够，顺延'], ['不会', '卡住了，需要补基础'], ['不相关', '今天优先级低']]
      return h(Modal, { open: props.open === true, title: '跳过这项任务', width: 460, onClose: props.onClose },
        h('div', { style: { display: 'grid', gap: 8 } },
          h('div', { style: styles.muted }, props.task ? props.task.title : ''),
          reasons.map(pair => h('button', { key: pair[0], style: { ...styles.button, textAlign: 'left' }, onClick: () => props.onPick(pair[0]) },
            pair[0] + ' · ' + pair[1])),
          h('div', { style: styles.muted }, '跳过会记入计划调整（含原因），今天不再提示。')))
    }

    // 渐进式表单：测评 / 资料 / 错题，两步完成
    function QuickForm (props) {
      const mode = props.mode
      const subjects = props.subjects || []
      const [step, setStep] = useState(0)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [form, setForm] = useState(null)

      useEffect(() => {
        if (!props.open) return
        setStep(0)
        setBusy(false)
        setError('')
        const first = subjects[0] ? subjects[0].key : 'cs'
        if (mode === 'assessment') setForm({ subject: first, kind: 'mini', date: new Date().toISOString().slice(0, 10), choice: '', choiceFull: '', fill: '', fillFull: '', calc: '', calcFull: '', note: '' })
        else if (mode === 'resource') setForm({ subject: first, title: '', summary: '', points: '', chapter: '' })
        else setForm({ subject: first, paths: '', point: '' })
      }, [props.open, mode])

      if (!props.open || !form) return null
      const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }))
      const num = (value) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0 }
      const canNext = () => {
        if (mode === 'assessment') return true
        if (mode === 'resource') return String(form.title).trim() !== ''
        return String(form.paths).trim() !== ''
      }
      const submit = async () => {
        setBusy(true)
        setError('')
        try {
          if (mode === 'assessment') {
            const items = [
              (form.choice !== '' || form.choiceFull !== '') ? { type: 'choice', score: num(form.choice), full: num(form.choiceFull) } : null,
              (form.fill !== '' || form.fillFull !== '') ? { type: 'fill', score: num(form.fill), full: num(form.fillFull) } : null,
              (form.calc !== '' || form.calcFull !== '') ? { type: 'calc', score: num(form.calc), full: num(form.calcFull) } : null,
            ].filter(Boolean)
            await postJson(API + '/assessments', { subject: form.subject, kind: form.kind, date: form.date, items, note: form.note })
          } else if (mode === 'resource') {
            await postJson(API + '/resources', {
              subject: form.subject, title: form.title, summary: form.summary, chapter: form.chapter,
              points: String(form.points).split(/[,，\n]/).map(item => item.trim()).filter(Boolean),
            })
          } else {
            const images = String(form.paths).split(/\n/).map(item => item.trim()).filter(Boolean).map(item => ({ path: item }))
            if (images.length === 0) throw new Error('至少填一个图片路径')
            await postJson(API + '/mistakes/import', { subject: form.subject, images, point: form.point })
          }
          notify('success', '已保存')
          props.onDone()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const titles = { assessment: '记录测评', resource: '导入资料', mistake: '添加错题' }
      const subjectSelect = h('select', { style: styles.select, value: form.subject, onChange: event => set('subject', event.target.value) },
        subjects.map(item => h('option', { key: item.key, value: item.key }, item.name)))

      const first = mode === 'assessment'
        ? h('div', { style: { display: 'grid', gap: 8 } },
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            subjectSelect,
            h('select', { style: styles.select, value: form.kind, onChange: event => set('kind', event.target.value) },
              [['mini', '小测'], ['weekly', '周测'], ['phase', '阶段测'], ['mock', '模考'], ['diagnostic', '诊断']].map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1]))),
            h(Input, { type: 'date', value: form.date, onChange: event => set('date', event.target.value) })),
          h('div', { style: styles.muted }, '只填有把握的题型，留空不参与统计。'),
          [['choice', '选择/判断'], ['fill', '填空'], ['calc', '计算']].map(pair => h('div', { key: pair[0], style: { display: 'flex', gap: 8, alignItems: 'center' } },
            h('span', { style: { minWidth: 76, fontSize: 12.5 } }, pair[1]),
            h(Input, { placeholder: '得分', value: form[pair[0]], onChange: event => set(pair[0], event.target.value), style: { width: 84 } }),
            h('span', { style: styles.muted }, '/'),
            h(Input, { placeholder: '满分', value: form[pair[0] + 'Full'], onChange: event => set(pair[0] + 'Full', event.target.value), style: { width: 84 } }))),
          h(Input, { placeholder: '备注（可选）', value: form.note, onChange: event => set('note', event.target.value) }))
        : mode === 'resource'
          ? h('div', { style: { display: 'grid', gap: 8 } },
            h(Input, { placeholder: '资料标题（必填）', value: form.title, onChange: event => set('title', event.target.value) }),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } }, subjectSelect,
              h(Input, { placeholder: '章节（可选）', value: form.chapter, onChange: event => set('chapter', event.target.value) })),
            h('textarea', { style: { ...styles.input, width: '100%', minHeight: 72 }, placeholder: '摘要（可选）：这本书/讲义讲什么', value: form.summary, onChange: event => set('summary', event.target.value) }),
            h(Input, { placeholder: '关联知识点（逗号分隔，可选）', value: form.points, onChange: event => set('points', event.target.value) }))
          : h('div', { style: { display: 'grid', gap: 8 } },
            subjectSelect,
            h('textarea', { style: { ...styles.input, width: '100%', minHeight: 96 }, placeholder: '图片绝对路径，一行一个（会话里归档过的图片也可以）', value: form.paths, onChange: event => set('paths', event.target.value) }),
            h(Input, { placeholder: '知识点（可选）', value: form.point, onChange: event => set('point', event.target.value) }))

      const confirm = h('div', { style: { display: 'grid', gap: 6 } },
        h('div', null, '确认后写入本地库；失败会保留输入。'),
        h('div', { style: styles.muted }, mode === 'assessment'
          ? '测评：' + form.subject + ' · ' + form.kind + ' · ' + form.date
          : mode === 'resource'
            ? '资料：' + form.title
            : '错题：' + String(form.paths).split(/\n/).filter(item => item.trim() !== '').length + ' 张图片'),
        error ? h('div', { style: styles.error }, error) : null)

      return h(Modal, { open: true, title: titles[mode] || '快速新建', width: 620, onClose: props.onClose },
        h('div', { style: { display: 'grid', gap: 10 } },
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
            [0, 1].map(index => h('span', {
              key: index,
              style: { ...styles.pill, borderColor: index === step ? 'var(--hero-primary, #006FEE)' : 'var(--hero-border)', color: index === step ? 'var(--hero-primary, #006FEE)' : 'var(--hero-muted)' },
            }, index === 0 ? '1 填写' : '2 确认'))),
          step === 0 ? first : confirm,
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 } },
            step === 0
              ? [h('button', { key: 'cancel', style: styles.button, onClick: props.onClose }, '取消'),
                h('button', { key: 'next', style: styles.buttonPrimary, disabled: !canNext(), onClick: () => setStep(1) }, '下一步')]
              : [h('button', { key: 'back', style: styles.button, onClick: () => setStep(0) }, '上一步'),
                h('button', { key: 'save', style: styles.buttonPrimary, disabled: busy, onClick: submit }, busy ? '保存中…' : '保存')])))
    }
    // ── 收件箱（ROI 4 · P1 轻量版：统一聚合待办入口，不做完整 GTD）──────────
    function InboxTab (props) {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)

      const load = useCallback(async () => {
        setBusy(true)
        try {
          const result = await getJson(API + '/inbox')
          setData(result)
          setError(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => { load() }, [load, props.refreshKey])

      const go = (tab) => { if (typeof props.onGoTab === 'function' && tab) props.onGoTab(tab) }
      // 例：错题题干 / 计划 label / 资料标题，最多 3 条，多了就用「 · 」连起来
      const sampleLine = (item) => {
        const samples = Array.isArray(item.samples) ? item.samples : []
        if (samples.length === 0) return ''
        return samples
          .map(sample => String((sample && (sample.stem || sample.label || sample.title)) || '').trim())
          .filter(Boolean)
          .join(' · ')
      }

      if (error) return h(ErrorBlock, { text: '收件箱接口出错：' + error, onRetry: load })
      if (!data) return h(LoadingBlock, { label: '正在汇总收件箱…' })

      const items = data.items || []

      return h('div', null,
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 4 } },
          h('div', null,
            h('h2', { style: { margin: 0, fontSize: 22, fontWeight: 760, letterSpacing: -0.3 } }, '收件箱'),
            h('div', { style: { ...styles.muted, marginTop: 2 } }, '聚合待确认/到期/计划逾期/新资料/门槛，一键跳过去处理')),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)', color: 'var(--hero-muted)' }, title: '待处理类别与总数' }, data.line || ''),
            h('button', { style: { ...styles.button, padding: '4px 12px', fontSize: 12 }, onClick: load, disabled: busy }, busy ? '刷新中…' : '刷新'))),

        items.length === 0
          ? h(EmptyBlock, { text: '收件箱清空', hint: '按计划推进即可，有新待办会自动出现在这里' })
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 } },
            items.map(item => h('div', {
              key: item.id,
              style: { ...styles.section, marginTop: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
            },
            h('div', { style: { flex: '1 1 320px', minWidth: 220 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                h('span', { style: { fontSize: 15, fontWeight: 650 } }, item.title),
                h('span', { style: { ...styles.pill, borderColor: 'var(--hero-border)' }, title: '待处理数量' }, String(item.count))),
              h('div', { style: { ...styles.muted, marginTop: 2 } }, item.detail || ''),
              sampleLine(item) ? h('div', { style: { ...styles.muted, marginTop: 3, opacity: 0.72 } }, '例：' + sampleLine(item)) : null),
            h('button', { style: { ...styles.button, whiteSpace: 'nowrap' }, onClick: () => go(item.tab) }, item.action || '前往')))))
    }
    // ── 模考严格模式（ROI 5 · 第一步）：按试卷快照计时作答，交卷本地自动判分 ─────
    const MOCK_KIND_TEXT = { choice: '单选', judge: '判断', fill: '填空', cloze: '完形', read: '阅读', calc: '计算', proof: '证明', program: '编程', translation: '翻译', writing: '写作', short: '简答' }

    /** 秒 → mm:ss。 */
    function mockClock (seconds) {
      const safe = Math.max(0, Math.round(Number(seconds) || 0))
      return String(Math.floor(safe / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0')
    }

    /** 选择题/判断题的选项：选择题用 A/B/C/D 作值；判断题没给选项时默认「正确/错误」。 */
    function mockChoicesOf (question) {
      const options = Array.isArray(question.options) ? question.options : []
      if (options.length > 0) return options.map((option, index) => ({ value: String.fromCharCode(65 + index), label: String(option) }))
      if (String(question.kind || '') === 'judge') return [{ value: '正确', label: '正确' }, { value: '错误', label: '错误' }]
      return []
    }

    /** 模考：全屏浮层 + 倒计时 + 题目列表 + 交卷结果（答案与判分都在服务端，页面只收题面）。 */
    function MockExam (props) {
      const paperId = String(props.paperId || '')
      const [session, setSession] = useState(null)
      const [answers, setAnswers] = useState({})
      const [remaining, setRemaining] = useState(0)
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [result, setResult] = useState(null)
      const [autoTried, setAutoTried] = useState(false)
      const [runKey, setRunKey] = useState(0)
      // 主观题人工评分：每题得分（字符串，提交时转数字）与保存中状态
      const [manualScores, setManualScores] = useState({})
      const [gradeBusy, setGradeBusy] = useState(false)
      const submitLock = useRef(false)

      // 打开即取题；「再考一次」用 runKey 重开一场（旧场次留在服务端记录里）
      useEffect(() => {
        let alive = true
        submitLock.current = false
        setSession(null)
        setAnswers({})
        setResult(null)
        setManualScores({})
        setGradeBusy(false)
        setError(null)
        setAutoTried(false)
        setRemaining(0)
        setLoading(true)
        const payload = { paperId }
        if (Number.isFinite(Number(props.durationMin)) && Number(props.durationMin) > 0) payload.durationMin = Number(props.durationMin)
        postJson(API + '/mock/start', payload)
          .then(data => {
            if (!alive) return
            // 先定倒计时再挂 session：避免 0 秒瞬间触发自动交卷
            setRemaining(Math.max(0, Math.round((Number(data.durationMin) || 0) * 60)))
            setSession(data)
            notify('success', '开始模考《' + data.title + '》：' + data.itemCount + ' 题 / ' + data.durationMin + ' 分钟')
          })
          .catch(err => {
            if (alive) setError(err && err.message ? err.message : String(err))
          })
          .finally(() => {
            if (alive) setLoading(false)
          })
        return () => { alive = false }
      }, [paperId, props.durationMin, runKey])

      // 倒计时（交卷后停表）
      useEffect(() => {
        if (!session || result) return undefined
        const timer = setInterval(() => setRemaining(value => (value > 0 ? value - 1 : 0)), 1000)
        return () => clearInterval(timer)
      }, [session, result])

      const submit = useCallback(async (auto) => {
        if (!session || result || submitLock.current) return
        submitLock.current = true
        setBusy(true)
        setError(null)
        try {
          const data = await postJson(API + '/mock/submit', { id: session.id, answers })
          setResult(data)
          setManualScores({})
          notify(data.manualCount > 0 ? 'warn' : 'success', data.line)
        } catch (err) {
          submitLock.current = false
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [session, result, answers])

      // 主观题人工评分：把每题输入框的分数（留空按 0）提交到 /mock/grade，成功后用返回的总分刷新结果面板
      const saveGrade = useCallback(async () => {
        if (!session || !result || gradeBusy) return
        const questions = Array.isArray(result.manualQuestions) ? result.manualQuestions : []
        const scores = {}
        for (const question of questions) {
          const raw = manualScores[question.id]
          scores[question.id] = raw === undefined || raw === null || String(raw).trim() === '' ? 0 : Number(raw)
        }
        setGradeBusy(true)
        setError(null)
        try {
          const data = await postJson(API + '/mock/grade', { id: session.id, scores })
          setResult(current => (current ? { ...current, ...data, graded: true } : data))
          setManualScores(current => {
            const next = { ...current }
            for (const question of questions) {
              const raw = next[question.id]
              next[question.id] = raw === undefined || raw === null || String(raw).trim() === '' ? 0 : Number(raw)
            }
            return next
          })
          notify('success', data.line)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setGradeBusy(false)
        }
      }, [session, result, gradeBusy, manualScores])

      // 倒计时到 0 自动交卷（autoTried 防止失败后无限重试）
      useEffect(() => {
        if (!session || result || busy || loading || autoTried) return
        if (remaining > 0) return
        setAutoTried(true)
        submit(true)
      }, [remaining, session, result, busy, loading, autoTried, submit])

      const close = useCallback(async () => {
        if (session && !result) {
          const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
            ? window.confirm('还没交卷，关闭后这场模考会作废（不计成绩）。确定关闭？')
            : true
          if (!ok) return
          try { await postJson(API + '/mock/abandon', { id: session.id }) } catch { /* 作废失败也允许关窗口 */ }
        }
        if (typeof props.onClose === 'function') props.onClose()
      }, [session, result, props.onClose])

      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); close() } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [close])

      const restart = () => { submitLock.current = false; setRunKey(key => key + 1) }
      const change = (questionId, value) => setAnswers(current => ({ ...current, [questionId]: value }))
      const locked = Boolean(result) || busy || remaining === 0 || loading

      const groups = useMemo(() => {
        const out = []
        let current = null
        for (const question of (session && Array.isArray(session.questions) ? session.questions : [])) {
          const key = String(question.subject || '') + '|' + String(question.section || '')
          if (!current || current.key !== key) {
            current = { key, subject: String(question.subject || ''), section: String(question.section || ''), points: question.points, items: [] }
            out.push(current)
          }
          current.items.push(question)
        }
        return out
      }, [session])

      const renderQuestion = (question) => {
        const value = answers[question.id] === undefined || answers[question.id] === null ? '' : String(answers[question.id])
        const choices = mockChoicesOf(question)
        const kind = String(question.kind || '')
        let control = null
        if ((kind === 'choice' || kind === 'judge') && choices.length > 0) {
          control = h('div', { style: { display: 'grid', gap: 6, marginTop: 8 } },
            choices.map(choice => h('label', {
              key: choice.value,
              style: {
                display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 10px', borderRadius: 10, fontSize: 13,
                border: '1px solid ' + (value === choice.value ? 'var(--hero-primary)' : 'var(--hero-border)'),
                background: value === choice.value ? 'var(--hero-primary-soft)' : 'transparent',
                cursor: locked ? 'default' : 'pointer',
              },
            },
            h('input', {
              type: 'radio', name: 'mock-' + question.id, value: choice.value,
              checked: value === choice.value, disabled: locked,
              onChange: () => change(question.id, choice.value),
              style: { marginTop: 3 },
            }),
            h('span', null, (choice.value.length === 1 ? choice.value + '. ' : '') + choice.label))))
        } else if (kind === 'fill' || kind === 'cloze') {
          control = h('input', {
            style: { ...styles.input, width: '100%', marginTop: 8 },
            value, placeholder: '填空作答（多空可用 | 分隔）', disabled: locked,
            onChange: event => change(question.id, event.target.value),
          })
        } else {
          control = h('textarea', {
            style: { ...styles.input, width: '100%', minHeight: 76, marginTop: 8, fontFamily: 'inherit', resize: 'vertical' },
            value, placeholder: '在这里作答（交卷后待人工判分）', disabled: locked,
            onChange: event => change(question.id, event.target.value),
          })
        }
        return h('div', { key: question.id, style: { borderTop: '1px dashed var(--hero-border)', paddingTop: 12, marginTop: 12 } },
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: 13 } }, String(question.no) + '.'),
            h('span', { style: styles.pill }, MOCK_KIND_TEXT[kind] || kind || '题目'),
            h('span', { style: styles.muted }, String(question.points) + ' 分')),
          question.passage
            ? h('div', { style: { ...styles.muted, marginTop: 6, background: 'var(--hero-surface, #f7f8fa)', padding: '8px 10px', borderRadius: 8, lineHeight: 1.9, whiteSpace: 'pre-wrap' } }, question.passage)
            : null,
          h('div', { style: { marginTop: 6, fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' } }, question.stem),
          control)
      }

      // 人工题清单：优先用交卷响应里的 manualQuestions（含参考答案/解析），老响应退回 manualIds + 本地题目
      const manualQuestions = result && Array.isArray(result.manualQuestions)
        ? result.manualQuestions
        : (result && Array.isArray(result.manualIds)
            ? result.manualIds.map(id => {
              const hit = ((session && session.questions) || []).find(question => question.id === id) || {}
              return { id, no: hit.no, stem: hit.stem, kind: hit.kind, points: hit.points, expected: hit.answer, analysis: hit.analysis }
            })
            : [])
      const manualScoreValue = (id) => {
        const local = manualScores[id]
        if (local !== undefined) return String(local)
        if (result && result.manualScores && result.manualScores[id] !== undefined) return String(result.manualScores[id])
        return ''
      }

      const resultPanel = result
        ? h('div', null,
          h('div', { style: { display: 'flex', gap: 20, alignItems: 'baseline', flexWrap: 'wrap' } },
            h('div', null,
              h('div', { style: styles.cardLabel }, result.graded ? '总分' : '自动判分'),
              h('div', { style: { fontSize: 30, fontWeight: 750, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' } }, String(result.totalScore) + ' / ' + String(result.graded ? result.fullScore : result.autoFullScore))),
            h('div', { style: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'baseline' } },
              h('span', { style: { color: 'var(--hero-success)', fontWeight: 650 } }, '对 ' + String(result.correctCount)),
              h('span', { style: { color: 'var(--hero-danger)', fontWeight: 650 } }, '错 ' + String(result.wrongCount)),
              h('span', { style: styles.muted }, result.graded ? '主观已评 ' + String(result.manualCount) : '待人工 ' + String(result.manualCount)))),
          h('div', { style: { ...styles.muted, marginTop: 6 } },
            result.graded
              ? '整卷满分 ' + String(result.fullScore) + ' 分 · 自动 ' + String(result.autoScore) + ' + 主观 ' + String(result.manualScore) + ' = 总分 ' + String(result.totalScore) + ' 分 · ' + (result.line || '')
              : '整卷满分 ' + String(result.fullScore) + ' 分 · 主观题不计入自动分，需人工批改 · ' + (result.line || '')),
          result.wrong && result.wrong.length > 0
            ? h('div', { style: styles.section },
              h('div', { style: styles.sectionTitle }, '错题 ' + String(result.wrong.length) + ' 道'),
              h('div', { style: { overflowX: 'auto' } },
                h('table', { style: styles.table },
                  h('thead', null, h('tr', null,
                    h('th', { style: styles.th }, '题号'),
                    h('th', { style: styles.th }, '题干'),
                    h('th', { style: styles.th }, '你的答案'),
                    h('th', { style: styles.th }, '正确答案'),
                    h('th', { style: styles.th }, '解析'))),
                  h('tbody', null, result.wrong.map(row => h('tr', { key: row.id },
                    h('td', { style: styles.td }, String(row.no)),
                    h('td', { style: { ...styles.td, maxWidth: 320 } }, String(row.stem || '').slice(0, 80)),
                    h('td', { style: styles.td }, row.given === '' || row.given === undefined ? '（空）' : String(row.given)),
                    h('td', { style: styles.td }, String(row.expected || '—')),
                    h('td', { style: { ...styles.td, maxWidth: 260 } }, String(row.analysis || '—').slice(0, 120))))))))
            : null,
          manualQuestions.length > 0
            ? h('div', { style: styles.section },
              h('div', { style: styles.sectionTitle }, '主观题人工评分 ' + String(manualQuestions.length) + ' 道'),
              h('div', { style: { ...styles.muted, marginBottom: 8 } },
                result.graded ? '已保存评分，可修改后重新保存。' : '按每题分值给分（0 ~ 该题分值），保存后计入总分。'),
              manualQuestions.map(question => h('div', {
                key: question.id,
                style: { borderTop: '1px dashed var(--hero-border)', paddingTop: 10, marginTop: 10 },
              },
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
                h('strong', { style: { fontSize: 13 } }, String(question.no) + '.'),
                h('span', { style: styles.pill }, MOCK_KIND_TEXT[question.kind] || '主观题'),
                h('span', { style: styles.muted }, '满分 ' + String(question.points) + ' 分')),
              h('div', { style: { marginTop: 4, fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' } }, String(question.stem || '').slice(0, 120)),
              h('div', { style: { ...styles.muted, marginTop: 4 } }, '参考答案：' + (String(question.expected || '').trim() || '—')),
              h('div', { style: { ...styles.muted, marginTop: 2 } }, '解析：' + (String(question.analysis || '').trim() || '—')),
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 } },
                h('span', { style: styles.muted }, '得分'),
                h('input', {
                  type: 'number', min: 0, max: question.points, step: '0.5',
                  style: { ...styles.input, width: 90, padding: '3px 8px', fontSize: 13 },
                  value: manualScoreValue(question.id),
                  disabled: gradeBusy,
                  onChange: event => setManualScores(current => ({ ...current, [question.id]: event.target.value })),
                }),
                h('span', { style: styles.muted }, '/ ' + String(question.points) + ' 分')))),
              h('button', {
                style: { ...styles.buttonPrimary, marginTop: 10 },
                onClick: saveGrade,
                disabled: gradeBusy,
              }, gradeBusy ? '保存中…' : (result.graded ? '重新保存评分' : '保存评分')))
            : null,
          h('div', { style: { display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' } },
            h('button', { style: styles.buttonPrimary, onClick: restart }, '再考一次'),
            h('button', { style: styles.button, onClick: close }, '关闭')))
        : null

      const examPanel = session && !result
        ? h('div', null, groups.map(group => h('div', { key: group.key, style: { marginBottom: 20 } },
          h('div', { style: { display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginTop: 4 } },
            h('div', { style: { fontSize: 15, fontWeight: 700 } }, (group.subject ? group.subject + ' · ' : '') + (group.section || '题目')),
            h('span', { style: styles.muted }, '每题 ' + String(group.points) + ' 分 · ' + String(group.items.length) + ' 题')),
          group.items.map(question => renderQuestion(question)))))
        : null

      return h('div', {
        style: { position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(17,17,17,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
        onClick: close,
        role: 'presentation',
      },
      h('div', {
        role: 'dialog', 'aria-modal': 'true', 'aria-label': '模考严格模式',
        onClick: event => event.stopPropagation(),
        style: { width: 'min(960px, 96vw)', maxHeight: '85vh', display: 'flex', flexDirection: 'column', background: 'var(--hero-content, #fff)', color: 'var(--hero-text, #11181C)', borderRadius: 16, border: '1px solid var(--hero-border)', boxShadow: '0 16px 48px rgba(0,0,0,.32)', overflow: 'hidden' },
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 18px', borderBottom: '1px solid var(--hero-border)' } },
        h('div', { style: { minWidth: 0, flex: '1 1 260px' } },
          h('div', { style: { fontSize: 17, fontWeight: 700 } }, (result ? '模考结果 · ' : '模考严格模式 · ') + (session ? session.title : '准备中')),
          h('div', { style: styles.muted }, session
            ? (String(session.itemCount) + ' 题 · 限时 ' + String(session.durationMin) + ' 分钟' + (result ? ' · 已交卷' : ' · 到点自动交卷'))
            : (loading ? '正在取题…' : ''))),
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          result
            ? null
            : h('span', {
              title: '剩余时间',
              style: { ...styles.pill, fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: remaining <= 60 ? 'var(--hero-danger)' : 'var(--hero-text)' },
            }, mockClock(remaining)),
          result
            ? null
            : h('button', { style: styles.buttonPrimary, onClick: () => submit(false), disabled: busy || !session || remaining === 0 }, busy ? '交卷中…' : '交卷'),
          h('button', { style: styles.button, onClick: close }, result ? '关闭' : '放弃'))),
      h('div', { style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '14px 18px 24px' } },
        error ? h('div', { style: styles.error }, '模考出错：' + error) : null,
        loading ? h('div', { style: styles.empty }, '正在生成模考试卷…') : null,
        resultPanel,
        examPanel)))
    }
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
      const [tab, setTab] = useState('today')
      // ROI 3：折叠状态持久化（宽屏 >980px 生效；≤980px 按钮由 CSS 隐藏）
      const [navCollapsed, setNavCollapsed] = useState(() => {
        try { return localStorage.getItem('dsh-study-nav-collapsed') === '1' } catch { return false }
      })
      // ROI 3：已访问过的页签保持挂载（切走只 display:none，不卸载）；LRU 上限 10 个
      const [visited, setVisited] = useState(['today'])
      // ROI 3：按页签记滚动位置（window 整页滚动 + .dsh-study-layout 内部滚动都兼容）
      const scrollMemory = useRef({})
      const lastTabRef = useRef('today')
      const readScroll = (key) => {
        const entry = scrollMemory.current[key] || { window: 0, layout: 0 }
        try {
          const layout = typeof document === 'undefined' ? null : document.querySelector('.dsh-study-layout')
          entry.window = typeof window === 'undefined' ? 0 : (window.scrollY || 0)
          entry.layout = layout ? layout.scrollTop : 0
        } catch { /* 读不到滚动位置就记 0 */ }
        scrollMemory.current[key] = entry
      }
      const writeScroll = (key) => {
        const entry = scrollMemory.current[key]
        if (!entry) return
        try { if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, entry.window || 0) } catch { /* 忽略 */ }
        try {
          const layout = typeof document === 'undefined' ? null : document.querySelector('.dsh-study-layout')
          if (layout) layout.scrollTop = entry.layout || 0
        } catch { /* 忽略 */ }
      }
      useEffect(() => {
        setVisited(prev => {
          const next = prev.filter(key => key !== tab).concat(tab)
          while (next.length > 10) {
            const index = next.findIndex(key => key !== tab)
            if (index < 0) break
            next.splice(index, 1)
          }
          if (next.length === prev.length && next.every((key, index) => key === prev[index])) return prev
          return next
        })
      }, [tab])
      useEffect(() => {
        const previous = lastTabRef.current
        readScroll(previous)
        lastTabRef.current = tab
        const restore = () => writeScroll(tab)
        let frame = 0
        let inner = 0
        try {
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            frame = window.requestAnimationFrame(() => { inner = window.requestAnimationFrame(restore) })
          } else {
            restore()
          }
        } catch { restore() }
        return () => {
          try {
            if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
              if (frame) window.cancelAnimationFrame(frame)
              if (inner) window.cancelAnimationFrame(inner)
            }
          } catch { /* 忽略 */ }
        }
      }, [tab])
      const toggleNav = useCallback(() => {
        setNavCollapsed(prev => {
          const next = !prev
          try { localStorage.setItem('dsh-study-nav-collapsed', next ? '1' : '0') } catch { /* 隐私模式忽略 */ }
          return next
        })
      }, [])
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

      // 命令面板跳转：切页签；带 query 时顺手在当前查询框里搜一次（错题/题库可复用）
      const goTab = useCallback((nextTab, payload) => {
        if (!nextTab) return
        setTab(nextTab)
        if (payload && payload.query) {
          setQuery(payload.query)
          setAppliedQuery(payload.query)
          setNotice('搜索：' + payload.query)
          load(payload.query)
        }
      }, [load])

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
      // 列表视图分组（看板视图不动）：默认分组，选择记 localStorage，折叠只记本页。
      const [mistakesGroupView, setMistakesGroupView] = useState(() => readGroupView('mistakes'))
      const [collapsedMistakeGroups, setCollapsedMistakeGroupsState] = useState(() => readCollapsedGroups('mistakes'))
      const setCollapsedMistakeGroups = (next) => {
        if (typeof next === 'function') {
          setCollapsedMistakeGroupsState(prev => {
            const value = next(prev)
            writeCollapsedGroups('mistakes', value)
            return value
          })
        } else {
          writeCollapsedGroups('mistakes', next)
          setCollapsedMistakeGroupsState(next)
        }
      }
      const changeMistakesGroupView = (next) => { setMistakesGroupView(next); writeGroupView('mistakes', next) }
      const toggleMistakeGroup = (key) => setCollapsedMistakeGroups(prev => ({ ...prev, [key]: !prev[key] }))
      const collapseOtherMistakeGroups = (keepKey) => setCollapsedMistakeGroups(collapsedOthers(mistakeGroups, keepKey))
      const [mistakeSelect, setMistakeSelect] = useState(false)
      const [mistakeSelected, setMistakeSelected] = useState([])
      const toggleMistake = (id) => { setMistakeSelected(prev => prev.includes(id) ? prev.filter(entry => entry !== id) : prev.concat(id)) }
      // UX13/UX18：批量删除 / 标记后可以一键撤销（服务端留操作记录）
      const undoOperation = async (operationId) => {
        try {
          const result = await postJson(API + '/operations/undo', { id: operationId })
          notify('success', result.line)
          await load(appliedQuery, subject, statusFilter)
        } catch (err) {
          notify('error', '撤销失败：' + (err && err.message ? err.message : String(err)))
        }
      }
      const batchMistakes = async (action) => {
        if (mistakeSelected.length === 0) return
        try {
          const result = await postJson(API + '/records/batch', { kind: 'mistakes', ids: mistakeSelected, action })
          if (action === 'export') downloadJson('dsh-study-错题.json', result.items)
          if (result.operationId && action !== 'export') {
            notify('success', result.line, {
              duration: 9000,
              action: { label: '撤销', onClick: () => undoOperation(result.operationId) },
            })
          } else {
            notify('success', result.line)
          }
          setMistakeSelected([])
          setMistakeSelect(false)
          await load(appliedQuery, subject, statusFilter)
        } catch (err) {
          notify('error', '批量操作失败：' + (err && err.message ? err.message : String(err)))
        }
      }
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

      const TAB_KEYS = ['today', 'inbox', 'overview', 'feed', 'sprint', 'mistakes', 'assessments', 'papers', 'plan', 'words', 'resources', 'bank', 'practice', 'typing', 'settings']
      const focusTab = (key) => {
        setTab(key)
        if (typeof document === 'undefined') return
        const node = document.getElementById('dsh-study-tab-' + key)
        if (node && typeof node.focus === 'function') node.focus()
      }
      const moveTab = (key, step) => {
        const index = TAB_KEYS.indexOf(key)
        if (index < 0) return
        const next = TAB_KEYS[(index + step + TAB_KEYS.length) % TAB_KEYS.length]
        focusTab(next)
      }

      const tabButton = (key, label) => h('button', {
        key,
        id: 'dsh-study-tab-' + key,
        role: 'tab',
        'aria-selected': tab === key,
        'aria-controls': 'dsh-study-panel-' + key,
        title: label,
        'aria-label': label,
        tabIndex: tab === key ? 0 : -1,
        onKeyDown: (event) => {
          const handler = {
            ArrowDown: () => moveTab(key, 1),
            ArrowRight: () => moveTab(key, 1),
            ArrowUp: () => moveTab(key, -1),
            ArrowLeft: () => moveTab(key, -1),
            Home: () => focusTab(TAB_KEYS[0]),
            End: () => focusTab(TAB_KEYS[TAB_KEYS.length - 1]),
          }[event.key]
          if (handler) {
            event.preventDefault()
            handler()
          }
        },
        style: {
          border: '1px solid transparent',
          background: tab === key ? 'var(--hero-content, #fff)' : 'transparent',
          color: tab === key ? 'var(--hero-text, #11181C)' : 'var(--hero-muted, #71717a)',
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
      },
        h('span', { className: 'dsh-study-nav__label' }, label),
        h('span', { className: 'dsh-study-nav__badge', 'aria-hidden': 'true' }, lang === 'zh' ? String(label) : ({ assessments: 'Tests', resources: 'Docs' }[key] || String(label))))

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

      const navGroups = [
        ['今日', [['today', t('tab.today', '今天')], ['inbox', '收件箱'], ['overview', t('tab.overview', '总览')], ['feed', t('tab.feed', '推荐')], ['sprint', t('tab.sprint', '冲刺')]]],
        ['学习', [['plan', t('tab.plan', '计划')], ['words', t('tab.words', '单词')], ['practice', '练习'], ['typing', t('tab.typing', '打字')]]],
        ['题目', [['mistakes', t('tab.mistakes', '错题')], ['bank', t('tab.bank', '题库')], ['resources', t('tab.resources', '资料')]]],
        ['测试', [['assessments', t('tab.assessments', '测评')], ['papers', t('tab.papers', '试卷')]]],
        ['系统', [['settings', '设置']]],
      ]
      const navItems = navGroups.map(group => h('div', { key: group[0], style: { marginTop: 4 } },
        h('div', { className: 'dsh-study-nav__group-title', style: { padding: '4px 10px 2px', fontSize: 10.5, letterSpacing: .8, fontWeight: 650, color: 'var(--hero-muted, #71717a)' }, 'aria-hidden': 'true' }, group[0]),
        group[1].map(tab => tabButton(tab[0], tab[1]))))

      // ROI 3：切页不卸载 —— 访问过的页签保留挂载，只用 display 控制显隐；未访问的返回 null（子组件不渲染=不发请求）
      const keepPanel = (key, node) => (visited.includes(key)
        ? h('div', { key, className: 'dsh-study-keepalive', style: { display: tab === key ? '' : 'none' } }, node)
        : null)

      // 错题列表分组：看板视图保持原样；列表视图按「科目 → 知识点」归类
      const mistakeAll = (list && list.items) || []
      const mistakeGroups = groupedCatalog(mistakeAll, (health && health.subjects) || [])
      const mistakeDisplayRows = (() => {
        if (mistakesView !== 'list' || mistakesGroupView !== 'grouped') return mistakeAll
        const rows = []
        mistakeGroups.forEach(group => {
          rows.push({ __group: group })
          if (!collapsedMistakeGroups[group.key]) group.items.forEach(item => rows.push(item))
        })
        return rows
      })()

      return h('div', { className: 'dsh-study-root', style: styles.shell },
        h('style', null, PAGE_CSS),
        h('div', { className: 'dsh-study-layout', style: { ...styles.root, display: 'flex', gap: 18, alignItems: 'flex-start', background: 'radial-gradient(1200px 480px at 12% -8%, color-mix(in srgb, var(--hero-primary) 10%, transparent), transparent 62%), radial-gradient(900px 420px at 96% 0%, color-mix(in srgb, var(--dsw-alias-state-success-primary, #17c964) 10%, transparent), transparent 60%), var(--dsw-alias-bg-base, #f7f8fa)', borderRadius: 20, padding: 16 } },
        h('aside', { className: 'dsh-study-nav' + (navCollapsed ? ' dsh-study-nav--collapsed' : ''), style: { flex: navCollapsed ? '0 0 64px' : '0 0 178px', position: 'sticky', top: 8, display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 10px', borderRadius: 16, background: 'color-mix(in srgb, var(--hero-content) 86%, transparent)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))' } },
          h('div', { className: 'dsh-study-nav__head', style: { padding: '0 4px 8px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 } },
            h('div', { className: 'dsh-study-nav__brand', style: { minWidth: 0 } },
              h('div', { style: { fontSize: 17, fontWeight: 780, letterSpacing: -0.2 } }, t('app.name', '学习')),
              h('div', { style: { fontSize: 11, color: 'var(--hero-muted, #71717a)', marginTop: 2 } }, health ? health.profileName : '正在连接宿主…')),
            h('button', {
              className: 'dsh-study-nav__toggle',
              type: 'button',
              title: navCollapsed ? '展开页签栏（显示文字）' : '收起页签栏（只保留首字徽标）',
              'aria-label': navCollapsed ? '展开页签栏' : '收起页签栏',
              'aria-expanded': !navCollapsed,
              onClick: toggleNav,
              style: { ...styles.button, padding: '2px 8px', fontSize: 11.5, lineHeight: 1.4, flex: '0 0 auto', whiteSpace: 'nowrap' },
            }, navCollapsed ? '展开' : '收起 ‹')),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 }, role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': t('app.name', '学习') + ' 页签' }, navItems)),
          h('div', { className: 'dsh-study-content', style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { style: styles.sub }, health ? '库根 ' + health.libraryRoot + (health.libraryExists ? '' : '（目录还不存在）') + ' · v' + health.version : ''),
            h('div', { style: { marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
              h(ProfileBar, { busy, onRefresh: () => load() }),
              h('button', {
                style: { ...styles.button, padding: '4px 12px', fontSize: 12 },
                title: '导入资料 / 词表 / 题目 / 错题图片',
                onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:import')) },
              }, '导入'),
              h('button', {
                style: { ...styles.button, padding: '4px 12px', fontSize: 12 },
                title: '打开命令面板（Ctrl/⌘+K）',
                onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:command')) },
              }, '⌘K 命令'),
              h('div', { style: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 } },
                [['zh', '中文'], ['en', 'English']].map(pair => h('button', {
                  key: pair[0],
                  style: {
                    border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
                    background: lang === pair[0] ? 'var(--hero-content, #fff)' : 'transparent',
                    color: lang === pair[0] ? 'var(--hero-text, #11181C)' : 'var(--hero-muted, #71717a)',
                    fontWeight: lang === pair[0] ? 600 : 500,
                    boxShadow: lang === pair[0] ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
                  },
                  onClick: () => setLang(pair[0]),
                }, pair[1])))),
            h('div', { style: { height: 10 } }),
            !health && !error ? h(LoadingBlock, { label: '正在连接宿主…' }) : null,
            error ? h(ErrorBlock, { text: 'API 不可用：' + error, onRetry: () => load() }) : null,
        keepPanel('today', h('div', { id: 'dsh-study-panel-today', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-today' }, h(TodayTab, { onGoTab: setTab, subjects: (health && health.subjects) || [] }))),
        keepPanel('inbox', h('div', { id: 'dsh-study-panel-inbox', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-inbox' }, h(InboxTab, { refreshKey, onGoTab: (key) => setTab(key) }))),
        keepPanel('overview', h('div', { id: 'dsh-study-panel-overview', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-overview' },
          h(OverviewSection, { refreshKey, onOpenMistakes: () => setTab('mistakes'), onGoTab: (key) => setTab(key), t }))),
        keepPanel('feed', h('div', { id: 'dsh-study-panel-feed', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-feed' }, h(FeedTab, { refreshKey, t, onGoTab: (key) => setTab(key) }))),
        keepPanel('sprint', h('div', { id: 'dsh-study-panel-sprint', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-sprint' }, h(SprintTab, { refreshKey, onGoTab: (key) => setTab(key) }))),
        tab === 'mistakes' ? h('div', { id: 'dsh-study-panel-mistakes', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-mistakes' },
        h('div', { style: styles.row },
          h(Stat, { label: '错题总数', value: String(counts.total), hint: '含已拆页的逐题记录' }),
          h(Stat, { label: '今日到期', value: String(counts.dueReview || 0), hint: '复习到期的错题' }),
          h(Stat, { label: '按科目', value: subjectText }),
          h(Stat, { label: '待识别', value: String((counts.byStatus && counts.byStatus.pending) || 0) })),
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
                border: '1px solid ' + (statusFilter === 'pending' ? 'var(--hero-primary, #1f6feb)' : 'var(--hero-border, #9aa4b2)'),
                background: statusFilter === 'pending' ? 'var(--hero-primary, #1f6feb)' : 'var(--hero-content, #fff)',
                boxShadow: statusFilter === 'pending' ? 'inset 0 0 0 3px var(--hero-content, #fff)' : 'none',
              },
              onChange: (event) => {
                const value = event.target.checked ? 'pending' : ''
                setStatusFilter(value)
                load(appliedQuery, subject, value)
              },
            }),
            '只看待确认'),
          h('button', { style: styles.button, onClick: () => load(), disabled: busy }, busy ? '刷新中…' : '刷新'),
          h('button', { style: styles.button, onClick: () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dsh-study:retest')) } }, '复测'),
          h('button', { style: styles.button, onClick: () => { setMistakeSelect(!mistakeSelect); setMistakeSelected([]) } }, mistakeSelect ? '退出选择' : '选择'),
          mistakesView === 'list'
            ? h(GroupViewSwitch, { value: mistakesGroupView, onChange: changeMistakesGroupView, label: '错题列表视图' })
            : null,
          mistakesView === 'list' && mistakesGroupView === 'grouped'
            ? h(GroupAllToggle, { groups: mistakeGroups, collapsed: collapsedMistakeGroups, onChange: setCollapsedMistakeGroups })
            : null,
          h('div', { style: { display: 'inline-flex', gap: 2, padding: 3, background: 'var(--hero-surface, #f4f4f5)', borderRadius: 999 } },
            ['board', 'list'].map(kind => h('button', {
              key: kind,
              style: {
                border: '1px solid transparent', borderRadius: 999, padding: '4px 12px', fontSize: 12, cursor: 'pointer',
                background: mistakesView === kind ? 'var(--hero-content, #fff)' : 'transparent',
                color: mistakesView === kind ? 'var(--hero-text, #11181C)' : 'var(--hero-muted, #71717a)',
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
          mistakeSelect
            ? h('div', {
              style: {
                display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8,
                position: 'sticky', top: 0, zIndex: 6, padding: '6px 10px', borderRadius: 10,
                background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border)', boxShadow: '0 2px 10px rgba(0,0,0,.08)',
              },
            },
            h('span', { style: { ...styles.muted, marginRight: 4 } }, '已选 ' + mistakeSelected.length + ' 条'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, disabled: mistakeSelected.length === 0, onClick: () => batchMistakes('mark') }, '标记已入库'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, disabled: mistakeSelected.length === 0, onClick: () => batchMistakes('export') }, '导出选中'),
            h('button', { style: { ...styles.danger, padding: '2px 10px', fontSize: 12 }, disabled: mistakeSelected.length === 0, onClick: () => { if (window.confirm('确定删除选中的 ' + mistakeSelected.length + ' 条错题？图片也会一起删除。')) batchMistakes('delete') } }, '删除选中'),
            h('button', { style: { ...styles.button, padding: '2px 10px', fontSize: 12 }, onClick: () => { setMistakeSelect(false); setMistakeSelected([]) } }, '取消'))
            : null,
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
                          onClick: () => (mistakeSelect ? toggleMistake(item.id) : setSelected(item)),
                          style: {
                            background: 'var(--hero-content, #fff)', border: '1px solid var(--hero-border, rgba(17,17,17,.08))',
                            borderRadius: 12, padding: '10px 12px', cursor: 'pointer',
                            boxShadow: '0 1px 2px rgba(0,0,0,.04)',
                          },
                        },
                        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' } },
                          mistakeSelect
                            ? h('input', { type: 'checkbox', checked: mistakeSelected.includes(item.id), onChange: () => toggleMistake(item.id), onClick: event => event.stopPropagation() })
                            : null,
                          h('span', { style: { fontSize: 11, fontWeight: 600, padding: '1px 8px', borderRadius: 999, background: 'var(--hero-primary-soft, #e6f1fe)', color: 'var(--hero-primary, #006FEE)' } }, subjName(item.subject)),
                          h('span', { style: { fontSize: 11, color: VERDICT_COLOR[item.verdict] || 'var(--hero-muted, #71717a)' } }, VERDICT_TEXT[item.verdict] || '待确认')),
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
                h('tbody', null, mistakeDisplayRows.map(item => item && item.__group
                  ? h(GroupTableRow, { key: 'group:' + item.__group.key, group: item.__group, colSpan: mistakeSelect ? 6 : 5, unit: ' 条', collapsed: !!collapsedMistakeGroups[item.__group.key], extra: h(GroupOtherButton, { onClick: () => collapseOtherMistakeGroups(item.__group.key) }), onToggle: () => toggleMistakeGroup(item.__group.key) })
                  : h(MistakeRow, {
                  key: item.id, item, onOpen: setSelected, onReview: review,
                  selectionMode: mistakeSelect, selectedIds: mistakeSelected, onToggle: (row) => toggleMistake(row.id),
                })))))),
        health && health.hostsSeen && health.hostsSeen.length > 0
          ? h('div', { style: { ...styles.muted, marginTop: 18 } }, '见过的 Host：' + health.hostsSeen.join(' , '))
          : null) : null,
        keepPanel('assessments', h('div', { id: 'dsh-study-panel-assessments', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-assessments' }, h(AssessmentsTab, { subjects: (health && health.subjects) || [] }))),
        keepPanel('papers', h('div', { id: 'dsh-study-panel-papers', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-papers' }, h(PapersTab, { subjects: (health && health.subjects) || [], refreshKey }))),
        keepPanel('plan', h('div', { id: 'dsh-study-panel-plan', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-plan' }, h(PlanTab, { refreshKey }))),
        keepPanel('words', h('div', { id: 'dsh-study-panel-words', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-words' }, h(WordsTab, {}))),
        keepPanel('resources', h('div', { id: 'dsh-study-panel-resources', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-resources' }, h(ResourcesTab, { subjects: (health && health.subjects) || [], refreshKey, onGoTab: setTab }))),
        keepPanel('bank', h('div', { id: 'dsh-study-panel-bank', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-bank' }, h(QuestionsTab, { subjects: (health && health.subjects) || [], refreshKey }))),
        keepPanel('practice', h('div', { id: 'dsh-study-panel-practice', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-practice' }, h(PracticeTab, { subjects: (health && health.subjects) || [], refreshKey }))),
        keepPanel('typing', h('div', { id: 'dsh-study-panel-typing', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-typing' }, h(TypingTab, { refreshKey, t }))),
        keepPanel('settings', h('div', { id: 'dsh-study-panel-settings', role: 'tabpanel', 'aria-labelledby': 'dsh-study-tab-settings' }, h(SettingsTab, { refreshKey }))),
        h(ToastHost),
        h(CommandPalette, { onNavigate: goTab }),
        h(ImportCenter, { subjects: (health && health.subjects) || [], onImported: () => { setRefreshKey(key => key + 1); load() } }),
        h(RetestModal, { subjects: (health && health.subjects) || [], onGraded: () => load() }),
        h(FocusMode),
        selected
          ? h('div', {
            className: 'dsh-study-detail',
            style: {
              position: 'fixed', top: 56, left: 236, right: 0, bottom: 0, zIndex: 60,
              background: 'var(--dsw-alias-bg-base, #f4f5f7)', overflowY: 'auto', padding: '18px 22px 48px',
            },
          },
          h('div', {
            style: {
              maxWidth: 900, margin: '0 auto', background: 'var(--hero-content, #fff)',
              borderRadius: 16, padding: '18px 22px 28px', boxShadow: '0 1px 3px rgba(17,17,17,.06)',
            },
          }, h(DetailPanel, { item: selected, onClose: () => setSelected(null), onReview: review, onSave: save, onReset: resetReview, onEnsureL2: ensureL2, onSplit: splitFromPanel, onOpenSession: openInSession, onRemove: removeRecord })))
          : null)))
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
