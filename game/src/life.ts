/**
 * Idle life. Every resident follows a small script, run in a sandbox (see ../../npc-scripts). A script only ever asks for simple
 * actions, such as "walk to the bar" or "wait". This file carries them out, one at a time, by the same rules as everyone else.
 * The dungeon master can write new scripts. Nobody follows one before it has been rehearsed.
 */
import { extractCode, repairRequest, Routines, tryScript, writingGuide, type Action, type Entity, type Landmark, type Notice, type Runner, type SavedRoutines, type View } from '../../npc-scripts/src/index';
import { Chatter } from './chatter';
import type { Message } from './dm';
import type { Game } from './game';
import { centre, dist, square, type Npc, type Pt } from './world';

/** Somewhere to go: the square people stand on, and what they look at while they are there. */
export interface Place { id: string; name: string; kind: string; x: number; y: number; look: Pt; about?: string }
export interface Routine { id: string; source: string }
export interface SavedLife { routines: SavedRoutines; base: Record<string, string>; clock: number; wishes?: Record<string, string> }
/** Asks the model for code. */
export type Write = (messages: Message[], signal: AbortSignal) => Promise<string>;

/** How many of a script's seconds pass in one real second. Waiting two minutes at a vat takes 12 seconds. */
const SCALE = 10, PACE = { stroll: 1.2, walk: 1.8, run: 3.2 }, DIRS = { north: 'up', south: 'down', east: 'right', west: 'left' } as const, WAYS = { up: 'north', down: 'south', right: 'east', left: 'west' } as const;
const EMOTES: Record<string, string> = { nod: 'nods', wave: 'waves', laugh: 'laughs', sigh: 'sighs', yawn: 'yawns', shrug: 'shrugs', point: 'points', startle: 'jumps' };
interface Doing { action: Action; left: number; started: boolean; sought: number }

export class Life {
  readonly chatter: Chatter; readonly routines: Routines; private doing = new Map<string, Doing>(); private base: Record<string, string>; private clock: number; private now = 0;
  private met = new Map<string, number>(); private spoke = new Map<string, number>(); private lastWord = -99; private near = new Set<string>(); private fought = false;
  /** What the dungeon master was last asked to change about somebody. */
  wishes: Record<string, string>;
  /** Off: nobody mutters or waves. */
  chatty = true;

  constructor(private game: Game, readonly runner: Runner, save?: SavedLife) {
    this.chatty = game.life?.chatty ?? true; this.chatter = new Chatter(game); this.chatter.write = game.life?.chatter.write ?? null;
    this.routines = new Routines(runner, save?.routines, 7); this.base = { ...save?.base }; this.clock = save?.clock ?? 0; this.wishes = { ...save?.wishes };
    for (const n of game.world.npcs) this.refresh(n);
    game.world.driver = (c, dt) => this.drive(c, dt); game.life = this;
  }
  /** Starts over from a save. */
  again(save?: SavedLife) { return new Life(this.game, this.runner, save); }
  /** The last script the dungeon master wrote for somebody. */
  source(id: string): string | null { const s = this.routines.save(); return Object.entries(s.scripts).filter(([k]) => k.startsWith(`dm:${id}:`)).at(-1)?.[1] ?? null; }
  save(): SavedLife { return { routines: this.routines.save(), base: { ...this.base }, clock: this.clock, wishes: { ...this.wishes } }; }
  /** Takes up the routine the story wants for this person now. A script the dungeon master wrote stays until the story moves on. */
  private refresh(n: Npc) {
    const r = this.game.story.routine?.(n.id); if (!r || this.base[n.id] === r.id) return;
    this.base[n.id] = r.id; delete this.wishes[n.id]; this.routines.install(n.id, r.id, r.source); this.routines.start(n.id); this.doing.delete(n.id);
  }

  /** It is always a working day: the clock runs from 8 in the morning to 7 in the evening, and then the next day starts. */
  private get when() { const m = Math.floor(120 + this.game.state.time / 60 + this.clock / 60), day = 11 * 60; return { day: 1 + Math.floor(m / day), hour: 8 + Math.floor((m % day) / 60), minute: m % 60 }; }
  private places(n: Npc): Place[] {
    const home = square(n.home), here = this.game.roomAt(n.home);
    return [{ id: `${n.id}_spot`, name: `${n.name}'s usual spot`, kind: 'home', ...home, look: { x: home.x, y: home.y + 1 } }, ...(this.game.story.places ?? []).filter(p => this.game.roomAt(centre(p.x, p.y)) === here)];
  }
  /** What this person knows: the room they work in, and who is in it. Nothing about the rest of the world. */
  view(n: Npc): View {
    const at = square(n), room = this.game.roomAt(n), far = (p: Pt) => Math.max(Math.abs(p.x - at.x), Math.abs(p.y - at.y));
    const people: Entity[] = [...this.game.world.npcs.filter(o => o !== n).map(o => ({ o, kind: 'worker' })), ...this.game.party.filter(b => !b.dead).map(o => ({ o, kind: 'party' }))].filter(({ o }) => this.game.roomAt(o) === room).map(({ o, kind }) => { const p = square(o); return { id: o.id, name: o.name, kind, ...p, distance: far(p) }; });
    return { id: n.id, name: n.name, ...at, facing: WAYS[n.dir], home: `${n.id}_spot`, work: this.work(n), ...this.when, people, places: this.places(n).map(({ id, name, kind, x, y }) => ({ id, name, kind, x, y, distance: far({ x, y }) })) };
  }
  private work(n: Npc) { return this.game.story.places?.find(p => p.kind === n.id)?.id ?? `${n.id}_spot`; }

  /** Once per frame, before anyone moves. */
  tick(dt: number) {
    this.now += dt; this.clock += dt * SCALE; const g = this.game, L = g.leader;
    for (const n of g.world.npcs) {
      this.refresh(n); if (!this.base[n.id]) continue;
      // They look up when the party comes close, but not every time somebody walks past.
      const close = g.roomAt(n) === g.room && dist(n, L) < 3.2;
      if (close && !this.near.has(n.id) && this.now - (this.met.get(n.id) ?? -99) > 45) { this.met.set(n.id, this.now); this.notice(n, { kind: 'party', who: L.id, ...square(L) }); }
      if (close) this.near.add(n.id); else if (dist(n, L) > 5) this.near.delete(n.id);
      if (this.fought && g.roomAt(n) === g.room) this.notice(n, { kind: 'fight', ...square(L) });
      if (this.routines.pending(n.id)) this.routines.tick(this.now, this.view(n));
    }
    this.fought = false; this.chatter.tick(dt);
  }
  /** Called when a fight breaks out. Whoever is in the room reacts to it afterwards. */
  fight() { this.fought = true; }
  private notice(n: Npc, what: Notice) { this.routines.notice(n.id, what); }

  private done(id: string) { this.doing.delete(id); this.routines.actionDone(id); }
  private fail(id: string, code: string) { this.doing.delete(id); this.routines.actionFailed(id, code); }
  /** Carries out the current action. Returns false when nobody wrote a routine for this person. */
  private drive(n: Npc, dt: number): boolean {
    if (this.chatter.holds(n, dt)) return true; if (!this.base[n.id] || !n.roam) return false;
    const W = this.game.world, at = square(n), blocked = W.keepClear(at.x, at.y);
    if (n.wait > 0 && !blocked) { n.wait -= dt; return true; }
    if (this.routines.pending(n.id)) return !blocked && !n.path.length;
    const action = this.routines.current(n.id); let d = this.doing.get(n.id);
    if (!d || JSON.stringify(d.action) !== JSON.stringify(action)) { d = { action, left: 'seconds' in action ? action.seconds / SCALE : 1.2, started: false, sought: 0 }; this.doing.set(n.id, d); if (!blocked) n.path = []; }
    // Whoever stands in the way of the hatch steps aside first, whatever they were told to do.
    if (action.type !== 'walk' && action.type !== 'follow' && (blocked || n.path.length)) return false;
    const spot = (id: string) => this.places(n).find(p => p.id === id), look = (p: Pt) => W.face(n, p.x + 0.5 - n.x, p.y + 0.5 - n.y);
    switch (action.type) {
      case 'walk': {
        const to = typeof action.to === 'string' ? spot(action.to) : action.to; if (!to) { this.fail(n.id, 'unknown_place'); return true; }
        if (at.x === to.x && at.y === to.y && !n.path.length) { this.done(n.id); return true; }
        if (!n.path.length) {
          const p = centre(to.x, to.y), end = (o: { path: Pt[] } & Pt) => o.path[o.path.length - 1] ?? o;
          if (this.game.roomAt(p) !== this.game.roomAt(n.home)) this.fail(n.id, 'no_path');
          else if (W.keepClear(to.x, to.y) || [...W.party, ...W.npcs].some(o => o !== n && dist(end(o), p) < 0.8)) { if ((d.sought += dt) > 2) this.fail(n.id, 'busy'); }
          else { const r = W.route(n, p); if (r?.length) n.path = r; else this.fail(n.id, 'no_path'); }
          return true;
        }
        W.walk(n, PACE[action.pace], dt); return true;
      }
      case 'follow': {
        const who = [...W.party, ...W.npcs].find(o => o.id === action.person); if (!who || this.game.roomAt(who) !== this.game.roomAt(n)) { this.fail(n.id, 'unknown_place'); return true; }
        if ((d.sought -= dt) <= 0) { d.sought = 0.8; if (dist(n, who) > 1.8) { const r = W.route(n, who); n.path = r?.slice(0, -1) ?? []; } else { n.path = []; look(square(who)); } }
        W.walk(n, PACE.walk, dt); break;
      }
      case 'use': { const p = spot(action.place); if (!p || Math.max(Math.abs(p.x - at.x), Math.abs(p.y - at.y)) > 1) { this.fail(n.id, p ? 'not_adjacent' : 'unknown_place'); return true; } if (!d.started) look(p.look); break; }
      case 'face': {
        const t = action.target; if (typeof t === 'string' && t in DIRS) n.dir = DIRS[t as keyof typeof DIRS];
        else { const p = typeof t === 'string' ? spot(t)?.look ?? [...W.party, ...W.npcs].find(o => o.id === t) : t; if (p) look(typeof t === 'string' && !spot(t) ? square(p) : p); } d.left = 0; break;
      }
      case 'say': if (!d.started) this.say(n, action.text); break;
      case 'emote': if (!d.started && this.chatty && this.watched(n)) this.game.fx.push({ kind: 'text', x: n.x, y: n.y - 1.5, text: EMOTES[action.name], color: '#d9c9a3', age: 0, life: 1.6 }); break;
    }
    d.started = true; if ((d.left -= dt) <= 0) this.done(n.id); return true;
  }
  private watched(n: Npc) { return !this.game.scene && !this.game.talking && this.game.roomAt(n) === this.game.room && dist(n, this.game.leader) < 9; }
  /** Scripts may be chatty. People are only heard now and then. */
  private say(n: Npc, text: string) {
    if (!this.chatty || !this.watched(n) || this.now - this.lastWord < 7 || this.now - (this.spoke.get(n.id) ?? -99) < 30) return;
    this.lastWord = this.now; this.spoke.set(n.id, this.now); this.game.bubble(n.id, text);
  }

  // ---- New scripts from the dungeon master ----
  /** Writes, rehearses and installs a new routine. Returns what happened, in words. */
  async rewrite(id: string, wish: string, write: Write, signal: AbortSignal): Promise<{ ok: boolean; said: string }> {
    const n = this.game.world.npcs.find(n => n.id === id); if (!n || !this.base[id]) return { ok: false, said: `Nobody called "${id}" has a routine.` };
    const v = this.view(n), base = this.base[id], room = this.game.roomAt(n.home), m = this.game.story.map, blocked: Pt[] = [];
    // Everything outside this person's own room counts as a wall during the rehearsal, and so does whatever must stay clear.
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.rooms[y * m.w + x] !== room || !this.game.world.open(x, y) || this.game.world.keepClear(x, y)) blocked.push({ x, y });
    const about = new Map((this.game.story.places ?? []).map(p => [p.id, p.about])), places: Landmark[] = v.places.map(({ distance: _, ...p }) => ({ ...p, description: about.get(p.id) }));
    const people = v.people.map(({ distance: _, ...p }) => p), home = places[0], npc = { id: v.id, name: v.name, facing: v.facing, home: v.home, work: v.work, x: home.x, y: home.y };
    const scene = { npc, places, people, blocked, width: m.w, height: m.h, day: 1, hour: 8, seed: 11, notices: people.filter(p => p.kind === 'party').slice(0, 1).map(p => ({ at: 900, notice: { kind: 'party' as const, who: p.id, x: p.x, y: p.y } })) };
    const role = this.game.story.people[id]?.role ?? 'a resident', ask: Message[] = [{ role: 'system', content: 'You are the dungeon master of a fantasy game and write short, safe behaviour scripts for its residents.' },
      { role: 'user', content: `${writingGuide(npc, scene)}\n\nWHO ${n.name} is ${role}.\nWHAT THE DUNGEON MASTER WANTS ${JSON.stringify(wish.slice(0, 400))}\nIt is always daytime. Keep the script under 40 lines, visit at least three places, and speak rarely.` }];
    let why = 'the model gave no script';
    for (let round = 0; round < 3; round++) {
      const source = extractCode(await write(ask, signal)); signal.throwIfAborted();
      if (!source) continue;
      const seen = await tryScript(this.runner, source, scene, 6); signal.throwIfAborted();
      const wrong = [...seen.errors, ...seen.warnings, ...(seen.visited.length < 2 ? ['The character never goes anywhere.'] : [])];
      if (!wrong.length) {
        if (this.base[id] !== base || this.game.life !== this) return { ok: false, said: `The story moved on, so ${n.name} keeps the new routine.` };
        this.routines.install(id, `dm:${id}:${Date.now().toString(36)}`, source); this.routines.start(id); this.doing.delete(id); this.wishes[id] = wish;
        return { ok: true, said: `${n.name} has a new routine. It passed a six-hour rehearsal and visits ${seen.visited.length} places.` };
      }
      why = wrong.map(e => typeof e === 'string' ? e : e.message).join(' ').slice(0, 300);
      ask.splice(2, ask.length, { role: 'assistant', content: source }, { role: 'user', content: repairRequest(source, wrong) });
    }
    return { ok: false, said: `${n.name} keeps the old routine. The new script failed its rehearsal: ${why}` };
  }
}
