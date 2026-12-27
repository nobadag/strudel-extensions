// strudel-timestretch
//
// Pitch-preserving time-stretch functions for Strudel,
// built on top of the built-in `speed` and `stretch` controls.
//
// Background:
//   - `speed(k)` changes playback speed AND pitch (frequency × k)
//   - `stretch(f)` changes pitch only, using a phase vocoder, where:
//       frequency multiplier = f + 1        (f >= 0)
//       frequency multiplier = f/4 + 1      (f <= 0)
//
// To cancel out the pitch shift introduced by `speed(k)`, we need
// `stretch` to multiply frequency by 1/k. Solving for f:
//
//   f = 1/k - 1            (k <= 1, i.e. slowing down)
//   f = 4 * (1/k - 1)      (k >= 1, i.e. speeding up)
//
// This is why the helper below branches on `speed <= 1`.

// The pitch shifter behind `stretch` clears what it still holds as soon as the
// number of input channels changes, which happens when the sample source stops.
// The end of each sound is then lost with a click. Keep the input's channel
// count, and keep feeding it silence until the tail has come out.
const TAIL = 0.1
const keepsTail = new WeakSet()

function keepTail(onTrigger) {
  const wrapped = async (t, value, onended, ...rest) => {
    if (value.stretch == null) return onTrigger(t, value, onended, ...rest)
    let flushed
    const done = new Promise((resolve) => (flushed = resolve))
    const handle = await onTrigger(t, value, () => done.then(onended), ...rest)
    const source = handle?.nodes?.source?.[0]
    if (!source?.buffer) {
      flushed()
      return handle
    }
    const slice = ((value.end ?? 1) - (value.begin ?? 0)) * source.buffer.duration
    const length = Math.max(value.duration, slice / Math.abs(source.playbackRate.value || 1))
    const out = handle.node
    const disconnect = out.disconnect.bind(out)
    out.disconnect = () => {} // until the tail has come out
    out.channelCount = source.buffer.numberOfChannels
    out.channelCountMode = 'explicit'
    const silence = new ConstantSourceNode(source.context, { offset: 0 })
    silence.connect(out)
    silence.onended = () => {
      silence.disconnect()
      disconnect()
      flushed()
    }
    silence.start(t)
    silence.stop(t + length + (value.release ?? 0.01) + TAIL)
    return handle
  }
  keepsTail.add(wrapped)
  return wrapped
}

// Wraps a sample's trigger, once, so that its stretched voices keep their tail.
// Synths and soundfonts release their nodes differently and are left alone.
function keepTailOf({ s, bank }) {
  if (typeof s !== 'string') return
  const name = (bank ? `${bank}_${s}` : s).toLowerCase()
  const entry = soundMap.value?.[name]
  if (entry?.data?.type !== 'sample' || keepsTail.has(entry.onTrigger)) return
  soundMap.setKey(name, { ...entry, onTrigger: keepTail(entry.onTrigger) })
}

/**
 * Change playback speed without changing pitch.
 * Drop-in pitch-preserving alternative to `.speed()`.
 *
 * @param {number} speed - playback speed multiplier (1 = normal, 2 = double speed, 0.5 = half speed)
 *
 * @example
 * s("hello_how_are_you").timeStretch("<.5 1 2>").lpf(4000)
 */
const timeStretch = register('timeStretch', (speed, pat) => {
  return pat.withValue((v) => {
    keepTailOf(v)
    v.speed = speed
    v.stretch = (1 / speed - 1) * (speed <= 1 ? 1 : 4)
    return v
  })
})

/**
 * Pitch-preserving version of `.loopAt()`.
 * Fits the sample to the given number of cycles by changing speed,
 * then compensates with `stretch` so the pitch stays the same.
 *
 * @param {number} cycles - number of cycles the sample should fit into
 *
 * @example
 * s("brk").loopAtStretch(2)
 */
const loopAtStretch = register('loopAtStretch', (cycles, pat) => {
  return pat.withValue((v) => {
    const entry = soundMap.value?.[v.s]
    const url = entry?.data?.samples?.[v.n ?? 0]
    const buf = getLoadedBuffer(url)
    if (!buf) return v
    keepTailOf(v)

    const speed = (buf.duration * getCps()) / cycles
    v.speed = speed
    v.stretch = (1 / speed - 1) * (speed <= 1 ? 1 : 4)
    return v
  })
})

/**
 * Pitch-preserving version of `.fit()`.
 * Fits the sample to its event duration by changing speed,
 * then compensates with `stretch` so the pitch stays the same.
 *
 * @example
 * s("brk/2").fitStretch()
 */
const fitStretch = register('fitStretch', (pat) => {
  return pat.withHap((h) => {
    const v = h.value

    const entry = soundMap.value?.[v.s]
    const url = entry?.data?.samples?.[v.n ?? 0]
    const buf = getLoadedBuffer(url)
    if (!buf) return h
    keepTailOf(v)

    const cycles =
      Number(h.whole.end.n) / Number(h.whole.end.d) -
      Number(h.whole.begin.n) / Number(h.whole.begin.d)
    if (cycles <= 0) return h

    const speed = (buf.duration * getCps()) / cycles
    v.speed = speed
    v.stretch = (1 / speed - 1) * (speed <= 1 ? 1 : 4)
    return h
  })
})
