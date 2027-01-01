// Two fingers on the token: how far apart they are, and how far round they've gone.

/** { d: distance, a: angle in degrees } of two pointers. */
export function twoFingers(pointers) {
  const [a, b] = [...pointers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
}

/** Fingers twist a little in any pinch, so the art only turns once they've gone this far round. */
export const SLACK = 8;
const wrap = d => ((d + 180) % 360 + 360) % 360 - 180;

export const startTurn = a => ({ last: a, by: 0, free: false, slack: 0 });
/** The art's rotation (-180 to 180) now that the fingers are at angle `a`; it was `rot` when they landed. */
export function turned(t, a, rot) {
  t.by += wrap(a - t.last); t.last = a;
  if (!t.free && Math.abs(t.by) >= SLACK) { t.free = true; t.slack = Math.sign(t.by) * SLACK; }
  return t.free ? wrap(rot + t.by - t.slack) : rot;
}
