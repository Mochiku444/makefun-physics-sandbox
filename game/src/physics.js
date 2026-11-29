// physics.js — a small Verlet particle-and-constraint physics engine.
// Bodies are clusters of particles held rigid (boxes) or round (wheels, balls)
// by distance sticks. Sticks record their strain every step, so the renderer
// can show stress and overstretched sticks can snap. Collisions are
// particle-vs-shape with a uniform-grid broadphase, which keeps big chaotic
// piles stable enough to build towers, bridges, carts and demolition scenes.

export const TAU = Math.PI * 2;

export class World {
  constructor() {
    this.particles = [];   // {x,y,px,py,inv,r,body}
    this.sticks = [];      // {a,b,rest,stiff,breakStrain,stress,broken,kind}
    this.bodies = [];      // {id,kind,mat,pts,w,h,r,tag,data,alive,cx,cy,angle}
    this.statics = [];     // {x1,y1,x2,y2,r,friction}
    this.gravity = { x: 0, y: 1500 };
    this.staticsBuilders = [];   // fns (world, W, groundY) that re-add statics after a resize
    this.events = [];      // impacts/explosions for sound + particles
    this.pendingBooms = []; // {x,y,r,power,at}
    this.time = 0;
    this.nextBodyId = 1;
    this.bodyMap = new Map();
    this.calmSteps = 0;   // while >0, extra velocity damping so fresh piles settle
    this._damp = 0.999;
  }

  calm(n) { this.calmSteps = Math.max(this.calmSteps, n); }

  addParticle(x, y, inv = 1, r = 5) {
    const p = { x, y, px: x, py: y, inv, r, body: -1 };
    this.particles.push(p);
    return this.particles.length - 1;
  }

  addStick(a, b, opts = {}) {
    const A = this.particles[a], B = this.particles[b];
    const rest = Math.hypot(B.x - A.x, B.y - A.y);
    const s = {
      a, b, rest,
      stiff: opts.stiff ?? 1,
      breakStrain: opts.breakStrain ?? Infinity,
      stress: 0, broken: false,
      kind: opts.kind ?? 'rigid',
    };
    this.sticks.push(s);
    return this.sticks.length - 1;
  }

  addStatic(x1, y1, x2, y2, r = 6, friction = 0.92) {
    this.statics.push({ x1, y1, x2, y2, r, friction });
  }

  rebuildStatics(W, groundY) {
    this.statics.length = 0;
    for (const fn of this.staticsBuilders) fn(this, W, groundY);
  }

  // --- body factories ------------------------------------------------------

  makeBox(cx, cy, w, h, opts = {}) {
    const id = this.nextBodyId++;
    const inv = opts.inv ?? 1 / Math.max(0.2, (w * h) / 900 * (opts.density ?? 1));
    const cos = Math.cos(opts.angle ?? 0), sin = Math.sin(opts.angle ?? 0);
    const hw = w / 2, hh = h / 2;
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const pts = corners.map(([lx, ly]) => {
      const i = this.addParticle(cx + lx * cos - ly * sin, cy + lx * sin + ly * cos, inv, 5);
      this.particles[i].body = id;
      return i;
    });
    const body = this._registerBody(id, 'box', pts, opts);
    body.w = w; body.h = h;
    const stiff = opts.stiff ?? 1;
    const bs = opts.breakStrain ?? Infinity;
    this.addStick(pts[0], pts[1], { stiff, breakStrain: bs });
    this.addStick(pts[1], pts[2], { stiff, breakStrain: bs });
    this.addStick(pts[2], pts[3], { stiff, breakStrain: bs });
    this.addStick(pts[3], pts[0], { stiff, breakStrain: bs });
    this.addStick(pts[0], pts[2], { stiff, breakStrain: bs });
    this.addStick(pts[1], pts[3], { stiff, breakStrain: bs });
    return body;
  }

  makeCircle(cx, cy, r, opts = {}) {
    const id = this.nextBodyId++;
    const inv = opts.inv ?? 1 / Math.max(0.2, (r * r) / 220 * (opts.density ?? 1));
    const center = this.addParticle(cx, cy, inv, 5);
    this.particles[center].body = id;
    const ring = [];
    const N = 8;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const idx = this.addParticle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, inv, 4);
      this.particles[idx].body = id;
      ring.push(idx);
    }
    const body = this._registerBody(id, 'circle', [center, ...ring], opts);
    body.r = r;
    const stiff = opts.stiff ?? 1;
    for (let i = 0; i < N; i++) {
      this.addStick(center, ring[i], { stiff });
      this.addStick(ring[i], ring[(i + 1) % N], { stiff });
    }
    return body;
  }

  _registerBody(id, kind, pts, opts) {
    const body = {
      id, kind, pts,
      mat: opts.mat ?? 'wood',
      tag: opts.tag ?? '',
      data: opts.data ?? {},
      alive: true,
      cx: 0, cy: 0, angle: 0, speed: 0,
      gravityScale: opts.gravityScale ?? 1,
      motor: opts.motor ?? 0,
      thrust: opts.thrust ?? 0,
      fuel: opts.fuel ?? 0,
      explosive: opts.explosive ?? 0,
      spawnAngle: opts.angle ?? 0,
      toppled: false,
    };
    this.bodies.push(body);
    this.bodyMap.set(id, body);
    this._measure(body);
    body.spawnY = body.cy;
    return body;
  }

  _measure(body) {
    let x = 0, y = 0;
    for (const i of body.pts) { x += this.particles[i].x; y += this.particles[i].y; }
    body.cx = x / body.pts.length; body.cy = y / body.pts.length;
    if (body.kind === 'box') {
      const [a, b] = [this.particles[body.pts[0]], this.particles[body.pts[1]]];
      body.angle = Math.atan2(b.y - a.y, b.x - a.x);
    } else {
      const c = this.particles[body.pts[0]], rim = this.particles[body.pts[1]];
      body.angle = Math.atan2(rim.y - c.y, rim.x - c.x);
    }
  }

  bodyById(id) { return this.bodyMap.get(id); }

  removeBody(body) {
    body.alive = false;
    for (const s of this.sticks) {
      const ba = this.particles[s.a].body, bb = this.particles[s.b].body;
      if (ba === body.id || bb === body.id) s.broken = true;
    }
    for (const i of body.pts) {
      this.particles[i].inv = 0;
      this.particles[i].y = -9999; this.particles[i].py = -9999;
    }
  }

  explode(x, y, r, power) {
    this.events.push({ type: 'boom', x, y, r, power });
    for (const p of this.particles) {
      if (p.inv === 0) continue;
      const dx = p.x - x, dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d < r && d > 0.01) {
        const f = (1 - d / r) * power;
        p.px -= (dx / d) * f * 0.016;
        p.py -= (dy / d) * f * 0.016;
      }
    }
    for (const b of this.bodies) {
      if (!b.alive || !b.explosive) continue;
      const d = Math.hypot(b.cx - x, b.cy - y);
      if (d < r * 0.95 && !b.data.ignited) {
        b.data.ignited = true;
        this.pendingBooms.push({ x: b.cx, y: b.cy, r: b.explosive, power: power * 0.9, at: this.time + 0.09 });
      }
    }
  }

  // --- simulation ----------------------------------------------------------

  step(dt) {
    this.time += dt;
    // Fire delayed explosions (chain reactions).
    for (let i = this.pendingBooms.length - 1; i >= 0; i--) {
      const b = this.pendingBooms[i];
      if (this.time >= b.at) { this.pendingBooms.splice(i, 1); this.explode(b.x, b.y, b.r, b.power); }
    }
    const sub = 2, sdt = dt / sub;
    this._damp = this.calmSteps > 0 ? 0.88 : 0.999;
    if (this.calmSteps > 0) this.calmSteps--;
    for (let s = 0; s < sub; s++) {
      this._integrate(sdt);
      for (let it = 0; it < 5; it++) {
        this._solveSticks();
        this._collide();
      }
    }
    for (const b of this.bodies) if (b.alive) {
      this._measure(b);
      // Speed = fastest particle (a spinning wheel's centre is still, but
      // its rim is not — centre speed would wrongly put it to sleep).
      let vmax = 0;
      for (const i of b.pts) {
        const p = this.particles[i];
        const v = Math.hypot(p.x - p.px, p.y - p.py) * 120;
        if (v > vmax) vmax = v;
      }
      b.speed = vmax;
      // Sleep damping: a body moving slower than jitter speed bleeds its
      // velocity hard, so stacks settle into true rest instead of creeping.
      // Anything genuinely falling or thrown is far above the threshold
      // within a frame or two and escapes untouched.
      if (b.speed < 17) {
        for (const i of b.pts) {
          const p = this.particles[i];
          p.px = p.x - (p.x - p.px) * 0.55;
          p.py = p.y - (p.y - p.py) * 0.55;
        }
      }
      if (!b.toppled) {
        let da = Math.abs(((b.angle - b.spawnAngle) % TAU + TAU * 1.5) % TAU - Math.PI);
        if (da > 0.95 || b.cy > b.spawnY + 150) b.toppled = true;
      }
    }
  }

  _integrate(dt) {
    const damp = this._damp;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      // Motor wheels: govern the rim's tangential velocity toward a target
      // surface speed (motor * 0.3 px per substep). Adding the full impulse
      // every substep would accumulate without bound and launch the cart.
      if (b.motor && b.kind === 'circle') {
        const c = this.particles[b.pts[0]];
        const target = b.motor * 0.3;
        for (let i = 1; i < b.pts.length; i++) {
          const p = this.particles[b.pts[i]];
          const rx = p.x - c.x, ry = p.y - c.y;
          const len = Math.hypot(rx, ry) || 1;
          const tx = -ry / len, ty = rx / len; // measured: this makes +motor spin clockwise on screen = drives right
          const vt = (p.x - p.px) * tx + (p.y - p.py) * ty;
          const corr = (target - vt) * 0.55;
          p.px -= tx * corr; p.py -= ty * corr;
        }
      }
      // Rocket thrust along the body's up axis.
      if (b.thrust && b.fuel > 0) {
        b.fuel -= dt;
        const up = { x: Math.sin(b.angle), y: -Math.cos(b.angle) };
        for (const i of b.pts) {
          const p = this.particles[i];
          p.px -= up.x * b.thrust * dt * dt * 60;
          p.py -= up.y * b.thrust * dt * dt * 60;
        }
        this.events.push({ type: 'flame', x: b.cx - up.x * 14, y: b.cy - up.y * 14 });
      }
    }
    for (const p of this.particles) {
      if (p.inv === 0) continue;
      const body = this.bodyById(p.body);
      const gs = body ? body.gravityScale : 1;
      const vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp;
      p.px = p.x; p.py = p.y;
      p.x += vx + this.gravity.x * gs * dt * dt;
      p.y += vy + this.gravity.y * gs * dt * dt;
    }
  }

  _solveSticks() {
    for (const s of this.sticks) {
      if (s.broken) continue;
      const A = this.particles[s.a], B = this.particles[s.b];
      const dx = B.x - A.x, dy = B.y - A.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - s.rest) / d;
      s.stress = Math.abs(d - s.rest) / s.rest;
      if (s.stress > s.breakStrain) {
        s.broken = true;
        this.events.push({ type: 'snap', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, stress: s.stress });
        continue;
      }
      const wA = A.inv, wB = B.inv, wSum = wA + wB;
      if (wSum === 0) continue;
      const f = diff * s.stiff;
      A.x += dx * f * (wA / wSum); A.y += dy * f * (wA / wSum);
      B.x -= dx * f * (wB / wSum); B.y -= dy * f * (wB / wSum);
    }
  }

  _collide() {
    const P = this.particles;
    // Particle vs statics.
    for (const p of P) {
      if (p.inv === 0) continue;
      for (const s of this.statics) {
        const abx = s.x2 - s.x1, aby = s.y2 - s.y1;
        const t = Math.max(0, Math.min(1, ((p.x - s.x1) * abx + (p.y - s.y1) * aby) / (abx * abx + aby * aby || 1)));
        const cx = s.x1 + abx * t, cy = s.y1 + aby * t;
        let dx = p.x - cx, dy = p.y - cy;
        const d = Math.hypot(dx, dy), min = s.r + p.r;
        if (d < min && d > 0.001) {
          dx /= d; dy /= d;
          p.x = cx + dx * min; p.y = cy + dy * min;
          // Friction: bleed tangential velocity in proportion to the
          // surface's grip (ground 0.9 = grippy, ramp 0.35 = slippery).
          const vx = p.x - p.px, vy = p.y - p.py;
          const tx = -dy, ty = dx;
          const vt = vx * tx + vy * ty;
          p.px += tx * vt * s.friction * 0.5;
          p.py += ty * vt * s.friction * 0.5;
          // Motor traction: friction pushes the wheel's CENTRE against the
          // contact point's slip direction. (Dragging the rim particle
          // itself would just torque the wheel the wrong way.)
          const owner = this.bodyById(p.body);
          if (owner && owner.motor) {
            const c = this.particles[owner.pts[0]];
            c.x -= tx * vt * 0.6;
            c.y -= ty * vt * 0.6;
          }
        }
      }
    }
    // Broadphase grid for particle-vs-body and particle-vs-particle.
    const cell = 64;
    const grid = new Map();
    const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      const rad = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      const k = key(b.cx, b.cy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push({ body: b, rad });
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.inv === 0) continue;
      const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const cellBodies = grid.get(`${gx + ox},${gy + oy}`);
        if (!cellBodies) continue;
        for (const { body, rad } of cellBodies) {
          if (body.id === p.body) continue;
          const dx = p.x - body.cx, dy = p.y - body.cy;
          if (dx * dx + dy * dy > (rad + 24) * (rad + 24)) continue;
          this._particleVsBody(p, body);
        }
      }
    }
    // Particle vs particle (different bodies) — softens corner contacts.
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      if (a.inv === 0) continue;
      for (let j = i + 1; j < P.length; j++) {
        const b = P[j];
        if (b.inv === 0 || a.body === b.body) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = (a.r + b.r) * 0.55;
        if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const corr = Math.min(0.7, (min - d) * 0.35) / d; // capped, gentle
          const wA = a.inv, wB = b.inv, wS = wA + wB;
          if (!wS) continue;
          a.x -= dx * corr * (wA / wS); a.y -= dy * corr * (wA / wS);
          b.x += dx * corr * (wB / wS); b.y += dy * corr * (wB / wS);
        }
      }
    }
  }

  _particleVsBody(p, body) {
    if (body.kind === 'circle') {
      const c = this.particles[body.pts[0]];
      const dx = p.x - c.x, dy = p.y - c.y;
      const min = body.r + p.r * 0.35; // ring particles lie ON the circle already
      const d = Math.hypot(dx, dy);
      if (d < min && d > 0.001) {
        const nx = dx / d, ny = dy / d, push = min - d;
        const wS = p.inv + c.inv;
        if (wS > 0) {
          p.x += nx * push * (p.inv / wS); p.y += ny * push * (p.inv / wS);
          c.x -= nx * push * (c.inv / wS); c.y -= ny * push * (c.inv / wS);
          this._friction(p, nx, ny, 0.12); // circles mostly roll
          if (push > 1.2) this.events.push({ type: 'hit', x: p.x, y: p.y, strength: push });
        }
      }
      return;
    }
    // Box: work in the box's local frame from its corner particles.
    const P = this.particles;
    const c0 = P[body.pts[0]], c1 = P[body.pts[1]], c3 = P[body.pts[3]];
    const ex = c1.x - c0.x, ey = c1.y - c0.y;
    const fx = c3.x - c0.x, fy = c3.y - c0.y;
    const lenE = Math.hypot(ex, ey) || 1, lenF = Math.hypot(fx, fy) || 1;
    const ux = ex / lenE, uy = ey / lenE, vx = fx / lenF, vy = fy / lenF;
    const relx = p.x - c0.x, rely = p.y - c0.y;
    let lu = relx * ux + rely * uy;
    let lv = relx * vx + rely * vy;
    const pad = 1; // box corners ARE the shape: almost no pad, or stacks inflate
    if (lu < -pad || lu > lenE + pad || lv < -pad || lv > lenF + pad) return;
    // Penetration depths to each face.
    const dL = lu + pad, dR = lenE + pad - lu, dT = lv + pad, dB = lenF + pad - lv;
    const m = Math.min(dL, dR, dT, dB);
    let nx = 0, ny = 0, pushAmt = 0;
    if (m === dL) { nx = -ux; ny = -uy; pushAmt = dL; }
    else if (m === dR) { nx = ux; ny = uy; pushAmt = dR; }
    else if (m === dT) { nx = -vx; ny = -vy; pushAmt = dT; }
    else { nx = vx; ny = vy; pushAmt = dB; }
    if (pushAmt <= 0) return;
    const cornerInv = P[body.pts[0]].inv;
    const wS = p.inv + cornerInv;
    if (wS === 0) return;
    const pShare = p.inv / wS, bShare = cornerInv / wS;
    p.x += nx * pushAmt * pShare; p.y += ny * pushAmt * pShare;
    for (const ci of body.pts) {
      P[ci].x -= nx * pushAmt * bShare * 0.25;
      P[ci].y -= ny * pushAmt * bShare * 0.25;
    }
    this._friction(p, nx, ny, 0.38); // boxes grip: stacking is the whole game
    if (pushAmt > 1.4) this.events.push({ type: 'hit', x: p.x, y: p.y, strength: pushAmt });
  }

  // Bleed the tangential part of a particle's velocity at a contact.
  _friction(p, nx, ny, mu) {
    const vx = p.x - p.px, vy = p.y - p.py;
    const vn = vx * nx + vy * ny;
    const tx = vx - vn * nx, ty = vy - vn * ny;
    p.px += tx * mu; p.py += ty * mu;
  }

  nearestParticle(x, y, maxDist = 26) {
    let best = -1, bd = maxDist;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.inv === 0 && p.y < -9000) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  bodyAt(x, y) {
    let best = null, bd = Infinity;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      const rad = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      const d = Math.hypot(b.cx - x, b.cy - y);
      if (d < rad + 8 && d < bd) { bd = d; best = b; }
    }
    return best;
  }
}
