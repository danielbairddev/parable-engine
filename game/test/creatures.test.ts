import { expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { creature, CREATURES, statsFor } from '../src/creatures'

const open = () => { const t = new Table(taproom); t.game.options.instant = true; t.game.life!.chatty = false; return t }
const foes = (t: Table) => Object.values(t.game.state.creatures).filter(c => c.type !== 'hero' && c.type !== 'object')

test('people call creatures by many names', () => {
  expect(['dire wolves', 'Dire_Wolf', 'wolf', 'zombies', 'giantRat', 'giant rat', 'spider', 'Giant Inferno Spider', 'a thing'].map(creature)).toEqual(['dire_wolf', 'dire_wolf', 'wolf', 'zombie', 'giantRat', 'giantRat', 'spider', 'spider', undefined].map(k => k === 'giantRat' ? creature('giant_rat') : k))
  expect(CREATURES.length).toBeGreaterThan(40)
  expect(CREATURES.every(c => creature(c))).toBe(true)
  expect(statsFor('warden')).toBeUndefined()
})

test('every creature in the rules can be put in a room and fought', async () => {
  const t = open()
  for (const c of CREATURES) {
    expect(t.send({ op: 'deed', action: { do: 'monsters', to: c, n: 1 } }), c).toMatchObject({ ok: true })
    const [f] = foes(t), squares = f.size === 'large' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]
    for (const [x, y] of squares) expect(t.game.world.open(f.pos.x + x, f.pos.y + y), c).toBe(true)
    expect(t.game.fighting, c).toBe(true)
    expect(t.game.powers.admin!.run('undo')).toMatch(/^Undone/)
  }
  expect(t.send({ op: 'deed', action: { do: 'monsters', to: 'flumph' } })).toMatchObject({ ok: false, error: { message: expect.stringContaining('dire_wolf') } })
  await t.dispose()
}, 20_000)

test('somebody who looks like a wolf bites like one', async () => {
  const t = open()
  expect(t.send({ op: 'deed', action: { do: 'create', who: 'grey', to: 'wolf', text: 'Grey | a lean wolf | Grrr' } })).toMatchObject({ ok: true })
  for (let i = 0; i < 200 && !t.game.world.npcs.some(n => n.id === 'grey' && t.game.roomAt(n) === t.game.room); i++) t.step(.05)
  expect(t.send({ op: 'deed', action: { do: 'attack', who: 'grey' } })).toMatchObject({ ok: true })
  expect(foes(t).find(c => c.id === 'grey')).toMatchObject({ name: 'Grey', attacks: { bite: { damage: 'piercing' } }, features: expect.arrayContaining(['Pack Tactics']) })
  await t.dispose()
})
