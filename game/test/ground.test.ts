import { expect, test } from 'vitest'
import atlas from '../../art/game/atlas.json'
import { Table } from '../host/table'
import { FLOORS } from '../src/build'
import { GROUNDS, paint, texture, turf, type Ground } from '../src/ground'
import { taproom } from '../host/taproom'

test('every texture joins up with itself on all sides', () => {
  for (const g of GROUNDS) {
    const { size: n, rgb } = texture(g), at = (x: number, y: number) => rgb[(((y + n) % n) * n + (x + n) % n) * 3]
    const jump = (d: (i: number) => number) => Array.from({ length: n }, (_, i) => Math.abs(d(i))).reduce((a, b) => a + b) / n
    const inside = (jump(i => at(40, i) - at(41, i)) + jump(i => at(97, i) - at(98, i)) + jump(i => at(i, 62) - at(i, 63)) + jump(i => at(i, 125) - at(i, 126))) / 4
    expect(jump(i => at(-1, i) - at(0, i)), g).toBeLessThan(inside * 3 + 8)
    if (g !== 'crops') expect(jump(i => at(i, -1) - at(i, 0)), g).toBeLessThan(inside * 3 + 8)
  }
})

test('two kinds of ground grow into each other, the same from wherever they are painted, and leave houses alone', () => {
  const at = (x: number, y: number): Ground | null => x === 2 && y === 2 ? null : x < 5 ? 'grass' : 'road', plain = (g: Ground) => ({ size: 1, rgb: new Uint8ClampedArray([GROUNDS.indexOf(g) * 80 + 40, 0, 0]) })
  const big = paint(0, 0, 10, 8, at, plain), W = 240, px = (x: number, y: number) => big[(y * W + x) * 4]
  // Where the grass ends changes from row to row, but never by more than a square.
  const ends = Array.from({ length: 192 }, (_, y) => { let x = 0; while (px(x, y) < 90 && x < 239) x++; return x }).filter((_, y) => y < 48 || y >= 72)
  expect(new Set(ends).size).toBeGreaterThan(6); expect(Math.min(...ends)).toBeGreaterThan(95); expect(Math.max(...ends)).toBeLessThan(145)
  expect(big[(60 * W + 60) * 4 + 3]).toBe(0); expect(big[(60 * W + 90) * 4 + 3]).toBe(255)
  const part = paint(3, 3, 4, 3, at, plain); let same = 0; for (let y = 2; y < 70; y++) for (let x = 2; x < 94; x++) if (part[(y * 96 + x) * 4] === px(x + 72, y + 72)) same++
  expect(same).toBe(68 * 92)
})

test('a large place is painted quickly', () => {
  const t = Date.now(); paint(0, 0, 54, 38, (x, y) => (x + y) % 9 < 3 ? 'paved' : 'grass'); expect(Date.now() - t).toBeLessThan(3000)
})

test('every floor a room can have is one the game can paint, a grassy room too', async () => {
  for (const floor of FLOORS) {
    const t = new Table(taproom), r = t.dispatch({ v: 1, commands: [{ op: 'deed', action: { do: 'build', form: { make: 'room', id: 'den', name: 'The den', about: 'Small.', from: '6,8', side: 's', way: 'door', w: 6, h: 4, floor, light: 'bright' } } }] } as never)
    expect(r[0], floor).toMatchObject({ ok: true })
    const m = t.game.story.map, names = m.floors.filter((f, i): f is string => !!f && m.rooms[i] === 'den')
    expect(names).toHaveLength(24); expect(names.some(n => turf(n).grass)).toBe(floor === 'grass')
    for (const n of names) { const { tile } = turf(n); expect(tile in atlas.sprites || tile in atlas.tiles, `${floor}: ${tile}`).toBe(true) }
    await t.dispose()
  }
})
