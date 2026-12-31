/** Torchlight. Light is worked out on a fine grid and stopped by walls. */
import type { DungeonMap, Light } from './map';

export const PER_TILE = 6;
const AMBIENT = [0.3, 0.32, 0.44];

export class Lighting {
  readonly w: number; readonly h: number; private solid: boolean[]; private fixed: Float32Array[]; private carried: Float32Array; private at = { x: -99, y: -99 };
  constructor(private map: DungeonMap) {
    this.w = map.w * PER_TILE; this.h = map.h * PER_TILE;
    this.solid = map.terrain.map(t => t === 'void');
    this.fixed = map.lights.map(l => this.spread(l.x, l.y, l.radius));
    this.carried = new Float32Array(this.w * this.h);
  }
  private inside(x: number, y: number) {
    const { w, h, face } = this.map; return x >= 0 && y >= 0 && x < w && y < h && (!this.solid[y * w + x] || face[y * w + x]);
  }
  /** Points on a wall count as standing just in front of it, so walls are lit evenly. */
  private ground(x: number, y: number): [number, number] {
    let ty = Math.floor(y), tx = Math.floor(x); const { w, h, face } = this.map;
    if (!this.inside(tx, ty)) {
      const near = [[0, 1], [-1, 0], [1, 0], [0, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]].find(([dx, dy]) => this.inside(tx + dx, ty + dy));
      if (!near) return [x, y];
      if (near[0]) x = near[0] < 0 ? tx - 0.05 : tx + 1.05;
      if (near[1]) y = near[1] < 0 ? ty - 0.05 : ty + 1.05;
      tx += near[0]; ty += near[1];
    }
    if (tx < 0 || ty < 0 || tx >= w || ty >= h || !face[ty * w + tx]) return [x, y];
    while (ty < h && face[ty * w + tx]) ty++;
    return [x, ty + 0.05];
  }
  private sees(ax: number, ay: number, bx: number, by: number) {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.15), ex = Math.floor(bx), ey = Math.floor(by);
    for (let i = 1; i < n; i++) {
      const x = Math.floor(ax + (bx - ax) * i / n), y = Math.floor(ay + (by - ay) * i / n);
      if (this.solid[y * this.map.w + x] && !(x === ex && y === ey)) return false;
    }
    return true;
  }
  private spread(lx: number, ly: number, radius: number, out: Float32Array = new Float32Array(this.w * this.h)) {
    const [gx, gy] = this.ground(lx, ly);
    const x0 = Math.max(0, Math.floor((lx - radius) * PER_TILE)), x1 = Math.min(this.w, Math.ceil((lx + radius) * PER_TILE));
    const y0 = Math.max(0, Math.floor((ly - radius) * PER_TILE)), y1 = Math.min(this.h, Math.ceil((ly + radius) * PER_TILE));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const x = (i + 0.5) / PER_TILE, y = (j + 0.5) / PER_TILE, d = Math.hypot(x - lx, y - ly) / radius;
      if (d >= 1) continue;
      const [tx, ty] = this.ground(x, y);
      if (this.sees(gx, gy, tx, ty)) out[j * this.w + i] = (1 - d * d) ** 2;
    }
    return out;
  }
  /** Fills an RGBA picture with the light at this moment. */
  paint(out: Uint8ClampedArray, time: number, who: { x: number; y: number }) {
    if (Math.hypot(who.x - this.at.x, who.y - this.at.y) > 0.02) {   // only redo the leader's light when they move
      this.carried.fill(0); this.spread(who.x, who.y, 4.5, this.carried); this.at = { x: who.x, y: who.y };
    }
    const power = this.map.lights.map((_, i) => flicker(time, i));
    const lights: Light[] = this.map.lights;
    for (let i = 0, o = 0; i < this.carried.length; i++, o += 4) {
      const c = this.carried[i];
      let r = AMBIENT[0] + c * 0.42, g = AMBIENT[1] + c * 0.38, b = AMBIENT[2] + c * 0.3;
      for (let k = 0; k < lights.length; k++) {
        const v = this.fixed[k][i]; if (!v) continue;
        const p = v * power[k], col = lights[k].color; r += col[0] * p; g += col[1] * p; b += col[2] * p;
      }
      const top = 255 / Math.max(1, r, g, b);   // dim all three together, or bright spots turn green and pink
      out[o] = r * top; out[o + 1] = g * top; out[o + 2] = b * top; out[o + 3] = 255;
    }
  }
}
export const flicker = (t: number, i: number) => 0.8 + 0.06 * Math.sin(t * 7.3 + i * 2.1) + 0.05 * Math.sin(t * 13.7 + i * 5.3) + 0.03 * Math.sin(t * 23 + i);
