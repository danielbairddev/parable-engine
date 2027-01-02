/** Movement and idle behaviour outside of fights. No drawing in here, so it can be tested without a browser. */
import type { Board, Edge } from '../../rules-engine/src/index';

export type Dir = 'down' | 'left' | 'right' | 'up';
export type Pt = { x: number; y: number };
export interface Unit extends Pt { id: string; sprite: string; dir: Dir; walked: number; moving: boolean; path: Pt[] }
export interface Npc extends Unit { name: string; home: Pt; wait: number; roam: number; /** Out cold on the floor. */ down?: boolean; /** Only visiting. */ guest?: boolean }

const SPEED = 4.2, HALF_W = 0.28, HALF_H = 0.2, GAP = 1.3;
export const centre = (x: number, y: number): Pt => ({ x: x + 0.5, y: y + 0.5 });
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const square = (p: Pt): Pt => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
export const unit = (id: string, sprite: string, p: Pt): Unit => ({ ...p, id, sprite, dir: 'down', walked: 0, moving: false, path: [] });
const stops = (e: Edge | undefined) => !!e && (e.kind !== 'door' || !e.open);

export class World {
  lead = 0; marker: Pt | null = null;
  /** Off: only the leader walks, and the others wait where they are. */
  together = true;
  /** Whoever the leader is talking to. They hold still meanwhile. */
  partner: Npc | null = null;
  /** Says no to a step the game wants to stop, such as onto a trap. */
  gate: (u: Unit, x: number, y: number) => boolean = () => true;
  /** Floor that people who look where they put their feet walk around. */
  wary: (x: number, y: number) => boolean = () => false;
  /** Who can walk. Someone lying on the floor can't follow. */
  able: (u: Unit) => boolean = () => true;
  speed = 1;
  /** Moves a resident by their own routine. Returns false to let them wander near home instead. */
  driver: (c: Npc, dt: number) => boolean = () => false;
  /** Something a resident was told to do right now. It goes before their routine. */
  orders: (c: Npc, dt: number) => boolean = () => false;
  private trail: Pt[] = []; private goal: (() => void) | null = null;

  constructor(private board: () => Board, readonly party: Unit[], readonly npcs: Npc[], private random: () => number = Math.random) {}

  /** Squares people shouldn't stop on, such as a hatch. */
  keepClear: (x: number, y: number) => boolean = () => false;
  get leader() { return this.party[this.lead]; }
  open(x: number, y: number) {
    const b = this.board(), t = b.tiles[`${x},${y}`];
    return x >= 0 && y >= 0 && x < b.width && y < b.height && !t?.wall && !t?.solid;
  }
  /** Flames or acid. People walk around it if they can. */
  hot(x: number, y: number) { return !!this.board().tiles[`${x},${y}`]?.hazard; }
  /** Nobody waits in a fire. Returns true while they are getting out. */
  private escape(u: Unit, dt: number): boolean {
    const s = square(u); if (!this.hot(s.x, s.y)) return false; const end = u.path.at(-1);
    if (!end || this.hot(Math.floor(end.x), Math.floor(end.y))) { const seen = new Set([`${s.x},${s.y}`]), todo = [s]; let out: Pt | null = null; for (let i = 0; i < todo.length && i < 80 && !out; i++) { const p = todo[i]; if (!this.hot(p.x, p.y)) { out = p; break; } for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${p.x + dx},${p.y + dy}`; if (!seen.has(k) && this.steps(p.x, p.y, dx, dy)) { seen.add(k); todo.push({ x: p.x + dx, y: p.y + dy }); } } } if (!out) return false; u.path = this.route(u, centre(out.x, out.y)) ?? []; }
    this.follow(u, SPEED, dt); return true;
  }
  /** Can feet cross between two squares that share a side? */
  crosses(ax: number, ay: number, bx: number, by: number) {
    return !stops(this.board().edges?.[ax !== bx ? `v:${Math.max(ax, bx)},${ay}` : `h:${ax},${Math.max(ay, by)}`]);
  }
  /** One step in any of eight directions. Diagonals may not cut corners. */
  steps(x: number, y: number, dx: number, dy: number) {
    if (!this.open(x + dx, y + dy)) return false;
    if (!dx || !dy) return this.crosses(x, y, x + dx, y + dy);
    return this.open(x + dx, y) && this.open(x, y + dy) && this.crosses(x, y, x + dx, y) && this.crosses(x, y, x, y + dy)
      && this.crosses(x + dx, y, x + dx, y + dy) && this.crosses(x, y + dy, x + dx, y + dy);
  }
  /** Can someone stand with their feet exactly here? */
  fits(x: number, y: number) {
    const l = Math.floor(x - HALF_W), r = Math.floor(x + HALF_W), t = Math.floor(y - HALF_H), b = Math.floor(y + HALF_H);
    return this.open(l, t) && this.open(r, t) && this.open(l, b) && this.open(r, b)
      && (l === r || (this.crosses(l, t, r, t) && this.crosses(l, b, r, b))) && (t === b || (this.crosses(l, t, l, b) && this.crosses(r, t, r, b)));
  }
  private scorches(from: Pt, x: number, y: number) { const s = square(from), X = Math.floor(x), Y = Math.floor(y); return (X !== s.x || Y !== s.y) && this.hot(X, Y); }
  private clear(a: Pt, b: Pt) {
    const n = Math.ceil(dist(a, b) / 0.1);
    for (let i = 1; i <= n; i++) if (!this.fits(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n) || this.scorches(a, a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false;
    return true;
  }

  /** Shortest route over open squares. */
  route(from: Pt, to: Pt): Pt[] | null {
    const { width: w } = this.board(), sx = Math.floor(from.x), sy = Math.floor(from.y), tx = Math.floor(to.x), ty = Math.floor(to.y);
    if (!this.open(tx, ty)) return null;
    const start = sy * w + sx, goal = ty * w + tx, cost = new Map([[start, 0]]), prev = new Map<number, number>(), todo = new Set([start]);
    const guess = (i: number) => { const dx = Math.abs(i % w - tx), dy = Math.abs(Math.floor(i / w) - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    while (todo.size) {
      let at = -1, best = Infinity;
      for (const i of todo) { const f = cost.get(i)! + guess(i); if (f < best) { best = f; at = i; } }
      if (at === goal) {
        const out: Pt[] = [];
        for (let i = at; i !== start; i = prev.get(i)!) out.unshift(centre(i % w, Math.floor(i / w)));
        // Someone at the edge of their square may need to step to its middle first, or they would clip a corner.
        if (!out.length || !this.clear(from, out[0])) out.unshift(centre(sx, sy));
        return out;
      }
      todo.delete(at);
      const x = at % w, y = Math.floor(at / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || !this.steps(x, y, dx, dy)) continue;
        const c = cost.get(at)! + (dx && dy ? 1.414 : 1) + (this.hot(x + dx, y + dy) ? 9 : 0) + (this.wary(x + dx, y + dy) ? 40 : 0), n = (y + dy) * w + x + dx;
        if (c < (cost.get(n) ?? Infinity)) { cost.set(n, c); prev.set(n, at); todo.add(n); }
      }
    }
    return null;
  }

  /** Walk to a square. */
  go(x: number, y: number): boolean {
    const path = this.route(this.leader, centre(x, y)); if (!path) return false;
    this.goal = null; this.leader.path = path; this.marker = centre(x, y);
    return true;
  }
  /** Walk to the best of these squares, turn to `face`, then do something. */
  approach(spots: Pt[], face: Pt, done: () => void): boolean {
    const crowd = (p: Pt) => this.party.some(u => u !== this.leader && !u.path.length && dist(u, p) < 0.8);
    const routes = spots.map(p => ({ p: centre(p.x, p.y), r: this.route(this.leader, centre(p.x, p.y)) })).filter(o => o.r)
      .map(o => ({ r: o.r!, cost: o.r!.length + (Math.abs(o.p.y - face.y) > 0.8 && Math.abs(o.p.x - face.x) < 0.8 ? 1 : 0) + (crowd(o.p) ? 2 : 0) })).sort((a, b) => a.cost - b.cost);
    if (!routes.length) return false;
    this.leader.path = routes[0].r; this.marker = null;
    this.goal = () => { this.face(this.leader, face.x - this.leader.x, face.y - this.leader.y); done(); };
    return true;
  }
  /** The open squares someone could stand on to reach this one. */
  beside(x: number, y: number): Pt[] {
    const out: Pt[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy; if (!this.open(nx, ny)) continue;
      const b = this.board(), wall = (k: string) => { const e = b.edges?.[k]; return !!e && e.kind !== 'rail' && !(e.kind === 'door' && e.open); };
      // Reaching past a corner is only possible when one of the two ways around it is free of walls.
      const v = (yy: number) => dx !== 0 && wall(`v:${Math.max(x, nx)},${yy}`), h = (xx: number) => dy !== 0 && wall(`h:${xx},${Math.max(y, ny)}`);
      if (dx && dy ? (v(y) || h(nx)) && (h(x) || v(ny)) : v(y) || h(x)) continue;
      out.push({ x: nx, y: ny });
    }
    return out;
  }

  personAt(x: number, y: number) { return this.npcs.find(c => Math.abs(c.x - x) < 0.5 && y > c.y - 1.3 && y < c.y + 0.35); }
  /** Walk up to someone and start talking. They wait where they are. */
  talkTo(c: Npc, done: () => void): boolean {
    c.path = []; const at = square(c), near = this.beside(at.x, at.y).filter(p => p.x === at.x || p.y === at.y);
    // A counter between two people doesn't stop a conversation.
    for (const s of [1, -1]) { const t = this.board().tiles[`${at.x},${at.y + s}`]; if (t?.solid && !t.wall && this.open(at.x, at.y + 2 * s) && this.crosses(at.x, at.y, at.x, at.y + s) && this.crosses(at.x, at.y + s, at.x, at.y + 2 * s)) near.push({ x: at.x, y: at.y + 2 * s }); }
    if (dist(this.leader, c) < 1.5) { this.halt(); this.goal = null; this.meet(c); done(); return true; }
    // Nobody walks up to somebody by standing on somebody else.
    const free = near.filter(p => !this.npcs.some(n => n !== c && dist(n, centre(p.x, p.y)) < 0.8));
    c.wait = 6;
    return this.approach(free.length ? free : near, c, () => { this.meet(c); done(); });
  }
  private meet(c: Npc) { this.partner = c; c.path = []; this.face(this.leader, c.x - this.leader.x, c.y - this.leader.y); this.face(c, this.leader.x - c.x, this.leader.y - c.y); }
  endTalk() { if (this.partner) this.partner.wait = 2; this.partner = null; }

  setLeader(i: number) {
    if (i === this.lead || !this.party[i]) return;
    this.lead = i; this.reset();
  }
  halt() { this.leader.path = []; this.goal = null; this.marker = null; }
  /** Forget all routes, for example after the party was moved. */
  reset() { this.trail = []; this.goal = null; this.marker = null; for (const u of this.party) { u.path = []; u.moving = false; } }

  face(u: Unit, dx: number, dy: number) {
    if (Math.abs(dx) > Math.abs(dy) * 1.2) u.dir = dx < 0 ? 'left' : 'right';
    else if (Math.abs(dy) > Math.abs(dx) * 1.2) u.dir = dy < 0 ? 'up' : 'down';
  }
  private allowed(u: Unit, x: number, y: number) {
    const a = square(u), b = square({ x, y });
    return (a.x === b.x && a.y === b.y) || this.gate(u, b.x, b.y);
  }
  /** Moves up to `step` squares in a direction, sliding along walls. */
  private push(u: Unit, dx: number, dy: number, step: number) {
    const len = Math.hypot(dx, dy); if (!len) return;
    const mx = dx / len * step, my = dy / len * step, ox = u.x, oy = u.y;
    if (mx && this.fits(u.x + mx, u.y) && this.allowed(u, u.x + mx, u.y)) u.x += mx;
    if (my && this.fits(u.x, u.y + my) && this.allowed(u, u.x, u.y + my)) u.y += my;
    this.face(u, dx, dy);
    const went = Math.hypot(u.x - ox, u.y - oy);
    if (went > step * 0.2) { u.moving = true; u.walked += went; }
  }
  /** One frame along a resident's own path. */
  walk(c: Npc, speed: number, dt: number) { this.follow(c, speed, dt); }
  private follow(u: Unit, speed: number, dt: number) {
    let left = speed * dt;
    while (u.path.length && left > 0) {
      const p = u.path[0], d = dist(u, p);
      this.face(u, p.x - u.x, p.y - u.y);
      const step = Math.min(d, left);
      if (d > 0) {
        const x = u.x + (p.x - u.x) / d * step, y = u.y + (p.y - u.y) / d * step;
        if (!this.allowed(u, x, y)) { u.path = []; if (u === this.leader) { this.goal = null; this.marker = null; } return; }
        u.x = x; u.y = y; u.moving = true; u.walked += step;
      }
      left -= step;
      if (step === d) u.path.shift();
    }
  }

  step(dt: number, keys: Pt = { x: 0, y: 0 }) {
    dt = Math.min(dt, 0.05);
    const lead = this.leader, fast = SPEED * this.speed;
    for (const u of [...this.party, ...this.npcs]) u.moving = false;
    if (this.partner) { this.followers(dt); return; }
    if (keys.x || keys.y) { this.halt(); this.push(lead, keys.x, keys.y, fast * dt); }
    else if (lead.path.length) {
      this.follow(lead, fast, dt);
      if (!lead.path.length) this.marker = null;
    }
    if (!lead.path.length && this.goal) { const g = this.goal; this.goal = null; g(); }
    if (!this.trail.length || dist(this.trail[0], lead) > 0.1) { this.trail.unshift({ x: lead.x, y: lead.y }); this.trail.length = Math.min(this.trail.length, 70); }
    this.followers(dt);
    for (const c of [...this.npcs]) if (!this.escape(c, dt) && !this.orders(c, dt) && !this.driver(c, dt)) this.idle(c, dt);
  }
  private followers(dt: number) {
    if (!this.together) return;
    this.party.filter(u => u !== this.leader && this.able(u)).forEach((u, i) => { if (!this.escape(u, dt)) this.keepUp(u, (i + 1) * GAP, dt); });
  }

  /** Followers walk in the leader's footsteps, and find their own way if they get cut off. */
  private keepUp(u: Unit, behind: number, dt: number) {
    let back = 0, target: Pt | null = null;
    for (let i = 1; i < this.trail.length; i++) {
      back += dist(this.trail[i - 1], this.trail[i]);
      if (back >= behind) { target = this.trail[i]; break; }
    }
    if (!target) { if (dist(u, this.leader) <= behind + 0.6) { u.path = []; return this.spread(u, dt); } target = this.leader; }
    const d = dist(u, target);
    if (d < 0.3) { u.path = []; if (!this.leader.moving) this.spread(u, dt); return; }
    const speed = SPEED * this.speed * (d > 1.5 ? 1.35 : 1);
    if (this.clear(u, target)) { u.path = []; this.push(u, target.x - u.x, target.y - u.y, Math.min(speed * dt, d)); }
    else {
      const end = u.path[u.path.length - 1];
      if (!end || dist(end, target) > 1.5) u.path = this.route(u, target) ?? [];
      this.follow(u, speed, dt);
    }
  }
  /** Standing party members step apart so nobody hides behind someone else. */
  private spread(u: Unit, dt: number) {
    for (const o of this.party) {
      const d = dist(u, o); if (o === u || d >= 1.1) continue;
      const dx = d > 0.01 ? u.x - o.x : this.random() - 0.5, dy = d > 0.01 ? u.y - o.y : this.random() - 0.5;
      const len = Math.hypot(dx, dy) || 1, s = 1.5 * dt, x = u.x + dx / len * s, y = u.y + dy / len * s;
      if (this.fits(x, y) && !this.scorches(u, x, y) && this.allowed(u, x, y)) { u.x = x; u.y = y; }
    }
  }

  /** Idle life: everyone wanders near home. */
  private idle(c: Npc, dt: number) {
    if (c.path.length) { this.follow(c, 1.4, dt); if (!c.path.length) c.wait = 2 + this.random() * 5; return; }
    const inTheWay = this.keepClear(Math.floor(c.x), Math.floor(c.y)); if (((c.wait -= dt) > 0 && !inTheWay) || !c.roam) return;
    c.wait = 1;
    const p = centre(Math.floor(c.home.x + (this.random() * 2 - 1) * c.roam), Math.floor(c.home.y + (this.random() * 2 - 1) * c.roam));
    if (this.keepClear(Math.floor(p.x), Math.floor(p.y))) return;
    if (!this.open(Math.floor(p.x), Math.floor(p.y))) return;
    if ([...this.party, ...this.npcs].some(o => o !== c && (dist(o, p) < 0.9 || (o.path.length > 0 && dist(o.path[o.path.length - 1], p) < 0.9)))) return;
    const r = this.route(c, p); if (r && r.length < 8) c.path = r;
  }
}
