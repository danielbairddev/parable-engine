import { afterEach, describe, expect, it } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { leftover } from '../src/combat'
import { outing } from '../tools/robot'

describe('a robot that clicks on everything', () => {
  it.each([1, 2, 3, 4])('finds nothing wrong on outing %i', async seed => {
    const o = await outing(taproom, seed, 90)
    expect(o.findings).toEqual([])
    expect(Object.keys(o.kinds).length).toBeGreaterThan(8)
  }, 60_000)
  it('notices a click that does nothing and keeps quiet about it, and a crash', async () => {
    const broken: typeof taproom = (g, ...rest) => { const s = taproom(g, ...rest); g.look = () => null; g.hands.push = () => { throw new TypeError('x is not a function') }; return s }
    const said = (await outing(broken, 5, 300)).findings.map(f => f.what).join('\n')
    expect(said).toMatch(/look did nothing and didn't say why/)
    expect(said).toMatch(/push failed: TypeError/)
  }, 60_000)
})

describe('talking to somebody', () => {
  it('who leaves before the leader gets there is no crash', () => {
    const t = new Table(taproom), g = t.game, n = g.world.npcs.find(n => Math.hypot(n.x - g.leader.x, n.y - g.leader.y) > 3)!
    expect(t.send({ op: 'talk', id: n.id }, 'player')).toEqual({ ok: true }); expect(g.leader.path.length).toBeGreaterThan(0)
    g.world.npcs.splice(g.world.npcs.indexOf(n), 1); for (let i = 0; i < 200; i++) t.step(0.05)
    expect(g.log.at(-1)?.text).toMatch(/has gone/); expect(g.world.partner).toBeNull(); expect(t.send({ op: 'walk', x: g.leader.x, y: g.leader.y }, 'player').ok).toBe(true); void t.dispose()
  })
  it('a refusal is plain words, without the word Error in front', () => {
    const t = new Table(taproom), r = t.send({ op: 'option', id: 'nothing' }, 'player')
    expect(r).toMatchObject({ ok: false, error: { message: 'No such line' } }); void t.dispose()
  })
})

describe('a turn that ends by itself', () => {
  let t: Table
  afterEach(() => t?.dispose())
  const fight = () => {
    t = new Table(taproom); t.game.options.instant = true; t.game.life!.chatty = false; t.game.powers.admin!.run('spawn giantRat')
    for (let i = 0; i < 400 && !t.game.mine; i++) t.step(0.1)
    expect(t.game.mine).not.toBeNull()
    return t.game.mine!
  }
  const spend = (id: string, moved: number) => t.game.edit(id, c => { c.action = 0; c.bonus = 0; c.moved = moved })
  const run = (secs: number) => { for (let i = 0; i < secs * 10; i++) t.step(0.1) }
  it('waits while there is something left to do', () => {
    const id = fight(); t.send({ op: 'settings', autoEnd: 'steps' }, 'player'); run(3)
    expect(t.game.mine).toBe(id); expect(leftover(t.game.state, id)).toBe('acts')
  })
  it('ends when nothing is left, or only steps if the player likes it that way', () => {
    const id = fight(); t.send({ op: 'settings', autoEnd: 'nothing' }, 'player'); spend(id, 0); expect(leftover(t.game.state, id)).toBe('steps'); run(3)
    expect(t.game.mine).toBe(id)
    t.send({ op: 'settings', autoEnd: 'steps' }, 'player'); run(0.4); expect(t.game.mine).toBe(id); run(3)
    expect(t.game.turn).not.toBe(id)
  })
  it('never does when switched off', () => {
    const id = fight(); t.send({ op: 'settings', autoEnd: 'never' }, 'player'); spend(id, 30); expect(leftover(t.game.state, id)).toBe('nothing'); run(3)
    expect(t.game.mine).toBe(id)
  })
  it('keeps how the player likes to play through a new game and a restart', () => {
    t = new Table(taproom); t.send({ op: 'settings', autoEnd: 'steps', pace: 3, linger: 2, autoReact: false, barks: false }, 'player'); t.send({ op: 'new' }, 'player')
    expect(t.game.options).toMatchObject({ autoEnd: 'steps', pace: 3, linger: 2, autoReact: false }); expect(t.game.life!.chatty).toBe(false)
    const again = new Table(taproom, JSON.parse(JSON.stringify(t.save()))); expect(again.game.options).toMatchObject({ autoEnd: 'steps', pace: 3, linger: 2, autoReact: false }); expect(again.game.life!.chatty).toBe(false); void again.dispose()
  })
  it('lets the player choose how long speech bubbles stay', () => {
    t = new Table(taproom); const who = t.game.world.npcs[0].id, life = () => { t.game.bubble(who, 'Good evening to you all.', true); return t.game.fx.find(f => f.kind === 'bubble')!.life }, usual = life()
    t.send({ op: 'settings', linger: 3 }, 'player'); expect(life()).toBeCloseTo(usual * 3); t.send({ op: 'settings', linger: 0 }, 'player'); expect(life()).toBeCloseTo(usual * 3)
  })
})
