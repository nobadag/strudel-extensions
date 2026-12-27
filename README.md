# strudel-extensions

A collection of self-contained `Pattern.prototype` extensions for [Strudel](https://strudel.cc). Each file is independent — load only the ones you need.

日本語版は下にあります。([Jump to Japanese](#strudel-extensions-日本語))

---

## Usage

Load any module directly from jsDelivr in your Strudel pattern:

```js
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/preload.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/pickX.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/timeStretch.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/rev.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/waveSlice.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/showMini.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/onSlice.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/studioMixer.mjs')
```

Or paste a file's contents directly into the top of your pattern / your Strudel `prebake` settings.

---

## Modules

### `preload.mjs` — `.preload(cycles)`

Preloads (fetches + decodes) all sample buffers referenced anywhere in a pattern, silently, ahead of time — so the first real trigger doesn't get skipped while the browser is still loading the sample.

```js
stack(
  s("bd sd hh*4"),
  s("myCustomSample"),
).preload(16) // scan 16 cycles worth of the pattern for sample names, load them silently
```

- `cycles` (default `4`): how many cycles of the pattern to scan for sample names. Increase this for patterns with long structures (e.g. `<A!7 B C!14 ...>`) so later sections get scanned too.
- Works with any `Pattern`, including ones built with `$:` or `stack(...)`.
- Already-loaded samples are tracked globally, so calling `.preload()` again (e.g. on re-evaluation) won't reload what's already cached.

### `pickX.mjs` — `.pickX()` and friends

Selects a different pattern per "section" name, driven by a structure pattern like `"<A!7 B C!14 D!2 E!32>"`. Key resolution is deferred to query time (`fmap` + join), so there's no need to enumerate a song's part names up front.

```js
const song = "<A!7 B C!14 D!2 E!32>"
const variants = {
  A: s("bd*4"),
  B: s("bd sd"),
  C: s("hh*8"),
}
song.pickX(variants)
```

- Section names not found in `variants` fall back to a numeral-stripped key (e.g. `C2` falls back to `C`), then to silence.
- A `variants` key can be a comma-separated list to map multiple section names to the same pattern:

```js
const variants = {
  'A,C': s("bd*4"), // both "A" and "C" resolve to this pattern
  B: s("bd sd"),
}
```

Five variants are provided, differing only in which join they use internally — pick the one that matches how you want the sub-pattern's phase to behave at part boundaries:

| Function | Join used | Behavior |
| --- | --- | --- |
| `pickX` | `innerJoin` | Keeps the absolute cycle position of the picked pattern. Good for tracks that should keep evolving continuously across part boundaries. |
| `pickRestartX` | `restartJoin` | Restarts the picked pattern from its own cycle 0 every time the outer (song) pattern re-triggers. Use when phase drift across boundaries is audible (e.g. panned/L-R patterns). |
| `pickResetX` | `resetJoin` | Resets the picked pattern to the start of the *current* cycle (not absolute cycle 0) on every outer onset. |
| `pickOutX` | `outerJoin` | The outer (song) pattern's structure wins — useful when the song pattern itself encodes multiple simultaneous layers. |
| `pickSqueezeX` | `squeezeJoin` | Squeezes one full cycle of the picked pattern into the duration of the selecting slot. |

All five share the same `variants` object shape (including comma-separated keys and numeral-suffix fallback) and can be swapped in for each other freely.

### `timeStretch.mjs` — `.timeStretch()`, `.loopAtStretch()`, `.fitStretch()`

Pitch-preserving time-stretch functions, built entirely from Strudel's existing `speed` and `stretch` controls — no external libraries.

```js
s("hello_how_are_you").timeStretch("<.5 1 2>").lpf(4000)
s("brk").loopAtStretch(2)
s("brk/2").fitStretch()
```

See [`timeStretch.examples.mjs`](./timeStretch.examples.mjs) for runnable comparisons against the built-in `loopAt` / `fit`.

**Known limitation:** `stretch` uses a phase vocoder internally, which introduces some inevitable high-frequency artifacts, especially on transient-heavy material (drum breaks, percussive hits). A `.lpf()` on the high end usually masks it well.

**How it works:** `stretch(f)` maps a factor `f` to a frequency multiplier `n`: `n = f + 1` (f ≥ 0), `n = f/4 + 1` (f ≤ 0). To cancel the pitch shift from `speed(k)`, `stretch` needs to apply a multiplier of `1/k`. Solving for `f`: `f = 1/k - 1` (k ≤ 1), `f = 4 * (1/k - 1)` (k ≥ 1). This formula is the core of all three functions.

### `rev.mjs` — `.revFit()`, `.revLoopAt()`

Reversed-playback versions of the built-in `fit` and `loopAt`. Strudel plays a sample backwards when `speed` is negative, so these compute the same speed as `fit` / `loopAt` and flip its sign.

```js
s("brk/2").revFit()
s("brk").revLoopAt(2)
```

- Like `fit` / `loopAt`, pitch follows speed (it is **not** pitch-preserving — see `timeStretch.mjs` for that).

### `waveSlice.mjs` — `._waveSlice(options)`

Draws the waveform of a sliced sample below the code, divided into numbered slices. Every slice that is currently sounding lights up, each with its own playhead.

**Requires a sample cut with `slice` or `splice`**, with `._waveSlice()` placed after it. Nothing is drawn for unsliced samples, `chop`, or `striate`.

```js
s("brk/2").fit().slice(16, irand(16).seg(8))._waveSlice()
s("brk").splice(8, "0 3 2 5")._waveSlice({ height: 240, color: '#ff6b9d' })
s("brk/2").fit().slice([0, .125, .5, 1], "0 1 2")._waveSlice()
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `width` | number | `800` | Width of the view in px |
| `height` | number | `160` | Height of the view in px |
| `color` | string | `'#75baff'` | Color of the slices that are playing |

- The slices are taken from `slice` / `splice` automatically, both a count (`slice(16, ...)`) and a list of cut points (`slice([0, .125, .5, 1], ...)`).
- Overlapping sounds (`stack`, chords like `"[0,5]"`, long `release`) are all shown at once.
- The playheads follow `speed` (including reverse playback), `note`, `loop` / `loopBegin` / `loopEnd`, `clip`, `release`, and `cut`. When a sound reads past its slice, the slice under the playhead lights up.
- **Click a slice to play it**, whether the pattern is running or stopped. It plays with the pattern's sound and effects, and a new click cuts off the previous one.
- [strudel.cc](https://strudel.cc) only: it relies on REPL internals (`_pianoroll`'s canvas and `strudelMirror`), so a Strudel update may break it.
- **Known limitations:** `penv` and `vib` are not accounted for, nor is a `cut` group shared with other patterns. There is one waveform per view: if you stack different samples, add `._waveSlice()` to each pattern instead.

### `showMini.mjs` — `._showMini(cycles, options)`

Shows the events of a pattern as mini-notation below the code. Click it to copy — handy for freezing a random pattern and then editing it by hand. Does not require `slice` or any other function.

```js
irand(16).seg(8)._showMini(4)
note("c3 d3 e3").s("saw tri sine")._showMini(1)               // "c3 d3 e3"
note("c3 d3 e3").s("saw tri sine")._showMini(1, { key: 's' })   // "saw tri sine"
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `cycles` | number | required | Number of cycles to show, starting from cycle 0. The loop length is not detected automatically |
| `options.key` | string | — | Which value of each event to show, e.g. `'s'`, `'n'`, `'gain'` |

- Without `key`, one value is shown per event, the first of: slice index, `note`, `s` (with `n`, as `bd:2`), `n`, the value itself.
- It reads the evaluated events, not the source code, so the output is the pattern after everything has been combined.
- The pattern needs discrete events. A continuous signal such as `irand(16)` shows `~`; split it first, e.g. `irand(16).seg(8)`.
- [strudel.cc](https://strudel.cc) only, for the same reason as `waveSlice`.

### `onSlice.mjs` — `.onSlice(...numbers)`

Turns a slice-order pattern into `true` / `false`: `true` while it plays one of the given slice numbers. Share the order between the break and other parts, and they follow it when you rewrite it.

```js
const order = "<[0 13 10 3 5 9 6 4] [4 2 2 6 3 12 6 11]>"

$: s("breaks").fitStretch().slice(16, order)
$: s("bd").struct(order.onSlice(0, 8))                 // kick on slices 0 and 8
$: s("hh*8").gain(.4).mask(order.onSlice(3, 12))       // hi-hats only during slices 3 and 12
```

- Feed the result to `struct`, `mask` or `when`.
- Timing comes from the order pattern, so subdivisions such as `[3 8]` line up. Rests (`-`) stay silent.
- Arguments are plain numbers (or an array of them), not patterns.

### `studioMixer.mjs` — `mixer()`

A mixer for the whole piece: an 8-band EQ, volume and balance for every orbit, and volume and EQ on the whole output.

```js
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/studioMixer.mjs')

mixer({
  1: { vol: -3, pan: 0.2, eq: {
    1: { type: 'cut24', f: 30 },
    4: { f: 500, g: -4, q: 2 },
  } },
  2: { eq: { 2: { g: -6, dyn: { thr: -30, sc: 1 } } } },
  master: { vol: -2, eq: { 7: { g: 2 } } },
})

$: s("bd*4")
$: note("c2*8").s("sawtooth").orbit(2)
```

- Keys are orbit numbers (`1` is the default orbit) and `master`.
- `vol` is in dB (-36 to 12), `pan` -1 (left) to 1 (right). `pan` is a balance: it only turns the far side down.
- `eq` has bands `1`–`8`. Each takes `type`, `f` (Hz), `g` (dB), `q`; what you leave out keeps the band's default.

| Band | Default type | Default frequency | Types |
| --- | --- | --- | --- |
| 1 | `cut12` (low cut) | 30 | `cut6` `cut12` `cut24` `cut48` `cut96` `lowshelf` `peak` `highshelf` `notch` |
| 2 | `lowshelf` | 100 | `lowshelf` `peak` `highshelf` `notch` |
| 3–6 | `peak` | 250, 600, 1500, 3500 | `lowshelf` `peak` `highshelf` `notch` |
| 7 | `highshelf` | 8000 | `lowshelf` `peak` `highshelf` `notch` |
| 8 | `cut12` (high cut) | 16000 | as band 1 |

- `ch: 'lr'` or `ch: 'ms'` splits a band into two channels; the second one is set in `r` or `s`.
- `lin: true` makes the band linear phase. Everything is then late by about 93 ms (at 44.1 kHz).
- `dyn: { thr, start, ratio, att, rel, sc }` makes the gain follow the level. `sc` is the orbit whose level is used (side-chain).
- Write type names in single quotes: double quotes are mini notation.
- Removing the `mixer()` call and evaluating again resets everything.
- It works by replacing parts of superdough's output routing, so a Strudel update can break it.

---

## License

MIT

---

# strudel-extensions (日本語)

[Strudel](https://strudel.cc) 用の、`Pattern.prototype`拡張関数集です。各ファイルは独立していて、必要なものだけ読み込めます。

## 使い方

Strudelのパターン内でjsDelivr経由で直接import:

```js
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/preload.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/pickX.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/timeStretch.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/rev.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/waveSlice.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/showMini.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/onSlice.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/studioMixer.mjs')
```

もしくは各ファイルの中身をパターンの先頭やStrudelの`prebake`設定に直接貼り付けても使えます。

## モジュール一覧

### `preload.mjs` — `.preload(cycles)`

パターン内で使われている全サンプルのバッファを、無音で事前にfetch+decodeしておく関数。これにより、ブラウザがまだ読み込み中のせいで本番の1回目のトリガーが空振る問題を防ぎます。

```js
stack(
  s("bd sd hh*4"),
  s("myCustomSample"),
).preload(16) // パターンの16サイクル分をスキャンしてサンプル名を検出、無音で先読み
```

- `cycles`（デフォルト`4`）: サンプル名を検出するためにパターンを何サイクル分スキャンするか。`<A!7 B C!14 ...>`のような長い構成の曲では、後半のセクションも拾えるよう増やしてください。
- `$:`構文でも`stack(...)`でも、どんな`Pattern`にも使えます。
- 読み込み済みのサンプルはグローバルに記録されるため、再評価時に`.preload()`を再度呼んでも、キャッシュ済みのものは読み直しません。

### `pickX.mjs` — `.pickX()`とその仲間たち

`"<A!7 B C!14 D!2 E!32>"`のような構成パターンに応じて、セクション名ごとに異なるパターンを選択します。キーの解決はクエリ時に遅延評価される(`fmap`＋join)ため、曲のパート名を事前に列挙しておく必要はありません。

```js
const song = "<A!7 B C!14 D!2 E!32>"
const variants = {
  A: s("bd*4"),
  B: s("bd sd"),
  C: s("hh*8"),
}
song.pickX(variants)
```

- `variants`に存在しないセクション名は、末尾の数字を除いたキー（例: `C2`→`C`）にフォールバックし、それも無ければ無音になります。
- `variants`のキーはカンマ区切りで複数指定でき、複数のセクション名を同じパターンに割り当てられます:

```js
const variants = {
  'A,C': s("bd*4"), // "A"と"C"どちらも同じパターンになる
  B: s("bd sd"),
}
```

5つのバリエーションがあり、違いは内部で使うjoinの種類だけです。パート境界でサブパターンの位相（フェーズ）をどう扱いたいかで選んでください:

| 関数 | 使用join | 挙動 |
| --- | --- | --- |
| `pickX` | `innerJoin` | 選択したパターンの絶対サイクル位置を保持。パート境界をまたいで連続的に発展し続けてほしいトラック向け |
| `pickRestartX` | `restartJoin` | 外側（曲構成）パターンが再トリガーされるたびに、選択したパターン自身のサイクル0から再スタート。パンなどL-R系パターンで境界をまたぐ位相ズレが聴感上気になる場合に使用 |
| `pickResetX` | `resetJoin` | 外側パターンのオンセットのたびに、選択したパターンを（絶対サイクル0ではなく）*現在の*サイクルの先頭にリセット |
| `pickOutX` | `outerJoin` | 外側（曲構成）パターンの構造が優先される。曲構成パターン自体が複数の同時レイヤーを表現している場合に有用 |
| `pickSqueezeX` | `squeezeJoin` | 選択したパターンの1サイクル分を、選択スロットの長さに圧縮して詰め込む |

5つとも同じ`variants`オブジェクトの形式（カンマ区切りキー・数字サフィックスのフォールバックを含む）を共有しているので、自由に差し替えて使えます。

### `timeStretch.mjs` — `.timeStretch()`, `.loopAtStretch()`, `.fitStretch()`

既存の`speed`と`stretch`コントロールのみで実現する、ピッチを保ったままのタイムストレッチ関数です。外部ライブラリ不使用。

```js
s("hello_how_are_you").timeStretch("<.5 1 2>").lpf(4000)
s("brk").loopAtStretch(2)
s("brk/2").fitStretch()
```

標準の`loopAt`/`fit`との聴き比べ用サンプルは[`timeStretch.examples.mjs`](./timeStretch.examples.mjs)を参照してください。

**既知の制限:** `stretch`は内部でフェーズボコーダーを使用しているため、高周波ノイズが不可避的に発生します。特にドラムブレイクのようなトランジェントが多い素材で目立ちます。`.lpf()`で高域をカットすると軽減できます。

**仕組み:** `stretch(f)`はfactor `f`を周波数倍率`n`に変換します: `n = f + 1`（f ≥ 0）、`n = f/4 + 1`（f ≤ 0）。`speed(k)`によるピッチ変化を打ち消すには、`stretch`の倍率を`1/k`にする必要があり、`f`を逆算すると: `f = 1/k - 1`（k ≤ 1）、`f = 4 * (1/k - 1)`（k ≥ 1）。この式が3関数すべての核になっています。

### `rev.mjs` — `.revFit()`, `.revLoopAt()`

標準の`fit`と`loopAt`の逆再生版です。Strudelでは`speed`が負の値だとサンプルが逆再生されるため、`fit`/`loopAt`と同じ速度を計算して符号を反転しています。

```js
s("brk/2").revFit()
s("brk").revLoopAt(2)
```

- `fit`/`loopAt`と同様、ピッチは速度に連動します（ピッチ維持では**ありません**。ピッチ維持は`timeStretch.mjs`を参照）。

### `waveSlice.mjs` — `._waveSlice(options)`

スライスしたサンプルの波形を、番号付きのブロックに分割してコードの下に表示します。今鳴っているスライスがすべて光り、それぞれに再生ヘッドが走ります。

**`slice` または `splice` したサンプルが前提です。** `._waveSlice()` はその後ろに付けてください。スライスしていないサンプルや、`chop`、`striate` では何も描かれません。

```js
s("brk/2").fit().slice(16, irand(16).seg(8))._waveSlice()
s("brk").splice(8, "0 3 2 5")._waveSlice({ height: 240, color: '#ff6b9d' })
s("brk/2").fit().slice([0, .125, .5, 1], "0 1 2")._waveSlice()
```

| 引数 | 型 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `width` | number | `800` | 表示の幅（px） |
| `height` | number | `160` | 表示の高さ（px） |
| `color` | string | `'#75baff'` | 鳴っているスライスの色 |

- 分割位置は`slice` / `splice`から自動で取得します。分割数（`slice(16, ...)`）でも、分割位置の配列（`slice([0, .125, .5, 1], ...)`）でも使えます。
- 重なって鳴っている音（`stack`、`"[0,5]"`のような和音、長い`release`）は、すべて同時に表示します。
- 再生ヘッドは`speed`（逆再生を含む）、`note`、`loop` / `loopBegin` / `loopEnd`、`clip`、`release`、`cut`に追従します。スライスの外まで読み進んだときは、ヘッドがある位置のスライスが光ります。
- **スライスをクリックすると、その部分が鳴ります。** 再生中でも停止中でも使えます。音やエフェクトはパターンと同じで、続けてクリックすると前の音は切れます。
- [strudel.cc](https://strudel.cc)専用です。REPLの内部実装（`_pianoroll`のキャンバスと`strudelMirror`）に依存しているため、Strudelのアップデートで動かなくなる可能性があります。
- **既知の制限:** `penv`と`vib`、他のパターンと共有している`cut`グループには対応していません。波形は1つの表示につき1つなので、違うサンプルを重ねる場合は、それぞれのパターンに`._waveSlice()`を付けてください。

### `showMini.mjs` — `._showMini(cycles, options)`

パターンのイベントを、ミニノーテーションとしてコードの下に表示します。クリックするとコピーできます。ランダムなパターンを固定して、手で編集したいときなどに便利です。`slice`など他の関数は必要ありません。

```js
irand(16).seg(8)._showMini(4)
note("c3 d3 e3").s("saw tri sine")._showMini(1)               // "c3 d3 e3"
note("c3 d3 e3").s("saw tri sine")._showMini(1, { key: 's' })   // "saw tri sine"
```

| 引数 | 型 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `cycles` | number | 必須 | 表示するサイクル数（サイクル0から）。ループの長さの自動判定はしません |
| `options.key` | string | — | 各イベントのどの値を表示するか。例: `'s'`、`'n'`、`'gain'` |

- `key`を指定しない場合は、1イベントにつき値を1つ、次の優先順で表示します: sliceの番号、`note`、`s`（`n`があれば`bd:2`の形）、`n`、値そのもの
- ソースコードではなく評価後のイベントを読むので、出力は全部合成した後のパターンになります。
- イベントに区切られたパターンが必要です。`irand(16)`のような連続値は`~`になるので、`irand(16).seg(8)`のように区切ってください。
- [strudel.cc](https://strudel.cc)専用です（理由は`waveSlice`と同じ）。

### `onSlice.mjs` — `.onSlice(...番号)`

スライスの順番を表すパターンを `true` / `false` に変換します。指定した番号のスライスが鳴る間だけ `true` です。ブレイクとほかのパートで順番を共有すれば、順番を書き換えても付いてきます。

```js
const order = "<[0 13 10 3 5 9 6 4] [4 2 2 6 3 12 6 11]>"

$: s("breaks").fitStretch().slice(16, order)
$: s("bd").struct(order.onSlice(0, 8))                 // 0番と8番でキック
$: s("hh*8").gain(.4).mask(order.onSlice(3, 12))       // 3番と12番の間だけハイハット
```

- 結果は `struct`、`mask`、`when` に渡します。
- タイミングは順番のパターンから来るので、`[3 8]` のような分割も合います。休符 (`-`) は鳴りません。
- 引数は数値 (またはその配列) です。パターンは渡せません。

### `studioMixer.mjs` — `mixer()`

曲全体のミキサーです。orbit ごとの 8 バンド EQ、音量、左右と、全体(マスター)の音量と EQ をかけます。

```js
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/studioMixer.mjs')

mixer({
  1: { vol: -3, pan: 0.2, eq: {
    1: { type: 'cut24', f: 30 },
    4: { f: 500, g: -4, q: 2 },
  } },
  2: { eq: { 2: { g: -6, dyn: { thr: -30, sc: 1 } } } },
  master: { vol: -2, eq: { 7: { g: 2 } } },
})

$: s("bd*4")
$: note("c2*8").s("sawtooth").orbit(2)
```

- キーは orbit の番号(指定しない音は `1`)と `master` です。
- `vol` は dB(-36〜12)、`pan` は -1(左)〜1(右)。`pan` はバランスで、反対側を下げるだけです。
- `eq` はバンド `1`〜`8`。`type`、`f`(Hz)、`g`(dB)、`q` を指定します。省いたものはそのバンドの既定値になります。

| バンド | 既定の種類 | 既定の周波数 | 指定できる種類 |
| --- | --- | --- | --- |
| 1 | `cut12`(ローカット) | 30 | `cut6` `cut12` `cut24` `cut48` `cut96` `lowshelf` `peak` `highshelf` `notch` |
| 2 | `lowshelf` | 100 | `lowshelf` `peak` `highshelf` `notch` |
| 3〜6 | `peak` | 250、600、1500、3500 | `lowshelf` `peak` `highshelf` `notch` |
| 7 | `highshelf` | 8000 | `lowshelf` `peak` `highshelf` `notch` |
| 8 | `cut12`(ハイカット) | 16000 | バンド1と同じ |

- `ch: 'lr'` か `ch: 'ms'` でバンドを2系統に分けます。2つ目は `r` か `s` に書きます。
- `lin: true` でそのバンドが直線位相になります。全体が約93ms(44.1kHz時)遅れます。
- `dyn: { thr, start, ratio, att, rel, sc }` で、音量に合わせてゲインが動きます。`sc` は音量を見る orbit です(サイドチェイン)。
- 種類の名前はシングルクォートで書きます(ダブルクォートはミニ記法になります)。
- `mixer()` の行を消して評価し直すと元に戻ります。
- superdough の出力のつなぎ方を差し替えて動くので、Strudel の更新で動かなくなる可能性があります。

---

## ライセンス

MIT
