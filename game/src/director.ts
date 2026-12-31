/** The dungeon master stops the world for a moment when things go off the rails, works out what really happens next, and changes whatever it takes. */
import { BUILDING, ITEMS, TESTS } from './build';
import { HELP } from './admin';
import type { Game } from './game';
import type { Laws } from './laws';
import { replan, script } from './master';
import { GUIDE, readDeeds, VERBS, WRITE, type Deed, type Powers } from './powers';
import { square } from './world';

const REST = 180, LONGEST = 150_000;
export class Director {
  private stop: AbortController | null = null; private last = -REST;
  constructor(private game: Game, private powers: Powers, private laws: Laws, private away: AbortSignal) {}
  get holding() { return !!this.game.held; }
  /** The world stops only now and then, never twice in a few minutes. */
  get rested() { const g = this.game; return !g.held && !g.fighting && !g.scene && !g.talking && !g.over && g.time - this.last > REST; }
  /** What the room looks like, for the dungeon master's eyes. */
  scene() {
    const g = this.game, at = (p: { x: number; y: number }) => { const s = square(p); return `${s.x},${s.y}`; }, here = g.room;
    return `FACTS ${g.story.facts()}\nGOALS ${g.goals().join('; ')}\nHEROES ${g.party.map(b => `${b.id} = ${b.name} ${b.hp}/${b.maxHp} hp at ${at(b)}, carrying ${Object.keys(g.state.creatures[b.id].inventory).join(' ') || 'nothing'}`).join('; ')}\nPEOPLE HERE ${g.world.npcs.filter(n => g.roomAt(n) === here).map(n => `${n.id} = ${n.name}, ${g.story.people[n.id]?.role ?? 'a visitor'}, at ${at(n)}${n.down ? ', out cold' : ''}`).join('; ') || 'nobody'}\nROOMS ${Object.entries(g.story.map.names).map(([k, n]) => { const m = g.story.map, l = m.rooms.flatMap((r, i) => r === k ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []), xs = l.map(p => p.x), ys = l.map(p => p.y); return `${k} (${n}) x ${Math.min(...xs)}-${Math.max(...xs)}, y ${Math.min(...ys)}-${Math.max(...ys)}${k === here ? ', where the heroes are' : ''}`; }).join('; ')}\nTHINGS HERE ${g.story.things.filter(t => (t.show?.() ?? true) && t.at.some(p => g.roomAt({ x: p.x + 0.5, y: p.y + 0.5 }) === here)).map(t => `${t.id} (${t.label}) at ${t.at[0].x},${t.at[0].y}`).join('; ') || 'none'}\nFURNITURE HERE ${g.built.furniture(here) || 'none'}\nPLACES ${(g.story.places ?? []).filter(p => g.roomAt({ x: p.x + 0.5, y: p.y + 0.5 }) === here).map(p => `${p.id} (${p.name})`).join(', ') || 'none'}\nVISITORS who could come in: ${g.town.visitors().concat(g.town.keepers()).join(', ') || 'none'}`;
  }
  carryOn() { this.stop?.abort(); }
  private due: { what: string; by: 'party' | 'owner'; done?: (said: string) => void }[] = [];
  /** Something the heroes reached needs writing. It waits until the world can stop for it. */
  soon(what: string) { this.due = [...this.due.filter(d => d.by === 'owner'), { what, by: 'party' }]; }
  /** The owner's word is law. It is carried out now, or as soon as the game isn't in the middle of something. */
  order(what: string): Promise<string> { return new Promise(done => { this.due.unshift({ what, by: 'owner', done }); this.tick(); }); }
  get waiting() { return this.due.some(d => d.by === 'owner'); }
  tick() { const g = this.game, d = this.due[0]; if (!d || g.held || g.acting || g.scene || g.talking || g.over || (g.fighting && d.by !== 'owner')) return; this.due.shift(); void this.hold(d.what, d.by).then(s => d.done?.(s)); }
  /**
   * Holds the world. The dungeon master does this for itself only now and then. What the party does may need it sooner, and the game's owner any time.
   * The plan is tried out before anything becomes real, and sent back once if some of it doesn't work.
   */
  async hold(happened: string, by: 'watch' | 'party' | 'owner' = 'watch'): Promise<string> {
    const g = this.game; if (g.held || g.over || (by === 'watch' && !this.rested)) return 'The Dungeon Master can\'t step in right now.'; if (g.acting || (g.fighting && by !== 'owner')) return 'The Dungeon Master waits until the fight is over.';
    const own = this.stop = new AbortController(), signal = AbortSignal.any([own.signal, this.away, AbortSignal.timeout(LONGEST)]), done: string[] = [], owner = by === 'owner', commands = owner ? HELP.filter(([c]) => !/^(dm|undo|routine|rules)\b/.test(c)).map(([c, t]) => `${c}: ${t}`).join('\n') : undefined, seal = owner ? this.powers.admin?.begin(happened.slice(0, 80)) : undefined; g.built.force = owner; g.held = { why: happened.slice(0, 160), step: owner ? 'Carrying out your order' : 'Working out what happens next', since: performance.now() }; g.world.halt(); g.heard('note');
    const nothing = () => { if (by === 'party') g.tell('For a moment it seems as if something is about to give. Then nothing more happens.'); };
    try {
      const scene = this.scene(), guide = { deeds: `${GUIDE}\nInside "enter", "then" and "or" there is also ${WRITE}`, build: BUILDING, verbs: VERBS.filter(v => v !== 'stop' && v !== 'build' && v !== 'write' && (owner || v !== 'command')), items: Object.keys(ITEMS), tests: TESTS }; let plan = await replan(happened, scene, guide, signal, undefined, commands), wrong = g.built.trial(plan.build);
      if (wrong.length) { g.held.step = 'Trying it out, and putting right what doesn\'t fit'; const next = await replan(happened, scene, guide, signal, { plan, wrong }, commands).catch(() => null); if (next) { const w = g.built.trial(next.build); if (w.length <= wrong.length) { plan = next; wrong = w; } } }
      const deeds = readDeeds(plan.deeds); let rule = '';
      if (plan.script) { g.held.step = 'Writing a new rule for the world, and rehearsing it'; const r = await this.laws.write(plan.script, scene, m => script(m, signal, false, 'tick(world)'), signal).catch(() => null); if (r?.ok) rule = plan.script; }
      g.held = null; if (own.signal.aborted) { nothing(); return 'The world carries on as it was.'; } if (plan.words) g.tell(plan.words);
      const run = (d: Deed) => { const what = d.do === 'build' ? `built ${String(d.form?.make)} ${String(d.form?.id ?? d.form?.item ?? '')}` : d.do, why = this.powers.run(d, owner); done.push(why ? `(skipped ${what}: ${why})` : what); };
      // The place comes first, then whoever arrives, then what they do. Fights come last.
      for (const form of [...plan.build].sort((a, b) => Number(a.make === 'person') - Number(b.make === 'person'))) run({ do: 'build', who: '', to: '', text: '', n: 0, form });
      const late = (v: string) => v === 'attack' || v === 'monsters' ? 2 : v === 'create' || v === 'enter' ? 0 : 1; for (const d of [...deeds].sort((a, b) => late(a.do) - late(b.do))) if (d.do !== 'tell' || !plan.words) run(d);
      if (!g.fighting && !g.over) g.checkpoint(); this.past.push(`${happened} → ${done.join(', ')}`); if (this.past.length > 6) this.past.shift(); const made = plan.build.map(b => String(b.name || b.label || b.item || b.id || '')).filter((n, i) => n && !done[i]?.startsWith('(')), left = done.filter(t => t.startsWith('(')).length; return `Done.${made.length ? ` New: ${made.join(', ')}.` : ''}${rule ? ` New rule: ${rule}` : ''}${left ? ` ${left} ${left === 1 ? 'part' : 'parts'} of the plan didn't fit and ${left === 1 ? 'was' : 'were'} left out.` : ''}`;
    } catch { g.held = null; nothing(); return own.signal.aborted ? 'The world carries on as it was.' : 'The Dungeon Master couldn\'t think of anything in time, so the world carries on.'; }
    finally { g.held = null; if (this.stop === own) this.stop = null; g.built.force = false; if (done.length) seal?.(); if (!owner) this.last = g.time; }
  }
  /** What it changed lately, for problem reports. */ readonly past: string[] = [];
}
