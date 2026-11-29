// main.js — WRECKLAB conductor: builds the UI from the part/tool/challenge
// data, owns the fixed-step loop (delta clamped, so tab-switch spikes never
// explode the pile), drains physics events into effects and sound, tracks
// the HUD counters, and stages the deterministic ?shot= scenes used for the
// entry screenshots.

import { World } from './physics.js';
import { PARTS } from './parts.js';
import { arenaStatics, canyonStatics, PRESETS, presetById } from './scenes.js';
import { CHALLENGES, challengeById } from './challenges.js';
import { drawWorld, Fx } from './render.js';
import { Sfx } from './audio.js';
import { SandboxTools, TOOLS } from './tools.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const ctx = canvas.getContext('2d');

const QUALITIES = [
  { name: 'High', shadows: true, fx: 1, dpr: 2 },
  { name: 'Medium', shadows: false, fx: 0.6, dpr: 1.5 },
  { name: 'Low', shadows: false, fx: 0.3, dpr: 1 },
];
const GRAVITIES = [
  { name: 'DOWN', x: 0, y: 1500 }, { name: 'UP', x: 0, y: -1500 },
  { name: 'LEFT', x: -1500, y: 0 }, { name: 'RIGHT', x: 1500, y: 0 },
  { name: 'ZERO-G', x: 0, y: 0 },
];
const SPEEDS = [0.5, 1, 2];

const game = {
  world: new World(),
  fx: new Fx(),
  sfx: new Sfx(),
  view: { w: 960, h: 600, groundY: 536 },
  paused: false,
  speedIdx: 1,
  gravityIdx: 0,
  qualityIdx: localStorage.getItem('wrecklab-quality') ? +localStorage.getItem('wrecklab-quality') : 0,
  mode: { kind: 'preset', id: 'tower' },
  challengeState: null,
  challengeDone: false,
  completed: new Set(JSON.parse(localStorage.getItem('wrecklab-done') ?? '[]')),
  shake: 0,
  time: 0,
  staticsKind: 'arena',
};
game.sfx.muted = localStorage.getItem('wrecklab-muted') === '1';

let tools = null;

function newWorld() {
  game.world = new World();
  const g = GRAVITIES[game.gravityIdx];
  game.world.gravity.x = g.x; game.world.gravity.y = g.y;
  game.fx = new Fx();
  game.challengeState = null;
  game.challengeDone = false;
  if (tools) tools.world = game.world;
}

function loadPreset(id) {
  newWorld();
  game.mode = { kind: 'preset', id };
  game.staticsKind = id === 'canyon' ? 'canyon' : 'arena';
  presetById(id).build(game.world, game.view.w, game.view.groundY);
  game.world.calm(50);
  setObjective('Free play', 'Build anything. Topple everything. The challenges on the right give the yard a purpose when you want one.');
  markActive();
  toast(`${presetById(id).name} loaded`);
}

function loadChallenge(id) {
  newWorld();
  game.mode = { kind: 'challenge', id };
  const ch = challengeById(id);
  game.staticsKind = id === 'bridge' ? 'canyon' : 'arena';
  game.challengeState = ch.setup(game.world, game.view.w, game.view.groundY);
  game.world.calm(50);
  setObjective(ch.name, ch.desc, game.challengeState);
  markActive();
  toast(`Challenge: ${ch.name}`);
}

function loadEmpty() {
  newWorld();
  game.mode = { kind: 'free', id: null };
  game.staticsKind = 'arena';
  arenaStatics(game.world, game.view.w, game.view.groundY);
  setObjective('Free play', 'An empty yard. Pick a part on the left and click the world to start building.');
  markActive();
}

function setObjective(title, desc, state = null) {
  const el = $('objective');
  let html = `<div class="t">${title}</div><div>${desc}</div>`;
  if (state?.action) html += `<button id="objAction" style="margin-top:7px;width:100%">${state.action.label}</button>`;
  html += `<div class="prog" id="objProg"></div>`;
  el.innerHTML = html;
  const btn = $('objAction');
  if (btn) btn.addEventListener('click', () => {
    game.sfx.ensure(); game.sfx.click();
    state.action.run(game.world, state);
    btn.remove();
  });
}

function markActive() {
  document.querySelectorAll('.chal').forEach(b => b.classList.toggle('on', game.mode.kind === 'challenge' && b.dataset.id === game.mode.id));
  document.querySelectorAll('.preset').forEach(b => b.classList.toggle('on', game.mode.kind === 'preset' && b.dataset.id === game.mode.id));
}

// --- UI construction ---------------------------------------------------------

function buildUi() {
  const toolsEl = $('tools');
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool' + (tools.tool === t.id ? ' on' : '');
    b.dataset.id = t.id;
    b.innerHTML = `${t.name}<span class="k">${t.key}</span>`;
    b.addEventListener('click', () => { tools.tool = t.id; syncTools(); game.sfx.ensure(); game.sfx.click(); });
    toolsEl.appendChild(b);
  }
  const pal = $('palette');
  for (const p of PARTS) {
    const b = document.createElement('button');
    b.className = 'part' + (tools.partId === p.id ? ' on' : '');
    b.dataset.id = p.id;
    b.title = p.blurb;
    const c = document.createElement('canvas');
    c.width = 80; c.height = 60;
    drawIcon(c.getContext('2d'), p);
    b.appendChild(c);
    const s = document.createElement('span'); s.textContent = p.name;
    b.appendChild(s);
    b.addEventListener('click', () => { tools.partId = p.id; tools.tool = 'place'; syncTools(); game.sfx.ensure(); game.sfx.click(); });
    pal.appendChild(b);
  }
  const chEl = $('challenges');
  for (const ch of CHALLENGES) {
    const b = document.createElement('button');
    b.className = 'chal'; b.dataset.id = ch.id;
    b.innerHTML = `${ch.name} <span class="done">${game.completed.has(ch.id) ? '✓' : ''}</span><small>${ch.desc.split('.')[0]}.</small>`;
    b.addEventListener('click', () => { loadChallenge(ch.id); game.sfx.ensure(); });
    chEl.appendChild(b);
  }
  const prEl = $('presets');
  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.className = 'preset'; b.dataset.id = p.id;
    b.textContent = p.name;
    b.addEventListener('click', () => { loadPreset(p.id); game.sfx.ensure(); });
    prEl.appendChild(b);
  }
  $('btnPause').addEventListener('click', togglePause);
  $('btnSpeed').addEventListener('click', () => {
    game.speedIdx = (game.speedIdx + 1) % SPEEDS.length;
    $('btnSpeed').textContent = `Speed ${SPEEDS[game.speedIdx]}×`;
    game.sfx.click();
  });
  $('btnGravity').addEventListener('click', () => {
    game.gravityIdx = (game.gravityIdx + 1) % GRAVITIES.length;
    const g = GRAVITIES[game.gravityIdx];
    game.world.gravity.x = g.x; game.world.gravity.y = g.y;
    $('stGravity').textContent = g.name;
    toast(`Gravity: ${g.name}`);
    game.sfx.click();
  });
  $('btnSound').addEventListener('click', () => {
    game.sfx.muted = !game.sfx.muted;
    localStorage.setItem('wrecklab-muted', game.sfx.muted ? '1' : '0');
    $('btnSound').textContent = game.sfx.muted ? '🔇 Muted' : '🔊 Sound';
    if (!game.sfx.muted) { game.sfx.ensure(); game.sfx.click(); }
  });
  $('btnSound').textContent = game.sfx.muted ? '🔇 Muted' : '🔊 Sound';
  $('btnQuality').addEventListener('click', () => {
    game.qualityIdx = (game.qualityIdx + 1) % QUALITIES.length;
    localStorage.setItem('wrecklab-quality', String(game.qualityIdx));
    $('btnQuality').textContent = `Quality ${QUALITIES[game.qualityIdx].name}`;
    resize();
    game.sfx.click();
  });
  $('btnQuality').textContent = `Quality ${QUALITIES[game.qualityIdx].name}`;
  $('btnReset').addEventListener('click', () => {
    if (game.mode.kind === 'challenge') loadChallenge(game.mode.id);
    else if (game.mode.kind === 'preset') loadPreset(game.mode.id);
    else loadEmpty();
  });
  $('btnClear').addEventListener('click', loadEmpty);
  window.addEventListener('keydown', e => {
    if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); togglePause(); }
  });
  syncTools();
}

function drawIcon(c, p) {
  const colors = { wood: '#b07a3f', steel: '#8fa3b5', stone: '#9a9a94', glass: 'rgba(160,225,245,.8)',
    rubber: '#e2574c', wheel: '#33383f', barrel: '#a03d31', tnt: '#d43a2e', gold: '#f5b921',
    balloon: '#ff6b9d', rocket: '#e8ecf1' };
  c.fillStyle = colors[p.mat] ?? '#888';
  c.strokeStyle = 'rgba(20,20,20,.6)'; c.lineWidth = 3;
  if (p.shape === 'circle') {
    c.beginPath(); c.arc(40, 30, Math.min(24, p.r * 1.15), 0, Math.PI * 2); c.fill(); c.stroke();
  } else {
    const w = Math.min(64, p.w * 0.55), h = Math.min(44, Math.max(10, p.h * 0.8));
    c.fillRect(40 - w / 2, 30 - h / 2, w, h); c.strokeRect(40 - w / 2, 30 - h / 2, w, h);
  }
  if (p.id === 'tnt') { c.fillStyle = '#fff'; c.font = '900 15px Arial'; c.textAlign = 'center'; c.fillText('TNT', 40, 36); }
  if (p.id === 'gold') { c.fillStyle = '#a86e00'; c.font = '900 11px Arial'; c.textAlign = 'center'; c.fillText('GOLD', 40, 34); }
}

function syncTools() {
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.id === tools.tool));
  document.querySelectorAll('.part').forEach(b => b.classList.toggle('on', b.dataset.id === tools.partId && tools.tool === 'place'));
  const t = TOOLS.find(t2 => t2.id === tools.tool);
  $('hintbar').innerHTML = `<b>${t.name}:</b> ${t.hint} &nbsp;·&nbsp; Keys <b>1–6</b> switch tools · <b>R</b> rotates the next part · <b>Space</b> pauses`;
}

function togglePause() {
  game.paused = !game.paused;
  $('btnPause').textContent = game.paused ? '▶ Resume' : '⏸ Pause';
  $('btnPause').classList.toggle('on', game.paused);
}

let toastTimer = 0;
function toast(msg, ms = 2400) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

let bannerTimer = 0;
function banner(big, sub, ms = 2600) {
  const el = $('banner');
  el.querySelector('.big').textContent = big;
  el.querySelector('.sub').textContent = sub;
  el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// --- sizing ------------------------------------------------------------------

function resize() {
  const stage = $('stage');
  const r = stage.getBoundingClientRect();
  const q = QUALITIES[game.qualityIdx];
  const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
  game.view.w = Math.max(320, r.width);
  game.view.h = Math.max(240, r.height);
  game.view.groundY = game.view.h - 58;
  canvas.width = Math.round(game.view.w * dpr);
  canvas.height = Math.round(game.view.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Rebuild the current terrain for the new size (bodies keep their places).
  game.world.rebuildStatics(game.view.w, game.view.groundY);
}

// --- event draining: physics -> effects & sound -------------------------------

function drainEvents() {
  const q = QUALITIES[game.qualityIdx];
  for (const ev of game.world.events) {
    if (ev.type === 'hit') {
      game.sfx.thud(ev.strength);
      if (Math.random() < q.fx) game.fx.burst(ev.x, ev.y, 3, ['#d9c39a', '#b09a72'], 70, 2.4, 420);
    } else if (ev.type === 'snap') {
      game.sfx.snap();
      game.fx.burst(ev.x, ev.y, Math.round(7 * q.fx) + 2, ['#caa06a', '#8a6844'], 150, 2.6, 500);
    } else if (ev.type === 'boom') {
      game.sfx.boom(Math.min(1, ev.power / 900));
      game.fx.explosion(ev.x, ev.y, ev.r);
      game.shake = Math.min(16, ev.r * 0.09);
    } else if (ev.type === 'flame') {
      if (Math.random() < q.fx) game.fx.spawn(ev.x, ev.y, { vx: (Math.random() - 0.5) * 60, vy: 130 + Math.random() * 90,
        max: 0.28, size: 5, color: Math.random() < 0.5 ? '#ff9a3c' : '#ffd94d', grav: -60 });
    }
  }
  game.world.events.length = 0;
  for (const ev of tools.events) {
    if (ev.type === 'gesture') game.sfx.ensure();
    else if (ev.type === 'place') { game.sfx.click(); game.fx.burst(ev.x, ev.y, 4, ['#ffffff', '#d9c39a'], 60, 2, 200); }
    else if (ev.type === 'erase') game.fx.burst(ev.x, ev.y, 10, ['#cfd8e2', '#8fa3b5'], 130, 3, 300);
    else if (ev.type === 'bomb') { /* world.explode already queued its boom event */ }
    else if (ev.type === 'tool') syncTools();
  }
  tools.events.length = 0;
}

// Glass shatters and balloons pop once their structure gives up.
function checkFragile() {
  const world = game.world;
  for (const b of world.bodies) {
    if (!b.alive) continue;
    if (b.mat === 'glass') {
      const mine = world.sticks.filter(s => b.pts.includes(s.a));
      if (mine.length && mine.every(s => s.broken)) {
        world.removeBody(b);
        game.sfx.pop();
        game.fx.burst(b.cx, b.cy, 14, ['#bfeaff', '#7fd4f2', '#ffffff'], 210, 2.6, 380);
      }
    } else if (b.mat === 'balloon') {
      let maxStress = 0;
      for (const s of world.sticks) if (!s.broken && b.pts.includes(s.a)) maxStress = Math.max(maxStress, s.stress);
      if (maxStress > (b.data.popStrain ?? 0.5)) {
        world.removeBody(b);
        game.sfx.pop();
        game.fx.burst(b.cx, b.cy, 12, ['#ff6b9d', '#ffb3cd'], 190, 3, 60);
        toast('Pop! The balloon burst under the strain.');
      }
    }
  }
}

// Rockets light themselves shortly after spawning.
function checkRockets(dt) {
  for (const b of game.world.bodies) {
    if (!b.alive || b.data.partId !== 'rocket') continue;
    if (b.data.igniteAt && game.world.time >= b.data.igniteAt && !b.data.lit) {
      b.data.lit = true;
      b.thrust = 2400; b.fuel = 1.7;
      game.sfx.boom(0.3);
    }
    if (b.data.lit && b.fuel <= 0 && b.thrust) b.thrust = 0;
  }
}

// --- HUD ----------------------------------------------------------------------

let hudClock = 0;
function updateHud(dt) {
  hudClock += dt;
  if (hudClock < 0.25) return;
  hudClock = 0;
  const world = game.world;
  let parts = 0, toppled = 0;
  for (const b of world.bodies) if (b.alive) { parts++; if (b.toppled) toppled++; }
  let broken = 0;
  for (const s of world.sticks) if (s.broken && s.kind !== 'rope') broken++;
  $('stParts').textContent = parts;
  $('stToppled').textContent = toppled;
  $('stBroken').textContent = broken;
}

// --- main loop ------------------------------------------------------------------

let last = performance.now();
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  const q = QUALITIES[game.qualityIdx];

  if (!game.paused) {
    acc += dt * SPEEDS[game.speedIdx];
    const stepDt = 1 / 60;
    let n = 0;
    while (acc >= stepDt && n < 5) {
      tools.preStep();
      // Earthquake: shake every particle near the ground.
      const cs = game.challengeState;
      if (cs && cs.quake > 0) {
        cs.quake -= stepDt;
        game.shake = 7;
        for (const p of game.world.particles) {
          if (p.inv > 0 && p.y > game.view.groundY - 300) {
            p.x += (Math.random() - 0.5) * 7;
            p.px -= (Math.random() - 0.5) * 2.4;
          }
        }
      }
      game.world.step(stepDt);
      acc -= stepDt; n++;
    }
    if (n === 5) acc = 0;
    drainEvents();
    checkFragile();
    checkRockets(dt);
    game.fx.update(dt * SPEEDS[game.speedIdx]);
    // Challenge progress.
    if (game.mode.kind === 'challenge' && game.challengeState && !game.challengeDone) {
      const ch = challengeById(game.mode.id);
      const res = ch.check(game.world, game.challengeState, dt, game.view.groundY);
      const prog = $('objProg');
      if (prog) prog.textContent = res.progress;
      if (res.done) {
        game.challengeDone = true;
        game.completed.add(ch.id);
        localStorage.setItem('wrecklab-done', JSON.stringify([...game.completed]));
        banner('CHALLENGE COMPLETE!', ch.name);
        game.sfx.jingle();
        game.fx.burst(game.view.w / 2, game.view.h * 0.35, 42, ['#ffd94d', '#57d977', '#ff6b9d', '#7fb2e5'], 320, 3.4, 300);
        buildUiRefreshDone();
      }
    }
  }

  // Render.
  ctx.save();
  if (game.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    game.shake *= 0.88;
  }
  const tui = tools.uiState();
  drawWorld(ctx, game.world, game.view, game.fx, {
    time: game.time, shadows: q.shadows,
    zones: game.challengeState?.zones ?? null,
    drag: tui.drag,
  });
  if (tui.ghost) drawGhost(tui.ghost);
  if (game.paused) {
    ctx.fillStyle = 'rgba(10,16,24,.45)';
    ctx.fillRect(0, 0, game.view.w, game.view.h);
    ctx.fillStyle = '#fff'; ctx.font = '900 34px "Segoe UI", Arial'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', game.view.w / 2, game.view.h * 0.42);
  }
  ctx.restore();
  updateHud(dt);
}

function buildUiRefreshDone() {
  document.querySelectorAll('.chal').forEach(b => {
    if (game.completed.has(b.dataset.id) && !b.innerHTML.includes('✓')) {
      b.innerHTML = b.innerHTML.replace('<span class="done"></span>', '<span class="done">✓</span>');
    }
  });
}

function drawGhost(g) {
  const def = g.def;
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 2;
  ctx.translate(g.x, g.y); ctx.rotate(g.angle);
  if (def.shape === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, def.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillRect(-def.w / 2, -def.h / 2, def.w, def.h);
    ctx.strokeRect(-def.w / 2, -def.h / 2, def.w, def.h);
  }
  ctx.restore();
}

// --- shot staging (deterministic scenes for the entry screenshots) -------------

function stageShot(name) {
  const W = game.view.w, gy = game.view.groundY;
  // NOTE: loadPreset/loadChallenge replace game.world, so each branch reads
  // game.world only AFTER loading its scene.
  const settle = n => { const w = game.world; for (let i = 0; i < n; i++) { w.step(1 / 60); w.events.length = 0; } };
  if (name === 'cover') {
    loadPreset('tower');
    const world = game.world;
    settle(50);
    // Swing the wrecking ball, then blow the tower's base: the live frames
    // after staging catch the collapse mid-fall, gold and all.
    const ball = world.bodies.find(b => b.data.partId === 'boulder');
    if (ball) for (const i of ball.pts) { const p = world.particles[i]; p.px -= 7; }
    world.explode(W * 0.60, gy - 6, 165, 1150);
    settle(13);
  } else if (name === 'vehicle') {
    loadPreset('ramp');
    const world = game.world;
    settle(30);
    const cs = world.bodies.filter(b => b.tag === 'cartwheel');
    for (const w of cs) w.motor = 3.4;
    settle(540);
  } else if (name === 'build') {
    loadPreset('castle');
    settle(70);
  } else if (name === 'challenge') {
    loadChallenge('demolition');
    const world = game.world;
    settle(70);
    world.explode(W * 0.44, gy - 30, 170, 1050);
    settle(16);
    world.events.length = 0;
    world.explode(W * 0.55, gy - 90, 130, 800); // fresh flash for the photo
  }
  drainEvents();
}

// --- boot -----------------------------------------------------------------------

tools = new SandboxTools(canvas, game.world, () => game.view);
buildUi();
new ResizeObserver(resize).observe($('stage'));
resize();
loadPreset('tower');

const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  stageShot(shot);
  window.__shotReady = true;
}
window.__wrecklab = { game, loadPreset, loadChallenge, loadEmpty };
requestAnimationFrame(frame);
