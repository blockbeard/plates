// Drawing a token: crop the art into the shape, restyle it, add the border or frame.

import { restyle, outline } from './pixels.js';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

// Total border width in token pixels, for a token of radius R.
export function borderWidth(style, R) {
  const b = style.border;
  if (b.style === 'none') return 0;
  return (b.width + (b.style === 'double' ? b.innerWidth : 0)) / 100 * R;
}

// Radius of the area the art shows in. A frame replaces the border.
export function innerRadius(style, R, frame) {
  if (frame) return Math.max(frame.hole * R * (1 + style.frame.adjust), 1);
  return Math.max(R - borderWidth(style, R), 1);
}

// Token pixels per source pixel: at zoom 1 the art just covers the inner area.
export function pixelScale(style, R, frame, src, zoom) {
  return (2 * innerRadius(style, R, frame) / Math.min(src.width, src.height)) * zoom;
}

function shapePath(ctx, shape, cx, r) {
  ctx.beginPath();
  if (shape === 'square') ctx.rect(cx - r, cx - r, 2 * r, 2 * r);
  else ctx.arc(cx, cx, r, 0, Math.PI * 2);
}

const restyleActive = r => r.levels > 0 || r.contrast !== 0 || r.saturation !== 0 || r.map !== 'none' ||
  r.posterize >= 2 || r.ink > 0 || r.grain > 0 || r.outline > 0;

// src: a canvas of the art (paper already removed if asked for). crop: {x, y} the point of
// the art (0 to 1) at the token's centre, zoom, rot in degrees. frame: {img, hole} or null.
export function renderToken({ size, src, crop, style, frame = null, seed = 1 }) {
  const R = size / 2, inner = innerRadius(style, R, frame);
  const art = makeCanvas(size, size), a = art.getContext('2d', { willReadFrequently: true });
  if (src) {
    const ps = pixelScale(style, R, frame, src, crop.zoom);
    a.imageSmoothingEnabled = true; a.imageSmoothingQuality = 'high';
    a.save();
    a.translate(R, R); a.rotate(crop.rot * Math.PI / 180); a.scale(ps, ps);
    a.drawImage(src, -crop.x * src.width, -crop.y * src.height);
    a.restore();
    if (restyleActive(style.restyle)) {
      const img = a.getImageData(0, 0, size, size);
      restyle(img, style.restyle, seed);
      if (style.restyle.outline > 0) outline(img, style.restyle.outline * size / 400, style.restyle.outlineColour);
      a.putImageData(img, 0, 0);
    }
    // keep only what's inside the shape; a hair over, so the border covers the seam
    a.globalCompositeOperation = 'destination-in';
    shapePath(a, style.shape, R, Math.min(inner + 0.75, R));
    a.fill();
  }
  const out = makeCanvas(size, size), o = out.getContext('2d');
  if (style.background.mode === 'fill') {
    o.fillStyle = style.background.colour;
    shapePath(o, style.shape, R, Math.min(inner + 0.75, R));
    o.fill();
  }
  o.drawImage(art, 0, 0);
  if (frame) {
    const fw = frame.img.naturalWidth || frame.img.width, fh = frame.img.naturalHeight || frame.img.height;
    const k = size / Math.min(fw, fh);
    o.drawImage(frame.img, R - fw * k / 2, R - fh * k / 2, fw * k, fh * k);
  } else if (style.border.style !== 'none') {
    const b = style.border, w1 = b.width / 100 * R, w2 = b.innerWidth / 100 * R;
    ring(o, style.shape, R, R - w1 / 2, w1, b.colour);
    if (b.style === 'double' && w2 > 0) ring(o, style.shape, R, R - w1 - w2 / 2, w2 + 0.5, b.innerColour);
  }
  return out;
}

function ring(ctx, shape, c, r, width, colour) {
  if (width <= 0) return;
  ctx.lineWidth = width; ctx.strokeStyle = colour;
  shapePath(ctx, shape, c, r);
  ctx.stroke();
}
