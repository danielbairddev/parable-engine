import { expect, it } from 'vitest'
import { taproom } from '../host/taproom'
import { plain } from '../pages/guide'
import { bounds, cells, edgeAt } from '../pages/plan'
import { Game } from '../src/game'

it('makes a guide for an adventure that has none, with every room on one map', () => {
  const g = new Game(taproom, 1), guide = plain(g), map = g.story.map, rooms = [...new Set(map.rooms.filter(r => r))]
  expect(guide.floors.flatMap(f => f.areas).sort()).toEqual(rooms.sort())
  expect(guide.people.map(p => p.name)).toEqual(g.story.npcs.map(n => n.name))
  for (const f of guide.floors) {
    const b = bounds(map, f)
    for (const r of f.areas) for (const p of cells(map, r)) expect(p.x >= b.x0 && p.x < b.x1 && p.y >= b.y0 && p.y < b.y1).toBe(true)
  }
})
it('knows where the line of a wall runs', () => {
  expect(edgeAt('h:3,4')).toEqual({ x0: 3, y0: 4, x1: 4, y1: 4 })
  expect(edgeAt('v:3,4')).toEqual({ x0: 3, y0: 4, x1: 3, y1: 5 })
})
