// Text written into a token PNG made from a picture on this site: what the picture is, who made it, where it
// came from. iTXt chunks (UTF-8, uncompressed) straight after IHDR, so any PNG reader shows them
// (exiftool, Preview's inspector, GIMP). Tokens from the visitor's own art get none.
import { crc32 } from './zip.js';

const enc = new TextEncoder();
const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(enc.encode(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

// keyword: 1 to 79 Latin-1 characters (the PNG spec); text: any UTF-8.
export function itxt(keyword, text) {
  if (!/^[\x20-\x7e]{1,79}$/.test(keyword)) throw new Error('bad PNG keyword');
  const k = enc.encode(keyword), t = enc.encode(text);
  const data = new Uint8Array(k.length + 5 + t.length);  // keyword, 0, no compression (0, 0), no language, no translation
  data.set(k, 0);
  data.set(t, k.length + 5);
  return chunk('iTXt', data);
}

// png: Uint8Array of a whole PNG; entries: [[keyword, text], …]. Empty texts are skipped.
export function withText(png, entries) {
  if (!SIG.every((b, i) => png[i] === b)) throw new Error('not a PNG');
  const ihdrEnd = 8 + 12 + new DataView(png.buffer, png.byteOffset).getUint32(8);
  const add = entries.filter(([, v]) => v).map(([k, v]) => itxt(k, String(v)));
  const out = new Uint8Array(png.length + add.reduce((n, c) => n + c.length, 0));
  out.set(png.subarray(0, ihdrEnd), 0);
  let o = ihdrEnd;
  for (const c of add) { out.set(c, o); o += c.length; }
  out.set(png.subarray(ihdrEnd), o);
  return out;
}

// The entries for a token: only when it came from this site (it has a picture page).
export function tokenText(t) {
  if (!t.from) return [];
  return [
    ['Title', t.name],
    ['Author', t.author || ''],
    ['Description', t.credit || ''],
    ['Copyright', t.licence ? `${t.licence}: credit required (see Description).`
      : 'Public domain in the UK and the US. Check your own country.'],
    ['Source', t.from],
  ];
}
