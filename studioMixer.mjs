// studioMixer.mjs — mixer() for Strudel: an 8-band EQ, volume and balance per orbit, and on the
// whole output. See README.md. Generated file: do not edit.
// \0superdough
var getSuperdoughAudioController$1 = (...a) => globalThis.getSuperdoughAudioController(...a);
var setSuperdoughAudioController = (...a) => globalThis.setSuperdoughAudioController(...a);
var registerWorklet = (url) => {
	if (!globalThis.mixer) globalThis.registerWorklet?.(url);
};
// \0@codemirror/view
var Decoration = { line: () => ({}) };
var ViewPlugin = {};
// \0@codemirror/state
var StateEffect = {};
var LIN_TAPS = 8192;
var LIN_DELAY = LIN_TAPS / 2;
var TYPE_NAMES = {
	peak: "Peak",
	lowshelf: "Low Shelf",
	highshelf: "High Shelf",
	notch: "Notch",
	cut6: "Cut 6",
	cut12: "Cut 12",
	cut24: "Cut 24",
	cut48: "Cut 48",
	cut96: "Cut 96"
};
var isCut = (type) => type.startsWith("cut");
/** Only the two outer bands can cut: band 1 what is below, band 8 what is above. */
var typesFor = (band) => Object.keys(TYPE_NAMES).filter((t) => !isCut(t) || band === 1 || band === 8);
var DEFAULTS = [
	["cut12", 30],
	["lowshelf", 100],
	["peak", 250],
	["peak", 600],
	["peak", 1500],
	["peak", 3500],
	["highshelf", 8e3],
	["cut12", 16e3]
];
var defaultType = (band) => DEFAULTS[band - 1][0];
var defaultFreq = (band) => DEFAULTS[band - 1][1];
var defaultQ = (type) => type === "peak" || type === "notch" ? 1 : .707;
var RANGE = {
	f: [20, 2e4],
	g: [-24, 24],
	q: [.1, 30],
	thr: [-60, 0],
	start: [-24, 24],
	ratio: [1, 20],
	att: [.1, 500],
	rel: [5, 2e3],
	scf: [20, 2e4],
	scq: [.1, 30]
};
var DYN = {
	thr: -30,
	start: 0,
	ratio: 2,
	att: 20,
	rel: 200,
	sc: 0
};
var norm = (b0, b1, b2, a0, a1, a2) => [
	b0 / a0,
	b1 / a0,
	b2 / a0,
	a1 / a0,
	a2 / a0
];
/** RBJ cookbook section [b0, b1, b2, a1, a2]. */
function biquad(type, f, g, q, sr) {
	const w = 2 * Math.PI * Math.min(f, sr * .49) / sr;
	const cos = Math.cos(w);
	const alpha = Math.sin(w) / (2 * q);
	const A = 10 ** (g / 40);
	const sq = 2 * Math.sqrt(A) * alpha;
	switch (type) {
		case "peak": return norm(1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A);
		case "notch": return norm(1, -2 * cos, 1, 1 + alpha, -2 * cos, 1 - alpha);
		case "lowshelf": return norm(A * (A + 1 - (A - 1) * cos + sq), 2 * A * (A - 1 - (A + 1) * cos), A * (A + 1 - (A - 1) * cos - sq), A + 1 + (A - 1) * cos + sq, -2 * (A - 1 + (A + 1) * cos), A + 1 + (A - 1) * cos - sq);
		case "highshelf": return norm(A * (A + 1 + (A - 1) * cos + sq), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - sq), A + 1 - (A - 1) * cos + sq, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - sq);
		case "lowpass": return norm((1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
		case "highpass": return norm((1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
		case "bandpass": return norm(alpha, 0, -alpha, 1 + alpha, -2 * cos, 1 - alpha);
		default: return [
			1,
			0,
			0,
			0,
			0
		];
	}
}
/** The sections of one band. Cuts are Butterworth; Q above 0.707 adds resonance. */
function design(type, f, g, q, sr, band) {
	if (!isCut(type)) return [biquad(type, f, g, q, sr)];
	const pass = band === 1 ? "highpass" : "lowpass";
	const order = Number(type.slice(3)) / 6;
	if (order === 1) {
		const k = Math.tan(Math.PI * Math.min(f, sr * .49) / sr);
		const a1 = (k - 1) / (k + 1);
		return [pass === "lowpass" ? [
			k / (1 + k),
			k / (1 + k),
			0,
			a1,
			0
		] : [
			1 / (1 + k),
			-1 / (1 + k),
			0,
			a1,
			0
		]];
	}
	return Array.from({ length: order / 2 }, (_, i) => {
		let sq = 1 / (2 * Math.sin((2 * i + 1) * Math.PI / (2 * order)));
		if (i === 0) sq *= q / Math.SQRT1_2;
		return biquad(pass, f, 0, sq, sr);
	});
}
/** Gain (linear) of a cascade of sections at angular frequency w (radians per sample). */
function magnitude(sections, w) {
	const c1 = Math.cos(w);
	const c2 = Math.cos(2 * w);
	let p = 1;
	for (const [b0, b1, b2, a1, a2] of sections) {
		const num = b0 * b0 + b1 * b1 + b2 * b2 + 2 * (b0 * b1 + b1 * b2) * c1 + 2 * b0 * b2 * c2;
		const den = 1 + a1 * a1 + a2 * a2 + 2 * (a1 + a1 * a2) * c1 + 2 * a2 * c2;
		p *= Math.max(0, num) / den;
	}
	return Math.sqrt(p);
}
var twiddles = /* @__PURE__ */ new Map();
/** In-place radix-2 FFT of re / im (length a power of two). inverse: also divides by n. */
function fft(re, im, inverse = false) {
	const n = re.length;
	let t = twiddles.get(n);
	if (!t) {
		t = {
			cos: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)),
			sin: Float64Array.from({ length: n / 2 }, (_, i) => Math.sin(2 * Math.PI * i / n))
		};
		twiddles.set(n, t);
	}
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			let x = re[i];
			re[i] = re[j];
			re[j] = x;
			x = im[i];
			im[i] = im[j];
			im[j] = x;
		}
	}
	const sign = inverse ? 1 : -1;
	for (let len = 2; len <= n; len <<= 1) {
		const step = n / len;
		for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
			const wr = t.cos[k * step];
			const wi = sign * t.sin[k * step];
			const a = i + k;
			const b = a + len / 2;
			const xr = re[b] * wr - im[b] * wi;
			const xi = re[b] * wi + im[b] * wr;
			re[b] = re[a] - xr;
			im[b] = im[a] - xi;
			re[a] += xr;
			im[a] += xi;
		}
	}
	if (inverse) for (let i = 0; i < n; i++) {
		re[i] /= n;
		im[i] /= n;
	}
}
/** FIR with the given zero-phase response (bins 0 .. LIN_TAPS/2), delayed by LIN_DELAY. */
function fir(response) {
	const re = new Float64Array(LIN_TAPS);
	const im = new Float64Array(LIN_TAPS);
	for (let k = 0; k <= LIN_TAPS / 2; k++) re[k] = re[(LIN_TAPS - k) % LIN_TAPS] = response[k];
	fft(re, im, true);
	return Float32Array.from({ length: LIN_TAPS }, (_, n) => {
		const hann = .5 - .5 * Math.cos(2 * Math.PI * n / LIN_TAPS);
		return re[(n + LIN_TAPS / 2) % LIN_TAPS] * hann;
	});
}
/**
* The 2x2 filter of the linear-phase bands: { ll, rr, lr, rl } (lr = right into left), or
* null. L/R bands work on their own side; M/S bands mix the two.
*/
function linearFirs(bands, sr) {
	const linear = bands.map((b, i) => b?.lin ? {
		...b,
		number: i + 1
	} : null).filter(Boolean);
	if (!linear.length) return null;
	const n = 4097;
	const response = (mode, channel) => {
		const out = new Float64Array(n).fill(1);
		for (const b of linear) {
			if (!mode.includes(b.mode)) continue;
			const p = b.ch[channel];
			const sections = design(p.type, p.f, p.g, p.q, sr, b.number);
			for (let k = 0; k < n; k++) out[k] *= magnitude(sections, Math.PI * k / 4096);
		}
		return out;
	};
	const left = response(["st", "lr"], 0);
	const right = response(["st", "lr"], 1);
	const mid = response(["ms"], 0);
	const side = response(["ms"], 1);
	const combine = (x, sign) => Float64Array.from({ length: n }, (_, k) => x[k] * (mid[k] + sign * side[k]) / 2);
	const mixes = linear.some((b) => b.mode === "ms");
	return {
		ll: fir(combine(left, 1)),
		rr: fir(combine(right, 1)),
		lr: mixes ? fir(combine(right, -1)) : null,
		rl: mixes ? fir(combine(left, -1)) : null
	};
}
// \0worklet
var _worklet_default = URL.createObjectURL(new Blob(["// src/eq-dsp.js\nvar LIN_TAPS = 8192;\nvar isCut = (type) => type.startsWith(\"cut\");\nvar hasGain = (type) => !isCut(type) && type !== \"notch\";\nvar norm = (b0, b1, b2, a0, a1, a2) => [\n	b0 / a0,\n	b1 / a0,\n	b2 / a0,\n	a1 / a0,\n	a2 / a0\n];\n/** RBJ cookbook section [b0, b1, b2, a1, a2]. */\nfunction biquad(type, f, g, q, sr) {\n	const w = 2 * Math.PI * Math.min(f, sr * .49) / sr;\n	const cos = Math.cos(w);\n	const alpha = Math.sin(w) / (2 * q);\n	const A = 10 ** (g / 40);\n	const sq = 2 * Math.sqrt(A) * alpha;\n	switch (type) {\n		case \"peak\": return norm(1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A);\n		case \"notch\": return norm(1, -2 * cos, 1, 1 + alpha, -2 * cos, 1 - alpha);\n		case \"lowshelf\": return norm(A * (A + 1 - (A - 1) * cos + sq), 2 * A * (A - 1 - (A + 1) * cos), A * (A + 1 - (A - 1) * cos - sq), A + 1 + (A - 1) * cos + sq, -2 * (A - 1 + (A + 1) * cos), A + 1 + (A - 1) * cos - sq);\n		case \"highshelf\": return norm(A * (A + 1 + (A - 1) * cos + sq), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - sq), A + 1 - (A - 1) * cos + sq, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - sq);\n		case \"lowpass\": return norm((1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);\n		case \"highpass\": return norm((1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);\n		case \"bandpass\": return norm(alpha, 0, -alpha, 1 + alpha, -2 * cos, 1 - alpha);\n		default: return [\n			1,\n			0,\n			0,\n			0,\n			0\n		];\n	}\n}\n/** The sections of one band. Cuts are Butterworth; Q above 0.707 adds resonance. */\nfunction design(type, f, g, q, sr, band) {\n	if (!isCut(type)) return [biquad(type, f, g, q, sr)];\n	const pass = band === 1 ? \"highpass\" : \"lowpass\";\n	const order = Number(type.slice(3)) / 6;\n	if (order === 1) {\n		const k = Math.tan(Math.PI * Math.min(f, sr * .49) / sr);\n		const a1 = (k - 1) / (k + 1);\n		return [pass === \"lowpass\" ? [\n			k / (1 + k),\n			k / (1 + k),\n			0,\n			a1,\n			0\n		] : [\n			1 / (1 + k),\n			-1 / (1 + k),\n			0,\n			a1,\n			0\n		]];\n	}\n	return Array.from({ length: order / 2 }, (_, i) => {\n		let sq = 1 / (2 * Math.sin((2 * i + 1) * Math.PI / (2 * order)));\n		if (i === 0) sq *= q / Math.SQRT1_2;\n		return biquad(pass, f, 0, sq, sr);\n	});\n}\nvar twiddles = /* @__PURE__ */ new Map();\n/** In-place radix-2 FFT of re / im (length a power of two). inverse: also divides by n. */\nfunction fft(re, im, inverse = false) {\n	const n = re.length;\n	let t = twiddles.get(n);\n	if (!t) {\n		t = {\n			cos: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)),\n			sin: Float64Array.from({ length: n / 2 }, (_, i) => Math.sin(2 * Math.PI * i / n))\n		};\n		twiddles.set(n, t);\n	}\n	for (let i = 1, j = 0; i < n; i++) {\n		let bit = n >> 1;\n		for (; j & bit; bit >>= 1) j ^= bit;\n		j ^= bit;\n		if (i < j) {\n			let x = re[i];\n			re[i] = re[j];\n			re[j] = x;\n			x = im[i];\n			im[i] = im[j];\n			im[j] = x;\n		}\n	}\n	const sign = inverse ? 1 : -1;\n	for (let len = 2; len <= n; len <<= 1) {\n		const step = n / len;\n		for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {\n			const wr = t.cos[k * step];\n			const wi = sign * t.sin[k * step];\n			const a = i + k;\n			const b = a + len / 2;\n			const xr = re[b] * wr - im[b] * wi;\n			const xi = re[b] * wi + im[b] * wr;\n			re[b] = re[a] - xr;\n			im[b] = im[a] - xi;\n			re[a] += xr;\n			im[a] += xi;\n		}\n	}\n	if (inverse) for (let i = 0; i < n; i++) {\n		re[i] /= n;\n		im[i] /= n;\n	}\n}\n// src/eq-worklet.js\nvar BLOCK = 128;\nvar SUB = 32;\nvar FFT_SIZE = 256;\nvar PARTS = LIN_TAPS / BLOCK;\n/** One cascade of biquads with its state. */\nvar Cascade = class {\n	constructor() {\n		this.sections = [];\n		this.state = /* @__PURE__ */ new Float64Array(16);\n	}\n	run(x, from, to) {\n		for (let s = 0; s < this.sections.length; s++) {\n			const [b0, b1, b2, a1, a2] = this.sections[s];\n			let z1 = this.state[2 * s];\n			let z2 = this.state[2 * s + 1];\n			for (let i = from; i < to; i++) {\n				const v = x[i];\n				const y = b0 * v + z1;\n				z1 = b1 * v - a1 * y + z2;\n				z2 = b2 * v - a2 * y;\n				x[i] = y;\n			}\n			this.state[2 * s] = Math.abs(z1) < 1e-20 ? 0 : z1;\n			this.state[2 * s + 1] = Math.abs(z2) < 1e-20 ? 0 : z2;\n		}\n	}\n};\nvar Band = class {\n	constructor(number) {\n		this.number = number;\n		this.config = null;\n		this.ch = [0, 1].map(() => ({\n			filter: new Cascade(),\n			now: null,\n			detector: new Cascade(),\n			gain: 0\n		}));\n		this.env = 0;\n	}\n	configure(config, immediate) {\n		if (!config) {\n			if (this.config) for (const c of this.ch) c.filter.state.fill(0);\n			this.config = null;\n			return;\n		}\n		const fresh = immediate || !this.config;\n		this.config = config;\n		config.ch.forEach((p, i) => {\n			const c = this.ch[i];\n			if (fresh || c.now.type !== p.type) {\n				c.now = { ...p };\n				this.design(c);\n			}\n		});\n		const dyn = config.dyn;\n		if (dyn) config.ch.forEach((p, i) => {\n			const shape = p.type === \"lowshelf\" ? \"lowpass\" : p.type === \"highshelf\" ? \"highpass\" : \"bandpass\";\n			this.ch[i].detector.sections = [biquad(shape, dyn.scf ?? p.f, 0, dyn.scq ?? p.q, sampleRate)];\n		});\n	}\n	design(c, gain = c.now.g) {\n		c.filter.sections = design(c.now.type, c.now.f, gain, c.now.q, sampleRate, this.number);\n	}\n	/** Move towards the settings (no zipper noise while a handle is dragged). */\n	glide() {\n		const k = 1 - Math.exp(-128 / (sampleRate * .015));\n		this.config.ch.forEach((p, i) => {\n			const c = this.ch[i];\n			const n = c.now;\n			if (n.f === p.f && n.g === p.g && n.q === p.q) return;\n			n.f = Math.abs(n.f - p.f) < p.f * .001 ? p.f : n.f * (p.f / n.f) ** k;\n			n.g = Math.abs(n.g - p.g) < .01 ? p.g : n.g + (p.g - n.g) * k;\n			n.q = Math.abs(n.q - p.q) < p.q * .001 ? p.q : n.q * (p.q / n.q) ** k;\n			this.design(c);\n		});\n	}\n};\n/** Uniformly partitioned overlap-save convolution, 2 in / 2 out, without extra delay. */\nvar Convolver = class {\n	constructor() {\n		const spectra = () => Array.from({ length: PARTS }, () => ({\n			re: new Float64Array(FFT_SIZE),\n			im: new Float64Array(FFT_SIZE)\n		}));\n		this.history = [spectra(), spectra()];\n		this.tail = [new Float64Array(BLOCK), new Float64Array(BLOCK)];\n		this.pos = 0;\n		this.filters = null;\n		this.re = new Float64Array(FFT_SIZE);\n		this.im = new Float64Array(FFT_SIZE);\n	}\n	set(firs) {\n		const partition = (h) => h && Array.from({ length: PARTS }, (_, p) => {\n			const re = new Float64Array(FFT_SIZE);\n			const im = new Float64Array(FFT_SIZE);\n			for (let i = 0; i < BLOCK; i++) re[i] = h[p * BLOCK + i];\n			fft(re, im);\n			return {\n				re,\n				im\n			};\n		});\n		this.filters = [[partition(firs.ll), partition(firs.lr)], [partition(firs.rr), partition(firs.rl)]];\n	}\n	process(channels) {\n		this.pos = (this.pos + 1) % PARTS;\n		for (let c = 0; c < 2; c++) {\n			const { re, im } = this.history[c][this.pos];\n			re.set(this.tail[c]);\n			re.set(channels[c], BLOCK);\n			im.fill(0);\n			fft(re, im);\n			this.tail[c].set(channels[c]);\n		}\n		for (let out = 0; out < 2; out++) {\n			const { re, im } = this;\n			re.fill(0);\n			im.fill(0);\n			for (let from = 0; from < 2; from++) {\n				const filter = this.filters[out][from];\n				if (!filter) continue;\n				const input = this.history[from ? 1 - out : out];\n				for (let p = 0; p < PARTS; p++) {\n					const x = input[(this.pos - p + PARTS) % PARTS];\n					const h = filter[p];\n					for (let k = 0; k <= BLOCK; k++) {\n						re[k] += x.re[k] * h.re[k] - x.im[k] * h.im[k];\n						im[k] += x.re[k] * h.im[k] + x.im[k] * h.re[k];\n					}\n				}\n			}\n			for (let k = 1; k < BLOCK; k++) {\n				re[FFT_SIZE - k] = re[k];\n				im[FFT_SIZE - k] = -im[k];\n			}\n			fft(re, im, true);\n			for (let i = 0; i < BLOCK; i++) channels[out][i] = re[BLOCK + i];\n		}\n	}\n};\nvar StudioEq = class extends AudioWorkletProcessor {\n	constructor(options) {\n		super();\n		this.bands = Array.from({ length: 8 }, (_, i) => new Band(i + 1));\n		this.convolver = null;\n		this.delay = null;\n		this.listen = null;\n		this.listenFilter = [new Cascade(), new Cascade()];\n		this.work = [new Float32Array(BLOCK), new Float32Array(BLOCK)];\n		this.sincePost = 0;\n		this.port.onmessage = (e) => this.configure(e.data, false);\n		this.configure(options.processorOptions.config, true);\n	}\n	configure({ bands, firs, latency, listen }, immediate) {\n		bands.forEach((b, i) => this.bands[i].configure(b, immediate));\n		if (firs === null) this.convolver = null;\n		else if (firs) (this.convolver ??= new Convolver()).set(firs);\n		const wait = this.convolver ? 0 : latency;\n		if (!wait) this.delay = null;\n		else if (this.delay?.lines[0].length !== wait) this.delay = {\n			lines: [new Float32Array(wait), new Float32Array(wait)],\n			at: 0\n		};\n		this.listen = listen;\n		if (listen) {\n			const section = biquad(listen.type, listen.f, 0, listen.q, sampleRate);\n			for (const f of this.listenFilter) f.sections = [section];\n		}\n	}\n	process(inputs, outputs) {\n		const out = outputs[0];\n		const input = inputs[0];\n		const x = [out[0], out[1]];\n		if (input.length) {\n			x[0].set(input[0]);\n			x[1].set(input[1] ?? input[0]);\n		}\n		if (this.listen) {\n			const source = this.listen.source ? inputs[this.listen.source] : null;\n			if (source) for (let c = 0; c < 2; c++) x[c].set(source[c] ?? source[0] ?? new Float32Array(BLOCK));\n			for (let c = 0; c < 2; c++) this.listenFilter[c].run(x[c], 0, BLOCK);\n		} else {\n			for (const band of this.bands) if (band.config && !band.config.lin) this.run(band, x, inputs[band.number]);\n			this.convolver?.process(x);\n		}\n		if (this.delay) {\n			const { lines } = this.delay;\n			const n = lines[0].length;\n			for (let i = 0; i < BLOCK; i++) {\n				const at = (this.delay.at + i) % n;\n				for (let c = 0; c < 2; c++) {\n					const v = lines[c][at];\n					lines[c][at] = x[c][i];\n					x[c][i] = v;\n				}\n			}\n			this.delay.at = (this.delay.at + BLOCK) % n;\n		}\n		this.report();\n		return true;\n	}\n	run(band, x, sidechain) {\n		band.glide();\n		const { mode, dyn } = band.config;\n		if (mode === \"ms\") midSide(x, .5);\n		if (!dyn) for (let c = 0; c < 2; c++) band.ch[c].filter.run(x[c], 0, BLOCK);\n		else {\n			let source = x;\n			if (dyn.sc) {\n				const s = sidechain?.length ? sidechain : null;\n				this.work[0].fill(0);\n				this.work[1].fill(0);\n				if (s) {\n					this.work[0].set(s[0]);\n					this.work[1].set(s[1] ?? s[0]);\n					if (mode === \"ms\") midSide(this.work, .5);\n				}\n				source = this.work;\n			}\n			this.runDynamic(band, x, source);\n		}\n		if (mode === \"ms\") midSide(x, 1);\n	}\n	runDynamic(band, x, source) {\n		const { dyn } = band.config;\n		const attack = Math.exp(-1e3 / (dyn.att * sampleRate));\n		const release = Math.exp(-1e3 / (dyn.rel * sampleRate));\n		const probe = this.probe ??= [new Float32Array(BLOCK), new Float32Array(BLOCK)];\n		const dry = this.dry ??= new Float32Array(BLOCK);\n		for (let from = 0; from < BLOCK; from += SUB) {\n			const to = from + SUB;\n			for (let c = 0; c < 2; c++) {\n				for (let i = from; i < to; i++) probe[c][i] = source[c][i];\n				band.ch[c].detector.run(probe[c], from, to);\n			}\n			for (let i = from; i < to; i++) {\n				const v = Math.max(Math.abs(probe[0][i]), Math.abs(probe[1][i]));\n				band.env = v + (v > band.env ? attack : release) * (band.env - v);\n			}\n			const amount = Math.max(0, 20 * Math.log10(band.env + 1e-9) - dyn.thr) * (dyn.ratio - 1);\n			for (let c = 0; c < 2; c++) {\n				const ch = band.ch[c];\n				const type = ch.now.type;\n				if (hasGain(type)) {\n					const span = ch.now.g - dyn.start;\n					ch.gain = dyn.start + Math.sign(span) * Math.min(Math.abs(span), amount);\n					band.design(ch, ch.gain);\n					ch.filter.run(x[c], from, to);\n				} else if (type === \"notch\") {\n					const wet = Math.min(1, amount / 24);\n					for (let i = from; i < to; i++) dry[i] = x[c][i];\n					ch.filter.run(x[c], from, to);\n					for (let i = from; i < to; i++) x[c][i] = dry[i] + wet * (x[c][i] - dry[i]);\n				} else ch.filter.run(x[c], from, to);\n			}\n		}\n	}\n	/** Where the dynamic bands stand, for the graph. */\n	report() {\n		this.sincePost += BLOCK;\n		if (this.sincePost < sampleRate / 30) return;\n		this.sincePost = 0;\n		if (!this.bands.some((b) => b.config?.dyn && !b.config.lin)) return;\n		this.port.postMessage({ dyn: this.bands.map((b) => b.config?.dyn && !b.config.lin ? {\n			gain: [b.ch[0].gain, b.ch[1].gain],\n			level: 20 * Math.log10(b.env + 1e-9)\n		} : null) });\n	}\n};\n/** L/R -> M/S with scale 0.5, back with scale 1. */\nfunction midSide(x, scale) {\n	for (let i = 0; i < BLOCK; i++) {\n		const a = x[0][i];\n		const b = x[1][i];\n		x[0][i] = (a + b) * scale;\n		x[1][i] = (a - b) * scale;\n	}\n}\nregisterProcessor(\"studio-eq\", StudioEq);\n"], { type: "text/javascript" }));
// src/mixer.js
registerWorklet(_worklet_default);
var START = /^\/\/ ==== mixer.*$/m;
var END_LINE = "// ==== mixer ここまで ====";
var END = /^\/\/ ==== mixer ここまで ====$/m;
function findMixerBlock(code) {
	const s = START.exec(code);
	if (!s || /ここまで/.test(s[0])) return null;
	const e = END.exec(code);
	return e && e.index > s.index ? {
		from: s.index,
		to: e.index + e[0].length
	} : null;
}
/** The key of the settings for the whole output; the other keys are orbit numbers. */
var MASTER = "master";
var linearIn = (v) => Object.values(v?.eq ?? {}).some((e) => e.lin && !e.off);
var keyOrder = (a, b) => (a === "master") - (b === "master") || a - b;
var clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
var num = (v, range) => Number.isFinite(v) ? clamp(v, range) : void 0;
var prune = (o) => {
	for (const [k, v] of Object.entries(o)) if (v === void 0) delete o[k];
	return o;
};
/** type / f / g / q of one channel, without what is the default anyway. */
function cleanShape(band, raw) {
	const type = typesFor(band).includes(raw.type) ? raw.type : defaultType(band);
	const f = num(raw.f, RANGE.f);
	const g = num(raw.g, RANGE.g);
	const q = num(raw.q, RANGE.q);
	return prune({
		type: type === defaultType(band) ? void 0 : type,
		f: f === defaultFreq(band) ? void 0 : f,
		g: g === 0 ? void 0 : g,
		q: q === defaultQ(type) ? void 0 : q
	});
}
function cleanEntry(band, raw) {
	const mode = raw.ch === "lr" || raw.ch === "ms" ? raw.ch : void 0;
	const entry = {
		...cleanShape(band, raw),
		ch: mode
	};
	if (mode === "ms") entry.s = cleanShape(band, raw.s ?? {});
	if (mode === "lr") entry.r = cleanShape(band, raw.r ?? {});
	if (raw.lin) entry.lin = true;
	if (raw.dyn) {
		const d = raw.dyn;
		const dyn = {};
		for (const k of [
			"thr",
			"start",
			"ratio",
			"att",
			"rel"
		]) {
			const v = num(d[k], RANGE[k]);
			if (v !== void 0 && v !== DYN[k]) dyn[k] = v;
		}
		if (Number.isInteger(d.sc) && d.sc) dyn.sc = d.sc;
		Object.assign(dyn, prune({
			scf: num(d.scf, RANGE.scf),
			scq: num(d.scq, RANGE.scq)
		}));
		if (d.off) dyn.off = true;
		entry.dyn = dyn;
	}
	if (raw.off) entry.off = true;
	return prune(entry);
}
/** The keys of the first version of the block (three bands and two cuts). */
function legacy(v) {
	const out = {};
	if (v.hpf) out[1] = {
		type: "cut12",
		f: v.hpf
	};
	if (v.low) out[2] = {
		type: "lowshelf",
		f: 150,
		g: v.low
	};
	if (v.mid || v.midf || v.midq) out[4] = {
		type: "peak",
		f: v.midf ?? 1e3,
		g: v.mid ?? 0,
		q: v.midq ?? 1
	};
	if (v.high) out[7] = {
		type: "highshelf",
		f: 5e3,
		g: v.high
	};
	if (v.lpf) out[8] = {
		type: "cut12",
		f: v.lpf
	};
	return out;
}
function clean(settings) {
	const out = {};
	for (const [orbit, v] of Object.entries(settings ?? {})) {
		if (!v || typeof v !== "object") continue;
		const kept = {};
		const vol = num(v.vol, [-36, 12]);
		const pan = num(v.pan, [-1, 1]);
		if (vol) kept.vol = vol;
		if (pan) kept.pan = pan;
		if (orbit === "master" && v.vst !== void 0) {
			const names = [v.vst].flat().filter((n) => typeof n === "string" && n);
			if (names.length) kept.vst = names.slice(0, 8);
		}
		const eq = {};
		const raw = {
			...legacy(v),
			...v.eq
		};
		for (let band = 1; band <= 8; band++) {
			if (!raw[band] || typeof raw[band] !== "object") continue;
			const entry = cleanEntry(band, raw[band]);
			if (!(entry.off && Object.keys(entry).length === 1)) eq[band] = entry;
		}
		if (Object.keys(eq).length) kept.eq = eq;
		if (Object.keys(kept).length) out[orbit] = kept;
	}
	return out;
}
/** The block's object literal as data: null without a block, undefined while it is broken. */
function parseBlock(code) {
	const at = findMixerBlock(code);
	if (!at) return null;
	const block = code.slice(at.from, at.to).replace(/\/\/.*$/gm, "");
	const open = block.indexOf("mixer(");
	const close = block.lastIndexOf(")");
	if (open < 0 || close < open) return void 0;
	const json = block.slice(open + 6, close).replace(/'([^'\n]*)'/g, "\"$1\"").replace(/([{,]\s*)([A-Za-z_]\w*|-?\d+)\s*:/g, "$1\"$2\":").replace(/([:,]\s*-?)\.(\d)/g, "$10.$2").replace(/,(\s*[}\]])/g, "$1").replace(/,\s*$/, "");
	try {
		return clean(JSON.parse(json));
	} catch {
		return;
	}
}
var literal = (v) => {
	if (typeof v === "string") return `'${v}'`;
	if (Array.isArray(v)) return `[${v.map(literal).join(", ")}]`;
	if (typeof v !== "object") return String(v);
	const body = Object.entries(v).map(([k, x]) => `${k}: ${literal(x)}`).join(", ");
	return body ? `{ ${body} }` : "{}";
};
function blockText(settings) {
	const lines = ["// ==== mixer (eq タブの操作。数値は手で書き換えてもよい) ====", "mixer({"];
	for (const o of Object.keys(settings).sort(keyOrder)) {
		const { eq, ...rest } = settings[o];
		const head = Object.entries(rest).map(([k, v]) => `${k}: ${literal(v)}`);
		if (!eq) lines.push(`  ${o}: { ${head.join(", ")} },`);
		else {
			lines.push(`  ${o}: { ${[...head, "eq: {"].join(", ")}`);
			for (const [band, entry] of Object.entries(eq)) lines.push(`    ${band}: ${literal(entry)},`);
			lines.push("  } },");
		}
	}
	lines.push("})", END_LINE);
	return lines.join("\n");
}
var blockLine = Decoration.line({ class: "code-block" });
/** Tint the lines of a block written by the app, so it stands apart from the hand-written code. */
function highlightBlock(view, find) {
	const plugin = ViewPlugin.fromClass(class {
		constructor(v) {
			this.decorations = this.build(v);
		}
		update(u) {
			if (u.docChanged) this.decorations = this.build(u.view);
		}
		build(v) {
			const b = new null();
			let at = null;
			try {
				at = find(v.state.doc.toString());
			} catch {}
			if (at) for (let pos = at.from; pos <= at.to;) {
				const line = v.state.doc.lineAt(pos);
				b.add(line.from, line.from, blockLine);
				pos = line.to + 1;
			}
			return b.finish();
		}
	}, { decorations: (p) => p.decorations });
	view.dispatch({ effects: StateEffect.appendConfig.of(plugin) });
}
var Mixer = class {
	constructor() {
		this.settings = {};
		this.pending = null;
		this.bypass = false;
		this.view = null;
		this.listeners = /* @__PURE__ */ new Set();
		this.masters = /* @__PURE__ */ new Map();
		this.dyn = {};
		this.muted = /* @__PURE__ */ new Set();
		this.soloed = /* @__PURE__ */ new Set();
		this.listening = null;
		this.firCache = /* @__PURE__ */ new Map();
		this.workletUrl = _worklet_default;
	}
	toggle(set, orbit) {
		if (!set.delete(orbit)) set.add(orbit);
		this.applyAll();
	}
	audible(orbit) {
		return orbit === "master" || !this.muted.has(orbit) && (!this.soloed.size || this.soloed.has(orbit));
	}
	listen(orbit, band, sidechain = false) {
		const next = band ? {
			orbit,
			band,
			sidechain
		} : null;
		if (JSON.stringify(next) === JSON.stringify(this.listening)) return;
		this.listening = next;
		this.applyAll();
	}
	/** view: the CodeMirror view of the editor. */
	init(view) {
		this.patchOutput();
		globalThis.mixer = (settings) => {
			this.pending = {
				...this.pending,
				...settings
			};
		};
		this.view = view;
		highlightBlock(view, findMixerBlock);
		let last = null;
		const read = (code) => {
			const at = findMixerBlock(code);
			const text = at ? code.slice(at.from, at.to) : null;
			if (text === last) return;
			const had = last !== null;
			last = text;
			if (text === null) {
				if (had) this.use({});
				return;
			}
			const parsed = parseBlock(code);
			if (parsed) this.use(parsed);
		};
		const watch = ViewPlugin.define(() => ({ update: (u) => u.docChanged && queueMicrotask(() => read(u.state.doc.toString())) }));
		view.dispatch({ effects: StateEffect.appendConfig.of(watch) });
		read(view.state.doc.toString());
	}
	beforeEval() {
		this.pending = null;
	}
	afterEval() {
		this.use(clean(this.pending ?? {}));
	}
	use(settings) {
		this.settings = settings;
		this.applyAll();
		for (const listener of this.listeners) listener();
	}
	get(orbit, key) {
		return this.settings[orbit]?.[key] ?? 0;
	}
	entry(orbit, band) {
		return this.settings[orbit]?.eq?.[band] ?? null;
	}
	/** Everything about one band; channel 1 is the right / side one of an L/R or M/S band. */
	band(orbit, band, channel = 0) {
		const entry = this.entry(orbit, band) ?? {};
		const mode = entry.ch ?? "st";
		const own = channel && mode !== "st" ? (mode === "ms" ? entry.s : entry.r) ?? {} : entry;
		const type = own.type ?? defaultType(band);
		return {
			on: !!this.entry(orbit, band) && !entry.off,
			type,
			f: own.f ?? defaultFreq(band),
			g: own.g ?? 0,
			q: own.q ?? defaultQ(type),
			mode,
			lin: !!entry.lin,
			dyn: entry.dyn && !entry.dyn.off ? {
				...DYN,
				...entry.dyn
			} : null
		};
	}
	/** Change the settings of one orbit (the code follows with writeCode). */
	change(orbit, edit) {
		const values = structuredClone(this.settings[orbit] ?? {});
		edit(values);
		this.settings = clean({
			...this.settings,
			[orbit]: values
		});
		this.applyAll();
	}
	set(orbit, key, value) {
		this.change(orbit, (v) => v[key] = value);
	}
	/** Change one band's entry; anything done to a band switches it on. */
	changeBand(orbit, band, edit) {
		this.change(orbit, (v) => {
			v.eq ??= {};
			const entry = v.eq[band] ??= {};
			delete entry.off;
			edit(entry);
		});
	}
	/** patch: type / f / g / q go to the channel, anything else to the band. */
	edit(orbit, band, patch, channel = 0) {
		this.changeBand(orbit, band, (entry) => {
			const other = channel && entry.ch ? entry[entry.ch === "ms" ? "s" : "r"] ??= {} : null;
			for (const [key, value] of Object.entries(patch)) {
				const to = other && [
					"type",
					"f",
					"g",
					"q"
				].includes(key) ? other : entry;
				to[key] = value;
			}
			if (patch.lin && entry.dyn) entry.dyn.off = true;
		});
	}
	switchBand(orbit, band, on = !this.band(orbit, band).on) {
		this.changeBand(orbit, band, (entry) => {
			if (!on) entry.off = true;
		});
	}
	/** 'st', 'lr' or 'ms'; the second channel starts as a copy of the first. */
	setMode(orbit, band, mode) {
		const { type, f, g, q } = this.band(orbit, band);
		this.changeBand(orbit, band, (entry) => {
			delete entry.s;
			delete entry.r;
			if (mode === "st") delete entry.ch;
			else {
				entry.ch = mode;
				entry[mode === "ms" ? "s" : "r"] = {
					type,
					f,
					g,
					q
				};
			}
		});
	}
	/** patch: values of the dynamic section, null to switch it off (they are kept). */
	setDyn(orbit, band, patch) {
		this.changeBand(orbit, band, (entry) => {
			if (patch === null) {
				if (entry.dyn) entry.dyn.off = true;
				return;
			}
			entry.dyn = {
				...entry.dyn,
				...patch
			};
			for (const k of Object.keys(entry.dyn)) if (entry.dyn[k] === void 0) delete entry.dyn[k];
			delete entry.dyn.off;
			delete entry.lin;
		});
	}
	resetEq(orbit) {
		this.change(orbit, (v) => delete v.eq);
	}
	/** Rewrite the block with the current settings, as one undoable edit. */
	writeCode() {
		const view = this.view;
		const code = view.state.doc.toString();
		const at = findMixerBlock(code);
		const empty = !Object.keys(this.settings).length;
		let change;
		if (at && empty) {
			const rest = /^\n{0,2}/.exec(code.slice(at.to))[0].length;
			change = {
				from: at.from,
				to: at.to + rest,
				insert: ""
			};
		} else if (at) change = {
			from: at.from,
			to: at.to,
			insert: blockText(this.settings)
		};
		else if (!empty) change = {
			from: 0,
			insert: blockText(this.settings) + "\n\n"
		};
		else return;
		if (code.slice(change.from, change.to ?? change.from) !== change.insert) view.dispatch({ changes: change });
	}
	/** Samples every orbit is late by, because of linear-phase bands on any of them. */
	orbitLatency() {
		return Object.entries(this.settings).some(([o, v]) => o !== "master" && linearIn(v)) ? LIN_DELAY : 0;
	}
	/** The same of the master's own EQ. */
	masterLatency() {
		return linearIn(this.settings["master"]) ? LIN_DELAY : 0;
	}
	/** Samples everything that is heard is late by. */
	latencySamples() {
		return this.orbitLatency() + this.masterLatency();
	}
	/** What the worklet of an orbit needs. */
	config(orbit, ctx) {
		const shape = ({ type, f, g, q }) => ({
			type,
			f,
			g,
			q
		});
		const bands = Array.from({ length: 8 }, (_, i) => {
			const a = this.band(orbit, i + 1);
			if (!a.on) return null;
			const second = a.mode === "st" ? a : this.band(orbit, i + 1, 1);
			const sc = orbit === "master" || a.dyn?.sc === orbit ? 0 : a.dyn?.sc;
			const dyn = a.lin || isCut(a.type) || !a.dyn ? null : {
				...a.dyn,
				sc
			};
			return {
				mode: a.mode,
				lin: a.lin,
				dyn,
				ch: [shape(a), shape(second)]
			};
		});
		let listen = null;
		const l = this.listening;
		if (l && l.orbit === orbit && ctx instanceof AudioContext) {
			const b = this.band(orbit, l.band);
			const low = b.type === "lowshelf" || isCut(b.type) && l.band === 1;
			const high = b.type === "highshelf" || isCut(b.type) && l.band !== 1;
			const type = low ? "lowpass" : high ? "highpass" : "bandpass";
			listen = {
				type,
				f: l.sidechain && b.dyn?.scf || b.f,
				q: type === "bandpass" ? l.sidechain && b.dyn?.scq || b.q : Math.SQRT1_2,
				source: l.sidechain && b.dyn?.sc ? l.band : 0
			};
		}
		return {
			bands,
			latency: orbit === "master" ? this.masterLatency() : this.orbitLatency(),
			listen
		};
	}
	/** The FIRs only when the linear bands changed (they take a moment to compute). */
	withFirs(strip, config) {
		const linear = config.bands.map((b) => b?.lin ? b : null);
		const sr = strip.input.context.sampleRate;
		const key = linear.some(Boolean) ? JSON.stringify([linear, sr]) : "";
		if (key === strip.firKey) return config;
		strip.firKey = key;
		if (!key) return {
			...config,
			firs: null
		};
		let firs = this.firCache.get(key);
		if (!firs) {
			if (this.firCache.size > 30) this.firCache.clear();
			this.firCache.set(key, firs = linearFirs(linear, sr));
		}
		return {
			...config,
			firs
		};
	}
	applyAll() {
		const c = getSuperdoughAudioController$1();
		for (const [n, orbit] of Object.entries(c.nodes)) if (orbit.strip) this.apply(orbit.strip, Number(n));
		for (const [ctx, strip] of this.masters) if (ctx.state === "closed") this.masters.delete(ctx);
		else this.apply(strip, MASTER);
		this.wire(c);
	}
	apply(strip, orbit, immediate = false) {
		const ctx = strip.input.context;
		const set = (param, v) => immediate ? param.value = v : param.setTargetAtTime(v, ctx.currentTime, .015);
		if (!strip.eq) this.addEq(strip, orbit);
		else {
			const config = this.config(orbit, ctx);
			const sent = JSON.stringify(config);
			if (sent !== strip.sent) {
				strip.sent = sent;
				strip.eq.port.postMessage(this.withFirs(strip, config));
			}
		}
		set(strip.volume.gain, 10 ** (this.get(orbit, "vol") / 20));
		const pan = this.get(orbit, "pan");
		set(strip.left.gain, pan > 0 ? Math.cos(pan * Math.PI / 2) : 1);
		set(strip.right.gain, pan < 0 ? Math.cos(-pan * Math.PI / 2) : 1);
		set(strip.output.gain, ctx instanceof AudioContext && !this.audible(orbit) ? 0 : 1);
	}
	/** input -> EQ -> volume. Without the worklet (still loading) the sound goes straight on. */
	addEq(strip, orbit) {
		const ctx = strip.input.context;
		const config = this.config(orbit, ctx);
		strip.firKey = "";
		try {
			strip.eq = new AudioWorkletNode(ctx, "studio-eq", {
				numberOfInputs: 9,
				numberOfOutputs: 1,
				outputChannelCount: [2],
				channelCount: 2,
				channelCountMode: "explicit",
				processorOptions: { config: this.withFirs(strip, config) }
			});
		} catch {
			if (ctx instanceof AudioContext && !strip.loading) {
				strip.loading = true;
				ctx.audioWorklet.addModule(_worklet_default).then(() => this.applyAll(), (e) => console.warn("eq worklet", e));
			}
			return;
		}
		strip.sent = JSON.stringify(config);
		strip.eq.port.onmessage = (e) => this.dyn[orbit] = e.data.dyn;
		strip.input.disconnect(strip.volume);
		strip.input.connect(strip.eq, 0, 0);
		strip.eq.connect(strip.volume);
	}
	/** Side-chains: the signal of another orbit (before its own EQ) into a band's input. */
	wire(controller) {
		for (const [n, { strip }] of Object.entries(controller.nodes)) {
			if (!strip?.eq) continue;
			for (let band = 1; band <= 8; band++) {
				const b = this.band(Number(n), band);
				const sc = b.on && b.dyn?.sc !== Number(n) ? b.dyn?.sc : 0;
				const source = sc && controller.nodes[sc]?.strip?.input || null;
				const old = strip.wired[band] ?? null;
				if (source === old) continue;
				old?.disconnect(strip.eq, 0, band);
				source?.connect(strip.eq, 0, band);
				strip.wired[band] = source;
			}
		}
	}
	makeStrip(ctx, orbit) {
		const stereo = () => new GainNode(ctx, {
			channelCount: 2,
			channelCountMode: "explicit"
		});
		const input = stereo();
		const volume = stereo();
		const splitter = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
		const left = new GainNode(ctx);
		const right = new GainNode(ctx);
		const merger = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
		const output = new GainNode(ctx);
		input.connect(volume).connect(splitter);
		splitter.connect(left, 0).connect(merger, 0, 0);
		splitter.connect(right, 1).connect(merger, 0, 1);
		merger.connect(output);
		const strip = {
			input,
			eq: null,
			volume,
			left,
			right,
			output,
			wired: {}
		};
		this.apply(strip, orbit, true);
		return strip;
	}
	/** Every orbit superdough creates from now on gets a strip before the output. */
	patchOutput() {
		const first = getSuperdoughAudioController$1();
		const proto = first.constructor.prototype;
		first.output.disconnect();
		setSuperdoughAudioController(null);
		const getOrbit = proto.getOrbit;
		const mixer = this;
		proto.getOrbit = function(n, channels) {
			const created = this.nodes[n] == null;
			const orbit = getOrbit.call(this, n, channels);
			if (created && !mixer.bypass) {
				const strip = mixer.makeStrip(this.audioContext, Number(n));
				orbit.output.disconnect();
				orbit.output.connect(strip.input);
				this.output.connectToDestination(strip.output, channels);
				orbit.strip = strip;
				mixer.wire(this);
			}
			return orbit;
		};
	}
};
var mixer = new Mixer();
// ext/studioMixer.js
if (!globalThis.mixer) install();
function install() {
	const routed = /* @__PURE__ */ new WeakSet();
	function routeMaster(output) {
		const sum = output?.destinationGain;
		if (!sum || routed.has(sum) || !mixer.settings["master"]) return;
		const ctx = output.audioContext;
		const strip = mixer.makeStrip(ctx, MASTER);
		mixer.masters.set(ctx, strip);
		sum.disconnect(ctx.destination);
		sum.connect(strip.input);
		strip.output.connect(ctx.destination);
		routed.add(sum);
	}
	const proto = getSuperdoughAudioController().output.constructor.prototype;
	const initialize = proto.initializeAudio;
	proto.initializeAudio = function() {
		initialize.call(this);
		routeMaster(this);
	};
	mixer.patchOutput();
	mixer.listeners.add(() => routeMaster(getSuperdoughAudioController().output));
	let collecting = false;
	globalThis.mixer = (settings) => {
		mixer.pending = {
			...mixer.pending,
			...settings
		};
		if (!collecting) mixer.afterEval();
	};
	const repl = globalThis.strudelMirror?.repl;
	if (repl) {
		const evaluate = repl.evaluate;
		repl.evaluate = async function(...args) {
			mixer.beforeEval();
			collecting = true;
			try {
				const pattern = await evaluate.apply(this, args);
				if (pattern) mixer.afterEval();
				return pattern;
			} finally {
				collecting = false;
			}
		};
	}
}
