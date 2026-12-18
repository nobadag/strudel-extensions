// strudel-waveSlice
//
// Inline waveform view for sliced samples in the strudel.cc REPL.
// Draws the sample's waveform divided into numbered slices, highlights every
// slice that is currently sounding and shows a playhead for each voice (follows
// `speed`, `note`, `loop`, `clip`, `release` and `cut`). Click a slice to play it.
//
// Notes:
//   - strudel.cc only: it borrows the canvas of the built-in `_pianoroll`
//     and re-evaluates once through the REPL's `strudelMirror`.
//   - One waveform per widget: for a stack of different samples, only voices
//     of the most recently started sample are shown.
//   - Not accounted for: `penv`, `vib`, and `cut` groups shared with other patterns.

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
  const load = (url) => {
    if (!(url in cache)) {
      cache[url] = null
      fetch(url.replace('#', '%23'))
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
  // Which file the sampler reads for this value and how fast (undefined until it is loaded).
  const sampleOf = (v) => {
    const name = (v.bank ? v.bank + '_' + v.s : String(v.s)).toLowerCase()
    const bank = soundMap.get()[name]?.data?.samples
    if (!bank) return
    let info
    try {
      info = getSampleInfo(v, bank) // the sampler's own file choice and playback rate (speed, note)
    } catch {
      return
    }
    const wave = load(info.url)
    if (!wave) return
    // fraction of the file read per second (with unit 'c', speed is already in this unit)
    return { url: info.url, wave, rate: info.playbackRate / (v.unit === 'c' ? 1 : wave.dur) }
  }
  // with negative speed, superdough reverses the file first, so begin/end refer to the reversed file
  const flipper = (v) => (x) => ((v.speed ?? 1) < 0 ? 1 - x : x)
  // _slices is a count for slice(16, ...) and a list of cut points for slice([0, .1, 1], ...)
  const cutsOf = (v) =>
    Array.isArray(v._slices) ? v._slices : Array.from({ length: v._slices + 1 }, (_, i) => i / v._slices)

  // Where a sound is reading `seconds` after it started; `hold` is the length of its event
  // in seconds. Returns undefined once it is silent.
  const voice = (v, seconds, hold) => {
    const sample = sampleOf(v)
    if (!sample?.rate) return
    const t = Math.max(0, seconds)
    // same rule as the sampler: without clip / loop / release the slice just plays through once,
    // otherwise it sounds for the length of the event plus the release, reading past the slice end
    const once = v.clip == null && v.loop == null && v.release == null
    if (t >= (once ? (v.end - v.begin) / sample.rate : hold + Math.max(v.release ?? 0, 0.01))) return
    let pos = v.begin + t * sample.rate
    if (v.loop) {
      // loops over the whole file (or loopBegin..loopEnd), not over the slice
      let a = v.loopBegin ?? 0, b = v.loopEnd ?? 1
      if (!(a < b)) [a, b] = [0, 1]
      // starting past the loop end, Web Audio jumps to the loop start right away
      if (v.begin >= b) pos = a + ((t * sample.rate) % (b - a))
      else if (pos >= b) pos = a + ((pos - b) % (b - a))
    } else if (pos >= 1) return
    const flip = flipper(v), head = flip(pos)
    // light the slice that was triggered, or whichever one the head has moved on to
    let [from, to] = [flip(v.begin), flip(v.end)].sort((a, b) => a - b)
    if (head < from || head > to) {
      const cuts = cutsOf(v)
      const i = cuts.findIndex((c, k) => head >= c && head < cuts[k + 1])
      if (i >= 0) [from, to] = [cuts[i], cuts[i + 1]]
    }
    return { v, url: sample.url, from, to, head }
  }
  // every voice of this pattern that is sounding at `time`, oldest first
  const voicesAt = (time) => {
    const cps = getCps()
    // query with the real tempo: fit / splice / loopAt compute speed from _cps,
    // and the haps handed to draw() are queried without it
    const haps = pat.tag(id).queryArc(time - 4, time + 0.01, { _cps: cps })
      .filter((h) => h.value?._slices && h.hasTag(id) && h.whole.begin <= time)
      .sort((a, b) => a.whole.begin - b.whole.begin)
    // a sound in a cut group is silenced as soon as the next one in the group starts
    const newest = {}
    haps.forEach((h) => h.value.cut != null && (newest[h.value.cut] = h))
    const seen = new Set()
    return haps.flatMap((h) => {
      const v = h.value
      if (v.cut != null && newest[v.cut].whole.begin > h.whole.begin) return []
      const hold = Number(h.duration) / cps
      const r = voice(v, (time - h.whole.begin) / cps, hold)
      // a hap spanning a cycle boundary comes back in pieces: keep one
      const key = r && [h.whole.begin, r.from, r.to, r.head].join()
      if (!r || seen.has(key)) return []
      seen.add(key)
      return [{ ...r, hold }]
    })
  }

  // voices of the running pattern, plus a slice triggered by clicking on it
  let live = [], liveAt = 0, hit, played
  const hitVoice = () => {
    if (!hit) return
    const r = voice(hit.v, getAudioContext().currentTime - hit.t0, hit.hold)
    if (!r) hit = undefined
    return r
  }
  const paint = () => {
    const clicked = hitVoice()
    // `live` goes stale when the pattern is stopped
    const voices = performance.now() - liveAt < 100 ? live.slice() : []
    if (clicked) voices.push(clicked)
    render(voices)
  }
  const animateHit = () => {
    paint()
    if (hit) requestAnimationFrame(animateHit)
  }
  ctx.canvas.style.cursor = 'pointer'
  ctx.canvas.onpointerdown = async (e) => {
    e.preventDefault()
    let base = played
    if (!base) {
      const cps = getCps()
      const first = pat.queryArc(0, 4, { _cps: cps }).find((h) => h.value?._slices)
      base = first && { v: first.value, hold: Number(first.duration) / cps }
    }
    if (!base) return
    const x = e.offsetX / ctx.canvas.clientWidth
    const cuts = cutsOf(base.v)
    const i = cuts.findIndex((c, k) => k < cuts.length - 1 && x >= c && x < cuts[k + 1])
    if (i < 0) return
    const flip = flipper(base.v)
    const [begin, end] = [flip(cuts[i]), flip(cuts[i + 1])].sort((a, b) => a - b)
    // same sound, effects and length as the pattern, different slice; clicks choke each other
    const v = { ...base.v, begin, end, cut: id }
    const ac = getAudioContext()
    await ac.resume()
    // a little ahead: superdough starts sounds with `stretch` earlier to make up for its latency
    const t0 = ac.currentTime + 0.1
    superdough(v, t0, base.hold, getCps())
    hit = { v, t0, hold: base.hold }
    animateHit()
  }

  let last = pat.queryArc(0, 1).find((h) => h.value?._slices)?.value
  const render = (voices) => {
    // draw the file of the most recently started voice, and every voice reading it
    const top = voices[voices.length - 1]
    if (top) last = top.v
    const same = voices.filter((r) => r.url === top.url)
    const W = ctx.canvas.width, H = ctx.canvas.height
    ctx.clearRect(0, 0, W, H)
    if (!last) return
    const cuts = cutsOf(last)
    const peaks = sampleOf(last)?.wave.peaks
    const lit = (x) => same.some((r) => x >= r.from && x < r.to)
    for (let x = 0; x < W; x++) {
      const on = lit((x + 0.5) / W)
      if (on) {
        ctx.globalAlpha = 0.25
        ctx.fillStyle = opt.color
        ctx.fillRect(x, 0, 1, H)
      }
      if (!peaks) continue
      const p = peaks[Math.floor(x * peaks.length / W)] * H * 0.38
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
    ctx.globalAlpha = 1
    ctx.fillStyle = '#ffffff'
    same.forEach((r) => ctx.fillRect(r.head * W, 0, 2, H))
    ctx.globalAlpha = 1
  }
  return pat.tag(id).draw((_, time) => {
    live = voicesAt(time)
    liveAt = performance.now()
    const top = live[live.length - 1]
    if (top) played = { v: top.v, hold: top.hold }
    paint()
  }, { id, lookbehind: -4, lookahead: 1 })
})
