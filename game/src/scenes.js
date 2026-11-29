// scenes.js — static terrain and one-click constructions. Every builder takes
// the world plus the playfield size, so scenes fit any window. Presets exist
// so a first-time player (and the screenshots) get a living scene instantly:
// a castle, a tower with a crane and wrecking ball, a domino run, a car ramp.

import { spawnPart, spawnBeam } from './parts.js';

export function arenaStatics(world, W, groundY) {
  world.staticsBuilders = [arenaStatics];
  world.statics.length = 0;
  world.addStatic(-80, groundY, W + 80, groundY, 10, 0.9);          // ground
  world.addStatic(-70, groundY, -70, -400, 10, 0.5);                 // left wall
  world.addStatic(W + 70, groundY, W + 70, -400, 10, 0.5);           // right wall
}

export function canyonStatics(world, W, groundY) {
  world.staticsBuilders = [canyonStatics];
  world.statics.length = 0;
  const gapL = W * 0.36, gapR = W * 0.66;
  world.addStatic(-80, groundY, gapL, groundY, 10, 0.9);             // left cliff
  world.addStatic(gapR, groundY, W + 80, groundY, 10, 0.9);          // right cliff
  world.addStatic(gapL, groundY, gapL, groundY + 130, 8, 0.6);       // pit walls
  world.addStatic(gapR, groundY, gapR, groundY + 130, 8, 0.6);
  world.addStatic(gapL, groundY + 130, gapR, groundY + 130, 10, 0.9); // pit floor
  world.addStatic(-70, groundY, -70, -400, 10, 0.5);
  world.addStatic(W + 70, groundY, W + 70, -400, 10, 0.5);
  return { gapL, gapR };
}

// A stack of crates and planks with a prize on top. Every layer is placed
// with exact stacking math (crate 38 + plank 14 = a 52px floor pitch), so
// the tower stands until somebody does something about it.
export function buildTower(world, cx, groundY, floors = 5) {
  const bodies = [];
  for (let i = 0; i < floors; i++) {
    const base = groundY - i * 52;
    bodies.push(spawnPart(world, 'crate', cx - 21, base - 19));
    bodies.push(spawnPart(world, 'crate', cx + 21, base - 19));
    if (i < floors - 1) bodies.push(spawnPart(world, 'plank', cx, base - 38 - 7));
  }
  const topY = groundY - (floors - 1) * 52 - 38; // top face of the last crates
  const gold = spawnPart(world, 'gold', cx, topY - 16);
  bodies.push(gold);
  return { bodies, gold };
}

export function buildCastle(world, cx, groundY) {
  const bodies = [];
  const B = (id, x, y, a = 0) => { const b = spawnPart(world, id, x, y, a); bodies.push(b); return b; };
  // Two towers, a girder roof, turret crates and the gold between them.
  // Towers at ±72: the 156px girder's ends land well inside the tower crates.
  for (const dx of [-72, 72]) {
    B('block', cx + dx, groundY - 24);
    B('block', cx + dx, groundY - 72);
    B('crate', cx + dx, groundY - 115);
  }
  B('girder', cx, groundY - 143);            // spans both towers, top at -151.5
  B('crate', cx - 72, groundY - 171);        // turrets on the girder
  B('crate', cx + 72, groundY - 171);
  B('crate', cx, groundY - 19);
  B('barrel', cx - 44, groundY - 19);
  const gold = B('gold', cx, groundY - 168);
  return { bodies, gold };
}

// A crane: a static jib, a rope, and a boulder that begs to be swung.
export function buildCrane(world, x, groundY) {
  const topY = groundY - 300;
  world.staticsBuilders.push((w2, W, gy) => {
    const xx = W * 0.2, ty = gy - 300;
    w2.addStatic(xx, gy, xx, ty, 7, 0.4);              // mast
    w2.addStatic(xx, ty, xx + 190, ty + 6, 7, 0.4);    // jib
  });
  world.addStatic(x, groundY, x, topY, 7, 0.4);
  world.addStatic(x, topY, x + 190, topY + 6, 7, 0.4);
  const tipX = x + 168;
  let prev = world.addParticle(tipX, topY + 8, 0, 3);   // pinned to the jib
  let last = prev;
  const N = 6;
  for (let i = 1; i <= N; i++) {
    const idx = world.addParticle(tipX, topY + 8 + i * 17, 1.2, 3);
    world.addStick(prev, idx, { stiff: 0.95, kind: 'rope' });
    prev = idx; last = idx;
  }
  const ball = spawnPart(world, 'boulder', tipX, topY + 8 + (N + 1) * 17 + 14);
  for (const cp of ball.pts.slice(0, 3)) world.addStick(cp, last, { stiff: 0.95, kind: 'rope' });
  return { ball };
}

// A little motorised cart: chassis, two wheels, pins, and a motor.
export function buildCart(world, x, y, motor = 0) {
  const chassis = world.makeBox(x, y - 16, 92, 14, { mat: 'steel', density: 1.1, tag: 'cart' });
  chassis.data.partId = 'cart';
  const w1 = world.makeCircle(x - 30, y + 6, 17, { mat: 'wheel', density: 1.1, tag: 'cartwheel', motor });
  const w2 = world.makeCircle(x + 30, y + 6, 17, { mat: 'wheel', density: 1.1, tag: 'cartwheel', motor });
  w1.data.partId = 'wheel'; w2.data.partId = 'wheel';
  for (const w of [w1, w2]) {
    world.addStick(w.pts[0], chassis.pts[0], { stiff: 1, kind: 'pin' });
    world.addStick(w.pts[0], chassis.pts[1], { stiff: 1, kind: 'pin' });
    world.addStick(w.pts[0], chassis.pts[2], { stiff: 1, kind: 'pin' });
    world.addStick(w.pts[0], chassis.pts[3], { stiff: 1, kind: 'pin' });
  }
  return { chassis, wheels: [w1, w2] };
}

export function buildDominoes(world, x, groundY, n = 9) {
  const bodies = [];
  for (let i = 0; i < n; i++) {
    bodies.push(spawnPart(world, 'plank', x + i * 44, groundY - 48, Math.PI / 2 - 0.06));
  }
  const ball = spawnPart(world, 'boulder', x - 60, groundY - 120);
  bodies.push(ball);
  return { bodies, ball };
}

export function buildRamp(world, W, groundY) {
  // A launch ramp on the right and a cart that wants to fly off it.
  const rampX = W * 0.52;
  const addStatics = (w2, W2, gy) => {
    const rx = W2 * 0.52;
    w2.addStatic(rx, gy, rx + 240, gy - 120, 9, 0.35);
    w2.addStatic(rx + 240, gy - 120, rx + 420, gy - 120, 9, 0.35);
  };
  world.staticsBuilders.push(addStatics);
  addStatics(world, W, groundY);
  const cart = buildCart(world, W * 0.2, groundY - 30, 0);
  const crate = spawnPart(world, 'crate', W * 0.2, groundY - 74);
  return { cart, crate, rampX };
}

export const PRESETS = [
  { id: 'castle', name: '🏰 Castle & Gold', build(world, W, gy) { arenaStatics(world, W, gy); return buildCastle(world, W * 0.52, gy); } },
  { id: 'tower', name: '🗼 Tower + Crane', build(world, W, gy) { arenaStatics(world, W, gy); const t = buildTower(world, W * 0.62, gy, 5); buildCrane(world, W * 0.2, gy); return t; } },
  { id: 'domino', name: '🎯 Domino Run', build(world, W, gy) { arenaStatics(world, W, gy); return buildDominoes(world, W * 0.18, gy); } },
  { id: 'ramp', name: '🚗 Ramp Launch', build(world, W, gy) { arenaStatics(world, W, gy); return buildRamp(world, W, gy); } },
  { id: 'canyon', name: '🌉 Canyon Gap', build(world, W, gy) { const { gapL } = canyonStatics(world, W, gy); const cart = buildCart(world, gapL - 90, gy - 30, 0); spawnPart(world, 'gold', gapL - 90, gy - 66); return { cart }; } },
];

export function presetById(id) { return PRESETS.find(p => p.id === id); }

// A truss house for the quake challenge: block posts, a bolted beam frame.
export function buildTrussHouse(world, cx, groundY) {
  const bodies = [];
  const y0 = groundY;
  for (const dx of [-70, 70]) {
    bodies.push(spawnPart(world, 'block', cx + dx, y0 - 24));
    bodies.push(spawnPart(world, 'block', cx + dx, y0 - 72));
  }
  const topY = y0 - 96; // top face of the posts
  const tie = spawnBeam(world, cx - 70, topY - 4, cx + 70, topY - 4, 'wood');
  const roofL = spawnBeam(world, cx - 70, topY - 4, cx, topY - 62, 'wood');
  const roofR = spawnBeam(world, cx, topY - 62, cx + 70, topY - 4, 'wood');
  const gold = spawnPart(world, 'gold', cx, topY - 10 - 16);
  bodies.push(gold);
  return { bodies, gold, beams: [roofL, roofR, tie] };
}
