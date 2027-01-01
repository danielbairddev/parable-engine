import { expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
// @ts-expect-error A plain script, without types.
import { read, recipe, wantsRoom } from '../tools/table.mjs'

const square = (p: { x: number; y: number }) => `${Math.floor(p.x)},${Math.floor(p.y - 0.05)}`
const lounge = { make: 'room', id: 'lounge', name: 'The lounge', about: 'Smoky.', from: '6,8', side: 's', way: 'door', w: 6, h: 5, floor: 'boards', light: 'torch' }

test('furniture never shuts the party in, unless the DM insists', async () => {
  const t = new Table(taproom), g = t.game
  // All around the square where people come in.
  const ring = [0, 1, 2, 3, 4, 5].flatMap(x => [{ item: 'armchair', x, y: 4 }, { item: 'armchair', x, y: 3 }])
  expect(g.built.make({ ...lounge, furniture: ring })).toBeNull()
  const m = g.story.map, mouth = g.story.things.find(t => t.id === 'back:lounge')!.at[0], chairs = g.objects.list('lounge').filter(o => o.id.startsWith('armchair'))
  expect(chairs.length).toBeGreaterThan(5)
  // Walk from there through every open square of the room.
  const seen = new Set([`${mouth.x},${mouth.y}`]), todo = [mouth]
  expect(m.rooms[mouth.y * m.w + mouth.x]).toBe('lounge')
  while (todo.length) { const p = todo.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = { x: p.x + dx, y: p.y + dy }, k = `${q.x},${q.y}`; if (m.rooms[q.y * m.w + q.x] !== 'lounge' || !g.world.open(q.x, q.y) || seen.has(k)) continue; seen.add(k); todo.push(q) } }
  const open = m.rooms.flatMap((r, i) => r === 'lounge' && g.world.open(i % m.w, Math.floor(i / m.w)) ? [i] : [])
  expect(seen.size).toBe(open.length)
  expect(seen.size).toBeGreaterThan(3)
  expect(g.built.make({ make: 'prop', item: 'rubble_heap', room: '', ...mouth, exact: true })).toBeNull()
  expect(g.world.open(mouth.x, mouth.y)).toBe(false)
  await t.dispose()
})

test('the same piece named twice is one piece, and everything placed can be taken away', async () => {
  const t = new Table(taproom), g = t.game, list = () => g.objects.list('lounge').filter(o => o.id.startsWith('fireplace'))
  g.built.make({ ...lounge, furniture: [{ item: 'fireplace', x: 3, y: 1 }] })
  const lights = g.story.map.lights.length
  expect(list()).toHaveLength(1)
  expect(list()[0].kind.of).toBe('stone')
  expect(g.built.make({ make: 'prop', item: 'fireplace', room: 'lounge', x: 3, y: 1, label: 'Old hearth', about: 'It crackles.' })).toBeNull()
  expect(list()).toHaveLength(1)
  expect(list()[0].name).toBe('Old hearth')
  expect(g.built.make({ make: 'prop', item: 'fireplace', room: 'lounge', x: 4, y: 3 })).toBeNull()
  expect(list()).toHaveLength(2)
  const [first] = list(), at = first.squares[0]
  expect(g.world.open(at.x, at.y)).toBe(false)
  expect(g.built.make({ make: 'remove', id: first.id })).toBeNull()
  expect(list().map(o => o.id)).not.toContain(first.id)
  expect(g.world.open(at.x, at.y)).toBe(true)
  expect(g.story.map.lights).toHaveLength(lights)
  expect(g.story.map.props.some(p => square(p) === `${at.x},${at.y}` && !p.flat)).toBe(false)
  expect(g.built.make({ make: 'remove', id: 'harpsichord' })).toContain('no thing')
  await t.dispose()
})

test('a room goes where it was asked for, and the DM hears where that is', async () => {
  const t = new Table(taproom), g = t.game, send = (form: Record<string, unknown>) => t.dispatch({ v: 1, commands: [{ op: 'deed', action: { do: 'build', form } }] })[0]
  const r = send({ ...lounge, from: 'Taproom', furniture: [{ item: 'shelf', x: 2, y: 2 }] }) as { ok: boolean; value: string }
  expect(r.ok).toBe(true)
  expect(r.value).toContain('in Taproom')
  expect(r.value).toContain('shelf@')
  expect(send({ ...lounge, id: 'attic', from: 'the moon' })).toMatchObject({ ok: false, error: { message: expect.stringContaining('not a place to build from') } })
  // Just outside the wall still means the room on the other side of it.
  expect(send({ ...lounge, id: 'shed', from: '0,5' })).toMatchObject({ ok: true, value: expect.stringContaining('in Taproom') })
  expect(g.story.map.names.attic).toBeUndefined()
  await t.dispose()
})

test('a miscounted bracket is put right, and real nonsense is not', () => {
  const good = [{ op: 'deed', action: { do: 'build', form: { make: 'room', furniture: [{ item: 'a "}" jar', x: 1 }, { item: 'shelf', x: 2 }] } } }, { op: 'done', id: 3, text: 'Built, [really].' }], text = JSON.stringify(good)
  expect(read(text)).toEqual(good)
  expect(read(text.slice(0, -1) + '}]')).toEqual(good)
  expect(read(text.slice(0, -1))).toEqual(good)
  expect(read(text.slice(0, -2) + ']')).toEqual(good)
  expect(read(text.replace('}]}}},', '}]}},'))).toEqual(good)
  expect(read(text.replace('"x":2}]', '"x":2]'))).toEqual(good)
  expect(() => read('[{"op" "done"}]')).toThrow()
  expect(() => read('hello')).toThrow()
})

test('the ready recipe for a new room works as it is: a room, somebody in it, and the party inside', () => {
  const t = new Table(taproom), g = t.game
  while (g.scene) g.scene.choices[0].run()
  t.send({ op: 'say', text: 'We look for the smithy' }, 'player')
  for (const r of t.dispatch({ v: 1, commands: recipe } as never)) expect(r).toMatchObject({ ok: true })
  for (let i = 0; i < 1200 && g.room !== 'smithy'; i++) t.step(.05)
  expect(g.room).toBe('smithy')
  const mara = g.world.npcs.find(n => n.id === 'mara')!
  expect(g.roomAt(mara)).toBe('smithy')
  expect(g.objects.list().filter(o => g.roomAt(o.at) === 'smithy').map(o => o.name).sort()).toEqual(['Forge', 'Work bench'])
  for (const text of ['build a small smoke kitchen off the tavern', 'I want another room with a bath', 'Add a secret cellar!']) expect(wantsRoom(text), text).toBe(true)
  for (const text of ['make the guard go away', 'put a dog next to me', 'teleport us to the corridor']) expect(wantsRoom(text), text).toBe(false)
})
