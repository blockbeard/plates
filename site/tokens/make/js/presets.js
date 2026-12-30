// Token styles and presets. A style is everything that isn't the crop: shape, border, frame,
// restyle, background and export size. A preset is a named style; one per game.

export const INK = '#1c1814', BONE = '#f6efe2';

export const DEFAULT_STYLE = Object.freeze({
  shape: 'circle',
  border: { style: 'solid', width: 5, colour: INK, innerWidth: 1.5, innerColour: '#c9a556' },
  frame: { id: null, adjust: 0 },
  restyle: {
    levels: 0, contrast: 0, saturation: 0,
    map: 'none', dark: INK, mid: '#8a6a3a', light: BONE, mapStrength: 1,
    posterize: 0, ink: 0, inkDark: INK, inkLight: BONE,
    grain: 0, outline: 0, outlineColour: INK,
  },
  background: { mode: 'none', colour: '#2b2621' },
  size: 400,
});

// A colour map built from four colours: how Custom works on the ready-made sets, and the two
// coloured presets here.
export const customStyle = ({ dark, mid, light, ring }) => ({
  border: { style: 'double', width: 6, colour: dark, innerWidth: 2, innerColour: ring },
  restyle: { levels: 1, contrast: 0.08, map: 'tri', dark, mid, light } });
export const PALETTES = [
  { id: 'crystal-haze', name: 'Crystal haze', dark: '#1c0f33', mid: '#7a55b8', light: '#efe4fb', ring: '#c8a8f0' },
  { id: 'old-brass', name: 'Old brass', dark: '#1f1610', mid: '#9a7440', light: '#f3e7cc', ring: '#c9a556' },
  { id: 'deep-sea', name: 'Deep sea', dark: '#0b1f2e', mid: '#3f7f94', light: '#e2f1f0', ring: '#8cc7cf' },
  { id: 'old-forest', name: 'Old forest', dark: '#14211a', mid: '#5d7f52', light: '#eef0da', ring: '#a9bf7a' },
  { id: 'embers', name: 'Embers', dark: '#2a0f0c', mid: '#b04a2c', light: '#fbe6cd', ring: '#e8964e' },
];

// Shipped presets carry generic names; what a GM calls their own is up to them. Those with a note
// are the looks offered on the ready-made sets. The first keeps the id it had as "Plain black",
// because visitors' browsers have saved it.
export const SHIPPED = [
  { id: 'plain-black', name: 'Original art', note: 'Each picture in its own colours', style: {} },
  { id: 'vivid', name: 'Vivid', note: 'Its own colours, turned up', style: {
    restyle: { levels: 0.6, saturation: 0.7, contrast: 0.06 } } },
  { id: 'black-and-white', name: 'Black and white', note: 'A matching set in clean greys', style: {
    border: { colour: '#000000' }, restyle: { levels: 1, contrast: 0.12, map: 'mono' } } },
  { id: 'ink-and-bone', name: 'Ink and bone', note: 'A matching set in soft black on cream', style: {
    border: { width: 6 },
    restyle: { levels: 1, contrast: 0.12, map: 'duo', dark: '#141110', light: '#efe6d4' } } },
  { id: 'woodcut', name: 'Woodcut', note: 'A matching set in solid black, no greys', style: {
    border: { width: 7 },
    restyle: { levels: 1, ink: 0.5 }, background: { mode: 'fill', colour: BONE } } },
  ...PALETTES.slice(0, 2).map(p => ({ id: p.id, name: p.name, style: customStyle(p) })),
];

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v) ? Math.min(Math.max(v, lo), hi) : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);
export const isColour = v => typeof v === 'string' && HEX.test(v);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// Anything in, a complete and valid style out: imported files and old saves can't break the page.
export function normaliseStyle(input) {
  const s = obj(input), D = DEFAULT_STYLE;
  const b = obj(s.border), f = obj(s.frame), r = obj(s.restyle), g = obj(s.background);
  const R = D.restyle;
  return {
    shape: pick(s.shape, ['circle', 'square'], D.shape),
    border: {
      style: pick(b.style, ['none', 'solid', 'double'], D.border.style),
      width: num(b.width, 0, 25, D.border.width),
      colour: hex(b.colour, D.border.colour),
      innerWidth: num(b.innerWidth, 0, 15, D.border.innerWidth),
      innerColour: hex(b.innerColour, D.border.innerColour),
    },
    frame: {
      id: typeof f.id === 'string' && f.id.length <= 64 ? f.id : null,
      adjust: num(f.adjust, -0.3, 0.3, 0),
    },
    restyle: {
      levels: num(r.levels, 0, 1, R.levels),
      contrast: num(r.contrast, -0.6, 0.6, R.contrast),
      saturation: num(r.saturation, -1, 1, R.saturation),
      map: pick(r.map, ['none', 'mono', 'duo', 'tri'], R.map),
      dark: hex(r.dark, R.dark), mid: hex(r.mid, R.mid), light: hex(r.light, R.light),
      mapStrength: num(r.mapStrength, 0, 1, R.mapStrength),
      posterize: pick(r.posterize, [0, 2, 3, 4, 5, 6, 8], R.posterize),
      ink: num(r.ink, 0, 0.95, R.ink),
      inkDark: hex(r.inkDark, R.inkDark), inkLight: hex(r.inkLight, R.inkLight),
      grain: num(r.grain, 0, 1, R.grain),
      outline: num(r.outline, 0, 12, R.outline),
      outlineColour: hex(r.outlineColour, R.outlineColour),
    },
    background: { mode: pick(g.mode, ['none', 'fill'], D.background.mode), colour: hex(g.colour, D.background.colour) },
    size: pick(s.size, [256, 280, 400, 512, 1024], D.size),
  };
}

export const shippedStyle = p => normaliseStyle(merge(DEFAULT_STYLE, p.style));

function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(obj(b))) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(obj(a[k]), v) : v;
  return out;
}

export const sameStyle = (a, b) => JSON.stringify(normaliseStyle(a)) === JSON.stringify(normaliseStyle(b));

// The file a GM hands to another GM: the style, plus the custom frame's image inside it.
export function presetFile(name, style, frame) {
  const out = { format: 'plates-token-preset', version: 1, name: String(name).slice(0, 80), style: normaliseStyle(style) };
  if (frame) out.frame = { name: String(frame.name).slice(0, 80), image: frame.image };
  return out;
}

const IMAGE_URL = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/;

// Returns {name, style, frame|null} or throws with a reason a person can read.
export function readPresetFile(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('That file isn’t a preset (not JSON).'); }
  if (!j || j.format !== 'plates-token-preset') throw new Error('That file isn’t a token preset.');
  if (j.version !== 1) throw new Error('That preset was made by a newer version of this page.');
  const name = typeof j.name === 'string' && j.name.trim() ? j.name.trim().slice(0, 80) : 'Imported preset';
  let frame = null;
  if (j.frame) {
    if (typeof j.frame.image !== 'string' || !IMAGE_URL.test(j.frame.image) || j.frame.image.length > 12e6)
      throw new Error('The preset’s frame image is missing or not a PNG or WebP.');
    frame = { name: typeof j.frame.name === 'string' ? j.frame.name.slice(0, 80) : name + ' frame', image: j.frame.image };
  }
  return { name, style: normaliseStyle(j.style), frame };
}
