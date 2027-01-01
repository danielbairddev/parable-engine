import { expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { clearLine, eyesOf, lampsOf, Lighting } from '../src/light'
import { monsters, resident } from '../../rules-engine/src/index'
import type { GameMap } from '../src/place'

/** An empty dark cellar, 12 squares wide and 6 high. */
const cellar = () => {
  const w = 12, h = 6, board = { width: w, height: h, light: 'dark' as const, tiles: {}, edges: {} }
  const map = { w, h, rooms: Array(w * h).fill('cellar'), lights: [], bright: [], board } as unknown as GameMap
  return new Lighting(map, () => board)
}

test('somebody without darkvision still sees the squares around them in the dark, and no further', () => {
  const light = cellar(); light.look([{ x: 5.5, y: 2.5, dark: 0 }], [])
  for (let y = 1; y <= 3; y++) for (let x = 4; x <= 6; x++) expect(light.visible(x, y), `${x},${y}`).toBe(true)
  expect(light.visible(7, 2)).toBe(false); expect(light.visible(5, 4)).toBe(false)
})

test('a creature made of fire lights up the place, until it dies', async () => {
  const t = new Table(taproom), g = t.game
  try {
    const at = { x: 4, y: 3 }, b = { ...g.party[0], id: 'burning', team: 'monsters', sprite: 'ember', ...at }
    g.state.creatures.burning = resident(monsters.spider, 'burning', at, 'monsters'); g.foes.push(b)
    expect(lampsOf(g)).toContainEqual({ x: b.x, y: b.y, radius: 4 })
    const light = cellar(); light.look([{ x: 1.5, y: 2.5, dark: 0 }], [{ x: 6, y: 3, radius: 4 }]); expect(light.visible(6, 3)).toBe(true); expect(light.visible(11, 0)).toBe(false)
    b.dead = true; expect(lampsOf(g)).toEqual([])
    expect(eyesOf(g).map(e => e.dark)).toEqual(g.party.map(b => b.id === 'wizard' || b.id === 'cleric' ? 12 : 0))
  } finally { await t.dispose() }
})

test('looking past a corner works the same in every direction', () => {
  const board = (tiles: object, edges = {}) => ({ width: 5, height: 5, light: 'dark' as const, tiles, edges }) as Parameters<typeof clearLine>[0]
  const ways = [[1, 1], [1, 3], [3, 1], [3, 3]], line = (b: ReturnType<typeof board>, [x, y]: number[]) => clearLine(b, 2.5, 2.5, x + 0.5, y + 0.5)
  for (const [x, y] of ways) {
    expect(line(board({ [`${x},2`]: { wall: true } }), [x, y]), `beside ${x},${y}`).toBe(true); expect(line(board({ [`2,${y}`]: { wall: true } }), [x, y]), `above ${x},${y}`).toBe(true)
    expect(line(board({ [`${x},2`]: { wall: true }, [`2,${y}`]: { wall: true } }), [x, y]), `shut in ${x},${y}`).toBe(false)
    expect(line(board({}, { [`v:${Math.max(x, 2)},2`]: { kind: 'wall' }, [`h:2,${Math.max(y, 2)}`]: { kind: 'wall' } }), [x, y]), `walled off ${x},${y}`).toBe(false)
  }
})
