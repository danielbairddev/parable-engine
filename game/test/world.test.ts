import { expect, test } from 'vitest';
import type { Board } from '../../rules-engine/src/index';
import { World, centre, unit, type Npc } from '../src/world';

const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
/** `#` wall, `o` furniture, `.` floor. A thin wall with a door runs between columns 5 and 6. */
const PLAN = ['############', '#..........#', '#..oo......#', '#..........#', '#......oo..#', '#..........#', '############'];
function make(seed = 7, open = true) {
  const board = { width: 12, height: 7, tiles: {}, edges: {} } as unknown as Board;
  PLAN.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') board.tiles[`${x},${y}`] = { wall: true } as never; if (c === 'o') board.tiles[`${x},${y}`] = { solid: true } as never; }));
  for (let y = 1; y < 6; y++) board.edges![`v:6,${y}`] = (y === 3 ? { kind: 'door', open } : { kind: 'wall' }) as never;
  const party = [[2, 3], [1, 3], [1, 4], [2, 4]].map(([x, y], i) => unit(`p${i}`, '', centre(x, y)));
  const npc: Npc = { ...unit('n', '', centre(9, 2)), name: 'N', home: centre(9, 2), wait: 0, roam: 2 };
  return { board, w: new World(() => board, party, [npc], seeded(seed)) };
}
const run = (w: World, s: number, keys = { x: 0, y: 0 }, each = () => {}) => { for (let t = 0; t < s; t += 1 / 60) { w.step(1 / 60, keys); each(); } };

test('nobody ever walks through a wall, thin wall or furniture', () => {
  for (const seed of [1, 2, 3]) {
    const { w } = make(seed), r = seeded(seed + 50);
    for (let i = 0; i < 60; i++) {
      if (i % 3 === 0) w.go(Math.floor(r() * 12), Math.floor(r() * 7)); if (i % 10 === 9) w.setLeader(Math.floor(r() * 4));
      run(w, 1.5, i % 3 ? { x: Math.round(r() * 2 - 1), y: Math.round(r() * 2 - 1) } : undefined, () => { for (const u of [...w.party, ...w.npcs]) if (!w.fits(u.x, u.y)) throw new Error(`${u.id} at ${u.x},${u.y}`); });
    }
  }
});
test('the way to the other room goes through the door, and only when it is open', () => {
  const path = make().w.route(centre(5, 1), centre(6, 1))!; expect(path.some(p => p.x === 5.5 && p.y === 3.5)).toBe(true); expect(path.some(p => p.x === 6.5 && p.y === 3.5)).toBe(true);
  expect(make(7, false).w.route(centre(5, 1), centre(6, 1))).toBeNull(); expect(make().w.go(0, 0)).toBe(false); expect(make().w.go(3, 2)).toBe(false);
});
test('things behind a thin wall are out of reach', () => { expect(make().w.beside(6, 1).every(p => p.x >= 6)).toBe(true); });
test('the party follows without piling up', () => {
  const { w } = make(); w.go(10, 5); run(w, 8); expect(Math.floor(w.leader.x)).toBe(10); expect(Math.floor(w.leader.y)).toBe(5);
  for (const u of w.party) { expect(Math.hypot(u.x - w.leader.x, u.y - w.leader.y)).toBeLessThan(5); for (const o of w.party) if (o !== u) expect(Math.hypot(u.x - o.x, u.y - o.y)).toBeGreaterThan(0.4); }
});
test('the gate stops the leader at the edge of a dangerous square', () => {
  const { w } = make(); let asked = 0; w.gate = (_, x) => { if (x < 5) return true; asked++; return false; }; w.go(10, 3); run(w, 5); expect(w.leader.x).toBeLessThan(5); expect(asked).toBeGreaterThan(0);
});
