/** Movement and idle behaviour. No drawing in here, so it can be tested without a browser. */
import type { DungeonMap, Prop } from './map';

export type Dir = 'down' | 'left' | 'right' | 'up';
export type Pt = { x: number; y: number };
export interface Unit extends Pt { id: string; sprite: string; dir: Dir; walked: number; moving: boolean; path: Pt[] }
export interface Creature extends Unit { kind: 'rat' | 'centipede' | 'gnome'; wait: number; home: Pt }

const SPEED = 4.2, HALF_W = 0.28, HALF_H = 0.2, GAP = 1.3;
const centre = (x: number, y: number): Pt => ({ x: x + 0.5, y: y + 0.5 });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export class World {
  party: Unit[]; creatures: Creature[]; lead = 0; marker: Pt | null = null;
  /** Whoever the leader is talking to. Everything but the followers holds still meanwhile. */
  partner: Creature | null = null;
  private blocked: boolean[]; private trail: Pt[] = []; private pending: Prop | null = null; private seeking: Creature | null = null;

  constructor(readonly map: DungeonMap, private random: () => number = Math.random) {
    this.blocked = map.terrain.map(t => t === 'void' || t === 'water');
    for (const p of map.props) for (const [x, y] of p.blocks) this.blocked[y * map.w + x] = true;
    const unit = (sprite: string, p: Pt): Unit => ({ ...p, id: sprite, sprite, dir: 'down', walked: 0, moving: false, path: [] });
    const [px, py] = map.party;
    const spots = [[0, 0], [2, 0], [-1, 2], [1, 2]];
    this.party = ['fighter', 'wizard', 'rogue', 'cleric'].map((n, i) => unit(n, centre(px + spots[i][0], py + spots[i][1])));
    this.creatures = map.creatures.map((c, i) => ({ ...unit(c.sprite, centre(c.x, c.y)), id: `${c.sprite}${i}`, kind: c.kind, wait: this.random() * 3, home: centre(c.x, c.y) }));
  }

  get leader() { return this.party[this.lead]; }
  open(x: number, y: number) { return x >= 0 && y >= 0 && x < this.map.w && y < this.map.h && !this.blocked[y * this.map.w + x]; }
  /** Can someone stand with their feet exactly here? */
  fits(x: number, y: number) {
    return this.open(Math.floor(x - HALF_W), Math.floor(y - HALF_H)) && this.open(Math.floor(x + HALF_W), Math.floor(y - HALF_H))
      && this.open(Math.floor(x - HALF_W), Math.floor(y + HALF_H)) && this.open(Math.floor(x + HALF_W), Math.floor(y + HALF_H));
  }
  private clear(a: Pt, b: Pt) {
    const n = Math.ceil(dist(a, b) / 0.1);
    for (let i = 1; i <= n; i++) if (!this.fits(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false;
    return true;
  }

  /** Shortest route over open tiles. Diagonals may not cut corners. */
  route(from: Pt, to: Pt): Pt[] | null {
    const { w, h } = this.map, sx = Math.floor(from.x), sy = Math.floor(from.y), tx = Math.floor(to.x), ty = Math.floor(to.y);
    if (!this.open(tx, ty)) return null;
    const start = sy * w + sx, goal = ty * w + tx, cost = new Map([[start, 0]]), prev = new Map<number, number>(), todo = new Set([start]);
    const guess = (i: number) => { const dx = Math.abs(i % w - tx), dy = Math.abs(Math.floor(i / w) - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    while (todo.size) {
      let at = -1, best = Infinity;
      for (const i of todo) { const f = cost.get(i)! + guess(i); if (f < best) { best = f; at = i; } }
      if (at === goal) {
        const out: Pt[] = [];
        for (let i = at; i !== start; i = prev.get(i)!) out.unshift(centre(i % w, Math.floor(i / w)));
        // Someone at the edge of their tile may need to step to its middle first, or they would clip a corner.
        if (!out.length || !this.clear(from, out[0])) out.unshift(centre(sx, sy));
        return out;
      }
      todo.delete(at);
      const x = at % w, y = Math.floor(at / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h || !this.open(nx, ny)) continue;
        if (dx && dy && (!this.open(x + dx, y) || !this.open(x, y + dy))) continue;
        const c = cost.get(at)! + (dx && dy ? 1.414 : 1), n = ny * w + nx;
        if (c < (cost.get(n) ?? Infinity)) { cost.set(n, c); prev.set(n, at); todo.add(n); }
      }
    }
    return null;
  }

  propAt(x: number, y: number) { return this.map.props.find(p => p.opens && p.blocks.some(b => b[0] === x && b[1] === y)); }

  /** Click on a tile: walk there, or walk up to a chest and open or close it. */
  clickTile(x: number, y: number): boolean {
    const prop = this.propAt(x, y);
    this.pending = null; this.seeking = null;
    if (prop) {
      const path = this.beside(x, y); if (!path) return false;
      this.pending = prop; this.leader.path = path; this.marker = null;
      return true;
    }
    const path = this.route(this.leader, centre(x, y));
    if (!path) return false;
    this.leader.path = path; this.marker = path.length ? centre(x, y) : null;
    return true;
  }

  /** The best route to a tile next to this one. Beside is better than in front or behind, where one would hide the other. */
  private beside(x: number, y: number): Pt[] | null {
    const cost = (r: Pt[]) => {
      const end = r[r.length - 1] ?? this.leader, crowded = this.party.some(u => u !== this.leader && !u.path.length && dist(u, end) < 0.8);
      return r.length + (Math.floor(end.y) !== y ? 2.5 : 0) + (crowded ? 2 : 0);
    };
    const routes = [[0, 1], [-1, 0], [1, 0], [0, -1]].map(([dx, dy]) => this.route(this.leader, centre(x + dx, y + dy))).filter((r): r is Pt[] => !!r);
    return routes.sort((a, b) => cost(a) - cost(b))[0] ?? null;
  }

  /** Someone the party can talk to, at this exact point. Covers the whole body, not just the feet. */
  personAt(x: number, y: number) { return this.creatures.find(c => c.kind === 'gnome' && Math.abs(c.x - x) < 0.5 && y > c.y - 1.2 && y < c.y + 0.35); }
  /** Walk up to someone and start talking. They wait where they are. */
  talkTo(c: Creature): boolean {
    if (this.partner) return false;
    const path = this.beside(Math.floor(c.x), Math.floor(c.y)); if (!path) return false;
    this.pending = null; this.marker = null; this.seeking = c; c.path = []; this.leader.path = path;
    return true;
  }
  endTalk() { if (this.partner) this.partner.wait = 2; this.partner = null; }

  setLeader(i: number) {
    if (i === this.lead || !this.party[i]) return;
    this.lead = i; this.trail = []; this.pending = null; this.seeking = null; this.marker = null;
    for (const u of this.party) u.path = [];
  }

  private face(u: Unit, dx: number, dy: number) {
    if (Math.abs(dx) > Math.abs(dy) * 1.2) u.dir = dx < 0 ? 'left' : 'right';
    else if (Math.abs(dy) > Math.abs(dx) * 1.2) u.dir = dy < 0 ? 'up' : 'down';
  }
  /** Moves up to `step` tiles in a direction, sliding along walls. */
  private push(u: Unit, dx: number, dy: number, step: number) {
    const len = Math.hypot(dx, dy); if (!len) return;
    const mx = dx / len * step, my = dy / len * step, ox = u.x, oy = u.y;
    if (this.fits(u.x + mx, u.y)) u.x += mx;
    if (this.fits(u.x, u.y + my)) u.y += my;
    this.face(u, dx, dy);
    const went = Math.hypot(u.x - ox, u.y - oy);
    if (went > step * 0.2) { u.moving = true; u.walked += went; }
  }
  private follow(u: Unit, speed: number, dt: number) {
    let left = speed * dt;
    while (u.path.length && left > 0) {
      const p = u.path[0], d = dist(u, p);
      this.face(u, p.x - u.x, p.y - u.y);
      const step = Math.min(d, left);
      if (d > 0) { u.x += (p.x - u.x) / d * step; u.y += (p.y - u.y) / d * step; u.moving = true; u.walked += step; }
      left -= step;
      if (step === d) u.path.shift();
    }
  }

  step(dt: number, keys: Pt = { x: 0, y: 0 }) {
    dt = Math.min(dt, 0.05);
    const lead = this.leader;
    for (const u of [...this.party, ...this.creatures]) u.moving = false;
    if (this.partner) { this.followers(dt); return; }
    if (keys.x || keys.y) { lead.path = []; this.pending = null; this.seeking = null; this.marker = null; this.push(lead, keys.x, keys.y, SPEED * dt); }
    else this.follow(lead, SPEED, dt);
    if (!lead.path.length) {
      this.marker = null;
      if (this.pending?.opens) {
        const p = this.pending; [p.sprite, p.opens] = [p.opens!, p.sprite]; this.pending = null;
        this.face(lead, p.x - lead.x, p.y - 0.5 - lead.y);
      }
      if (this.seeking) {
        const c = this.partner = this.seeking; this.seeking = null;
        this.face(lead, c.x - lead.x, c.y - lead.y); this.face(c, lead.x - c.x, lead.y - c.y);
      }
    }
    if (!this.trail.length || dist(this.trail[0], lead) > 0.1) { this.trail.unshift({ x: lead.x, y: lead.y }); this.trail.length = Math.min(this.trail.length, 60); }
    this.followers(dt);
    for (const c of this.creatures) if (c !== this.seeking && c !== this.partner) this.idle(c, dt);
  }
  private followers(dt: number) { this.party.filter(u => u !== this.leader).forEach((u, i) => this.keepUp(u, (i + 1) * GAP, dt)); }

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
    const speed = SPEED * (d > 1.5 ? 1.35 : 1);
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
      const len = Math.hypot(dx, dy) || 1, s = 1.5 * dt;
      if (this.fits(u.x + dx / len * s, u.y + dy / len * s)) { u.x += dx / len * s; u.y += dy / len * s; }
    }
  }

  /** Idle life: everyone wanders near home, and rats bolt when the party gets close. */
  private idle(c: Creature, dt: number) {
    const near = this.party.reduce((a, b) => dist(a, c) < dist(b, c) ? a : b);
    const scared = c.kind === 'rat' && dist(near, c) < 2.6;
    if (scared && (!c.path.length || dist(c.path[c.path.length - 1], near) < 2.6)) {
      let best: Pt[] | null = null, score = dist(near, c) + 0.5;
      for (let i = 0; i < 12; i++) {
        const p = this.spot(c, 5); if (!p) continue;
        const r = this.route(c, p), s = dist(p, near); if (r && r.length < 9 && s > score) { best = r; score = s; }
      }
      if (best) c.path = best;
    }
    if (c.path.length) { this.follow(c, scared ? 4.6 : c.kind === 'gnome' ? 1.4 : 1.8, dt); if (!c.path.length) c.wait = 1 + this.random() * 4; return; }
    if ((c.wait -= dt) > 0) return;
    c.wait = 1;
    const p = this.spot(c, 3, c.home); if (p) { const r = this.route(c, p); if (r && r.length < 7) c.path = r; }
  }
  /** A random open tile that nobody else is on or heading for. */
  private spot(c: Creature, reach: number, around: Pt = c): Pt | null {
    const p = centre(Math.floor(around.x + (this.random() * 2 - 1) * reach), Math.floor(around.y + (this.random() * 2 - 1) * reach));
    if (!this.open(Math.floor(p.x), Math.floor(p.y))) return null;
    const taken = [...this.party, ...this.creatures].some(o => o !== c && (dist(o, p) < 0.9 || (o.path.length > 0 && dist(o.path[o.path.length - 1], p) < 0.9)));
    return taken ? null : p;
  }
}
