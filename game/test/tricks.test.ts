import { expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'

/** A fight with one giant rat, on a hero's turn. */
async function brawl() {
  const t = new Table(taproom), g = t.game
  g.options.instant = true
  g.powers.admin!.run('spawn giantRat 1')
  for (let n = 0; n < 40 && !(g.fighting && g.mine); n++) t.step(0.5)
  expect(g.fighting && !!g.mine).toBe(true)
  const rat = Object.values(g.state.creatures).find(c => c.team !== 'party' && c.type !== 'object')!
  g.edit(rat.id, c => { c.hp = c.maxHp = 50 })
  const ask = (...commands: object[]) => t.dispatch({ v: 1, commands } as never), type = (text: string) => { const r = t.dispatch({ v: 1, commands: [{ op: 'say', text }] } as never, true); for (let n = 0; n < 4; n++) t.step(0.1); return r }
  return { t, g, rat: rat.id, hp: () => g.state.creatures[rat.id].hp, ask, type }
}

test('a trick in a fight is one check: it takes the action, and what was decided for it happens', async () => {
  const { t, g, rat, hp, ask } = await brawl(), me = g.mine!
  const outcome = { win: [{ op: 'deed', action: { do: 'harm', who: rat, text: '2d6 bludgeoning' } }, { op: 'deed', action: { do: 'afflict', who: rat, text: 'restrained', n: 2 } }, { op: 'deed', action: { do: 'tell', text: 'The shelf comes down on it.' } }], lose: [{ op: 'deed', action: { do: 'tell', text: 'The shelf only creaks.' } }] }
  const [won] = ask({ op: 'check', text: 'heaves the shelf over', stat: 'athletics', dc: 0, ...outcome })
  expect(won).toMatchObject({ ok: true, value: { ok: true } })
  expect(hp()).toBeLessThan(49); expect(hp()).toBeGreaterThan(37)
  expect(g.state.creatures[rat].effects.some(e => e.condition === 'restrained')).toBe(true)
  const log = g.log.map(l => l.text).join('\n')
  expect(log).toContain('heaves the shelf over'); expect(log).toContain('is pinned')
  expect(log.indexOf('heaves the shelf over')).toBeLessThan(log.indexOf('The shelf comes down on it.'))
  expect(g.state.creatures[me].action).toBe(0)
  const [again] = ask({ op: 'check', stat: 'athletics', dc: 0, ...outcome })
  expect(again.ok).toBe(false)
  await t.dispose()
})

test('a saving throw in a fight costs nobody anything, and nonsense says what would work', async () => {
  const { t, g, rat, hp, ask } = await brawl(), me = g.mine!, other = g.party.find(b => b.id !== me)!.id
  expect(ask({ op: 'check', who: me, stat: 'dex', dc: 10, save: true })[0].ok).toBe(true)
  expect(ask({ op: 'check', who: other, stat: 'perception', dc: 10 })[0].ok).toBe(true)
  expect(g.state.creatures[me].action).toBe(1)
  const say = (action: object) => { const r = ask({ op: 'deed', action })[0]; return r.ok ? null : r.error.message }
  expect(say({ do: 'harm', who: rat, text: 'a lot' })).toContain('2d6 bludgeoning')
  expect(say({ do: 'harm', who: 'dragon', text: '1d6 fire' })).toContain(rat)
  expect(say({ do: 'afflict', who: rat, text: 'sad' })).toContain('restrained')
  expect(say({ do: 'harm', who: 'foes', text: '4 cold' })).toBeNull()
  expect(hp()).toBe(46)
  expect(say({ do: 'harm', who: rat, text: '500 force' })).toBeNull()
  for (let n = 0; n < 10 && g.fighting; n++) t.step(0.5)
  expect(g.fighting).toBe(false)
  await t.dispose()
})

test('a plain order in a fight is carried out at once, without a dungeon master', async () => {
  const { t, g, type } = await brawl(), me = g.mine!, from = t.snapshot().seq
  type('I attack the rat')
  expect(g.state.creatures[me].action).toBe(0)
  type('dodge')
  type('I bite the rat in the tail')
  type('end my turn')
  const heard = [...t.since(from)].filter(e => e.kind === 'intent').map(e => e.data as { handled?: string; why?: string })
  expect(heard.map(h => !!h.handled)).toEqual([true, false, false, true])
  expect(heard[1].why).toBeTruthy(); expect(heard[2].why).toBeUndefined()
  expect(g.mine).not.toBe(me)
  await t.dispose()
})
