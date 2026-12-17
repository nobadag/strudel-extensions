# strudel-extensions

A collection of self-contained `Pattern.prototype` extensions for [Strudel](https://strudel.cc). Each file is independent — load only the ones you need.

日本語版は下にあります。([Jump to Japanese](#strudel-extensions-日本語))

---

## Usage

Load any module directly from jsDelivr in your Strudel pattern:

```js
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/preload.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/pickX.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/timestretch.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/rev.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/waveSlice.mjs')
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

### `timestretch.mjs` — `.timeStretch()`, `.loopAtStretch()`, `.fitStretch()`

Pitch-preserving time-stretch functions, built entirely from Strudel's existing `speed` and `stretch` controls — no external libraries.

```js
s("hello_how_are_you").timeStretch("<.5 1 2>").lpf(4000)
s("brk").loopAtStretch(2)
s("brk/2").fitStretch()
```

See [`timestretch.examples.mjs`](./timestretch.examples.mjs) for runnable comparisons against the built-in `loopAt` / `fit`.

**Known limitation:** `stretch` uses a phase vocoder internally, which introduces some inevitable high-frequency artifacts, especially on transient-heavy material (drum breaks, percussive hits). A `.lpf()` on the high end usually masks it well.

**How it works:** `stretch(f)` maps a factor `f` to a frequency multiplier `n`: `n = f + 1` (f ≥ 0), `n = f/4 + 1` (f ≤ 0). To cancel the pitch shift from `speed(k)`, `stretch` needs to apply a multiplier of `1/k`. Solving for `f`: `f = 1/k - 1` (k ≤ 1), `f = 4 * (1/k - 1)` (k ≥ 1). This formula is the core of all three functions.

### `rev.mjs` — `.revFit()`, `.revLoopAt()`

Reversed-playback versions of the built-in `fit` and `loopAt`. Strudel plays a sample backwards when `speed` is negative, so these compute the same speed as `fit` / `loopAt` and flip its sign.

```js
s("brk/2").revFit()
s("brk").revLoopAt(2)
```

- Like `fit` / `loopAt`, pitch follows speed (it is **not** pitch-preserving — see `timestretch.mjs` for that).

### `waveSlice.mjs` — `._waveSlice(options)`

Draws the waveform of a sliced sample below the code, divided into numbered slices. The slice that is currently playing lights up, with a playhead running through it.

```js
s("brk/2").fit().slice(16, irand(16).seg(8))._waveSlice()
s("brk/2").fit().slice(8, "0 3 2 5")._waveSlice({ height: 240, color: '#ff6b9d' })
```

- Options: `width` (default `800`), `height` (default `160`), `color` (default `'#75baff'`).
- The number of slices is taken from `slice` automatically.
- The playhead follows `speed`, including negative speed (reverse playback).
- [strudel.cc](https://strudel.cc) only: it relies on REPL internals (`_pianoroll`'s canvas and `strudelMirror`), so a Strudel update may break it.
- **Known limitations:** pitch changes via `note`, `loop`, and `release` are not accounted for.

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
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/timestretch.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/rev.mjs')
await import('https://cdn.jsdelivr.net/gh/nobadag/strudel-extensions@main/waveSlice.mjs')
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

### `timestretch.mjs` — `.timeStretch()`, `.loopAtStretch()`, `.fitStretch()`

既存の`speed`と`stretch`コントロールのみで実現する、ピッチを保ったままのタイムストレッチ関数です。外部ライブラリ不使用。

```js
s("hello_how_are_you").timeStretch("<.5 1 2>").lpf(4000)
s("brk").loopAtStretch(2)
s("brk/2").fitStretch()
```

標準の`loopAt`/`fit`との聴き比べ用サンプルは[`timestretch.examples.mjs`](./timestretch.examples.mjs)を参照してください。

**既知の制限:** `stretch`は内部でフェーズボコーダーを使用しているため、高周波ノイズが不可避的に発生します。特にドラムブレイクのようなトランジェントが多い素材で目立ちます。`.lpf()`で高域をカットすると軽減できます。

**仕組み:** `stretch(f)`はfactor `f`を周波数倍率`n`に変換します: `n = f + 1`（f ≥ 0）、`n = f/4 + 1`（f ≤ 0）。`speed(k)`によるピッチ変化を打ち消すには、`stretch`の倍率を`1/k`にする必要があり、`f`を逆算すると: `f = 1/k - 1`（k ≤ 1）、`f = 4 * (1/k - 1)`（k ≥ 1）。この式が3関数すべての核になっています。

### `rev.mjs` — `.revFit()`, `.revLoopAt()`

標準の`fit`と`loopAt`の逆再生版です。Strudelでは`speed`が負の値だとサンプルが逆再生されるため、`fit`/`loopAt`と同じ速度を計算して符号を反転しています。

```js
s("brk/2").revFit()
s("brk").revLoopAt(2)
```

- `fit`/`loopAt`と同様、ピッチは速度に連動します（ピッチ維持では**ありません**。ピッチ維持は`timestretch.mjs`を参照）。

### `waveSlice.mjs` — `._waveSlice(options)`

スライスしたサンプルの波形を、番号付きのブロックに分割してコードの下に表示します。今鳴っているスライスが光り、再生ヘッドが走ります。

```js
s("brk/2").fit().slice(16, irand(16).seg(8))._waveSlice()
s("brk/2").fit().slice(8, "0 3 2 5")._waveSlice({ height: 240, color: '#ff6b9d' })
```

- オプション: `width`（デフォルト`800`）、`height`（デフォルト`160`）、`color`（デフォルト`'#75baff'`）
- 分割数は`slice`から自動で取得します。
- 再生ヘッドは`speed`に追従します（負の値での逆再生を含む）。
- [strudel.cc](https://strudel.cc)専用です。REPLの内部実装（`_pianoroll`のキャンバスと`strudelMirror`）に依存しているため、Strudelのアップデートで動かなくなる可能性があります。
- **既知の制限:** `note`によるピッチ変化、`loop`、`release`には対応していません。

## ライセンス

MIT
