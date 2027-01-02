import { expect, test } from 'vitest'
import { choose } from '../host/campaigns'
import { taproom } from '../host/taproom'
import { houseOf, walled, type GameMap } from '../src/place'

const maker = () => () => { throw new Error('not built here') }
const a = maker(), b = maker()
const modules = { '../src/campaign/story.ts': { NAMES: [], a }, '../src/campaigns/old-mill/story.ts': { b } }

test('without a name the main adventure opens, or the sample inn if there is none', () => {
  expect(choose('', false, modules)).toEqual({ name: 'campaign', make: a, save: 'campaign.json' })
  expect(choose('', false, {})).toEqual({ name: 'sample', make: taproom, save: 'sample.json' })
  expect(choose('', true, modules).make).toBe(taproom)
})

test('another adventure is picked by name and keeps its own save', () => {
  expect(choose('old-mill', false, modules)).toEqual({ name: 'old-mill', make: b, save: 'campaign-old-mill.json' })
  expect(() => choose('old-mil', false, modules)).toThrow('old-mill')
  expect(() => choose('x', false, {})).toThrow('empty')
})

test('every room of a house answers with the same house', () => {
  const houses = { hall: { rooms: ['hall', 'pantry'] }, barn: {} } as unknown as GameMap['houses']
  expect(['hall', 'pantry', 'barn', 'yard', null].map(r => houseOf({ houses }, r))).toEqual(['hall', 'hall', 'barn', null, null])
  expect(houseOf({}, 'hall')).toBeNull()
})

test('two rooms are open to each other where no edge stands between them', () => {
  const edges = { 'v:1,0': { kind: 'wall' as const } }
  expect(walled(edges, 'v:1,0', 'a', 'b')).toBe(true)
  expect(walled(edges, 'v:1,1', 'a', 'b')).toBe(false)
  expect(walled(edges, 'v:1,1', 'a', null)).toBe(true)
  expect(walled(edges, 'v:1,0', 'a', 'a')).toBe(false)
})
