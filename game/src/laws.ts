/**
 * Rules the dungeon master adds to the world while it runs. Each is a small script in the same sandbox as the residents' routines: it sees
 * who is where and what just happened, and answers with deeds (see powers.ts). A script that breaks is thrown out, and never touches the game itself.
 */
import { extractCode, type Input, type Memory, type Runner } from '../../npc-scripts/src/index';
import type { Message } from './dm';
import type { Game } from './game';
import { BUILDING } from './build';
import { GUIDE, readDeeds, STOP, VERBS, type Deed, type Powers } from './powers';
import { square } from './world';

export interface Law { id: string; about: string; source: string; memory: Memory; every: number; next: number; left: number; faults: number }
const MOST = 3;
/** The sandbox speaks in residents' actions. Deeds travel through the script's memory instead. */
const wrap = (source: string) => `${source}\nfunction next(me) {\n  const m = me.memory, world = { time: m.time, hour: me.hour, people: me.people, places: me.places, news: m.news, fighting: m.fighting, hp: m.hp, memory: m.mine }\n  const out = tick(world)\n  me.memory = { mine: world.memory, out: out === undefined || out === null ? [] : Array.isArray(out) ? out : [out] }\n  return []\n}`;
const asTick = (code: string) => { const s = code.replace(/\bfunction\s+next\s*\(/, 'function tick('); return /\bfunction\s+tick\s*\(/.test(s) ? s : ''; };
/** Finds `function tick` in a model's answer, wherever it is. */
export const readCode = (reply: string) => asTick(extractCode(reply.replace(/\bfunction\s+tick\s*\(/, 'function next(')));

export class Laws {
  private busy = false; private seen = 0;
  constructor(private game: Game, private powers: Powers, private runner: Runner) {}
  get list(): Law[] { return (this.game.flags.laws ??= []) as Law[]; }
  private view(time: number, news: string[], mine: Memory): Input {
    const g = this.game, L = square(g.leader), room = g.room, far = (p: { x: number; y: number }) => Math.max(Math.abs(p.x - L.x), Math.abs(p.y - L.y));
    const people = [...g.party.map(b => ({ b, kind: 'hero' })), ...g.world.npcs.map(b => ({ b, kind: 'resident' }))].filter(({ b }) => g.roomAt(b) === room).map(({ b, kind }) => { const p = square(b); return { id: b.id, name: b.name, kind, ...p, distance: far(p) }; });
    return { id: 'world', name: 'world', ...L, facing: 'south', home: 'world', work: 'world', day: 1, hour: 12, minute: 0, reason: 'done', people, places: (g.story.places ?? []).map(p => ({ id: p.id, name: p.name, kind: p.kind, x: p.x, y: p.y, distance: far(p) })), seed: Math.floor(g.random() * 1e9),
      memory: { time: Math.round(time), news: news.map(t => t.slice(0, 90)), fighting: g.fighting, hp: Object.fromEntries(g.party.map(b => [b.id, b.hp])), mine } as Memory };
  }
  private async once(source: string, input: Input): Promise<{ deeds: Deed[]; memory: Memory } | { error: string }> {
    const r = await this.runner.run(wrap(source), input); if (!r.ok) return { error: `${r.code}: ${r.message}` };
    const { mine, out } = r.memory as { mine?: unknown; out?: unknown }, raw = Array.isArray(out) ? out : [], deeds = readDeeds(raw); if (deeds.length < Math.min(8, raw.length)) return { error: `Return deeds like {do:"tell",text:"..."}. do is one of ${VERBS.join(', ')}.` };
    return { deeds, memory: mine && typeof mine === 'object' && !Array.isArray(mine) ? mine as Memory : {} };
  }
  /** Runs a new script for ten imaginary minutes, without touching anything. */
  async rehearse(source: string): Promise<string | null> {
    let memory: Memory = {}, deeds = 0, loud = 0;
    for (let i = 0; i < 40; i++) { const r = await this.once(source, this.view(i * 15, i % 7 === 3 ? ['A mug falls off the bar.'] : [], memory)); if ('error' in r) return r.error; memory = r.memory; deeds += r.deeds.length; loud += r.deeds.filter(d => d.do === 'tell' || d.do === 'say' || d.do === 'danger').length; if (r.deeds.some(d => d.do === 'stop')) break; }
    return !deeds ? 'It never does anything, not even in ten minutes.' : loud > 24 ? 'It talks or hurts far too often. Use world.memory to space things out, and stop when it is over.' : null;
  }
  /** Asks for a script, rehearses it, and lets it loose. Returns what happened, in words. */
  async write(wish: string, scene: string, ask: (m: Message[]) => Promise<string>, signal: AbortSignal): Promise<{ ok: boolean; said: string }> {
    const talk: Message[] = [{ role: 'system', content: 'You are the dungeon master of a fantasy game and write short, safe scripts that change how its world works.' }, { role: 'user', content: `Write only JavaScript: function tick(world) { ... }. The game calls it every 5 seconds. Return a list of deeds, usually [] because nothing happens most of the time.
world.time = seconds since the script began. world.people = [{id,name,kind:"hero"/"resident",x,y,distance}] in this room. world.places = [{id,name,x,y,distance}]. world.news = what just happened, as short strings. world.hp = hit points by hero id. world.fighting = true during a fight. world.memory = a small plain object you may change, kept between calls and saved.
A deed is {do, who, to, text, n}. Leave out what you don't need.
${GUIDE}
${STOP}
${BUILDING}
No modules, Date, async or endless loops. Under 35 lines. Use world.memory to remember what already happened, never repeat a line, and return [{do:"stop"}] when it is over, within ten minutes.
Example: function tick(world) { const m = world.memory; if (!m.lit) { m.lit = true; return [{do:"zone",to:"brazier",text:"smoke",n:60}]; } if (world.time > 60) return [{do:"stop"}]; return []; }
${scene}
WHAT IT SHOULD DO ${JSON.stringify(wish)}` }];
    let why = 'the model gave no script';
    for (let round = 0; round < 3; round++) {
      const source = readCode(await ask(talk)); signal.throwIfAborted(); if (!source) { talk.splice(2, 9, { role: 'user', content: 'Answer with the complete function tick(world).' }); continue; }
      const wrong = await this.rehearse(source); signal.throwIfAborted();
      if (!wrong) { this.add(wish, source); return { ok: true, said: `A new rule is in force: ${wish}` }; }
      why = wrong; talk.splice(2, 9, { role: 'assistant', content: source }, { role: 'user', content: `The rehearsal failed: ${wrong} Fix it and answer with the complete function.` });
    }
    return { ok: false, said: `The script failed its rehearsal: ${why}` };
  }
  add(about: string, source: string) { const l = this.list; while (l.length >= MOST) l.shift(); l.push({ id: `law${Date.now().toString(36)}`, about: about.slice(0, 200), source, memory: {}, every: 5, next: 1, left: 900, faults: 0 }); this.seen = this.game.log.length; }
  drop(id?: string) { this.game.flags.laws = id ? this.list.filter(l => l.id !== id) : []; }

  tick(dt: number) {
    const g = this.game; if (!this.list.length || g.scene || g.talking || g.over) return; for (const l of this.list) { l.next -= dt; l.left -= dt; }
    if (this.list.some(l => l.left <= 0)) g.flags.laws = this.list.filter(l => l.left > 0); const l = this.list.find(l => l.next <= 0); if (!l || this.busy) return;
    this.busy = true; l.next = l.every; const news = g.log.slice(Math.min(this.seen, g.log.length)).map(e => `${e.who ? `${e.who}: ` : ''}${e.text}`).slice(-3); this.seen = g.log.length;
    void this.once(l.source, this.view(900 - l.left, news, l.memory)).then(r => {
      if (!this.list.includes(l) || g.over) return; if ('error' in r) { if (++l.faults > 2) this.drop(l.id); return; }
      l.memory = r.memory; if (r.deeds.some(d => d.do === 'stop')) this.drop(l.id); if (g.scene || g.talking) return; for (const d of r.deeds) if (d.do !== 'write') this.powers.run(d);
    }).finally(() => { this.busy = false; });
  }
}
