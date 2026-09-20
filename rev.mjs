// strudel-rev
//
// Reversed-playback versions of Strudel's `fit` and `loopAt`.
//
// Strudel plays a sample backwards when `speed` is negative, so these work
// like the built-in helpers but flip the sign of the computed speed.
// Like `fit` / `loopAt`, the pitch follows the speed (|speed| != 1 shifts it).
// For pitch-preserving stretching, see timestretch.mjs.

/**
 * Reversed version of `.fit()`.
 * Fits the sample to its event duration by changing speed, and plays it backwards.
 *
 * @example
 * s("brk/2").revFit()
 */
const revFit = register('revFit', (pat) => {
  return pat.withHap((h) => {
    const v = h.value

    const entry = soundMap.value?.[v.s]
    const url = entry?.data?.samples?.[v.n ?? 0]
    const buf = getLoadedBuffer(url)
    if (!buf) return h

    const cycles =
      Number(h.whole.end.n) / Number(h.whole.end.d) -
      Number(h.whole.begin.n) / Number(h.whole.begin.d)
    if (cycles <= 0) return h

    const speed = (buf.duration * getCps()) / cycles
    v.speed = -speed
    return h
  })
})

/**
 * Reversed version of `.loopAt()`.
 * Fits the sample to the given number of cycles by changing speed, and plays it backwards.
 *
 * @param {number} cycles - number of cycles the sample should fit into
 *
 * @example
 * s("brk").revLoopAt(2)
 */
const revLoopAt = register('revLoopAt', (cycles, pat) => {
  return pat.withValue((v) => {
    const entry = soundMap.value?.[v.s]
    const url = entry?.data?.samples?.[v.n ?? 0]
    const buf = getLoadedBuffer(url)
    if (!buf) return v

    const speed = (buf.duration * getCps()) / cycles
    v.speed = -speed
    return v
  })
})
