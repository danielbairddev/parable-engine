/** Small floor plans, drawn from the map the game plays on. */
import type { GameMap } from '../src/place'
import type { Chart, Floor, Spot } from './guide'

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** The part of the map a floor takes up, in squares. */
export function bounds(m: GameMap, floor: Floor): Box {
  const mine = new Set(floor.areas), b = { x0: m.w, y0: m.h, x1: 0, y1: 0 };
  m.rooms.forEach((r, i) => { if (!r || !mine.has(r)) return; const x = i % m.w, y = Math.floor(i / m.w); b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x + 1); b.y1 = Math.max(b.y1, y + 1); });
  return b;
}
export const cells = (m: GameMap, room: string): Spot[] => m.rooms.flatMap((r, i) => r === room ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []);
/** Where a line of the map lies: the one above a square, or the one to its left. */
export function edgeAt(key: string): { x0: number; y0: number; x1: number; y1: number } { const [side, x, y] = key.split(/[:,]/), X = Number(x), Y = Number(y); return side === 'h' ? { x0: X, y0: Y, x1: X + 1, y1: Y } : { x0: X, y0: Y, x1: X, y1: Y + 1 }; }

const sheet = (w: number, h: number, s: number) => { const c = document.createElement('canvas'); c.width = w * s; c.height = h * s; return [c, c.getContext('2d')!] as const; };
export function plan(m: GameMap, edges: Record<string, { kind: string }>, floor: Floor, s = 8): HTMLCanvasElement {
  const b = bounds(m, floor), [c, g] = sheet(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1, s), X = (x: number) => (x - b.x0 + 0.5) * s, Y = (y: number) => (y - b.y0 + 0.5) * s;
  floor.areas.forEach((room, i) => { g.fillStyle = m.lands?.[room] ? '#5d7350' : ['#c9a877', '#b8935f', '#d4b98c', '#a98458'][i % 4]; for (const p of cells(m, room)) g.fillRect(X(p.x), Y(p.y), s, s); });
  const on = (x: number, y: number) => floor.areas.includes(m.rooms[y * m.w + x] ?? '');
  for (const pass of ['wall', 'door']) for (const [key, e] of Object.entries(edges)) {
    if ((e.kind === 'door') !== (pass === 'door')) continue; const l = edgeAt(key), side = key[0] === 'h'; if (!on(l.x0, l.y0) && !(side ? on(l.x0, l.y0 - 1) : on(l.x0 - 1, l.y0))) continue;
    g.strokeStyle = pass === 'door' ? '#fff0cf' : '#2a1c20'; g.lineWidth = s * (pass === 'door' ? 0.3 : 0.28); g.lineCap = 'square'; g.beginPath(); const in_ = pass === 'door' ? s * 0.2 : 0; g.moveTo(X(l.x0) + (side ? in_ : 0), Y(l.y0) + (side ? 0 : in_)); g.lineTo(X(l.x1) - (side ? in_ : 0), Y(l.y1) - (side ? 0 : in_)); g.stroke();
  }
  return c;
}
export function chartPlan(chart: Chart, s = 4): HTMLCanvasElement {
  const [c, g] = sheet(chart.rows[0].length, chart.rows.length, s); chart.rows.forEach((row, y) => [...row].forEach((k, x) => { g.fillStyle = chart.colors[k] ?? '#444'; g.fillRect(x * s, y * s, s, s); })); return c;
}
