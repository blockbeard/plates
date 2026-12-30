// What a picture becomes on an Owlbear map. Pure: the tests import it.
// Owlbear sizes an image by how many of its pixels make one square of the map.
export const SQUARES = { PROP: 5, MAP: 24 };       // the longer side: a handout, or a map to resize

/** The file to use: the A5 download, then A6, then the thumbnail. A small original has only the last two. */
export function pickFile(files, thumb) {
  const f = files.at(-1);
  return f ? { url: f.url, width: f.w, height: f.h, mime: f.ext === '.png' ? 'image/png' : 'image/jpeg' }
    : { url: thumb.url, width: thumb.w, height: thumb.h, mime: 'image/webp' };
}
/** The image's grid: centred on where it's placed, and `SQUARES` squares on its longer side. */
export function gridFor(file, layer) {
  return { dpi: Math.max(file.width, file.height) / SQUARES[layer], offset: { x: file.width / 2, y: file.height / 2 } };
}
