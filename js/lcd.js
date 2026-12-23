// A character LCD, drawn dot by dot. Same 5x8 cells as an HD44780, and the
// dots fade slowly on purpose, because the real ones smear.

// 5 column bytes per glyph, ascii 0x20 to 0x7e, low bit at the top.
const HEX =
  '0000000000' + '00005f0000' + '0007000700' + '147f147f14' + '242a7f2a12' + '2313086462' + '3649562050' + '0008070300' +
  '001c224100' + '0041221c00' + '2a1c7f1c2a' + '08083e0808' + '0080703000' + '0808080808' + '0000606000' + '2010080402' +
  '3e5149453e' + '00427f4000' + '7249494946' + '2141494d33' + '1814127f10' + '2745454539' + '3c4a494931' + '4121110907' +
  '3649494936' + '464949291e' + '0000140000' + '0040340000' + '0008142241' + '1414141414' + '0041221408' + '0201590906' +
  '3e415d594e' + '7c1211127c' + '7f49494936' + '3e41414122' + '7f4141413e' + '7f49494941' + '7f09090901' + '3e41415173' +
  '7f0808087f' + '00417f4100' + '2040413f01' + '7f08142241' + '7f40404040' + '7f021c027f' + '7f0408107f' + '3e4141413e' +
  '7f09090906' + '3e4151215e' + '7f09192946' + '2649494932' + '03017f0103' + '3f4040403f' + '1f2040201f' + '3f4038403f' +
  '6314081463' + '0304780403' + '6159494d43' + '007f414141' + '0204081020' + '004141417f' + '0402010204' + '4040404040' +
  '0003070800' + '2054547840' + '7f28444438' + '3844444428' + '384444287f' + '3854545418' + '00087e0902' + '18a4a49c78' +
  '7f08040478' + '00447d4000' + '2040403d00' + '7f10284400' + '00417f4000' + '7c04780478' + '7c08040478' + '3844444438' +
  'fc18242418' + '18242418fc' + '7c08040408' + '4854545424' + '04043f4424' + '3c4040207c' + '1c2040201c' + '3c4030403c' +
  '4428102844' + '4c9090907c' + '4464544c44' + '0008364100' + '0000770000' + '0041360800' + '0201020402';
const BANANA = [0x40, 0xe0, 0x70, 0x3e, 0x03];
const BLOCK = [255, 255, 255, 255, 255];

function glyph(ch) {
  if (ch === '🍌') return BANANA;
  if (ch === '█') return BLOCK;
  const i = ch.charCodeAt(0) - 32;
  const n = i >= 0 && i < 95 ? i : 31; // anything it can't draw is a "?"
  return [0, 2, 4, 6, 8].map((o) => parseInt(HEX.substr(n * 10 + o, 2), 16));
}

/** Break text into lines that fit, the way you'd do it by hand. */
export function wrap(text, cols) {
  const out = [];
  let line = '';
  for (let word of text.split(/\s+/)) {
    while ([...word].length > cols) {
      if (line) { out.push(line); line = ''; }
      out.push([...word].slice(0, cols).join(''));
      word = [...word].slice(cols).join('');
    }
    const next = line ? `${line} ${word}` : word;
    if ([...next].length > cols) { out.push(line); line = word; } else line = next;
  }
  out.push(line);
  return out;
}

export class LCD {
  constructor(canvas, { cols, rows, still = false, maxH }) {
    this.cv = canvas;
    this.cx = canvas.getContext('2d');
    this.still = still;
    this.maxH = maxH;
    this.contrast = 0.82;
    this.resizeTo(cols, rows);
    new ResizeObserver(() => this.fit()).observe(canvas.parentElement);
  }

  resizeTo(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    const n = cols * 5 * rows * 8;
    this.want = new Float32Array(n);
    this.have = new Float32Array(n);
    this.fit();
  }

  fit() {
    const box = this.cv.parentElement;
    const s = getComputedStyle(box);
    const w = box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const uw = this.cols * 6 - 1;
    const uh = this.rows * 9 - 1;
    const u = Math.min(w / uw, this.maxH ? this.maxH() / uh : Infinity);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    // whole device pixels per dot, otherwise the grid shimmers
    this.u = Math.max(1, Math.floor(u * dpr));
    this.cv.width = this.u * uw;
    this.cv.height = this.u * uh;
    this.cv.style.width = `${this.cv.width / dpr}px`;
    this.cv.style.height = `${this.cv.height / dpr}px`;
    this.dpr = dpr;
    this.paint();
  }

  row(r, text) {
    const chars = [...text.padEnd(this.cols)].slice(0, this.cols);
    chars.forEach((ch, c) => {
      const g = glyph(ch);
      for (let x = 0; x < 5; x++) for (let y = 0; y < 8; y++) {
        this.want[this.at(c * 5 + x, r * 8 + y)] = (g[x] >> y) & 1;
      }
    });
    this.wake();
  }

  at(x, y) { return y * this.cols * 5 + x; }

  /** Press on the glass: dots near the pointer light up, then smear away. */
  touch(ev) {
    const b = this.cv.getBoundingClientRect();
    const px = ((ev.clientX - b.left) * this.dpr) / this.u;
    const py = ((ev.clientY - b.top) * this.dpr) / this.u;
    const R = 3.4;
    for (let y = 0; y < this.rows * 8; y++) for (let x = 0; x < this.cols * 5; x++) {
      const d = Math.hypot(x + Math.floor(x / 5) + 0.5 - px, y + Math.floor(y / 8) + 0.5 - py);
      if (d < R) {
        const i = this.at(x, y);
        this.have[i] = Math.max(this.have[i], 1 - d / R * 0.6);
      }
    }
    this.wake();
  }

  wake() {
    if (this.still) { this.have.set(this.want); this.paint(); return; }
    if (this.raf) return;
    const step = () => {
      let busy = false;
      for (let i = 0; i < this.want.length; i++) {
        const d = this.want[i] - this.have[i];
        if (Math.abs(d) < 0.02) { this.have[i] = this.want[i]; continue; }
        this.have[i] += d * (d > 0 ? 0.3 : 0.13);
        busy = true;
      }
      this.paint();
      this.raf = busy ? requestAnimationFrame(step) : 0;
    };
    this.raf = requestAnimationFrame(step);
  }

  paint() {
    const { cx, u } = this;
    const gap = u > 3 ? Math.max(1, Math.round(u * 0.12)) : 0;
    const k = this.contrast;
    // dots that are "off" still show a bit, more so if you crank the contrast
    const off = Math.max(0, (k - 0.35) * 0.3);
    const lit = Math.min(1, k * 1.25);
    cx.clearRect(0, 0, this.cv.width, this.cv.height);
    const W = this.cols * 5;
    for (let y = 0; y < this.rows * 8; y++) for (let x = 0; x < W; x++) {
      const v = this.have[y * W + x];
      const X = (x + Math.floor(x / 5)) * u;
      const Y = (y + Math.floor(y / 8)) * u;
      cx.fillStyle = `rgba(5,8,90,${off * (1 - v)})`;
      cx.fillRect(X, Y, u - gap, u - gap);
      if (v > 0.02) {
        cx.fillStyle = `rgba(246,250,255,${v * lit})`;
        cx.fillRect(X, Y, u - gap, u - gap);
      }
    }
  }
}
