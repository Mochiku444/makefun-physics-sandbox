// render.js — canvas renderer: a sunny construction yard, textured materials
// (wood grain, riveted steel, speckled stone, glinting glass), stress that
// blushes red as parts strain, and a small pooled effects system for dust,
// sparks, shards, smoke and explosion shockwaves.

function hash(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// --- effects ---------------------------------------------------------------
export class Fx {
  constructor() { this.items = []; this.rings = []; }
  spawn(x, y, opts) {
    this.items.push({
      x, y, vx: opts.vx ?? 0, vy: opts.vy ?? 0,
      life: 0, max: opts.max ?? 0.6, size: opts.size ?? 3,
      color: opts.color ?? '#d9c39a', grav: opts.grav ?? 500, drag: opts.drag ?? 0.98,
    });
  }
  burst(x, y, n, colors, speed = 160, size = 3, grav = 500) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.9);
      this.spawn(x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        max: 0.35 + Math.random() * 0.5, size: size * (0.6 + Math.random() * 0.8),
        color: colors[(Math.random() * colors.length) | 0], grav });
    }
  }
  explosion(x, y, r) {
    this.rings.push({ x, y, r: 8, maxR: r * 1.25, life: 0, max: 0.38 });
    this.burst(x, y, 26, ['#ffb02e', '#ff7a3c', '#ffd97a', '#8a8f96'], 420, 4, 300);
    this.burst(x, y, 12, ['#5a6068', '#3c4148'], 130, 7, -160); // smoke rises
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life += dt;
      if (p.life >= p.max) { this.items.splice(i, 1); continue; }
      p.vy += p.grav * dt; p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt; r.r += (r.maxR - r.r) * Math.min(0.5, dt * 9);
      if (r.life >= r.max) this.rings.splice(i, 1);
    }
  }
  draw(ctx) {
    for (const r of this.rings) {
      const t = r.life / r.max;
      ctx.strokeStyle = `rgba(255,190,80,${0.75 * (1 - t)})`;
      ctx.lineWidth = 5 * (1 - t) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, Math.max(0.1, r.r), 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of this.items) {
      const t = 1 - p.life / p.max;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }
}

// --- world drawing -----------------------------------------------------------

export function bodyStress(world) {
  const map = new Map();
  for (const s of world.sticks) {
    if (s.broken) continue;
    const b = world.particles[s.a].body;
    if (b < 0) continue;
    const cur = map.get(b) ?? 0;
    if (s.stress > cur) map.set(b, s.stress);
  }
  return map;
}

export function drawWorld(ctx, world, view, fx, ui) {
  const { w, h, groundY } = view;
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, '#79b5e8'); sky.addColorStop(0.7, '#bfe0f7'); sky.addColorStop(1, '#e8f3e2');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, groundY + 2);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(w - 92, 66, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,217,77,.25)';
  ctx.beginPath(); ctx.arc(w - 92, 66, 46, 0, Math.PI * 2); ctx.fill();
  // Clouds (drift slowly with time).
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 5; i++) {
    const cx = ((hash(i * 7) * w * 1.3 + ui.time * (4 + i)) % (w + 240)) - 120;
    const cy = 34 + hash(i * 13) * 90;
    cloud(ctx, cx, cy, 30 + hash(i * 3) * 22);
  }
  // Distant hills.
  ctx.fillStyle = '#9dc98f';
  ctx.beginPath(); ctx.moveTo(0, groundY);
  for (let x = 0; x <= w; x += 40) ctx.lineTo(x, groundY - 46 - Math.sin(x * 0.006 + 2) * 26 - hash(x) * 8);
  ctx.lineTo(w, groundY); ctx.closePath(); ctx.fill();
  // Ground: dirt + grass.
  ctx.fillStyle = '#8a6844'; ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = '#6f5133';
  for (let x = 12; x < w; x += 46) ctx.fillRect(x, groundY + 16 + hash(x) * 22, 16, 5);
  ctx.fillStyle = '#57a047'; ctx.fillRect(0, groundY, w, 9);
  ctx.fillStyle = '#478c39'; ctx.fillRect(0, groundY + 9, w, 4);
  // Blueprint grid over the yard.
  ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < w; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, groundY); }
  for (let y = 40; y < groundY; y += 40) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();

  // Static terrain pieces (cliffs, ramps, crane) as timber/earth blocks.
  for (const s of world.statics) {
    if (Math.abs(s.y2 - s.y1) < 4 && s.x2 - s.x1 > w * 0.5) continue; // main ground already drawn
    ctx.strokeStyle = '#5f4630'; ctx.lineWidth = s.r * 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    ctx.strokeStyle = '#57a047'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1 - s.r + 2); ctx.lineTo(s.x2, s.y2 - s.r + 2); ctx.stroke();
  }

  // Target zones.
  if (ui.zones) for (const z of ui.zones) {
    ctx.save();
    ctx.strokeStyle = '#ff5a47'; ctx.lineWidth = 3; ctx.setLineDash([10, 7]);
    ctx.strokeRect(z.x, z.y, z.w, z.h);
    ctx.fillStyle = 'rgba(255,90,71,.10)'; ctx.fillRect(z.x, z.y, z.w, z.h);
    ctx.setLineDash([]);
    ctx.fillStyle = '#c22e1e'; ctx.font = '900 13px "Segoe UI", Arial'; ctx.textAlign = 'center';
    ctx.fillText(z.label, z.x + z.w / 2, z.y - 8);
    ctx.restore();
  }

  const stress = bodyStress(world);
  // Ropes and pins first (under bodies).
  ctx.lineCap = 'round';
  for (const s of world.sticks) {
    if (s.broken || (s.kind !== 'rope' && s.kind !== 'pin')) continue;
    const A = world.particles[s.a], B = world.particles[s.b];
    if (s.kind === 'rope') {
      ctx.strokeStyle = '#7a5c38'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
    }
  }
  for (const b of world.bodies) if (b.alive) drawBody(ctx, world, b, stress.get(b.id) ?? 0, ui);
  for (const s of world.sticks) {
    if (s.broken || s.kind !== 'pin') continue;
    const A = world.particles[s.a];
    ctx.fillStyle = '#2c3540';
    ctx.beginPath(); ctx.arc(A.x, A.y, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cfd8e2';
    ctx.beginPath(); ctx.arc(A.x - 1, A.y - 1, 1.3, 0, Math.PI * 2); ctx.fill();
  }
  fx.draw(ctx);
  // Drag line / ghost preview.
  if (ui.drag) {
    ctx.strokeStyle = ui.drag.color; ctx.lineWidth = 3; ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(ui.drag.x1, ui.drag.y1); ctx.lineTo(ui.drag.x2, ui.drag.y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ui.drag.color;
    ctx.beginPath(); ctx.arc(ui.drag.x2, ui.drag.y2, 5, 0, Math.PI * 2); ctx.fill();
  }
}

function cloud(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.arc(x + r * 0.55, y + 3, r * 0.45, 0, Math.PI * 2);
  ctx.arc(x - r * 0.55, y + 4, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawBody(ctx, world, b, stress, ui) {
  const P = world.particles;
  const corners = b.pts.map(i => P[i]);
  ctx.save();
  if (ui.shadows) { ctx.shadowColor = 'rgba(20,30,20,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 4; }
  if (b.kind === 'circle') poly(ctx, corners.slice(1));
  else poly(ctx, corners);
  const mats = {
    wood: '#b07a3f', steel: '#8fa3b5', stone: '#9a9a94', glass: 'rgba(160,225,245,.55)',
    rubber: '#e2574c', wheel: '#33383f', barrel: '#a03d31', tnt: '#d43a2e',
    gold: '#f5b921', balloon: '#ff6b9d', rocket: '#e8ecf1',
  };
  ctx.fillStyle = mats[b.mat] ?? '#b07a3f';
  ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.clip();
  const cx = b.cx, cy = b.cy;
  const w = b.kind === 'circle' ? b.r * 2 : b.w, h = b.kind === 'circle' ? b.r * 2 : b.h;
  ctx.translate(cx, cy); ctx.rotate(b.angle); ctx.translate(-cx, -cy);
  const L = cx - w / 2, T = cy - h / 2;
  if (b.mat === 'wood') {
    ctx.strokeStyle = 'rgba(90,55,20,.45)'; ctx.lineWidth = 1.4;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(L + 3, T + (h / 4) * i + Math.sin(b.id * 9 + i) * 1.5);
      ctx.lineTo(L + w - 3, T + (h / 4) * i + Math.cos(b.id * 7 + i) * 1.5);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(60,35,10,.6)';
    for (const [nx, ny] of [[5, 5], [w - 5, 5], [5, h - 5], [w - 5, h - 5]]) { ctx.beginPath(); ctx.arc(L + nx, T + ny, 1.8, 0, Math.PI * 2); ctx.fill(); }
  } else if (b.mat === 'steel') {
    ctx.fillStyle = 'rgba(255,255,255,.20)'; ctx.fillRect(L, T, w, h * 0.32);
    ctx.fillStyle = '#54687c';
    for (const [nx, ny] of [[6, 6], [w - 6, 6], [6, h - 6], [w - 6, h - 6], [w / 2, h / 2]]) { ctx.beginPath(); ctx.arc(L + nx, T + ny, 2.2, 0, Math.PI * 2); ctx.fill(); }
  } else if (b.mat === 'stone') {
    ctx.fillStyle = 'rgba(60,60,55,.35)';
    for (let i = 0; i < 7; i++) ctx.fillRect(L + hash(b.id * 31 + i) * (w - 6), T + hash(b.id * 47 + i) * (h - 4), 3.4, 2.4);
    ctx.strokeStyle = 'rgba(60,60,55,.4)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(L + w * 0.2, T + h * 0.7); ctx.lineTo(L + w * 0.45, T + h * 0.4); ctx.lineTo(L + w * 0.7, T + h * 0.62); ctx.stroke();
  } else if (b.mat === 'glass') {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(L + w * 0.15, T + h - 2); ctx.lineTo(L + w * 0.45, T + 2); ctx.stroke();
    if (stress > 0.02) {
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L + 4, T + 2); ctx.lineTo(L + w * 0.5, T + h - 2); ctx.lineTo(L + w - 5, T + 3); ctx.stroke();
    }
  } else if (b.mat === 'rubber') {
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(L + w * 0.34, T + h * 0.3, w * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b7372c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, b.r * 0.62, 0.4, 2.4); ctx.stroke();
  } else if (b.mat === 'wheel') {
    ctx.fillStyle = '#596270';
    ctx.beginPath(); ctx.arc(cx, cy, b.r * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c7d0da'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * b.r * 0.8, cy + Math.sin(a) * b.r * 0.8); ctx.stroke();
    }
  } else if (b.mat === 'barrel') {
    ctx.fillStyle = '#7e2a20'; ctx.fillRect(L, T + h * 0.28, w, 5); ctx.fillRect(L, T + h * 0.66, w, 5);
    ctx.fillStyle = '#ffd94d';
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4); ctx.fillRect(-4.5, -4.5, 9, 9); ctx.restore();
  } else if (b.mat === 'tnt') {
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.min(15, w * 0.42)}px "Segoe UI", Arial`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('TNT', cx, cy);
  } else if (b.mat === 'gold') {
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(L, T, w, h * 0.3);
    ctx.fillStyle = '#a86e00'; ctx.font = `900 ${Math.min(11, w * 0.3)}px "Segoe UI", Arial`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GOLD', cx, cy + 1);
    if (hash(b.id + ((ui.time * 2) | 0)) > 0.86) {
      ctx.fillStyle = '#fff8d0';
      const sx = L + hash(b.id * 3 + ((ui.time * 2) | 0)) * w, sy = T + hash(b.id * 5 + ((ui.time * 2) | 0)) * h;
      ctx.fillRect(sx - 1, sy - 4, 2, 8); ctx.fillRect(sx - 4, sy - 1, 8, 2);
    }
  } else if (b.mat === 'balloon') {
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(L + w * 0.34, T + h * 0.28, w * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e14e7e';
    ctx.beginPath(); ctx.moveTo(cx - 4, T + h - 1); ctx.lineTo(cx + 4, T + h - 1); ctx.lineTo(cx, T + h + 5); ctx.closePath(); ctx.fill();
  } else if (b.mat === 'rocket') {
    ctx.fillStyle = '#d43a2e';
    ctx.beginPath(); ctx.moveTo(L, T + 2); ctx.lineTo(L + w, T + 2); ctx.lineTo(cx, T - 9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d43a2e'; ctx.fillRect(L - 4, T + h - 12, 5, 12); ctx.fillRect(L + w - 1, T + h - 12, 5, 12);
    ctx.fillStyle = '#7fb2e5';
    ctx.beginPath(); ctx.arc(cx, cy - 4, 4.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Outline.
  ctx.save();
  if (b.kind === 'circle') poly(ctx, corners.slice(1)); else poly(ctx, corners);
  ctx.strokeStyle = 'rgba(30,25,18,.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  // Stress blush: red overlay as strain grows.
  if (stress > 0.045) {
    ctx.save();
    if (b.kind === 'circle') poly(ctx, corners.slice(1)); else poly(ctx, corners);
    ctx.fillStyle = `rgba(255,45,25,${Math.min(0.55, (stress - 0.045) * 2.6)})`;
    ctx.fill();
    ctx.restore();
  }
}
