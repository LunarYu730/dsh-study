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
