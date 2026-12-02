    function reviewText (item) {
      const review = item.review || {}
      const stage = Number(review.stage) || 0
      const next = typeof review.nextAt === 'string' ? review.nextAt : ''
      if (next === '') return { text: '第 ' + stage + ' 轮 · 未排期', overdue: false }
      const overdue = next <= todayStr()
      return { text: '第 ' + stage + ' 轮 · 下次 ' + next.slice(5), overdue }
    }

