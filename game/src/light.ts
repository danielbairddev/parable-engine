/** Light and fog of war. Light is worked out on a fine grid and stopped by walls and closed doors. */
import type { Board } from '../../rules-engine/src/index';
import type { GameMap, Light } from './place';

export const PER_TILE = 6;
export interface Lamp { x: number; y: number; radius: number }
/** A stretch of wall standing up on screen. It hides the floor behind it, so it takes its light from the floor in front. */
export interface Face { x0: number; x1: number; line: number; height: number }
type RGB = [number, number, number];
const AMBIENT: Record<'bright' | 'below', RGB> = { bright: [0.46, 0.44, 0.5], below: [0.17, 0.18, 0.27] };
/** What elves and dwarves make out in the dark, and what the party remembers. */
const DARKVISION: RGB = [0.15, 0.17, 0.24], REMEMBERED: RGB = [0.13, 0.14, 0.21];
const LAMP: RGB = [1, 0.95, 0.8];

export function clearLine(b: Board, ax: number, ay: number, bx: number, by: number) {
  const shut = (k: string) => { const e = b.edges?.[k]; return !!e && (e.kind === 'wall' || (e.kind === 'door' && !e.open)); };
  const wall = (x: number, y: number) => !!b.tiles[`${x},${y}`]?.wall;
  const dx = bx - ax, dy = by - ay, ex = Math.floor(bx), ey = Math.floor(by);
  for (let k = Math.min(Math.floor(ax), ex) + 1, end = Math.max(Math.floor(ax), ex); k <= end; k++) {
    const y = Math.floor(ay + dy * (k - ax) / dx); if (shut(`v:${k},${y}`)) return false;
    const x = dx > 0 ? k : k - 1; if (wall(x, y) && !(x === ex && y === ey)) return false;
  }
  for (let k = Math.min(Math.floor(ay), ey) + 1, end = Math.max(Math.floor(ay), ey); k <= end; k++) {
    const x = Math.floor(ax + dx * (k - ay) / dy); if (shut(`h:${x},${k}`)) return false;
    const y = dy > 0 ? k : k - 1; if (wall(x, y) && !(x === ex && y === ey)) return false;
  }
  return true;
}

export class Lighting {
  readonly w: number; readonly h: number;
  private fixed: Float32Array[]; private lamps: Float32Array; private key = ''; private boardKey = '';
  /** Per square: 0 never seen, up to 1 in sight now. Fades smoothly. */
  readonly fog: Float32Array; readonly known: Uint8Array; readonly seen: Uint8Array;
  constructor(private map: GameMap, private board: () => Board) {
    this.w = map.w * PER_TILE; this.h = map.h * PER_TILE;
    this.fixed = map.lights.map(() => new Float32Array(this.w * this.h)); this.lamps = new Float32Array(this.w * this.h);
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
  private spread(l: { x: number; y: number; radius: number }, out: Float32Array) {
    const b = this.board(), { x: lx, y: ly, radius } = l;
    const x0 = Math.max(0, Math.floor((lx - radius) * PER_TILE)), x1 = Math.min(this.w, Math.ceil((lx + radius) * PER_TILE));
    const y0 = Math.max(0, Math.floor((ly - radius) * PER_TILE)), y1 = Math.min(this.h, Math.ceil((ly + radius) * PER_TILE));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const x = (i + 0.5) / PER_TILE, y = (j + 0.5) / PER_TILE, d = Math.hypot(x - lx, y - ly) / radius;
      if (d >= 1 || !this.inside(Math.floor(x), Math.floor(y))) continue;
      const v = (1 - d * d) ** 2, o = j * this.w + i; if (v > out[o] && clearLine(b, lx, ly, x, y)) out[o] = v;
    }
  }
  /** Works out what the party can see from here. `eyes` have a reach in the dark: 0 for humans and halflings. */
  look(eyes: { x: number; y: number; dark: number }[], lamps: Lamp[], everything = false) {
    const { w, h, rooms } = this.map, b = this.board();
    const doors = Object.entries(b.edges ?? {}).filter(([, e]) => e.kind === 'door' && e.open).map(([k]) => k).join();
    const key = doors + everything + [...eyes, ...lamps].map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';');
    if (key === this.key) return false;
    if (doors !== this.boardKey || !this.key) { this.map.lights.forEach((l, i) => { this.fixed[i].fill(0); this.spread(l, this.fixed[i]); }); this.boardKey = doors; }
    this.key = key; this.lamps.fill(0); for (const l of lamps) this.spread(l, this.lamps);
    const homes = new Set(eyes.map(e => rooms[Math.floor(e.y) * w + Math.floor(e.x)]));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; this.seen[i] = 0; if (!rooms[i]) continue;
      const cx = x + 0.5, cy = y + 0.5;
      const lit = this.map.bright.includes(rooms[i]!) || lamps.some(l => Math.hypot(l.x - cx, l.y - cy) <= l.radius && clearLine(b, l.x, l.y, cx, cy))
        || this.map.lights.some((_, k) => this.fixed[k][(y * PER_TILE + 3) * this.w + x * PER_TILE + 3] > 0.08);
      const ok = everything || (this.map.bright.includes(rooms[i]!) ? homes.has(rooms[i]!) : eyes.some(e => (lit || Math.hypot(e.x - cx, e.y - cy) <= e.dark) && clearLine(b, e.x, e.y, cx, cy)));
      if (ok) this.seen[i] = this.known[i] = 1;
    }
    return true;
  }
  visible(x: number, y: number) { return !!this.seen[Math.floor(y) * this.map.w + Math.floor(x)]; }
  /** Fills an RGBA picture with the light at this moment. */
  paint(out: Uint8ClampedArray, time: number, dt: number, faces: Face[]) {
    const { w, h, rooms, lights } = this.map, n = rooms.length;
    for (let i = 0; i < n; i++) { const want = this.seen[i] ? 1 : 0; this.fog[i] += (want - this.fog[i]) * Math.min(1, dt * 7); }
    const power = lights.map((l, i) => l.steady ? 1 : flicker(time, i));
    for (let j = 0, i = 0, o = 0; j < this.h; j++) for (let k = 0; k < this.w; k++, i++, o += 4) {
      const t = Math.floor(j / PER_TILE) * w + Math.floor(k / PER_TILE), room = rooms[t];
      let r = 0, g = 0, b = 0;
      if (room && this.known[t]) {
        // Blend the fog between neighbouring squares of the same room, so sight has no hard squares.
        const fx = (k + 0.5) / PER_TILE - 0.5, fy = (j + 0.5) / PER_TILE - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ux = fx - x0, uy = fy - y0;
        const f = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && rooms[y * w + x] === room ? this.fog[y * w + x] : this.fog[t];
        const see = (f(x0, y0) * (1 - ux) + f(x0 + 1, y0) * ux) * (1 - uy) + (f(x0, y0 + 1) * (1 - ux) + f(x0 + 1, y0 + 1) * ux) * uy;
        const a = this.map.bright.includes(room!) ? AMBIENT.bright : AMBIENT.below, c = this.lamps[i];
        r = a[0] + DARKVISION[0] + c * LAMP[0]; g = a[1] + DARKVISION[1] + c * LAMP[1]; b = a[2] + DARKVISION[2] + c * LAMP[2];
        for (let q = 0; q < lights.length; q++) {
          const v = this.fixed[q][i]; if (!v) continue;
          const p = v * power[q], col = lights[q].color; r += col[0] * p; g += col[1] * p; b += col[2] * p;
        }
        const top = 1 / Math.max(1, r, g, b);   // dim all three together, or bright spots turn green and pink
        r = REMEMBERED[0] + (r * top - REMEMBERED[0]) * see; g = REMEMBERED[1] + (g * top - REMEMBERED[1]) * see; b = REMEMBERED[2] + (b * top - REMEMBERED[2]) * see;
      }
      out[o] = r * 255; out[o + 1] = g * 255; out[o + 2] = b * 255; out[o + 3] = 255;
    }
    for (const [to, from] of this.rim) { out[to] = out[from]; out[to + 1] = out[from + 1]; out[to + 2] = out[from + 2]; }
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
