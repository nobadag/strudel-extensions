// strudel-waveSlice
//
// Inline waveform view for sliced samples in the strudel.cc REPL.
// Draws the sample's waveform divided into numbered slices, highlights the
// slice that is currently playing and shows a playhead (follows `speed`,
// including negative speed). Click a slice to play it.
//
// Notes:
//   - strudel.cc only: it borrows the canvas of the built-in `_pianoroll`
//     and re-evaluates once through the REPL's `strudelMirror`.
//   - Not accounted for: pitch changes via `note`, `loop`, `release`.

/**
 * Show the waveform of a sliced sample below the code.
 *
 * @param {object} [options] - width (800), height (160), color ('#75baff')
 *
 * @example
 * s("brk/2").fit().slice(16, irand(16).seg(8))._waveSlice()
 * @example
 * s("brk/2").fit().slice(8, "0 3 2 5")._waveSlice({ height: 240, color: '#ff6b9d' })
 */
registerWidget('_waveSlice', (id, options, pat) => {
  // Strudel's transpiler only injects a widget id for names it already knows,
  // and it runs before this file is loaded. Re-evaluate once so the id arrives.
  if (typeof id !== 'string') {
    if (!window._waveSliceRetried) {
      window._waveSliceRetried = true
      setTimeout(() => strudelMirror.evaluate())
    }
    return pat
  }
  const opt = { width: 800, height: 160, color: '#75baff', ...options }
  let ctx // borrowed from the built-in _pianoroll
  pat._pianoroll.call({ tag: () => ({ pianoroll: (o) => (ctx = o.ctx) }) }, id, opt)
  const cache = (window._waveSliceCache ??= {})
  const getWave = (v) => {
    const name = (v.bank ? v.bank + '_' + v.s : String(v.s)).toLowerCase()
    const found = soundMap.get()[name]?.data?.samples
    if (!found) return
    const urls = Object.values(found).flat()
    const url = urls[Math.round(v.n || 0) % urls.length]
    if (!(url in cache)) {
      cache[url] = null
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(b))
        .then((buf) => {
          const d = buf.getChannelData(0), N = 2000, peaks = new Float32Array(N)
          let max = 0
          for (let i = 0; i < d.length; i++) {
            const k = Math.floor(i * N / d.length), a = Math.abs(d[i])
            if (a > peaks[k]) peaks[k] = a
            if (a > max) max = a
          }
          cache[url] = { dur: buf.duration, peaks: peaks.map((p) => p / (max || 1)) }
        })
        .catch((e) => console.error('wave:', e))
    }
    return cache[url]
  }
  // with negative speed, superdough reverses the file first, so begin/end refer to the reversed file
  const flipper = (v) => (x) => ((v.speed ?? 1) < 0 ? 1 - x : x)
  // Where in the original file a sound is reading, `seconds` after it started (undefined if silent).
  const position = (v, seconds) => {
    const wave = getWave(v), speed = v.speed ?? 1
    if (!wave || !speed) return
    // fraction of the file read per second (with unit 'c', speed is already in this unit)
    const rate = Math.abs(speed) / (v.unit === 'c' ? 1 : wave.dur)
    const pos = v.begin + Math.max(0, seconds) * rate
    if (pos >= v.end) return
    const flip = flipper(v)
    const [from, to] = [flip(v.begin), flip(v.end)].sort((a, b) => a - b)
    return { v, from, to, head: flip(pos) }
  }
  const locate = (h, time) => {
    const v = h.value
    if (!v?._slices || !h.hasTag(id) || h.whole.begin > time) return
    if (v.clip != null && h.endClipped <= time) return
    const r = position(v, (time - h.whole.begin) / getCps())
    return r && { ...r, start: h.whole.begin }
  }
  // _slices is a count for slice(16, ...) and a list of cut points for slice([0, .1, 1], ...)
  const cutsOf = (v) =>
    Array.isArray(v._slices) ? v._slices : Array.from({ length: v._slices + 1 }, (_, i) => i / v._slices)

  // a slice triggered by clicking on it
  let hit, played
  const hitNow = () => {
    if (!hit) return
    const r = position(hit.v, getAudioContext().currentTime - hit.t0)
    if (!r) hit = undefined
    return r
  }
  const animateHit = () => {
    render(hitNow())
    if (hit) requestAnimationFrame(animateHit)
  }
  ctx.canvas.style.cursor = 'pointer'
  ctx.canvas.onpointerdown = async (e) => {
    e.preventDefault()
    const base = played ?? pat.queryArc(0, 4, { _cps: getCps() }).find((h) => h.value?._slices)?.value
    if (!base) return
    const x = e.offsetX / ctx.canvas.clientWidth
    const cuts = cutsOf(base)
    const i = cuts.findIndex((c, k) => k < cuts.length - 1 && x >= c && x < cuts[k + 1])
    if (i < 0) return
    const flip = flipper(base)
    const [begin, end] = [flip(cuts[i]), flip(cuts[i + 1])].sort((a, b) => a - b)
    // same sound and effects as the pattern, different slice; clicks choke each other
    const v = { ...base, begin, end, cut: id }
    delete v.clip
    const ac = getAudioContext()
    await ac.resume()
    // a little ahead: superdough starts sounds with `stretch` earlier to make up for its latency
    const t0 = ac.currentTime + 0.1
    superdough(v, t0, 1, getCps())
    hit = { v, t0 }
    animateHit()
  }

  let last = pat.queryArc(0, 1).find((h) => h.value?._slices)?.value
  const render = (now) => {
    if (now) last = now.v
    const W = ctx.canvas.width, H = ctx.canvas.height
    ctx.clearRect(0, 0, W, H)
    if (!last) return
    const cuts = cutsOf(last)
    const peaks = getWave(last)?.peaks
    const lit = (x) => now && x >= now.from && x < now.to
    if (now) {
      ctx.globalAlpha = 0.25
      ctx.fillStyle = opt.color
      ctx.fillRect(now.from * W, 0, (now.to - now.from) * W, H)
    }
    if (peaks) for (let x = 0; x < W; x++) {
      const p = peaks[Math.floor(x * peaks.length / W)] * H * 0.38
      const on = lit((x + 0.5) / W)
      ctx.globalAlpha = on ? 1 : 0.35
      ctx.fillStyle = on ? opt.color : '#ffffff'
      ctx.fillRect(x, H * 0.58 - p, 1, Math.max(1, p * 2))
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (let i = 0; i < cuts.length - 1; i++) {
      const left = cuts[i] * W, w = (cuts[i + 1] - cuts[i]) * W
      const on = lit((cuts[i] + cuts[i + 1]) / 2)
      ctx.globalAlpha = 0.25
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(left, 0, 1, H)
      ctx.globalAlpha = on ? 1 : 0.6
      ctx.fillStyle = on ? opt.color : '#ffffff'
      ctx.font = Math.min(H * 0.11, w * 0.5) + 'px monospace'
      ctx.fillText(i, left + w / 2, H * 0.03)
    }
    if (now) {
      ctx.globalAlpha = 1
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(now.head * W, 0, 2, H)
    }
    ctx.globalAlpha = 1
  }
  return pat.tag(id).draw((_, time) => {
    let now
    // query with the real tempo: fit / splice / loopAt compute speed from _cps,
    // and the haps handed to draw() are queried without it
    for (const h of pat.tag(id).queryArc(time - 4, time + 0.01, { _cps: getCps() })) {
      const r = locate(h, time)
      if (r && (!now || r.start > now.start)) now = r
    }
    if (now) played = now.v
    render(hitNow() ?? now)
  }, { id, lookbehind: -4, lookahead: 1 })
})
