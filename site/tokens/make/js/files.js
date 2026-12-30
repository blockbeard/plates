// Turning a drawn token into a file: the PNG with its credit inside, a safe name, saving it, and
// dragging it out. Shared by the token maker and the ready-made sets, so both hand over the same.
import { withText } from './pngmeta.js';

export const safeName = n => String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'token';
/** A steady number from a string, for the grain, so a token looks the same every time. */
export function hashSeed(id) { let h = 2166136261; for (const ch of id) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const toBlob = c => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('PNG export failed'))), 'image/png'));

/** The PNG's bytes at once, for a drag (dragstart can't wait for toBlob). */
export function pngNow(canvas, text = []) {
  const url = canvas.toDataURL('image/png'), bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
  return text.length ? withText(bytes, text) : bytes;
}
export async function pngBlob(canvas, text = []) {
  const blob = await toBlob(canvas);
  if (!text.length) return blob;
  return new Blob([withText(new Uint8Array(await blob.arrayBuffer()), text)], { type: 'image/png' });
}
export const dataUrl = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:image/png;base64,' + btoa(s);
};
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
/** Fill a drag with a token: a DownloadURL (Chrome and Edge save it to the desktop as a file), the
    data as a link for whatever takes dropped images, and the PNG as a file where the browser lets us. */
export function dragPng(e, bytes, url, name) {
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData('DownloadURL', `image/png:${name}:${url}`);
  e.dataTransfer.setData('text/uri-list', url);
  try { e.dataTransfer.items.add(new File([bytes], name, { type: 'image/png' })); } catch { /* not in this browser */ }
}

/** Credits.txt for a tray saved together: a line for each token made from a picture on this site,
    marked where its licence requires the credit. Empty if there are none (your own images). */
export function trayCredits(tokens) {
  const lines = tokens.filter(t => t.credit).map(t => `${t.name}: ${t.credit}${t.licence ? ` [credit required: ${t.licence}]` : ''}`);
  return lines.length ? ['Pictures from Plates, https://plates.splatbook.app/', 'Where a line says "credit required", keep its credit with the token.', '', ...lines, ''].join('\r\n') : '';
}
