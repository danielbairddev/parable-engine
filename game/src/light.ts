/** Light and fog of war. Light is worked out on a fine grid and stopped by walls and closed doors. */
import type { Board } from '../../rules-engine/src/index';
import { houseOf, type GameMap, type Light } from './place';
import type { Game } from './game';

export const PER_TILE = 6;
export interface Lamp { x: number; y: number; radius: number }
/** A stretch of wall standing up on screen. It hides the floor behind it, so it takes its light from the floor in front. */
export interface Face { x0: number; x1: number; line: number; height: number }
type RGB = [number, number, number];
const AMBIENT: Record<'sky' | 'bright' | 'below', RGB> = { /** Daylight. */ sky: [0.85, 0.83, 0.74], bright: [0.46, 0.44, 0.5], below: [0.17, 0.18, 0.27] };
/** What elves and dwarves make out in the dark, and what the party remembers. */
const DARKVISION: RGB = [0.15, 0.17, 0.24], REMEMBERED: RGB = [0.13, 0.14, 0.21];
const LAMP: RGB = [1, 0.95, 0.8];

/** Whose eyes the party looks through, and how many squares each makes out in the dark. */
export const eyesOf = (g: Game) => g.party.filter(b => !b.down).map(b => ({ x: b.x, y: b.y, dark: (g.state.creatures[b.id]?.darkvision ?? 0) / 5 }));
/** Everybody who is a light: with a torch, a spell, or because they are made of fire. */
export const lampsOf = (g: Game): Lamp[] => [...g.party.filter(b => b.conds.includes('Light') || b.conds.includes('Torch')).map(b => ({ x: b.x, y: b.y, radius: 8 })),
  ...g.bodies.filter(b => !b.dead && !b.hidden && !b.gone && (b.sprite === 'fire_spider' || g.state.creatures[b.id]?.features.includes('Illumination'))).map(b => ({ x: b.x, y: b.y, radius: 4 }))];
/** Even in the dark people know what is right next to them, in squares. */
const TOUCH = 1.5;

export function clearLine(b: Board, ax: number, ay: number, bx: number, by: number) {
  const shut = (k: string) => { const e = b.edges?.[k]; return !!e && (e.kind === 'wall' || (e.kind === 'door' && !e.open)); };
  const wall = (x: number, y: number) => !!b.tiles[`${x},${y}`]?.wall;
  const dx = bx - ax, dy = by - ay, ex = Math.floor(bx), ey = Math.floor(by);
  // A line exactly through a corner passes if there is a way round on either side, as in the rules. Rounding would pick one side at random.
  const near = (v: number) => Math.abs(v - Math.round(v)) < 1e-9, corner = (x: number, y: number) => {
    const x0 = dx > 0 ? x - 1 : x, x1 = dx > 0 ? x : x - 1, y0 = dy > 0 ? y - 1 : y, y1 = dy > 0 ? y : y - 1; if (wall(x1, y1) && !(x1 === ex && y1 === ey)) return false;
    return !(wall(x1, y0) || shut(`v:${x},${y0}`) || shut(`h:${x1},${y}`)) || !(wall(x0, y1) || shut(`h:${x0},${y}`) || shut(`v:${x},${y1}`));
  };
  for (let k = Math.min(Math.floor(ax), ex) + 1, end = Math.max(Math.floor(ax), ex); k <= end; k++) {
    const v = ay + dy * (k - ax) / dx, y = Math.floor(v); if (dy && near(v)) { if (!corner(k, Math.round(v))) return false; continue; } if (shut(`v:${k},${y}`)) return false;
    const x = dx > 0 ? k : k - 1; if (wall(x, y) && !(x === ex && y === ey)) return false;
  }
  for (let k = Math.min(Math.floor(ay), ey) + 1, end = Math.max(Math.floor(ay), ey); k <= end; k++) {
    const v = ax + dx * (k - ay) / dy, x = Math.floor(v); if (dx && near(v)) { if (!corner(Math.round(v), k)) return false; continue; } if (shut(`h:${x},${k}`)) return false;
    const y = dy > 0 ? k : k - 1; if (wall(x, y) && !(x === ex && y === ey)) return false;
  }
  return true;
}

/** The light of one lamp that never moves, kept only for the squares it reaches. */
interface Pool { x0: number; y0: number; x1: number; y1: number; data: Float32Array }
export class Lighting {
  readonly w: number; readonly h: number;
  /** The rows of squares worth lighting: the place the party is in. A large world costs no more than a small one. */
  span: [number, number];
  private fixed: Pool[]; private lamps: Float32Array; private key = ''; private boardKey = '';
  /** Per square: 0 never seen, up to 1 in sight now. Fades smoothly. */
  readonly fog: Float32Array; readonly known: Uint8Array; readonly seen: Uint8Array;
  constructor(private map: GameMap, private board: () => Board) {
    this.w = map.w * PER_TILE; this.h = map.h * PER_TILE;
    this.span = [0, map.h]; this.fixed = map.lights.map(l => { const x0 = Math.max(0, Math.floor((l.x - l.radius) * PER_TILE)), y0 = Math.max(0, Math.floor((l.y - l.radius) * PER_TILE)), x1 = Math.min(this.w, Math.ceil((l.x + l.radius) * PER_TILE)), y1 = Math.min(this.h, Math.ceil((l.y + l.radius) * PER_TILE)); return { x0, y0, x1, y1, data: new Float32Array(Math.max(0, x1 - x0) * Math.max(0, y1 - y0)) }; }); this.lamps = new Float32Array(this.w * this.h);
    this.fog = new Float32Array(map.w * map.h); this.known = new Uint8Array(map.w * map.h); this.seen = new Uint8Array(map.w * map.h); this.findRim();
  }
  /** Walls stand partly outside the rooms, so the first bit of darkness around a room shares its light. */
  private rim: [to: number, from: number][] = [];
  private findRim() {
    const room = (i: number, j: number) => i >= 0 && j >= 0 && i < this.w && j < this.h && this.map.rooms[Math.floor(j / PER_TILE) * this.map.w + Math.floor(i / PER_TILE)] !== null;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      if (room(i, j)) continue; let best = 99, from = -1;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const d = x * x + y * y; if (d < best && room(i + x, j + y)) { best = d; from = (j + y) * this.w + i + x; } }
      if (from >= 0) this.rim.push([(j * this.w + i) * 4, from * 4]);
    }
  }
  private inside(x: number, y: number) { return x >= 0 && y >= 0 && x < this.map.w && y < this.map.h && this.map.rooms[y * this.map.w + x] !== null; }
  private at(p: Pool, i: number, j: number) { return i < p.x0 || i >= p.x1 || j < p.y0 || j >= p.y1 ? 0 : p.data[(j - p.y0) * (p.x1 - p.x0) + i - p.x0]; }
  private near(p: Pool) { return p.y1 > this.span[0] * PER_TILE && p.y0 < this.span[1] * PER_TILE; }
  private spread(l: { x: number; y: number; radius: number }, out: Float32Array, box?: Pool) {
    const b = this.board(), { x: lx, y: ly, radius } = l;
    const x0 = Math.max(0, Math.floor((lx - radius) * PER_TILE)), x1 = Math.min(this.w, Math.ceil((lx + radius) * PER_TILE));
    const y0 = Math.max(0, Math.floor((ly - radius) * PER_TILE)), y1 = Math.min(this.h, Math.ceil((ly + radius) * PER_TILE));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const x = (i + 0.5) / PER_TILE, y = (j + 0.5) / PER_TILE, d = Math.hypot(x - lx, y - ly) / radius;
      if (d >= 1 || !this.inside(Math.floor(x), Math.floor(y))) continue;
      const v = (1 - d * d) ** 2, o = box ? (j - box.y0) * (box.x1 - box.x0) + i - box.x0 : j * this.w + i; if (v > out[o] && clearLine(b, lx, ly, x, y)) out[o] = v;
    }
  }
  /** Works out what the party can see from here. `eyes` have a reach in the dark: 0 for humans and halflings, who still know the squares around them. */
  look(eyes: { x: number; y: number; dark: number }[], lamps: Lamp[], everything = false) {
    const { w, h, rooms } = this.map, b = this.board();
    const doors = Object.entries(b.edges ?? {}).filter(([, e]) => e.kind === 'door' && e.open).map(([k]) => k).join();
    const key = this.span.join() + doors + everything + [...eyes, ...lamps].map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';');
    if (key === this.key) return false;
    const lay = this.span.join() + doors; if (lay !== this.boardKey || !this.key) { this.map.lights.forEach((l, i) => { const p = this.fixed[i]; if (!this.near(p)) return; p.data.fill(0); this.spread(l, p.data, p); }); this.boardKey = lay; }
    this.key = key; this.lamps.fill(0); for (const l of lamps) this.spread(l, this.lamps);
    const homes = new Set(eyes.map(e => rooms[Math.floor(e.y) * w + Math.floor(e.x)])), bright = new Set(this.map.bright); for (const r of [...homes]) { const out = this.map.houses?.[houseOf(this.map, r) ?? '']?.land; if (out) homes.add(out); }
    this.seen.fill(0); for (let y = Math.max(0, this.span[0]); y < Math.min(h, this.span[1]); y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!rooms[i]) continue;
      const cx = x + 0.5, cy = y + 0.5;
      const lit = bright.has(rooms[i]!) || lamps.some(l => Math.hypot(l.x - cx, l.y - cy) <= l.radius && clearLine(b, l.x, l.y, cx, cy))
        || this.fixed.some(p => this.at(p, x * PER_TILE + 3, y * PER_TILE + 3) > 0.08);
      const ok = everything || (bright.has(rooms[i]!) ? homes.has(rooms[i]!) : eyes.some(e => (lit || Math.hypot(e.x - cx, e.y - cy) <= Math.max(e.dark, TOUCH)) && clearLine(b, e.x, e.y, cx, cy)));
      if (ok) this.seen[i] = this.known[i] = 1;
    }
    return true;
  }
  visible(x: number, y: number) { return !!this.seen[Math.floor(y) * this.map.w + Math.floor(x)]; }
  /** Fills an RGBA picture with the light at this moment. */
  paint(out: Uint8ClampedArray, time: number, dt: number, faces: Face[]) {
    const { w, h, rooms, lights } = this.map, n = rooms.length;
    for (let i = 0; i < n; i++) { const want = this.seen[i] ? 1 : 0; this.fog[i] += (want - this.fog[i]) * Math.min(1, dt * 7); }
    const moods = new Map<string, RGB>(), ambient = (room: string) => { let a = moods.get(room); if (!a) moods.set(room, a = this.map.lands?.[room] ? AMBIENT.sky : this.map.bright.includes(room) ? AMBIENT.bright : AMBIENT.below); return a; };
    const power = lights.map((l, i) => l.steady ? 1 : flicker(time, i));
    const first = Math.max(0, this.span[0]) * PER_TILE, last = Math.min(h, this.span[1]) * PER_TILE, pools = this.fixed.map((p, q) => ({ p, q })).filter(({ p }) => this.near(p));
    for (let j = first, i = first * this.w, o = i * 4; j < last; j++) for (let k = 0; k < this.w; k++, i++, o += 4) {
      const t = Math.floor(j / PER_TILE) * w + Math.floor(k / PER_TILE), room = rooms[t];
      let r = 0, g = 0, b = 0;
      if (room && this.known[t]) {
        // Blend the fog between neighbouring squares of the same room, so sight has no hard squares.
        const fx = (k + 0.5) / PER_TILE - 0.5, fy = (j + 0.5) / PER_TILE - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ux = fx - x0, uy = fy - y0;
        const f = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && rooms[y * w + x] === room ? this.fog[y * w + x] : this.fog[t];
        const see = (f(x0, y0) * (1 - ux) + f(x0 + 1, y0) * ux) * (1 - uy) + (f(x0, y0 + 1) * (1 - ux) + f(x0 + 1, y0 + 1) * ux) * uy;
        const a = ambient(room), c = this.lamps[i];
        r = a[0] + DARKVISION[0] + c * LAMP[0]; g = a[1] + DARKVISION[1] + c * LAMP[1]; b = a[2] + DARKVISION[2] + c * LAMP[2];
        for (const { p: box, q } of pools) {
          const v = this.at(box, k, j); if (!v) continue;
          const p = v * power[q], col = lights[q].color; r += col[0] * p; g += col[1] * p; b += col[2] * p;
        }
        const top = 1 / Math.max(1, r, g, b);   // dim all three together, or bright spots turn green and pink
        r = REMEMBERED[0] + (r * top - REMEMBERED[0]) * see; g = REMEMBERED[1] + (g * top - REMEMBERED[1]) * see; b = REMEMBERED[2] + (b * top - REMEMBERED[2]) * see;
      }
      out[o] = r * 255; out[o + 1] = g * 255; out[o + 2] = b * 255; out[o + 3] = 255;
    }
    const lo = first * this.w * 4, hi = last * this.w * 4; for (const [to, from] of this.rim) { if (to < lo || to >= hi) continue; out[to] = out[from]; out[to + 1] = out[from + 1]; out[to + 2] = out[from + 2]; }
    for (const f of faces) {
      const from = f.line * PER_TILE, top = Math.max(0, Math.floor((f.line - f.height) * PER_TILE));
      if (from >= this.h) continue;
      for (let k = Math.max(0, Math.floor(f.x0 * PER_TILE)); k < Math.min(this.w, Math.ceil(f.x1 * PER_TILE)); k++) {
        const s = (from * this.w + Math.max(f.x0 * PER_TILE, Math.min(f.x1 * PER_TILE - 1, k)) | 0) * 4;
        for (let j = top; j < from; j++) { const o = (j * this.w + k) * 4; for (let c = 0; c < 3; c++) out[o + c] = out[s + c]; }
      }
    }
  }
}
export const flicker = (t: number, i: number) => 0.8 + 0.06 * Math.sin(t * 7.3 + i * 2.1) + 0.05 * Math.sin(t * 13.7 + i * 5.3) + 0.03 * Math.sin(t * 23 + i);
export type { Light };
