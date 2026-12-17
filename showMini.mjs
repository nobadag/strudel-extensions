// strudel-showMini
//
// Shows the events of a pattern as mini-notation below the code, in the
// strudel.cc REPL. Click the box to copy it, e.g. to freeze a random pattern
// and then edit it by hand.
//
// You give the number of cycles to show. The loop length is not detected:
// with random functions it can't be inferred reliably from the events.
//
// It reads the evaluated events, not the source code. One value is shown per
// event: options.key if given, otherwise the first of
// slice index, note, s (with n), n, the value itself.
//
// Notes:
//   - strudel.cc only: it borrows the canvas of the built-in `_pianoroll`
//     and re-evaluates once through the REPL's `strudelMirror`.
//   - Continuous signals have no events; split them first (e.g. `.seg(8)`).

/**
 * Show a pattern as copyable mini-notation below the code.
 *
 * @param {number} cycles - number of cycles to show, starting from cycle 0
 * @param {object} [options]
 * @param {string} [options.key] - show this value of each event, e.g. 's', 'gain'
 *
 * @example
 * irand(16).seg(8)._showMini(4)
 * @example
 * note("c3 d3 e3").s("saw tri sine")._showMini(1, { key: 's' })
 */
const _showMiniWidget = (id, cycles, options, pat) => {
  // Strudel's transpiler only injects a widget id for names it already knows,
  // and it runs before this code does. Re-evaluate once so the id arrives.
  if (typeof id !== 'string') {
    if (!window._showMiniRetried) {
      window._showMiniRetried = true
      setTimeout(() => strudelMirror.evaluate())
    }
    return pat
  }
  const opt = { key: null, ...options }
  const valid = Number.isInteger(cycles) && cycles > 0

  const fmt = (x) => (typeof x === 'number' ? String(+x.toFixed(3)) : String(x))
  const label = (v) => {
    if (v === null || typeof v !== 'object') return fmt(v)
    if (opt.key) return v[opt.key] == null ? '~' : fmt(v[opt.key])
    if (Array.isArray(v._slices)) return String(v._slices.indexOf(v.begin))
    if (v._slices) return String(Math.round(v.begin * v._slices))
    if (v.note != null) return fmt(v.note)
    if (v.s != null) return v.n != null ? v.s + ':' + v.n : String(v.s)
    if (v.n != null) return fmt(v.n)
    return v.value != null ? fmt(v.value) : '?'
  }
  const events = (from, to) =>
    pat.queryArc(from, to)
      .filter((h) => h.whole && h.hasOnset())
      .map((h) => ({ b: Number(h.whole.begin), e: Number(h.whole.end), t: label(h.value) }))
      .sort((x, y) => x.b - y.b || x.e - y.e || (x.t < y.t ? -1 : 1))

  // events within [from, to) -> one mini-notation sequence per non-overlapping lane
  const lanes = (evs, from, to) => {
    const near = (x, y) => Math.abs(x - y) < 1e-6
    const merged = []
    for (const ev of evs) {
      const p = merged[merged.length - 1]
      if (p && near(p.b, ev.b) && near(p.e, ev.e)) p.ts.push(ev.t)
      else merged.push({ b: ev.b, e: ev.e, ts: [ev.t] })
    }
    const out = []
    for (const ev of merged) {
      let lane = out.find((l) => l[l.length - 1].e <= ev.b + 1e-6)
      if (!lane) out.push((lane = []))
      lane.push(ev)
    }
    if (!out.length) return ['~']
    return out.map((lane) => {
      const items = []
      let at = from
      for (const ev of lane) {
        if (ev.b > at + 1e-6) items.push({ d: ev.b - at, t: '~' })
        const end = Math.min(ev.e, to)
        items.push({ d: end - ev.b, t: ev.ts.length > 1 ? '[' + ev.ts.join(',') + ']' : ev.ts[0] })
        at = end
      }
      if (to > at + 1e-6) items.push({ d: to - at, t: '~' })
      let den = 1
      while (den < 3840 && !items.every((i) => Math.abs(i.d * den - Math.round(i.d * den)) < 1e-4)) den++
      const gcd = (a, b) => (b ? gcd(b, a % b) : a)
      const ws = items.map((i) => Math.round(i.d * den))
      const g = ws.reduce(gcd)
      return items.map((i, k) => (ws[k] === g ? i.t : i.t + '@' + ws[k] / g)).join(' ')
    })
  }

  const build = () => {
    if (!valid) return { code: 'set the number of cycles: ._showMini(4)', note: '' }
    const period = cycles
    const note = period + (period > 1 ? ' cycles' : ' cycle')
    const all = events(0, period)
    const crosses = all.some((ev) => Math.floor(ev.b + 1e-6) !== Math.ceil(ev.e - 1e-6) - 1)
    let body
    if (crosses) {
      body = '[' + lanes(all, 0, period).join(',\n ') + ']' + (period > 1 ? '/' + period : '')
    } else {
      const cyc = []
      for (let c = 0; c < period; c++)
        cyc.push(lanes(all.filter((ev) => ev.b >= c - 1e-6 && ev.b < c + 1 - 1e-6), c, c + 1).join(', '))
      body = period === 1 ? cyc[0] : '<\n' + cyc.map((x) => '  [' + x + ']').join('\n') + '\n>'
    }
    // multi-line mini-notation needs backticks
    const q = body.includes('\n') ? String.fromCharCode(96) : String.fromCharCode(34)
    return { code: q + body + q, note }
  }

  // Borrow the canvas of the built-in _pianoroll and draw the text on it.
  // (Inserting our own DOM next to it would make CodeMirror read it as typed code.)
  let ctx
  pat._pianoroll.call({ tag: () => ({ pianoroll: (o) => (ctx = o.ctx) }) }, id, {})
  const canvas = ctx.canvas

  let code = '', note = '', copiedUntil = 0
  const render = () => {
    const lines = code.split('\n'), lh = 19, pad = 10, font = '13px monospace'
    const status = !valid ? '' : Date.now() < copiedUntil ? 'copied!' : note + '  -  click to copy'
    ctx.font = font
    const w = Math.ceil(Math.max(...lines.concat(status).map((l) => ctx.measureText(l).width))) + pad * 2
    const h = (lines.length + 1) * lh + pad * 2 + 4
    const r = window.devicePixelRatio || 1
    canvas.width = w * r
    canvas.height = h * r
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    canvas.style.cursor = valid ? 'copy' : 'default'
    ctx.setTransform(r, 0, 0, r, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = '#ffffff30'
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1)
    ctx.font = font
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#dddddd'
    lines.forEach((l, i) => ctx.fillText(l, pad, pad + i * lh))
    ctx.fillStyle = '#75baff'
    ctx.fillText(status, pad, pad + lines.length * lh + 6)
  }
  const update = () => {
    ;({ code, note } = build())
    render()
  }
  canvas.onclick = () => {
    if (!valid) return
    update()
    navigator.clipboard.writeText(code).then(() => {
      copiedUntil = Date.now() + 1200
      render()
      setTimeout(render, 1250)
    })
  }
  update()

  // follow sliders etc. A newer evaluation with the same id takes over.
  const owners = (window._showMiniOwners ??= {})
  const me = (owners[id] = {})
  const timer = setInterval(() => {
    if (owners[id] !== me) return clearInterval(timer)
    if (canvas.isConnected) update()
  }, 1000)
  return pat
}

registerWidget('_showMini', () => {})
// registerWidget forwards only one argument after the id, so define the method here
Pattern.prototype._showMini = function (id, cycles, options) {
  return _showMiniWidget(id, cycles, options, this)
}
