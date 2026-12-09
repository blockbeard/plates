// The landing page: a picture behind each door, from data/doors.json (a few dozen unblurred picks
// that tools/export.py writes), not the whole catalogue. The doors work without them.
try {
  const r = await fetch('data/doors.json');
  if (!r.ok) throw new Error(r.status);
  const doors = await r.json();
  const any = list => list[Math.floor(Math.random() * list.length)];
  const url = ([id, v]) => `${doors.imageBase}C${id}.webp${v ? '?v=' + v : ''}`;
  const wide = any(doors.wide || []);
  if (wide) document.getElementById('lib-art').style.backgroundImage = `url("${url(wide)}")`;
  const tall = any(doors.tall || []);
  if (tall) {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = url(tall);
    await img.decode();
    const c = document.getElementById('tok'), x = c.getContext('2d'), R = 180, b = 14;
    const s = Math.min(img.width, img.height);
    x.save(); x.beginPath(); x.arc(R, R, R - b, 0, 7); x.clip();
    x.drawImage(img, (img.width - s) / 2, Math.max(0, img.height * 0.38 - s / 2), s, s, b, b, 2 * (R - b), 2 * (R - b)); x.restore();
    x.lineWidth = b; x.strokeStyle = '#111'; x.beginPath(); x.arc(R, R, R - b / 2, 0, 7); x.stroke();
    x.lineWidth = 2; x.strokeStyle = '#c9a556'; x.beginPath(); x.arc(R, R, R - b - 1, 0, 7); x.stroke();
  }
} catch { /* the doors work without pictures */ }
