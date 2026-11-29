// parts.js — the spawnable part catalogue. Every part is data: a name, a
// material, a size and a factory that builds its body in the physics world.
// The palette UI is generated from this list, so adding a part is one entry.

export const PARTS = [
  { id: 'crate',   name: 'Crate',   mat: 'wood',   shape: 'box',    w: 38, h: 38, density: 1.0, blurb: 'The classic building block' },
  { id: 'plank',   name: 'Plank',   mat: 'wood',   shape: 'box',    w: 100, h: 14, density: 0.9, blurb: 'Floors, ramps, roofs' },
  { id: 'girder',  name: 'Girder',  mat: 'steel',  shape: 'box',    w: 156, h: 17, density: 1.6, blurb: 'Long, strong, heavy' },
  { id: 'block',   name: 'Block',   mat: 'stone',  shape: 'box',    w: 48, h: 48, density: 1.8, blurb: 'Solid stone cube' },
  { id: 'glass',   name: 'Glass',   mat: 'glass',  shape: 'box',    w: 68, h: 10, density: 0.7, breakStrain: 0.055, blurb: 'Shatters under strain' },
  { id: 'wheel',   name: 'Wheel',   mat: 'wheel',  shape: 'circle', r: 18, density: 1.1, blurb: 'Rolls; pin it to a chassis' },
  { id: 'ball',    name: 'Ball',    mat: 'rubber', shape: 'circle', r: 15, density: 0.7, blurb: 'Light and lively' },
  { id: 'boulder', name: 'Boulder', mat: 'stone',  shape: 'circle', r: 22, density: 2.2, blurb: 'Wrecking-grade rock' },
  { id: 'weight',  name: 'Weight',  mat: 'steel',  shape: 'box',    w: 32, h: 32, density: 3.2, blurb: 'One tonne of argument' },
  { id: 'barrel',  name: 'Barrel',  mat: 'barrel', shape: 'box',    w: 28, h: 38, density: 0.9, explosive: 135, blurb: 'Explodes when hit hard' },
  { id: 'tnt',     name: 'TNT',     mat: 'tnt',    shape: 'box',    w: 34, h: 34, density: 0.9, explosive: 185, blurb: 'Bigger boom, chain-reacts' },
  { id: 'balloon', name: 'Balloon', mat: 'balloon', shape: 'circle', r: 16, density: 0.25, lift: -2.4, blurb: 'Floats up — and lifts friends' },
  { id: 'rocket',  name: 'Rocket',  mat: 'rocket', shape: 'box',    w: 22, h: 46, density: 0.8, blurb: 'Lights itself half a second after spawning' },
  { id: 'gold',    name: 'Gold crate', mat: 'gold', shape: 'box',   w: 32, h: 32, density: 1.4, blurb: 'The prize every challenge wants moved' },
];

export function partById(id) { return PARTS.find(p => p.id === id); }

export function spawnPart(world, id, x, y, angle = 0) {
  const def = partById(id);
  if (!def) return null;
  const opts = {
    mat: def.mat, density: def.density, angle,
    breakStrain: def.breakStrain ?? Infinity,
    explosive: def.explosive ?? 0,
    gravityScale: def.lift ?? 1,
    tag: id,
  };
  let body;
  if (def.shape === 'circle') body = world.makeCircle(x, y, def.r, opts);
  else body = world.makeBox(x, y, def.w, def.h, opts);
  body.data.partId = id;
  if (id === 'rocket') body.data.igniteAt = world.time + 0.5;
  if (id === 'balloon') body.data.popStrain = 0.5;
  return body;
}

// A beam bolted between two points: a slim box whose ends are pinned with
// sticks to the nearest existing particles, so towers and trusses hang together.
export function spawnBeam(world, x1, y1, x2, y2, mat = 'wood') {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 24) return null;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const beam = world.makeBox((x1 + x2) / 2, (y1 + y2) / 2, len, 13, {
    mat, density: mat === 'steel' ? 1.5 : 0.9, angle, tag: 'beam',
  });
  beam.data.partId = 'beam';
  for (const [px, py, corner] of [[x1, y1, 0], [x2, y2, 1]]) {
    const anchor = world.nearestParticle(px, py, 30);
    if (anchor >= 0 && !beam.pts.includes(anchor)) {
      world.addStick(beam.pts[corner === 0 ? 0 : 1], anchor, { stiff: 1, breakStrain: 0.6, kind: 'pin' });
      world.addStick(beam.pts[corner === 0 ? 3 : 2], anchor, { stiff: 1, breakStrain: 0.6, kind: 'pin' });
    }
  }
  return beam;
}

// A rope: a short chain of free particles linked by sticks, pinned at both ends.
export function spawnRope(world, x1, y1, x2, y2) {
  const a = world.nearestParticle(x1, y1, 34);
  const b = world.nearestParticle(x2, y2, 34);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const segs = Math.max(2, Math.min(8, Math.round(len / 26)));
  let prev = a;
  const mids = [];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const idx = world.addParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 1.4, 3);
    mids.push(idx);
    if (prev >= 0) world.addStick(prev, idx, { stiff: 0.9, kind: 'rope' });
    prev = idx;
  }
  if (prev >= 0 && b >= 0 && prev !== b) world.addStick(prev, b, { stiff: 0.9, kind: 'rope' });
  return mids;
}
