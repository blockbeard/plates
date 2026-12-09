// Custom frames: a PNG laid over the token, with a transparent hole in the middle where the
// art shows. findHole measures that hole from the frame's alpha channel.

// alpha: Uint8 array of the frame's alpha, row by row. Returns the hole's radius as a
// fraction of half the frame's shorter side, or null if the centre isn't transparent.
export function findHole(alpha, w, h, opaque = 128) {
  const cx = (w - 1) / 2, cy = (h - 1) / 2, half = Math.min(w, h) / 2;
  const at = (x, y) => alpha[Math.round(y) * w + Math.round(x)];
  if (at(cx, cy) >= opaque) return null;
  const rays = 72, found = [];
  for (let k = 0; k < rays; k++) {
    const a = (k / rays) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let r = 0;
    for (; r < half; r += 0.5) {
      const x = cx + dx * r, y = cy + dy * r;
      if (x < 0 || y < 0 || x > w - 1 || y > h - 1 || at(x, y) >= opaque) break;
    }
    found.push(r);
  }
  found.sort((a, b) => a - b);
  // the median ray, so a few gaps in an ornate frame don't throw it off
  return Math.min(found[rays >> 1] / half, 1);
}

export function alphaOf(imageData) {
  const d = imageData.data, a = new Uint8Array(d.length / 4);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return a;
}
