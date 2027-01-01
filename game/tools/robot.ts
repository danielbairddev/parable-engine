/**
 * A player made of dice. It clicks on everything a person could click on, in any order, and writes down whatever can't be right:
 * crashes, clicks that do nothing and don't say why, people inside walls, fights that stop, words that came out wrong, saves that lose something.
 * It needs no model. `npm run robot` lets many of them loose on the campaign.
 */
import { actionsFor, reach } from '../src/combat'
import { Table, type Checkpoint } from '../host/table'
import type { Maker, Player } from '../host/protocol'
import type { Pt } from '../src/world'

export interface Finding { what: string; seed: number; move: number; after: string; room: string | null }
export interface Outing { findings: Finding[]; moves: number; rooms: Set<string>; fights: Set<string>; ends: number; kinds: Record<string, number>; refused: Record<string, number> }

/** The same numbers every time, so that an outing can be repeated. */
export const dice = (seed: number) => { let n = (seed * 48271 + 11) % 2147483647 || 1; return () => (n = n * 48271 % 2147483647) / 2147483647 }

const NONSENSE: [RegExp, string][] = [
  [/undefined|\bNaN\b|\[object|\bnull\b|Infinity/, 'a word only a program would say'],
  [/\b(the|a|an) (the|a|an)\b/i, 'two articles in a row'],
  [/\ba [aeiou](?!ne\b|ni|se|sa|nce\b|u)/i, '"a" before a vowel'],
  [/\ban [bcdfgjklmnpqrstvwxyz]/i, '"an" before a consonant'],
  [/ {2,}|\s[,.!?](\s|$)/, 'stray spaces'],
  [/[^.]\.\.($|[^.])|[!?]\.|,\./, 'doubled punctuation'],
  [/^[a-z]/, 'a sentence without a capital'],
]
const BROKEN = /TypeError|ReferenceError|RangeError|Cannot read|is not a function|is not iterable|undefined|\[object/

/** What is wrong with the world right now. */
export function wrong(t: Table): string[] {
  const g = t.game, out: string[] = [], { w, h } = g.story.map
  const everyone = [...g.bodies.filter(b => !b.dead && !b.gone), ...g.world.npcs]
  for (const u of everyone) {
    if (!Number.isFinite(u.x) || !Number.isFinite(u.y)) out.push(`${u.id} is nowhere`)
    else if (u.x < 0 || u.y < 0 || u.x >= w || u.y >= h || !g.roomAt(u)) out.push(`${u.id} is outside every room`)
  }
  for (const c of Object.values(g.state.creatures)) {
    if (!Number.isFinite(c.hp) || c.hp < 0 || c.hp > c.maxHp) out.push(`${c.id} has ${c.hp} of ${c.maxHp} hit points`)
    for (const [k, n] of Object.entries(c.inventory)) if (!(n >= 0)) out.push(`${c.id} has ${n} ${k}`)
  }
  if (!(g.gold >= 0)) out.push(`${g.gold} gold`)
  if (g.fighting) {
    const at = new Map<string, string>()
    for (const c of Object.values(g.state.creatures)) if (!c.dead && c.hp > 0 && c.type !== 'object' && g.state.order.includes(c.id)) {
      const k = `${c.pos.x},${c.pos.y}`
      if (at.has(k)) out.push('two fighters on one square')
      at.set(k, c.id)
    }
  }
  const solid = new Map<string, string>()
  for (const o of g.objects.list()) {
    if (!(o.hp >= 0)) out.push(`${o.id} has ${o.hp} hit points`)
    if (!o.broken && !o.loose && !o.edge && !o.kind.grime && !o.prop?.wall && !o.prop?.flat && !/rubble|timbers/i.test(o.name)) for (const s of o.squares) { const k = `${s.x},${s.y}`; if (solid.has(k) && solid.get(k) !== o.id) out.push(`${o.name} and ${g.objects.get(solid.get(k)!)?.name} on one square (${o.id}, ${solid.get(k)})`); solid.set(k, o.id) }
  }
  return out
}

/** Everything about the world that a save should keep. An open window may close: whatever opened it is still there. */
const keeps = (t: Table) => {
  const g = t.game
  return { room: g.room, gold: g.gold, stash: g.stash, fighting: g.fighting, turn: g.turn, over: g.over, notes: g.notes,
    hp: Object.values(g.state.creatures).map(c => `${c.id} ${c.hp} ${Object.entries(c.inventory)}`), at: g.party.map(b => `${b.id} ${Math.floor(b.x)},${Math.floor(b.y)}`),
    people: g.world.npcs.map(n => n.id), objects: g.objects.list().map(o => `${o.id} ${o.hp} ${o.broken} ${o.open} ${o.squares.map(s => `${s.x},${s.y}`)}`).sort(), carried: Object.keys(g.bags.carried), hidden: g.hiding.now?.at, mood: g.manners.state, goals: g.goals() }
}

/** Only what differs, or a list of sixty barrels would hide it. */
const change = (a: unknown, b: unknown) => {
  const show = (x: unknown) => JSON.stringify(x)?.slice(0, 300)
  if (!Array.isArray(a) || !Array.isArray(b)) return `${show(a)} → ${show(b)}`
  const [l, r] = [a, b].map(x => x.map(y => JSON.stringify(y)))
  return `${l.filter(x => !r.includes(x)).join(', ') || 'nothing'} → ${r.filter(x => !l.includes(x)).join(', ') || 'nothing'}`
}

export async function outing(make: Maker, seed: number, moves: number, options: { start?: string; keep?: (f: Finding) => void } = {}): Promise<Outing> {
  const random = dice(seed), real = Math.random
  Math.random = random
  let t = new Table(make), move = 0, after = 'the start', last = ''
  const out: Outing = { findings: [], moves, rooms: new Set(), fights: new Set(), ends: 0, kinds: {}, refused: {} }, had = new Set<string>(), /** A chair pushed under a desk shares its square, because the map says so. */ plain = (w: string) => w.replace(/ \(.*/, ''), meant = new Set(wrong(t).map(plain))
  const note = (what: string) => {
    if (had.has(what)) return
    had.add(what)
    const f = { what, seed, move, after, room: t.game.room }
    out.findings.push(f); options.keep?.(f)
  }
  const pick = <T>(l: readonly T[]) => l[Math.floor(random() * l.length)]
  const read = (from: number) => { for (const e of t.events) if (e.seq > from) {
    const d = e.data as { text?: string; kind?: string; who?: string; message?: string }
    if (e.kind === 'script-error') note(`a routine stopped: ${d.message}`)
    if (typeof d?.text === 'string' && ['log', 'speech', 'story', 'say', 'notice'].includes(e.kind)) check(d.text)
  } }
  const check = (text: string) => { for (const [bad, why] of NONSENSE) if (bad.test(text.replace(/\*+/g, ''))) note(`${why}: ${text}`) }
  /** Lets time go by, and sees to it that the world still holds together. */
  const wait = async (secs: number, until = () => false) => {
    const from = t.seq
    try { for (let i = 0; i < secs * 10 && !until(); i++) { t.step(0.1); if (i % 20 === 19) await new Promise(r => setImmediate(r)) } }
    catch (e) { note(`crash as time passed: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`) }
    read(from); for (const l of t.game.log.slice(-12)) check(l.text); for (const w of wrong(t)) if (!meant.has(plain(w))) note(w)
  }
  const face = () => { const g = t.game, { beats, smashing } = g as unknown as { beats: unknown[]; smashing: unknown }; return JSON.stringify([g.log.length, g.log.at(-1)?.text, g.scene?.title, g.leader.path.length > 0, g.leader.x, g.leader.y, g.talking, g.flags, g.state, g.bags.carried, g.hiding.now, t.frame().dialogue?.lines.length, g.party.map(b => b.path.length), g.fx.length, beats.length, smashing]) }
  const act = (p: Player, said = JSON.stringify(p)): boolean => {
    after = said; last = p.op; out.kinds[p.op] = (out.kinds[p.op] ?? 0) + 1
    const busy = (t.game as unknown as { smashing: { id: string } | null }).smashing?.id, was = face(), from = t.seq, [r] = t.dispatch({ v: 1, commands: [p] }, true)
    // Asked twice for what the leader is busy with is no mistake, and neither is a new errand on a long walk.
    if (r.ok) { if (!(p.op === 'smash' && busy === p.id) && !['leave', 'halt', 'settings', 'lead', 'keys', 'walk'].includes(p.op)) silent = face() === was && !t.game.leader.path.length && !t.events.some(e => e.seq > from && !['input', 'result'].includes(e.kind)); return true }
    const why = r.error.message.replace(/^Error: /, ''); out.refused[why] = (out.refused[why] ?? 0) + 1
    if (!why.trim() || BROKEN.test(why)) note(`${p.op} failed: ${why}`); else check(why)
    return false
  }
  let silent = false

  const fight = () => {
    const g = t.game, id = g.mine!, s = g.state, acts = actionsFor(s, id).filter(a => a.ok), all = Object.values(s.creatures).filter(c => c.type !== 'object' && !c.dead && !c.hidden)
    if (random() < 0.22 || !acts.length) return act({ op: 'play', command: { type: 'end', actor: id } })
    if (random() < 0.3) { const to = pick(reach(s, id)); if (to?.path.length) return act({ op: 'play', command: { type: 'move', actor: id, path: to.path } as never }) }
    if (random() < 0.12) { const o = pick(g.objects.list(g.room)); if (o) return act({ op: pick(['smash', 'burn', 'push', 'open', 'pour'] as const), id: o.id }) }
    const a = pick(acts), foes = all.filter(c => c.team !== 'party'), ours = all.filter(c => c.team === 'party'), who = pick(a.aim === 'friend' || a.aim === 'body' ? ours : foes.length ? foes : ours)
    const cmd = a.aim === 'now' ? a.make([id]) : a.aim === 'spot' ? a.make([], { ...who.pos }) : a.aim === 'darts' ? a.make([who.id, who.id, pick(foes.length ? foes : ours).id]) : a.make([who.id])
    return act({ op: 'play', command: cmd }, `${a.label} at ${who.id}`)
  }
  const roam = () => {
    const g = t.game, room = g.room, things = g.story.things.filter(x => (x.show?.() ?? true) && x.at.some(p => g.roomAt({ x: p.x + 0.5, y: p.y + 0.5 }) === room)), objects = g.objects.list(room).filter(o => !o.kind.grime), people = g.world.npcs.filter(n => g.roomAt(n) === room)
    const near = (): Pt => { const L = g.leader; return { x: Math.floor(L.x) + Math.floor(random() * 9) - 4, y: Math.floor(L.y) + Math.floor(random() * 9) - 4 } }
    const n = random(), o = pick(objects), held = g.bags.held()?.id
    if (held && n < 0.3) { const at = near(); return act(random() < 0.5 ? { op: 'down', to: at } : { op: 'throw', id: held, to: at }) }
    if (n < 0.2 && things.length) return act({ op: 'use', id: pick(things).id })
    if (n < 0.28 && people.length) return act({ op: 'talk', id: pick(people).id })
    if (n < 0.285 && people.length) return act({ op: 'attack', id: pick(people).id })
    if (n < 0.4) { const spots = g.story.map.rooms.flatMap((r, i) => r === room ? [i] : []), i = pick(spots); return act({ op: 'walk', x: i % g.story.map.w + 0.5, y: Math.floor(i / g.story.map.w) + 0.5 }) }
    if (n < 0.43) return act({ op: 'lead', index: Math.floor(random() * 4) })
    if (n < 0.45) return act({ op: 'settings', together: random() < 0.8, sneaking: random() < 0.3 })
    if (n < 0.47) return act({ op: 'rest', long: random() < 0.5 })
    if (n < 0.5 && g.stash.length) return act(random() < 0.5 ? { op: 'lay', item: pick(g.stash), to: near() } : { op: 'hurl', item: pick(g.stash), to: near() })
    if (!o) return act({ op: 'walk', x: near().x + 0.5, y: near().y + 0.5 })
    const op = pick(['look', 'look', 'smash', 'burn', 'douse', 'push', 'push', 'throw', 'open', 'open', 'close', 'take', 'take', 'put', 'pour', 'lift', 'hide', 'hide'] as const), id = o.id
    if (op === 'throw') return act({ op, id, to: near() })
    if (op === 'push') return act({ op, id, ...(random() < 0.5 && { to: near() }) })
    if (op === 'take') { const inside = g.objects.inside(o); return act({ op, id, ...(inside.length && random() < 0.5 && { item: pick(inside) }) }) }
    if (op === 'put') return g.stash.length ? act({ op, id, item: pick(g.stash) }) : act({ op: 'look', id })
    if (op === 'hide') return act({ op, id, inside: random() < 0.5 })
    return act({ op, id })
  }

  const turnOf = () => { const g = t.game; return `${g.state.round}:${g.turn}:${g.log.length}` }
  let stuck = '', since = 0
  try {
    if (options.start) { act({ op: 'owner', text: `go ${options.start}` }); await wait(1) }
    for (; move < moves; move++) {
      const g = t.game; if (g.room) out.rooms.add(g.room); if (g.battle) out.fights.add(g.battle.id); silent = false
      if (g.over) { out.ends++; if (!act({ op: 'retry' })) act({ op: 'new' }); await wait(0.5); continue }
      let done = true
      if (g.scene) act({ op: 'choice', index: Math.floor(random() * g.scene.choices.length), title: g.scene.title })
      else if (t.frame().dialogue) { const o = t.frame().dialogue!.options; if (o.length && random() < 0.85) act({ op: 'option', id: pick(o).id }); else act({ op: 'leave' }) }
      else if (g.fighting) { if (g.mine) done = fight(); else { const key = turnOf(); if (key === stuck) { if (++since > 40) { note(`the fight stopped at ${g.turn}'s turn`); g.edit(g.turn!, () => {}); act({ op: 'retry' }) || act({ op: 'new' }); since = 0 } } else { stuck = key; since = 0 } await wait(1, () => !!g.mine); continue } }
      else done = roam()
      if (done && silent) note(`${last} did nothing and didn't say why`)
      await wait(0.3)
      await wait(12, () => t.game.fighting || !!t.game.scene || (!t.game.leader.path.length && !t.game.leader.moving && !t.game.acting))
      if (move % 60 === 59 && !t.game.acting) {
        after = 'saving and loading'; const saved = JSON.parse(JSON.stringify(t.save())) as Checkpoint, before = keeps(t), old = t
        t = new Table(make, saved); await old.dispose(); const now = keeps(t)
        for (const k of Object.keys(before) as (keyof typeof before)[]) if (JSON.stringify(before[k]) !== JSON.stringify(now[k])) note(`loading changed ${k}: ${change(before[k], now[k])}`)
      }
    }
  } catch (e) { note(`crash: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`) } finally { Math.random = real; await t.dispose() }
  return out
}
