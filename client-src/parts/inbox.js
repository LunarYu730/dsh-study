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
