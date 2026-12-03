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
