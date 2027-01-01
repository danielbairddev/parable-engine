import { GAMES } from '../src/build'
import { readdirSync, readFileSync } from 'node:fs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { Library } from '../host/library'
import { encode, split, type Parts } from '../host/patch'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { KINDS_OF_LAND, plan, SIZES, type Land, type LandKind } from '../src/land'
import { unpack, wrong, type Layout } from '../src/library'

const deed = (form: object) => ({ op: 'deed', action: { do: 'build', form } }) as never
const dm = (t: Table, ...commands: never[]) => t.dispatch({ v: 1, commands }).map(r => r.ok ? null : r.error.message)
const play = (t: Table, n = 20) => { for (let i = 0; i < n; i++) t.step(0.1) }
const here = (t: Table, on: boolean) => { if (on) t.dispatch({ v: 1, commands: [{ op: 'report', activity: { phase: 'watching' } }] }) }
const hamlet = { make: 'land', id: 'hamlet', name: 'The hamlet', kind: 'village', about: 'Ducks.', from: '6,8', roads: [{ side: 'e', to: 'The dark wood', kind: 'forest' }], houses: [{ name: 'The Duck Inn', about: 'Small.' }, { name: 'The shut house', about: 'Dust.', lock: 13 }] }
const events = (t: Table, kind: string) => [...t.since(0)].filter(e => e.kind === kind).map(e => e.data as Record<string, unknown>)

test('every kind of place has room, real houses, and no corner that is cut off', () => {
  for (const kind of KINDS_OF_LAND) for (let n = 0; n < 12; n++) for (const size of [0, 1, 2]) {
    const w = SIZES[kind].w[size], h = SIZES[kind].h[size], land: Land = { kind: kind as LandKind, roads: [{ side: 'e', to: 'a', kind: 'road', about: '' }, { side: n % 2 ? 's' : 'n', to: 'b', kind: 'road', about: '' }], houses: n % 3 ? [{ id: 'x_inn', name: 'The inn', about: '' }, { id: 'x_barn', name: 'The barn', about: '' }] : [] }
    const p = plan('x' + n, w, h, land), what = `${kind} ${n} ${w}x${h}`, free = new Uint8Array(w * h).fill(1)
    for (const b of p.bits) if (!b.flat) for (let i = 0; i < (b.wide ?? 1); i++) free[b.y * w + b.x + i] = 0
    for (const m of p.homes) { expect(m.w * m.h, what).toBeGreaterThanOrEqual(25); for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) { expect(free[y * w + x], `${what}: ${m.id} overlaps`).not.toBe(2); free[y * w + x] = 2 } }
    const seen = new Set([p.middle.y * w + p.middle.x]), todo = [...seen]
    while (todo.length) { const i = todo.pop()!, x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && free[j] === 1 && !seen.has(j)) { seen.add(j); todo.push(j) } }
    for (const m of p.homes) expect(seen.has(m.step.y * w + m.step.x), `${what}: door of ${m.id}`).toBe(true)
    for (const r of land.roads) for (const e of p.ends[r.side]!) expect(seen.has(e.y * w + e.x), `${what}: road ${r.side}`).toBe(true)
    if (land.houses.length && size) expect(p.homes.filter(m => m.known).length, what).toBe(2)
  }
  // Houses look all ways, and not only down.
  expect(new Set(['a', 'b', 'c'].flatMap(id => plan(id, 54, 38, { kind: 'town', roads: [], houses: [] }).homes.map(h => h.face))).size).toBe(4)
})

test('a house is a room of its own, with its people and its lock, and an empty one gets a name when it is needed', async () => {
  const t = new Table(taproom), g = t.game
  expect(dm(t, deed(hamlet), deed({ make: 'person', id: 'duck', name: 'Mother Duck', look: 'farmer', role: 'innkeeper', hello: 'Quack.', room: 'hamlet_the_duck_inn', x: 2, y: 2 }))).toEqual([null, null])
  expect(g.roomAt(g.world.npcs.find(n => n.id === 'duck')!)).toBe('hamlet_the_duck_inn')
  expect((g.flags.places as { locks: Record<string, number> }).locks.hamlet_the_shut_house).toBe(13)
  const before = g.built.houses('hamlet')!
  expect(dm(t, deed({ make: 'house', in: 'hamlet', name: 'The cheese shop', about: 'It smells brave.', furniture: [{ item: 'cheese_wheel', label: 'Cheese', x: 2, y: 2 }] }))).toEqual([null])
  const after = g.built.houses('hamlet')!, shop = Object.entries(after.named).find(([, n]) => n === 'The cheese shop')!
  expect(after.unnamed).toBe(before.unnamed - 1)
  expect(g.objects.list(shop[0]).some(o => o.name === 'Cheese')).toBe(true)
  const s = JSON.parse(JSON.stringify(g.serialize(''))), again = new Table(taproom, { ...t.save(), save: s } as never)
  expect(again.game.built.houses('hamlet')).toEqual(after)
  await t.dispose(); await again.dispose()
})

test('without a DM a road leads on at once. With one there is mist, a question, and a wish that gets through', async () => {
  const t = new Table(taproom), g = t.game
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t)
  here(t, false); t.desk.hear('offline')
  const road = 'road:hamlet:e'
  g.built.cross(road)
  expect(g.room).not.toBe('hamlet'); expect(g.scene).toBeNull()
  await t.dispose()

  const u = new Table(taproom), k = u.game
  dm(u, deed(hamlet)); k.built.visit('hamlet'); play(u); here(u, true)
  expect(events(u, 'ahead')).toMatchObject([{ road, to: 'The dark wood', kind: 'forest' }])
  k.built.cross(road)
  expect(k.scene!.text).toContain('Mist'); expect(events(u, 'ahead').at(-1)).toMatchObject({ waiting: true })
  k.scene!.choices.find(c => c.label === 'Ask for something')!.run()
  expect(u.frame().desk).toMatchObject({ hope: 'The dark wood' })
  u.dispatch({ v: 1, commands: [{ op: 'say', text: 'A witch who sells maps' }] }, true)
  expect(events(u, 'ahead').at(-1)).toMatchObject({ road, wish: 'A witch who sells maps' })
  expect(events(u, 'intent')).toEqual([])
  expect(dm(u, deed({ make: 'land', id: 'wood', name: 'The dark wood', kind: 'forest', about: 'Dark.', from: road, roads: [{ side: 'e', to: 'Further in', kind: 'forest' }] }))).toEqual([null])
  expect(k.log.at(-1)!.text).toContain('mist lifts')
  // One step further than anybody can see is for a quiet moment.
  expect(events(u, 'ahead').at(-1)).toMatchObject({ road: 'road:wood:e', spare: true })
  k.scene = null; k.built.cross(road); expect(k.room).toBe('wood')
  await u.dispose()
})

test('from inside a house the party is sent down a road of the town, and walks out of the door by itself', async () => {
  const t = new Table(taproom), g = t.game
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t); here(t, true); t.desk.hear('offline')
  const house = Object.keys(g.built.houses('hamlet')!.named).find(id => !(g.flags.places as { locks: Record<string, number> }).locks[id])!
  const walk = (to: string, there: () => boolean) => { t.dispatch({ v: 1, commands: [{ op: 'say', text: 'Off we go' }] }, true); expect(dm(t, { op: 'deed', action: { do: 'go', who: 'party', to } } as never)).toEqual([null]); for (let i = 0; i < 900 && !there(); i++) t.step(0.1); expect(there()).toBe(true) }
  walk(`door:${house}`, () => g.room === house)
  walk('road:hamlet:e', () => g.room !== house && (g.room !== 'hamlet' || !!g.scene))
  await t.dispose()
})

test('the mist never stays for good', async () => {
  const t = new Table(taproom), g = t.game
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t); here(t, true)
  g.built.cross('road:hamlet:e'); g.scene!.choices[0].run(); g.scene = null
  for (let i = 0; i < 1700 && !g.built.beyond('road:hamlet:e'); i++) { if (i % 100 === 0) here(t, true); t.step(0.1) }
  expect(g.built.beyond('road:hamlet:e')).toBeTruthy()
  await t.dispose()
})

test('the question about the mist goes away by itself once the place is there', async () => {
  const t = new Table(taproom), g = t.game, road = 'road:hamlet:e'
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t); here(t, true); g.built.cross(road); play(t, 5); expect(g.scene!.text).toContain('Mist')
  expect(dm(t, deed({ make: 'land', id: 'wood', name: 'The dark wood', kind: 'forest', about: 'Dark.', from: road }))).toEqual([null]); play(t, 5)
  expect(g.scene).toBeNull(); expect(g.room).toBe('wood')
  await t.dispose()
})

test('a page can tell one opened game from the next, however few changes either has', async () => {
  const t = new Table(taproom), first = t.frame().version, save = t.game.serialize('Here')
  t.dispatch({ v: 1, commands: [{ op: 'load', save }] }, true); const second = t.frame().version
  expect(Math.floor(first / GAMES)).not.toBe(Math.floor(second / GAMES))
  await t.dispose()
})

test('the mist lifts within seconds when the DM is gone', async () => {
  const t = new Table(taproom), g = t.game, road = 'road:hamlet:e'
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t); here(t, true); g.built.cross(road); g.scene = null; play(t, 50); expect(g.built.beyond(road)).toBeUndefined()
  t.dispatch({ v: 1, commands: [{ op: 'report', activity: { phase: 'error' } } as never] }); play(t, 120); expect(g.built.beyond(road)).toBeTruthy()
  await t.dispose()
})

test('a wish gets its full time, however long the mist has been there', async () => {
  const t = new Table(taproom), g = t.game, road = 'road:hamlet:e', wait = (secs: number) => { for (let i = 0; i < secs * 10; i++) { if (i % 100 === 0) here(t, true); t.step(0.1) } }
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t); here(t, true)
  g.built.cross(road); g.scene!.choices.find(c => c.label === 'Ask for something')!.run(); g.scene = null
  wait(120); expect(g.built.mist).toBeTruthy()
  t.dispatch({ v: 1, commands: [{ op: 'say', text: 'A ferry, and a house on stilts' }] }, true)
  wait(100); expect(g.built.beyond(road)).toBeUndefined()
  wait(60); expect(g.built.beyond(road)).toBeTruthy()
  await t.dispose()
})

const shared = readdirSync('library').filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync('library/' + f, 'utf8')) as Layout)
test.each(shared.map(l => [l.id, l] as const))('the layout %s fits into a game, twice, under other names', async (_, l) => {
  expect(wrong(l)).toBeNull()
  const t = new Table(taproom), g = t.game
  t.library = { list: [l], keep() {}, close() {} } as unknown as Library
  const old = l.forms.find(f => f.make === 'person')!, results = t.dispatch({ v: 1, commands: [deed({ make: 'place', use: l.id, id: 'one', name: 'First', from: '6,8' }), deed({ make: 'place', use: l.id, id: 'two', name: 'Second', from: 'one', change: { [String(old.name)]: 'Zebulon' } })] })
  for (const r of results) { expect(r.ok, JSON.stringify(r)).toBe(true); expect(r.ok && String(r.value)).not.toContain('Left out') }
  const who = (id: string) => g.world.npcs.filter(n => n.id.startsWith(id + '_')), folk = l.forms.filter(f => f.make === 'person').length
  expect(who('one')).toHaveLength(folk); expect(who('two')).toHaveLength(folk); expect(who('two').some(n => n.name === 'Zebulon')).toBe(true); expect(who('one').some(n => n.name === 'Zebulon')).toBe(false)
  // The same layout is laid out the same way everywhere.
  const shape = (id: string) => { const a = g.story.map.lands![id]; return Object.values(g.story.map.houses ?? {}).filter(h => h.land === id).map(h => [h.x - a.x, h.y - a.y, h.w, h.h, h.face]) }
  if (!g.story.map.names.one_hall) expect(shape('one').length).toBeGreaterThanOrEqual(l.forms[0].houses ? (l.forms[0].houses as []).length : 0)
  expect(unpack(l, 'x')[0]).toMatchObject({ id: 'x', seed: l.id })
  await t.dispose()
})

test('what the DM writes is kept as a layout, and fits into the next game', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'parable-')), t = new Table(taproom)
  try {
    t.library = new Library(join(dir, 'none'), dir)
    dm(t, deed(hamlet), deed({ make: 'person', id: 'duck', name: 'Mother Duck', look: 'farmer', role: 'innkeeper', hello: 'Quack.', room: 'hamlet_the_duck_inn', x: 2, y: 2 }), deed({ make: 'house', in: 'hamlet', name: 'The cheese shop', about: 'Brave.' }), deed({ make: 'prop', item: 'well', room: 'hamlet', x: 12, y: 10 }))
    // Indoors is the adventure's own business.
    dm(t, deed({ make: 'prop', item: 'barrel', room: '', x: 3, y: 3 }))
    const l = JSON.parse(readFileSync(join(dir, 'hamlet.json'), 'utf8')) as Layout
    expect(wrong(l)).toBeNull(); expect(l.forms.map(f => f.make)).toEqual(['land', 'person', 'house', 'prop']); expect(l.forms[1]).toMatchObject({ id: '@_duck', room: '@_the_duck_inn' }); expect(JSON.stringify(l)).not.toContain('"6,8"')
    const u = new Table(taproom); u.library = new Library(join(dir, 'none'), dir)
    expect(dm(u, deed({ make: 'place', use: 'hamlet', id: 'goose', name: 'Goose End', from: '6,8', change: { 'Mother Duck': 'Mother Goose' } }))).toEqual([null])
    const g = u.game; expect(g.roomAt(g.world.npcs.find(n => n.name === 'Mother Goose')!)).toBe('goose_the_duck_inn'); expect(Object.values(g.built.houses('goose')!.named)).toContain('The cheese shop')
    // Nothing was changed, so there is no second copy. Once something is added, there is.
    expect(readdirSync(dir)).toEqual(['hamlet.json'])
    dm(u, deed({ make: 'prop', item: 'cart', room: 'goose', x: 9, y: 9 })); expect(readdirSync(dir).sort()).toEqual(['goose_end.json', 'hamlet.json'])
    await u.dispose()
  } finally { await t.dispose(); rmSync(dir, { recursive: true, force: true }) }
})

test('going to a house opens its door and walks the party inside. A locked one asks first', async () => {
  const t = new Table(taproom), g = t.game
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t)
  const inn = g.story.things.find(d => d.id === 'door:hamlet_the_duck_inn')!
  expect(t.dispatch({ v: 1, commands: [{ op: 'use', id: inn.id }] } as never, true)[0].ok).toBe(true)
  for (let i = 0; i < 400 && g.room !== 'hamlet_the_duck_inn'; i++) { t.step(0.1); if (g.scene) break }
  expect(g.scene).toBeNull(); expect(g.room).toBe('hamlet_the_duck_inn')
  g.built.visit('hamlet'); play(t)
  t.dispatch({ v: 1, commands: [{ op: 'use', id: 'door:hamlet_the_shut_house' }] } as never, true)
  for (let i = 0; i < 400 && !g.scene; i++) t.step(0.1)
  expect(g.scene!.title).toBe('A locked door'); expect(g.room).toBe('hamlet')
  await t.dispose()
})

test('a quiet village costs the line next to nothing, and the map a page has is never an old one', async () => {
  const t = new Table(taproom), g = t.game
  dm(t, deed(hamlet), deed({ make: 'person', id: 'duck', name: 'Mother Duck', look: 'farmer', role: 'innkeeper', hello: 'Quack.', room: 'hamlet_the_duck_inn', x: 2, y: 2 })); g.built.visit('hamlet'); play(t)
  const board = (p: Parts) => p.get('save/state/board'), whole = split(t.frame()); let was = whole; const sizes: number[] = []
  for (let i = 0; i < 40; i++) { t.step(0.033); const now = split(t.frame()); sizes.push(encode(now, was).length); was = now }
  expect(sizes.sort((a, b) => a - b)[20]).toBeLessThan(encode(whole).length / 40)
  g.door(g.story.map.houses!.hamlet_the_duck_inn.door, true)
  expect(board(split(t.frame()))).toBe(JSON.stringify(g.state.board)); expect(board(split(t.frame()))).not.toBe(board(whole))
  await t.dispose()
})

test('the world grows for a long evening, stays quick, and its roads meet again when the map is full', async () => {
  const t = new Table(taproom), g = t.game
  dm(t, deed(hamlet)); g.built.visit('hamlet'); play(t, 2)
  let n = 0; const on = () => g.built.open_ends.at(-1)!
  while (g.story.map.h < 1060 && n++ < 80) expect(g.built.plainly(on())).toBeNull()
  expect(Object.values(g.story.map.lands!).length).toBeGreaterThan(24)
  while (g.built.open_ends.length && n++ < 200) { const id = on(), why = g.built.plainly(id); if (why) break; if ((g.flags.places as { loops?: object }).loops) { g.built.visit(g.built.road(id)!.land.id); const there = g.built.beyond(id)!; expect(there).toBeDefined(); g.built.cross(id); expect(g.room).toBe(there.id); break } }
  expect((g.flags.places as { loops?: object }).loops).toBeDefined()
  split(t.frame()); const from = performance.now(); for (let i = 0; i < 20; i++) { t.step(0.033); split(t.frame()) }
  const ms = (performance.now() - from) / 20; console.log('tick on a full map', ms.toFixed(1), 'ms, frame', Math.round(encode(split(t.frame())).length / 1024), 'KB'); expect(ms).toBeLessThan(25)
  await t.dispose()
}, 20000)

test('a burning house door is everybody\'s business, on both sides of it', async () => {
  for (const inside of [false, true]) {
    const t = new Table(taproom), g = t.game
    dm(t, deed(hamlet), deed({ make: 'person', id: 'duck', name: 'Mother Duck', look: 'farmer', role: 'innkeeper', hello: 'Quack.', room: inside ? 'hamlet_the_duck_inn' : 'hamlet', x: 3, y: 3 })); g.built.visit('hamlet'); play(t)
    if (inside) { t.dispatch({ v: 1, commands: [{ op: 'use', id: 'door:hamlet_the_duck_inn' }] } as never, true); for (let i = 0; i < 400 && g.room !== 'hamlet_the_duck_inn'; i++) t.step(0.1) }
    expect(g.hazards.ignite(`door:${g.story.map.houses!.hamlet_the_duck_inn.door}`)).toBeNull()
    play(t, 200); expect([...t.since(0)].some(e => e.kind === 'people' && (e.data as { fire?: string }).fire)).toBe(true)
    await t.dispose()
  }
})
