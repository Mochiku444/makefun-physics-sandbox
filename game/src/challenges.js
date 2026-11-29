// challenges.js — six missions that turn the sandbox into a game. Each one is
// data plus three functions: setup() builds its scene, check() watches the
// world and reports progress, and some carry an action button (release the
// cart, start the quake) that the mission panel renders.

import { arenaStatics, canyonStatics, buildTower, buildCastle, buildTrussHouse, buildCart } from './scenes.js';
import { spawnPart } from './parts.js';

export const CHALLENGES = [
  {
    id: 'topple', name: 'Topple the Gold',
    desc: 'A tower, a prize on top. Get the gold crate on the ground — swing something, drop something, blow something up.',
    setup(world, W, gy) {
      arenaStatics(world, W, gy);
      const t = buildTower(world, W * 0.55, gy, 5);
      return { gold: t.gold };
    },
    check(world, s, dt, gy) {
      const g = s.gold;
      if (!g.alive) return { progress: 'The gold is gone?!', done: false };
      const height = Math.max(0, Math.round(gy - g.cy));
      return { progress: `Gold height above ground: ${height}px`, done: g.toppled || g.cy > gy - 48 };
    },
  },
  {
    id: 'bridge', name: 'Bridge the Canyon',
    desc: 'Build a bridge across the pit, then release the cart. The cart — and its gold — must reach the far cliff and stop there.',
    setup(world, W, gy) {
      const { gapL, gapR } = canyonStatics(world, W, gy);
      const cart = buildCart(world, gapL - 100, gy - 30, 0);
      const gold = spawnPart(world, 'gold', gapL - 100, gy - 68);
      return { cart, gold, gapR, released: false,
        action: { label: '▶ Release the cart', run(world2, s2) {
          s2.released = true;
          for (const w of s2.cart.wheels) w.motor = 3.0;
        } } };
    },
    check(world, s, dt, gy) {
      const c = s.cart.chassis;
      if (c.cx > s.gapR + 30 && c.cy < gy + 16) {
        s.hold = (s.hold ?? 0) + dt;
        return { progress: `On the far cliff! Hold it… ${s.hold.toFixed(1)}s / 1.2s`, done: s.hold >= 1.2 };
      }
      s.hold = 0;
      return { progress: s.released ? 'The cart is rolling…' : 'Bridge first, then release the cart.', done: false };
    },
  },
  {
    id: 'demolition', name: 'Demolition Crew',
    desc: 'Flatten the castle: at least 75% of its parts toppled, broken or buried. Barrels and the Bomb tool are your friends.',
    setup(world, W, gy) {
      arenaStatics(world, W, gy);
      const c = buildCastle(world, W * 0.5, gy);
      return { ids: new Set(c.bodies.map(b => b.id)), total: c.bodies.length };
    },
    check(world, s) {
      let down = 0;
      for (const b of world.bodies) if (s.ids.has(b.id) && (!b.alive || b.toppled)) down++;
      const pct = Math.round((down / s.total) * 100);
      return { progress: `Demolished: ${down}/${s.total} parts (${pct}%)`, done: pct >= 75 };
    },
  },
  {
    id: 'balloon', name: 'Balloon Lift',
    desc: 'The gold sits in a pit. Rope balloons to it and float it up past the dashed line. Mind the pop.',
    setup(world, W, gy) {
      arenaStatics(world, W, gy);
      const cx = W * 0.5;
      world.addStatic(cx - 90, gy, cx - 90, gy - 120, 8, 0.7);
      world.addStatic(cx + 90, gy, cx + 90, gy - 120, 8, 0.7);
      const gold = spawnPart(world, 'gold', cx, gy - 18);
      return { gold, lineY: gy - 300,
        zones: [{ x: cx - 130, y: gy - 316, w: 260, h: 26, label: 'FLOAT THE GOLD ABOVE THIS LINE' }] };
    },
    check(world, s, dt, gy) {
      const g = s.gold;
      if (g.cy < s.lineY) {
        s.hold = (s.hold ?? 0) + dt;
        return { progress: `Above the line! ${s.hold.toFixed(1)}s / 0.8s`, done: s.hold >= 0.8 };
      }
      s.hold = 0;
      return { progress: `Gold is ${Math.max(0, Math.round(g.cy - s.lineY))}px below the line`, done: false };
    },
  },
  {
    id: 'rocket', name: 'Rocket Post',
    desc: 'Deliver the gold crate to the striped pad on the right. Rockets, ramps, carts, catapults — any postage you like.',
    setup(world, W, gy) {
      arenaStatics(world, W, gy);
      const gold = spawnPart(world, 'gold', W * 0.14, gy - 18);
      const zone = { x: W * 0.76, y: gy - 64, w: 170, h: 64, label: 'DELIVERY PAD' };
      return { gold, zones: [zone], zone };
    },
    check(world, s, dt) {
      const g = s.gold, z = s.zone;
      const inside = g.cx > z.x && g.cx < z.x + z.w && g.cy > z.y && g.cy < z.y + z.h + 30;
      if (inside && g.speed < 260) {
        s.hold = (s.hold ?? 0) + dt;
        return { progress: `On the pad! Hold still… ${s.hold.toFixed(1)}s / 1.2s`, done: s.hold >= 1.2 };
      }
      s.hold = 0;
      return { progress: 'The pad waits on the right side of the yard.', done: false };
    },
  },
  {
    id: 'quake', name: 'Quake Test',
    desc: 'A truss house stands ready. Reinforce it with beams, then start the quake — the gold must still be standing when the shaking stops.',
    setup(world, W, gy) {
      arenaStatics(world, W, gy);
      const h = buildTrussHouse(world, W * 0.5, gy);
      return { gold: h.gold, quake: 0, started: false,
        action: { label: '🌍 Start the quake', run(world2, s2) { s2.started = true; s2.quake = 3.2; } } };
    },
    check(world, s, dt) {
      if (!s.started) return { progress: 'Reinforce the frame, then start the quake.', done: false };
      if (s.gold.toppled) return { progress: 'It fell! Pick this challenge again to rebuild and reinforce.', done: false };
      if (s.quake > 0) return { progress: `Shaking… ${s.quake.toFixed(1)}s left`, done: false };
      return { progress: 'The house survived the quake!', done: true };
    },
  },
];

export function challengeById(id) { return CHALLENGES.find(c => c.id === id); }
