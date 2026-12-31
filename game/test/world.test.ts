import { expect, test } from 'vitest';
import { buildMap } from '../src/map';
import { World } from '../src/world';
import { Lighting, PER_TILE } from '../src/light';

const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const make = (seed = 7) => new World(buildMap(), seeded(seed));
const run = (w: World, seconds: number, keys = { x: 0, y: 0 }, each = () => {}) => { for (let t = 0; t < seconds; t += 1 / 60) { w.step(1 / 60, keys); each(); } };
const everyone = (w: World) => [...w.party, ...w.creatures];

test('everyone starts on open floor', () => { const w = make(); for (const u of everyone(w)) expect(w.fits(u.x, u.y), u.id).toBe(true); });

test('every open tile can be reached', () => {
  const w = make();
  for (let y = 0; y < w.map.h; y++) for (let x = 0; x < w.map.w; x++) if (w.open(x, y)) expect(w.route(w.leader, { x: x + .5, y: y + .5 }), `${x},${y}`).not.toBeNull();
});

test('nobody ever walks into a wall, prop or water', () => {
  for (const seed of [1, 2, 3]) {
    const w = make(seed), r = seeded(seed + 50);
    for (let i = 0; i < 60; i++) {
      const keys = i % 3 ? { x: Math.round(r() * 2 - 1), y: Math.round(r() * 2 - 1) } : { x: 0, y: 0 };
      if (i % 3 === 0) w.clickTile(Math.floor(r() * w.map.w), Math.floor(r() * w.map.h));
      if (i % 10 === 9) w.setLeader(Math.floor(r() * 4));
      run(w, 1.5, keys, () => { for (const u of everyone(w)) if (!w.fits(u.x, u.y)) throw new Error(`${u.id} at ${u.x},${u.y}`); });
    }
  }
});

test('walls stop you even if you keep pushing', () => { const w = make(); run(w, 6, { x: -1, y: 0 }); expect(w.leader.x).toBeGreaterThan(5); });

test('the party follows down to the cellar without piling up', () => {
  const w = make(); expect(w.clickTile(10, 19)).toBe(true); run(w, 8);
  expect(Math.floor(w.leader.x)).toBe(10); expect(Math.floor(w.leader.y)).toBe(19);
  for (const u of w.party) { expect(Math.hypot(u.x - w.leader.x, u.y - w.leader.y)).toBeLessThan(4.5); for (const o of w.party) if (o !== u) expect(Math.hypot(u.x - o.x, u.y - o.y)).toBeGreaterThan(.5); }
});

test('clicking the chest walks over, opens it, and closes it again', () => {
  const w = make(), chest = w.map.props.find(p => p.opens)!;
  w.clickTile(17, 4); w.step(1 / 60); expect(chest.sprite).toBe('chest_closed');
  run(w, 4); expect(chest.sprite).toBe('chest_open'); w.clickTile(17, 4); run(w, .5); expect(chest.sprite).toBe('chest_closed');
});

test('water and walls cannot be walked to', () => { const w = make(); expect(w.clickTile(5, 20)).toBe(false); expect(w.clickTile(0, 0)).toBe(false); });

test('rats run from the party', () => {
  const w = make(), rat = w.creatures[1]; w.leader.x = rat.x - 1; w.leader.y = rat.y; run(w, 1.5);
  expect(Math.hypot(rat.x - w.leader.x, rat.y - w.leader.y)).toBeGreaterThan(2);
});

test('light from the guard room does not leak into the cellar corner', () => {
  const m = buildMap(); m.lights = m.lights.filter(l => l.y < 10); const l = new Lighting(m), px = new Uint8ClampedArray(l.w * l.h * 4);
  l.paint(px, 0, { x: 12, y: 9 }); const at = (x: number, y: number) => px[(Math.floor(y * PER_TILE) * l.w + Math.floor(x * PER_TILE)) * 4];
  expect(at(8.5, 5)).toBeGreaterThan(180); expect(at(8.5, 3)).toBeGreaterThan(150); expect(at(18.5, 20)).toBeLessThan(90);
});
