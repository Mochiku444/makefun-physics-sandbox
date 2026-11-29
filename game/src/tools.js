// tools.js — pointer and keyboard control for the six sandbox tools.
// Grab throws bodies around with a stiff spring on one particle; Place drops
// the selected part; Beam and Rope are drag-between-two-points tools; Erase
// removes a body; Bomb is exactly what it sounds like. Every visible action
// pushes an event so main.js can answer with effects and sound.

import { spawnPart, spawnBeam, spawnRope, partById } from './parts.js';

export const TOOLS = [
  { id: 'grab', name: '✋ Grab', key: '1', hint: 'Drag any part to move it. Flick and let go to throw it.' },
  { id: 'place', name: '🧱 Place part', key: '2', hint: 'Click the world to drop the selected part. Press R to rotate it first.' },
  { id: 'beam', name: '🔩 Beam', key: '3', hint: 'Drag from one part to another to bolt a beam between them. Hold Shift for steel.' },
  { id: 'rope', name: '🪢 Rope', key: '4', hint: 'Drag between two parts (or empty points) to hang a rope.' },
  { id: 'erase', name: '🧹 Erase', key: '5', hint: 'Click a part to remove it.' },
  { id: 'bomb', name: '💣 Bomb', key: '6', hint: 'Click anywhere to detonate. Barrels and TNT chain-react.' },
];

export class SandboxTools {
  constructor(canvas, world, getView) {
    this.canvas = canvas;
    this.world = world;
    this.getView = getView;         // () => {w, groundY}
    this.tool = 'place';
    this.partId = 'crate';
    this.angle = 0;
    this.mouse = { x: 0, y: 0, down: false };
    this.dragStart = null;
    this.grabbed = null;            // {particle, ox, oy}
    this.events = [];
    this.shift = false;

    canvas.addEventListener('pointerdown', e => this._down(e));
    canvas.addEventListener('pointermove', e => this._move(e));
    window.addEventListener('pointerup', e => this._up(e));
    canvas.addEventListener('pointerleave', () => { this.mouse.down = false; });
    window.addEventListener('keydown', e => {
      this.shift = e.shiftKey;
      const t = TOOLS.find(t2 => t2.key === e.key);
      if (t) { this.tool = t.id; this.events.push({ type: 'tool', tool: t.id }); }
      if (e.key === 'r' || e.key === 'R') this.angle += Math.PI / 12;
    });
    window.addEventListener('keyup', e => { this.shift = e.shiftKey; });
  }

  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _down(e) {
    const p = this._pos(e);
    this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.down = true;
    this.events.push({ type: 'gesture' });
    const world = this.world;
    if (this.tool === 'grab') {
      const body = world.bodyAt(p.x, p.y);
      if (body) {
        let best = body.pts[0], bd = Infinity;
        for (const i of body.pts) {
          const q = world.particles[i];
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < bd) { bd = d; best = i; }
        }
        this.grabbed = { particle: best, x: p.x, y: p.y };
      }
    } else if (this.tool === 'place') {
      const def = partById(this.partId);
      const { groundY } = this.getView();
      const halfH = def.shape === 'circle' ? def.r : Math.max(def.w, def.h) / 2;
      const y = Math.min(p.y, groundY - halfH * 0.4);
      const body = spawnPart(world, this.partId, p.x, y, this.angle);
      if (body) this.events.push({ type: 'place', x: p.x, y, body });
    } else if (this.tool === 'beam' || this.tool === 'rope') {
      this.dragStart = { x: p.x, y: p.y };
    } else if (this.tool === 'erase') {
      const body = world.bodyAt(p.x, p.y);
      if (body) {
        world.removeBody(body);
        this.events.push({ type: 'erase', x: body.cx, y: body.cy, body });
      }
    } else if (this.tool === 'bomb') {
      world.explode(p.x, p.y, 155, 980);
      this.events.push({ type: 'bomb', x: p.x, y: p.y });
    }
  }

  _move(e) {
    const p = this._pos(e);
    this.mouse.x = p.x; this.mouse.y = p.y;
    if (this.grabbed) { this.grabbed.x = p.x; this.grabbed.y = p.y; }
  }

  _up(e) {
    this.mouse.down = false;
    const p = this._pos(e);
    if (this.dragStart && (this.tool === 'beam' || this.tool === 'rope')) {
      const s = this.dragStart;
      if (Math.hypot(p.x - s.x, p.y - s.y) > 22) {
        if (this.tool === 'beam') {
          const beam = spawnBeam(this.world, s.x, s.y, p.x, p.y, this.shift ? 'steel' : 'wood');
          if (beam) this.events.push({ type: 'place', x: p.x, y: p.y, body: beam });
        } else {
          spawnRope(this.world, s.x, s.y, p.x, p.y);
          this.events.push({ type: 'rope', x: p.x, y: p.y });
        }
      }
    }
    this.dragStart = null;
    this.grabbed = null;
  }

  // Called by main before every physics step: the grab spring.
  preStep() {
    if (!this.grabbed) return;
    const p = this.world.particles[this.grabbed.particle];
    if (!p || p.inv === 0) { this.grabbed = null; return; }
    p.x += (this.grabbed.x - p.x) * 0.4;
    p.y += (this.grabbed.y - p.y) * 0.4;
    p.px += (this.grabbed.x - p.px) * 0.1;
    p.py += (this.grabbed.y - p.py) * 0.1;
  }

  uiState() {
    const ui = { drag: null, ghost: null };
    if (this.dragStart && (this.tool === 'beam' || this.tool === 'rope')) {
      ui.drag = { x1: this.dragStart.x, y1: this.dragStart.y, x2: this.mouse.x, y2: this.mouse.y,
        color: this.tool === 'beam' ? '#ffb02e' : '#7a5c38' };
    }
    if (this.tool === 'place' && !this.mouse.down) {
      const def = partById(this.partId);
      ui.ghost = { def, x: this.mouse.x, y: this.mouse.y, angle: this.angle };
    }
    return ui;
  }
}
