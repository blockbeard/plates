// The landing page: a picture behind one door and a floor plan behind the next, from data/doors.json
// (a few unblurred picks that tools/export.py writes), and three ready-made tokens behind the other (tools/tokens.py), not
// the whole catalogue. The doors work without them.
try {
  const r = await fetch('data/doors.json');
  if (!r.ok) throw new Error(r.status);
  const doors = await r.json();
  const any = list => list[Math.floor(Math.random() * list.length)];
  const url = ([id, v]) => `${doors.imageBase}C${id}.webp${v ? '?v=' + v : ''}`;
  for (const [art, list] of [['lib-art', doors.wide], ['plan-art', doors.plans]]) {
    if (list?.length) document.getElementById(art).style.backgroundImage = `url("${url(any(list))}")`;
  }
} catch { /* the doors work without pictures */ }
try {
  const r = await fetch('data/tokens-front.json');
  if (!r.ok) throw new Error(r.status);
  const files = (await r.json()).sort(() => Math.random() - 0.5).slice(0, 3);
  document.getElementById('tok-art').append(...files.map(f => Object.assign(new Image(), { src: `data/tok/${f}.webp`, alt: '', width: 512, height: 512 })));
} catch { /* the doors work without pictures */ }
