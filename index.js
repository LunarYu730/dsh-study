/**
 * dsh-study — host half（宿主半）。
 *
 * 职责（SPEC §1.1）：归档、建索引、统计、展示、静态题图服务、study_* 工具，
 * 以及「把一条记录导入到 DSH 会话」（新建会话 + 首条消息，走宿主 agents 服务）。
 * 不调用模型：所有识别在会话里做，插件只读写本地数据。
 */
import { API_PREFIX, createApiHandler } from './lib/http.js'
import { createStudyService } from './lib/service.js'
import { createStudyTools } from './lib/tools.js'
import { createSessionImporter } from './lib/session.js'
import { redactError, redactPath } from './lib/log.js'

export const name = 'dsh-study'
export const inject = ['webServer', 'tools', 'workingDirectory']

export function apply (ctx, config = {}) {
  const logger = ctx.logger ?? console
  const importToSession = createSessionImporter({ ctx, logger })
  const safeService = (name) => {
    try { return ctx.get ? ctx.get(name, false) : undefined } catch { return undefined }
  }
  const runtimeProbe = () => {
    const probe = {}
    for (const name of ['workingDirectory', 'workspaceRegistry', 'sessions', 'agents', 'agentDefaultModel']) {
      const value = safeService(name)
      probe[name] = value
        ? { present: true, keys: Object.keys(value).slice(0, 12), methods: Object.keys(value).filter(key => typeof value[key] === 'function').slice(0, 12) }
        : { present: false }
    }
    try {
      const registry = safeService('workspaceRegistry')
      const list = registry && typeof registry.list === 'function' ? registry.list() : null
      probe.workspaces = Array.isArray(list) ? list.slice(0, 8).map(item => ({ id: item.id, title: item.title, path: item.path })) : null
      const wd = safeService('workingDirectory')
      probe.defaultDirectory = wd ? wd.defaultDirectory : null
      probe.cwd = typeof process !== 'undefined' ? process.cwd() : null
    } catch (error) {
      probe.probeError = String(error && error.message ? error.message : error)
    }
    return probe
  }
  const service = createStudyService({ logger, config: config ?? {}, importToSession, runtimeProbe })

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: createApiHandler({ service, logger }),
    }),
    'dsh-study: /dsh-study/api routes',
  )

  ctx.effect(() => {
    const disposers = []
    let tools = []
    try {
      tools = createStudyTools({ service })
    } catch (error) {
      service.recordToolReport({ name: '*', ok: false, phase: 'create', error: error?.message ?? String(error) })
      return () => {}
    }
    for (const tool of tools) {
      try {
        const disposer = ctx.tools.register(tool)
        if (typeof disposer === 'function') disposers.push(disposer)
        service.recordToolReport({ name: tool.name, ok: true, disposer: typeof disposer })
      } catch (error) {
        const message = error?.message ?? String(error)
        service.recordToolReport({ name: tool.name, ok: false, error: message })
        logger.warn?.('[dsh-study] tool registration failed · ' + tool.name + ' · ' + redactError(error))
      }
    }
    return () => {
      for (const dispose of disposers) {
        try { dispose() } catch { /* 卸载期清理失败忽略 */ }
      }
    }
  }, 'dsh-study: study_* tools')

  void service.health()
    .then(health => logger.info?.('[dsh-study] mounted ' + API_PREFIX + ' · profile=' + health.profileId + ' · library=' + redactPath(health.libraryRoot)))
    .catch(error => logger.warn?.('[dsh-study] startup check failed: ' + redactError(error)))
}
