// Pixel work for the token maker. Pure functions over ImageData-like objects
// ({data: Uint8ClampedArray, width, height}), so they run in the browser and in node's tests.

export const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function hexRgb(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h || ''));
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// A small seeded generator, so grain looks the same on every render of a token.
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Colour stops for the colour map, dark to light.
export function mapStops(rs) {
  if (rs.map === 'mono') return [[0, 0, 0], [255, 255, 255]];
  if (rs.map === 'duo') return [hexRgb(rs.dark), hexRgb(rs.light)];
  if (rs.map === 'tri') return [hexRgb(rs.dark), hexRgb(rs.mid), hexRgb(rs.light)];
  return null;
}

function sample(stops, k) {
  const seg = stops.length - 1, x = Math.min(Math.max(k, 0), 1) * seg;
  const i = Math.min(Math.floor(x), seg - 1), f = x - i, a = stops[i], b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

// Brightness of the darkest and lightest 1% of visible pixels.
export function levelsRange(d) {
  const hist = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 16) continue;
    hist[Math.round(lum(d[i], d[i + 1], d[i + 2]))]++; n++;
  }
  if (n < 16) return null;
  const cut = n * 0.01;
  let lo = 0, hi = 255, acc = 0;
  for (; lo < 255; lo++) { acc += hist[lo]; if (acc > cut) break; }
  acc = 0;
  for (; hi > 0; hi--) { acc += hist[hi]; if (acc > cut) break; }
  return hi - lo >= 8 ? [lo, hi] : null;
}

// The restyle stack, in a fixed order: levels, contrast, saturation, colour map, posterise,
// ink, grain. Every step works only on visible pixels; transparency is left alone.
export function restyle(img, rs, seed = 1) {
  const d = img.data;
  const lv = rs.levels > 0 ? levelsRange(d) : null;
  const con = 1 + (rs.contrast || 0);
  const sat = rs.saturation || 0;
  const stops = mapStops(rs);
  const post = rs.posterize >= 2 ? rs.posterize - 1 : 0;
  const ink = rs.ink > 0 ? rs.ink * 255 : 0;
  const inkDark = hexRgb(rs.inkDark), inkLight = hexRgb(rs.inkLight);
  const grain = (rs.grain || 0) * 64;
  const rand = grain ? rng(seed) : null;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (lv) {
      const k = 255 / (lv[1] - lv[0]), t = rs.levels;
      r += ((r - lv[0]) * k - r) * t; g += ((g - lv[0]) * k - g) * t; b += ((b - lv[0]) * k - b) * t;
    }
    if (con !== 1) { r = (r - 128) * con + 128; g = (g - 128) * con + 128; b = (b - 128) * con + 128; }
    if (sat) {
      const y = lum(r, g, b), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      // above zero it's vibrance: faint colour is lifted most, strong colour barely moves
      const k = sat > 0 ? 1 + sat * 1.6 * (1 - Math.min(Math.max((mx - mn) / 255, 0), 1)) : 1 + sat;
      r = y + (r - y) * k; g = y + (g - y) * k; b = y + (b - y) * k;
    }
    if (stops) {
      const c = sample(stops, lum(r, g, b) / 255);
      const t = rs.mapStrength ?? 1;
      r += (c[0] - r) * t; g += (c[1] - g) * t; b += (c[2] - b) * t;
    }
    if (post) {
      const q = 255 / post;
      r = Math.round(Math.min(Math.max(r, 0), 255) / q) * q;
      g = Math.round(Math.min(Math.max(g, 0), 255) / q) * q;
      b = Math.round(Math.min(Math.max(b, 0), 255) / q) * q;
    }
    if (ink) {
      const c = lum(r, g, b) < ink ? inkDark : inkLight;
      r = c[0]; g = c[1]; b = c[2];
    }
    if (rand) { const n = (rand() - 0.5) * grain; r += n; g += n; b += n; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  return img;
}

// "Remove paper": light, near-neutral pixels joined to the edge of the picture become
// transparent. A flood fill from the edges, so white inside the figure (eyes, highlights,
// a white beard) stays. threshold is a brightness from 0 to 1; softness feathers the edge.
export function removePaper(img, threshold = 0.86, softness = 0.08) {
  const { data: d, width: w, height: h } = img, n = w * h;
  const T = threshold * 255, S = Math.max(softness * 255, 1);
  const paper = new Uint8Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (d[i + 3] < 16) { paper[p] = 1; continue; }
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum(r, g, b) >= T && chroma <= 48) paper[p] = 1;
  }
  const seen = new Uint8Array(n), queue = new Int32Array(n);
  let head = 0, tail = 0;
  const push = p => { if (paper[p] && !seen[p]) { seen[p] = 1; queue[tail++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (head < tail) {
    const p = queue[head++], x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < n - w) push(p + w);
  }
  for (let p = 0; p < n; p++) if (seen[p]) d[p * 4 + 3] = 0;
  // feather: a kept pixel next to removed paper fades by how close it is to paper-light
  for (let p = 0; p < n; p++) {
    if (seen[p]) continue;
    const x = p % w;
    const edge = (x > 0 && seen[p - 1]) || (x < w - 1 && seen[p + 1]) || (p >= w && seen[p - w]) || (p < n - w && seen[p + w]);
    if (!edge) continue;
    const i = p * 4, y = lum(d[i], d[i + 1], d[i + 2]);
    if (y > T - S) d[i + 3] = Math.round(d[i + 3] * Math.min(Math.max((T - y) / S, 0), 1));
  }
  return img;
}

export function hasTransparency(img) {
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

// Distance from every pixel to the nearest visible pixel (alpha > 32), by a two-pass
// 3-4 chamfer; units are pixels, roughly.
export function distanceToFigure(img) {
  const { data: d, width: w, height: h } = img, INF = 1e9;
  const dist = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) dist[p] = d[p * 4 + 3] > 32 ? 0 : INF;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; let v = dist[p];
    if (v === 0) continue;
    if (x > 0) v = Math.min(v, dist[p - 1] + 3);
    if (y > 0) {
      v = Math.min(v, dist[p - w] + 3);
      if (x > 0) v = Math.min(v, dist[p - w - 1] + 4);
      if (x < w - 1) v = Math.min(v, dist[p - w + 1] + 4);
    }
    dist[p] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x; let v = dist[p];
    if (v === 0) continue;
    if (x < w - 1) v = Math.min(v, dist[p + 1] + 3);
    if (y < h - 1) {
      v = Math.min(v, dist[p + w] + 3);
      if (x < w - 1) v = Math.min(v, dist[p + w + 1] + 4);
      if (x > 0) v = Math.min(v, dist[p + w - 1] + 4);
    }
    dist[p] = v;
  }
  for (let p = 0; p < w * h; p++) dist[p] /= 3;
  return dist;
}

// A coloured outline around the figure, laid under it. Only means something when the art
// has transparency (paper removed, or a cut-out PNG).
export function outline(img, width, colour) {
  if (!(width > 0)) return img;
  const d = img.data, dist = distanceToFigure(img), [cr, cg, cb] = hexRgb(colour);
  for (let p = 0, i = 0; p < dist.length; p++, i += 4) {
    const cover = Math.min(Math.max(width + 1 - dist[p], 0), 1);
    if (cover === 0) continue;
    const a = d[i + 3] / 255, oa = cover * (1 - a), out = a + oa;
    if (out === 0) continue;
    d[i] = (d[i] * a + cr * oa) / out;
    d[i + 1] = (d[i + 1] * a + cg * oa) / out;
    d[i + 2] = (d[i + 2] * a + cb * oa) / out;
    d[i + 3] = out * 255;
  }
  return img;
}
