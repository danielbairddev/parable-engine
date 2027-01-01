/**
 * What happens when the party turns on ordinary people, and who comes and goes. Fights with residents use the same rules as any other.
 * The dungeon master may decide how people react. Without it, each person acts by their own nerve. Everything lives in `flags.town`, so it is saved.
 */
import { fits, squaresOf, statsFor } from './creatures';
import { slug, standing, type Face, type Wanted } from './pictures';
import { list } from './goods';
import { applyAdmin, resident, type MonsterData, type Point } from '../../rules-engine/src/index';
import type { Voice, Game } from './game';
import type { Deed } from './powers';
import { stranger } from './stranger';
import { centre, dist, square, unit, type Npc, type Pt } from './world';

export type Order = { do: 'go'; to: Pt | string; near?: number; run?: boolean } | { do: 'say'; text: string; loud?: boolean } | { do: 'face'; who: string } | { do: 'show'; text: string } | { do: 'wait'; time: number } | { do: 'exit' } | { /** Something the dungeon master could do too, done by hand. */ do: 'deed'; deed: Deed };
export type Nerve = 'bold' | 'steady' | 'timid';
export interface Reaction { who: string; do: 'flee' | 'fight' | 'cower'; say?: string }
/** Somebody who isn't always here. */
export interface Guest { name: string; sprite: string; face: Face; role: string; nerve: Nerve; voice: Voice; /** What they say as they come in. */ hello: string; stats?: MonsterData; /** The law. They only come when they are needed. */ law?: boolean }
/** Somebody the dungeon master made up. */
export interface Made { name: string; role: string; hello: string; look: string; stats?: MonsterData; sheet?: import('../../rules-engine/src/index').Sheet; team?: string; face?: Face; /** Where they live, if they don't come in by the door. */ at?: Pt; deal?: Voice['story'] }
interface Harm { hurt: string[]; killed: string[]; wait: number; here?: boolean; /** They looked, and found nobody. */ gone?: boolean; /** Nobody is hurt. It is about things: what the party did, in words. */ goods?: string }
interface Memo {
  /** Who is fighting now, and whether the party means to spare them. */ brawl?: { ids: string[]; mercy: boolean; law?: boolean; /** They started it. */ foe?: boolean };
  /** Seconds until somebody wakes up, or comes back. Below zero means never. */ downed: Record<string, number>; away: Record<string, number>;
  dead: string[]; guests: Record<string, number>; harm?: Harm; feud?: boolean; next: number; made?: Record<string, Made>; faces: Record<string, { sprite: string; face: Face }>;
}
/** The SRD's Commoner. Beating them teaches nobody anything, so they give no experience. */
const COMMONER: MonsterData = { name: 'Commoner', size: 'medium', naturalAC: 10, hp: 4, speed: 30, darkvision: 0, blindsight: 0, xp: 0, scores: [10, 10, 10, 10, 10, 10], features: [], attacks: { club: { name: 'Club', hit: 2, dice: { n: 1, sides: 4, bonus: 0 }, damage: 'bludgeoning' } } };
const CRIES: Record<Reaction['do'], string[]> = { flee: ['Wardens! Somebody get the wardens!', 'They\'ve gone mad! Run!', 'Help! Murder!'], cower: ['Please, no! Stop it!', 'Put that away! Please!', 'We didn\'t do anything!'], fight: ['Get away from them!', 'Not in here you don\'t!'] };

export class Town {
  private readonly all: Npc[]; private orders = new Map<string, { list: Order[]; age: number }>(); private shut = 0; private meeting = 0; private felled = new Map<string, boolean>();
  constructor(private game: Game) { this.all = [...game.world.npcs]; }

  private get memo(): Memo { return (this.game.flags.town ??= { downed: {}, away: {}, dead: [], guests: {}, next: 100, faces: {} } satisfies Memo) as Memo; }
  get door() { return this.game.story.door; }
  get feud() { return !!this.memo.feud; }
  /** They will never be back. */
  gone(id: string) { const m = this.memo; return m.dead.includes(id) || (m.away[id] ?? 0) < 0; }
  /** The wardens are on their way, or here to talk. */
  get trouble() { return !!this.memo.harm; }
  /** Anybody the world knows, here or not. */
  known(name: string): Npc | undefined { const w = name.toLowerCase(), l = [...this.all, ...this.game.world.npcs, ...Object.keys(this.game.story.guests ?? {}).flatMap(k => this.guest(k) ?? []), ...Object.keys(this.memo.made ?? {}).flatMap(k => this.guest(k) ?? [])]; return l.find(n => n.id === w || n.name.toLowerCase() === w || n.name.toLowerCase().split(' ').includes(w)); }
  /** Remove a resident, optionally recording the death. */
  erase(id: string, dead: boolean) { const m = this.memo, l = this.game.world.npcs, i = l.findIndex(n => n.id === id); if (this.game.world.partner?.id === id) this.game.world.endTalk(); if (i >= 0) l.splice(i, 1); this.orders.delete(id); delete m.guests[id]; delete m.downed[id]; if (dead) { if (!m.dead.includes(id)) m.dead.push(id); } else m.away[id] = -1; }
  /** And puts them back, beside the party if they weren't here. */
  back(id: string) { const g = this.game, m = this.memo, n = this.known(id); if (!n) return; m.dead = m.dead.filter(d => d !== id); delete m.away[id]; delete m.downed[id]; n.down = false; if (g.world.npcs.includes(n)) return; if (!this.all.includes(n)) m.guests[id] = 600; const at = square(g.leader), p = g.world.beside(at.x, at.y).find(p => !g.bodies.some(b => { const s = square(b); return s.x === p.x && s.y === p.y; })) ?? at; Object.assign(n, { ...centre(p.x, p.y), path: [], wait: 1 }); g.world.npcs.push(n); }
  look(id: string) { return this.memo.faces[id]; }
  busy(id: string) { return this.orders.has(id); }
  /** On the way out. */ leaving(id: string) { return !!this.orders.get(id)?.list.some(o => o.do === 'exit'); }
  /** Somebody tells the wardens what the party did to a room. False if nobody will come. */
  report(goods: string) { const m = this.memo; if (m.harm || m.feud || !this.door || !this.wardens().length) return false; m.harm = { hurt: [], killed: [], wait: 14, goods }; return true; }
  /** The wardens have no business here any more. */
  dismiss() { const m = this.memo; if (!m.harm) return false; delete m.harm; for (const id of this.wardens()) if (this.person(id)) this.order(id, { do: 'exit' }); return true; }
  order(id: string, ...list: Order[]) { this.orders.set(id, { list, age: 0 }); const n = this.person(id); if (n) n.path = []; }
  private person(id: string) { return this.game.world.npcs.find(n => n.id === id); }
  private pick<T>(l: T[]) { return l[Math.floor(this.game.random() * l.length)]; }
  private grudge(id: string, how: 'afraid' | 'angry') { const s = this.game.story.people[id]?.voice.story; if (s) { s.grudge = how; delete s.tried.apologise; } }

  // ---- Orders: a few steps somebody takes before going back to their own day ----
  /** Carries out the next step. True means their routine waits. */
  obey(n: Npc, dt: number): boolean {
    if (n.down) return true; const o = this.orders.get(n.id), now = o?.list[0]; if (!o || !now) return false; const g = this.game, W = g.world; o.age += dt;
    const next = () => { o.list.shift(); o.age = 0; n.path = []; if (!o.list.length) this.orders.delete(n.id); };
    const reach = (to: Pt, near: number, run: boolean) => { if (dist(n, to) <= near) return true; if (!n.path.length || (o.age % 0.8) < dt) { const r = W.route(n, to); if (!r) return true; n.path = r; } W.walk(n, run ? 3.6 : 1.9, dt); return dist(n, to) <= near || o.age > 16; };
    switch (now.do) {
      case 'go': { const who = typeof now.to === 'string' ? now.to : null, to = who ? g.find(who) ?? this.person(who) : now.to as Pt; if (!to || reach(to, now.near ?? 0.2, !!now.run)) next(); break; }
      case 'exit': if (!this.door || reach(centre(this.door.at.x, this.door.at.y), 0.3, this.memo.away[n.id] !== undefined)) { this.orders.delete(n.id); this.swing(); this.leave(n); } break;
      case 'say': g.bubble(n.id, now.text, now.loud); next(); break;
      case 'show': g.float(n, now.text, '#d9c9a3', 1.6); next(); break;
      case 'face': { const to = g.find(now.who) ?? this.person(now.who); if (to) W.face(n, to.x - n.x, to.y - n.y); next(); break; }
      case 'wait': if (o.age >= now.time) next(); break;
      case 'deed': next(); g.powers.run(now.deed); break;
    }
    return true;
  }
  private swing() { if (this.door?.key) { this.game.door(this.door.key, true); this.shut = 0.9; } }
  private leave(n: Npc) { const l = this.game.world.npcs, i = l.indexOf(n); if (i >= 0) l.splice(i, 1); delete this.memo.guests[n.id]; }
  /** Somebody comes in by the front door. */
  private enter(id: string, ...then: Order[]) {
    if (!this.door || this.person(id)) return; const p = centre(this.door.at.x, this.door.at.y), n = this.all.find(n => n.id === id) ?? this.guest(id); if (!n) return;
    Object.assign(n, { ...p, dir: 'down', down: false, wait: 0, path: [] }); this.swing(); this.game.world.npcs.push(n); this.order(id, ...then);
  }
  /** Visitors from the campaign, and people the dungeon master made up. */
  private def(id: string): Guest | undefined { return this.game.story.guests?.[id] ?? (this.memo.made?.[id] ? stranger(id, this.memo.made[id]) : undefined); }
  private guest(id: string): Npc | null { const v = this.def(id), home = this.memo.made?.[id]?.at ?? this.game.story.hall; return v && home ? { ...unit(id, v.sprite, home), name: v.name, home: { ...home }, wait: 0, roam: 2, guest: true } : null; }

  // ---- Visitors ----
  /** A customer drops in for a while. Returns false when it isn't a good moment. */
  visit(id: string, hello?: string): boolean {
    const m = this.memo, v = this.game.story.guests?.[id]; if (!v || v.law || m.feud || m.harm || m.dead.includes(id) || Object.keys(m.guests).length || !this.door || !this.game.story.hall) return false;
    m.guests[id] = 130 + this.game.random() * 90; this.enter(id, { do: 'go', to: this.game.story.hall }, { do: 'say', text: hello || v.hello, loud: false }, { do: 'wait', time: 3 }); return true;
  }
  /** Puts somebody new into the world for good, with a voice of their own. Returns why not, or null. */
  create(id: string, made: Made): string | null {
    const g = this.game, m = this.memo; if (!made.at && (!this.door || !g.story.hall)) made.at = { ...g.leader }; if (g.story.people[id] || this.def(id)) return `there is already somebody called "${id}"`; made.look = slug(made.look) || 'farmer';
    if (!standing(made.look)) g.observe('wanted', { name: made.look, kind: 'person', title: made.name, about: made.role } satisfies Wanted);
    (m.made ??= {})[id] = made; this.introduce(id); if (made.at) { m.guests[id] = 1e8; const n = this.guest(id); if (n) g.world.npcs.push(n); return null; }
    m.guests[id] = 900; const hall = g.story.hall!, k = Object.keys(m.guests).length; this.enter(id, { do: 'wait', time: k * 0.5 }, { do: 'go', to: { x: hall.x - 1 + k * 0.8, y: hall.y }, near: 0.9 }, ...(made.hello ? [{ do: 'say', text: made.hello, loud: true } as Order] : []), { do: 'wait', time: 3 }); return null;
  }
  /** Newcomers from an older save whose picture nobody asked for yet. */
  get unseen(): Wanted[] { return Object.values(this.memo.made ?? {}).filter(m => !standing(m.look)).map(m => ({ name: m.look, kind: 'person', title: m.name, about: m.role })); }
  private strangers = new Set<string>();
  private introduce(id: string) { this.strangers.add(id); const made = this.memo.made![id], s = stranger(id, made); made.deal ??= s.voice.story; s.voice.story = made.deal; this.game.story.people[id] = { face: s.face, voice: s.voice, role: s.role, nerve: s.nerve }; }
  /** Brings a listed visitor in now. The wardens only stay a while. */
  summon(id: string): boolean {
    const v = this.def(id); if (!v || this.person(id) || this.memo.dead.includes(id) || this.memo.feud || !this.door || !this.game.story.hall) return false; if (!v.law) { this.memo.guests = Object.fromEntries(Object.entries(this.memo.guests).filter(([k]) => this.person(k))); }
    this.memo.guests[id] = 150; this.enter(id, { do: 'go', to: this.game.story.hall, near: 1 }, { do: 'say', text: v.hello, loud: true }, { do: 'wait', time: 4 }); return true;
  }
  keepers() { return this.wardens(); }
  /** These people attack the party. Fighting back is no crime. */
  turn(list: Npc[]): string | null {
    const g = this.game, m = this.memo, foes = list.filter(n => !n.down && g.roomAt(n) === g.room); if (!foes.length) return 'they are not in the room'; if (g.scene || g.over || m.harm) return 'not now'; if (foes.some(n => this.def(n.id)?.law)) { this.defy(); return null; }
    if (g.fighting) { if (!m.brawl) m.brawl = { ids: [], mercy: false, foe: true }; this.join(foes); return null; }
    m.brawl = { ids: [], mercy: false, foe: true }; this.felled.clear(); const rest = g.world.npcs.filter(n => !foes.includes(n) && !n.down && g.roomAt(n) === g.room); this.join(foes); g.fight({ id: 'attack', name: foes.length > 1 ? 'A fight' : `A fight with ${foes[0].name}`, surprised: [], intro: `${this.names(foes.map(n => n.id))} ${foes.length > 1 ? 'come' : 'comes'} at you!` });
    this.react(rest.map(n => ({ who: n.id, do: g.story.people[n.id]?.nerve === 'timid' ? 'flee' : 'cower' }))); return null;
  }
  visitors() { const m = this.memo; return Object.entries(this.game.story.guests ?? {}).filter(([k, v]) => !v.law && !m.dead.includes(k)).map(([k]) => k); }

  /** Once per frame while exploring. */
  tick(dt: number) {
    const g = this.game, m = this.memo, home = !!this.door && g.roomAt(centre(this.door.at.x, this.door.at.y)) === g.room; this.close(dt);
    for (const id of Object.keys(m.downed)) if ((m.downed[id] -= dt) <= 0) { delete m.downed[id]; const n = this.person(id); if (n) { n.down = false; this.order(id, { do: 'wait', time: 1 }, { do: 'say', text: this.pick(['Ohh… my head.', 'What… what hit me?']) }, { do: 'wait', time: 2 }); } }
    if (!m.harm) for (const id of Object.keys(m.away)) if (m.away[id] > 0 && (m.away[id] -= dt) <= 0) { delete m.away[id]; const n = this.all.find(n => n.id === id); if (n) this.enter(id, { do: 'go', to: { ...n.home }, near: 1.2 }); }
    for (const id of Object.keys(m.guests)) if (m.guests[id] < 1e7 && (m.guests[id] -= dt) <= 0 && !this.busy(id) && g.world.partner?.id !== id) { if (this.person(id)) this.order(id, { do: 'exit' }); else delete m.guests[id]; }
    if (m.harm && home) this.law(m.harm, dt);
    else if (home && !m.feud && (m.next -= dt) <= 0) { m.next = 220 + g.random() * 160; const who = this.pick(this.visitors()); if (who) this.visit(who); }
  }
  private close(dt: number) { if (this.shut > 0 && (this.shut -= dt) <= 0 && this.door?.key) this.game.door(this.door.key, false); }

  // ---- Violence ----
  /** Asks first, because nobody will forget it. */
  assault(id: string) {
    const g = this.game, n = this.person(id); if (!n || g.fighting || g.scene || g.over) return; const law = !!g.story.guests?.[id]?.law, go = (mercy: boolean) => () => law ? this.defy() : this.strike(n, mercy);
    if (n.down) return g.ask({ title: n.name, text: `${n.name} is out cold and no threat to anyone. Whatever this was about, it is over.`, face: g.story.people[id]?.face, choices: [{ label: 'Step back', run() {} }] });
    g.ask({ title: `Attack ${n.name}?`, face: g.story.people[id]?.face, text: `${n.name} is not your enemy.${g.world.npcs.length > 1 ? ' Other people are watching.' : ''} Once a blow falls, everyone will remember it, and somebody will send for the wardens.`, choices: [
      { label: 'Knock them out', hint: 'Works in close combat. Arrows and spells still kill', run: go(true) }, { label: 'Attack to kill', run: go(false) }, { label: 'Don\'t', run() {} }] });
  }
  /** Turns residents into opponents the rules know about. */
  saveOrders() { return [...this.orders.entries()]; }
  restoreOrders(entries: ReturnType<Town['saveOrders']>) { this.orders = new Map(entries); }
  enlist(id: string, team: string) {
    const n = this.person(id);
    if (!n) throw new Error('Unknown resident ' + id);
    this.memo.brawl ??= { ids: [], mercy: false, foe: true };
    this.join([n], team);
  }
  private join(list: Npc[], team?: string) {
    const g = this.game, m = this.memo, l = g.world.npcs, taken = new Set([...g.party.map(b => square(b)), ...Object.values(g.state.creatures).filter(c => c.type !== 'hero' && !c.dead).map(c => c.pos)].map(p => `${p.x},${p.y}`)), made = [];
    for (const n of list) {
      const stats = { ...(this.def(n.id)?.stats ?? statsFor(n.sprite) ?? COMMONER), name: n.name }, big = stats.size === 'large', from = square(n), todo: Point[] = [from], seen = new Set([`${from.x},${from.y}`]); let at = from;
      while (todo.length) { const p = todo.shift()!; if (fits(g, p, big, taken)) { at = p; break; } for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const k = `${p.x + x},${p.y + y}`; if (!seen.has(k) && g.world.steps(p.x, p.y, x, y)) { seen.add(k); todo.push({ x: p.x + x, y: p.y + y }); } } }
      for (const k of squaresOf(at, big)) taken.add(k); m.faces[n.id] = { sprite: n.sprite, face: g.story.people[n.id]?.face ?? 0 }; this.orders.delete(n.id); n.path = []; const i = l.indexOf(n); if (i >= 0) l.splice(i, 1);
      const data = m.made?.[n.id];
      made.push(resident(stats,n.id,at,team ?? data?.team ?? 'monsters',data?.sheet));
      if (!m.brawl!.ids.includes(n.id)) m.brawl!.ids.push(n.id);
    }
    g.place(made); if (g.fighting) { const r = applyAdmin(g.state, { field: 'encounter', value: { order: [...g.state.order, ...made.map(c => c.id)] } }); if (r.ok) g.state = r.state; }
  }
  private strike(n: Npc, mercy: boolean) {
    const g = this.game, m = this.memo; m.brawl = { ids: [], mercy }; this.felled.clear(); this.grudge(n.id, 'angry'); const watching = g.world.npcs.filter(o => o !== n && !o.down && g.roomAt(o) === g.room);
    g.observe('assault', { victim: n.id, witnesses: watching.map(w => w.id), mercy });
    this.join([n]); g.fight({ id: 'brawl', name: `A fight with ${n.name}`, surprised: [n.id], intro: `${n.name} has just time to look surprised. A stool goes over, and the whole room stops talking.` });
    for (const o of watching) { this.grudge(o.id, 'afraid'); g.world.face(o, g.leader.x - o.x, g.leader.y - o.y); g.float(o, '!', '#ffd678', 1.2); o.path = []; this.order(o.id, { do: 'wait', time: 7 }); }
    const own = () => this.react(watching.map(o => { const nerve = g.story.people[o.id]?.nerve ?? 'steady'; return { who: o.id, do: nerve === 'bold' ? 'fight' : nerve === 'timid' ? 'flee' : 'cower' } as Reaction; }));
    own();
  }
  /** Everyone does what they decided to do. */
  react(list: Reaction[]) {
    const g = this.game, m = this.memo; let cried = 0;
    for (const r of list) {
      const n = this.person(r.who); if (!n || n.down) continue; const say: Order[] = r.say || cried++ < 2 ? [{ do: 'say', text: r.say || this.pick(CRIES[r.do]), loud: true }] : [];
      if (r.do === 'fight' && g.fighting && m.brawl && !m.brawl.law && !m.brawl.foe) { if (say.length) g.say('say', (say[0] as { text: string }).text, n.name); this.join([n]); g.say('bad', `${n.name} joins the fight.`); }
      else if (r.do === 'cower') { const far = (g.story.places ?? []).map(p => centre(p.x, p.y)).filter(p => g.roomAt(p) === g.roomAt(n)).sort((a, b) => dist(b, g.leader) - dist(a, g.leader))[0]; this.order(r.who, ...say, ...(far ? [{ do: 'go' as const, to: far, near: 1.2, run: true }] : []), { do: 'face', who: g.leader.id }, { do: 'wait', time: 20 }); }
      else this.flee(r.who, say);
    }
  }
  flee(id: string, first: Order[] = []) { if (!this.door) return; if (!this.def(id)) this.memo.away[id] = 40 + this.game.random() * 20; this.order(id, ...first, { do: 'exit' }); }
  /** Whether a blow that drops this person only knocks them out. */
  spares(id: string, far: boolean) { const b = this.memo.brawl; if (!b?.ids.includes(id)) return false; const spared = b.mercy && !far; this.felled.set(id, spared); return spared; }
  /** While a fight is on, everyone else runs or hides, and the wardens come after a few rounds. */
  fightTick(dt: number) {
    const g = this.game, b = this.memo.brawl; this.close(dt); if (g.scene) return; for (const n of [...g.world.npcs]) { n.moving = false; this.obey(n, dt); }
    if (b && !b.law && !b.foe && this.door && g.state.round >= 4 && !g.acting && !g.state.pending && !g.state.outcome) { g.tell('A whistle shrills outside, very close. "Wardens! Weapons down, all of you!" For a moment nobody moves.'); g.breakUp(); }
  }
  /** Where everyone stood when the fight ended. Called before the rules forget them. */
  tally() { const b = this.memo.brawl; return b ? b.ids.flatMap(id => { const f = this.game.find(id);
      const made=this.memo.made?.[id], c=this.game.state.creatures[id];
      if (made && c) made.sheet={...made.sheet,hp:c.hp,maxHp:c.maxHp,inventory:c.inventory,effects:c.effects};
      return f ? [{ id, x: f.x, y: f.y, dir: f.dir, dead: f.dead, hurt: f.hp < f.maxHp }] : []; }) : null; }
  asleep(id: string) { return this.felled.get(id) === true; }
  settle(list: NonNullable<ReturnType<Town['tally']>>) {
    const g = this.game, m = this.memo, law = !!m.brawl?.law, foe = !!m.brawl?.foe, hurt: string[] = [], killed: string[] = []; delete m.brawl;
    for (const t of list) {
      const n = this.all.find(n => n.id === t.id) ?? this.guest(t.id); if (!n) continue;
            if (t.dead && !this.asleep(t.id)) { m.dead.push(t.id); delete m.guests[t.id]; killed.push(t.id); continue; }
      Object.assign(n, { x: t.x, y: t.y, dir: t.dir, path: [], wait: 0, down: t.dead }); if (!g.world.npcs.includes(n)) g.world.npcs.push(n); if (t.dead) m.downed[t.id] = 35; if (t.dead || t.hurt) hurt.push(t.id); this.grudge(t.id, 'angry');
    }
    if (law) {
      m.feud = true; delete m.harm; for (const n of this.all) if (!m.dead.includes(n.id)) m.away[n.id] = -1; for (const n of g.world.npcs) { n.down = false; this.order(n.id, { do: 'exit' }); } m.downed = {}; m.guests = {};
      g.tell('Nobody cheers. Boots hammer across the boards, the door bangs, and the building is empty. By nightfall the whole valley will know what you did here.'); g.note('You fought the wardens. Nobody here will deal with you again.'); return;
    }
    if (foe) { for (const id of killed) { const s = g.story.people[id]?.voice.story; if (s) s.grudge = 'angry'; } g.tell('It is over. Slowly, people start to breathe again.'); return; }
    g.tell(killed.length ? `${this.names(killed)} will not get up again. The only sound is a vat, bubbling. Somebody outside is shouting for the wardens.` : 'It is over as quickly as it began. Somebody outside is shouting for the wardens.');
    m.harm = { hurt, killed, wait: g.state.round >= 4 ? 1 : 8 };
  }
  private names(ids: string[]) { const l = ids.map(id => this.all.find(n => n.id === id)?.name ?? this.def(id)?.name ?? id); return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] ?? ''; }

  // ---- The wardens ----
  private wardens() { return Object.keys(this.game.story.guests ?? {}).filter(k => this.game.story.guests![k].law && !this.memo.dead.includes(k)); }
  private law(h: Harm, dt: number) {
    const g = this.game, L = g.leader, two = this.wardens(); if (!two.length || !this.door) { delete this.memo.harm; return; } const close = () => { h.here = true; this.meeting = 0; for (const id of two) this.order(id, { do: 'go', to: L.id, near: 1.7, run: true }, { do: 'face', who: L.id }, { do: 'wait', time: 60 }); };
    // They come in, and there is nobody to talk to. One good look around each, and then they try again later.
    if (h.here && g.hiding.now) {
      if ((this.meeting += dt) < 7) return; if (two.some(id => this.person(id) && g.hiding.search(g.story.guests![id].name, 2))) return close();
      delete h.here; h.gone = true; h.wait = 70; g.say('dm', `${g.story.guests![two[0]].name} turns a slow circle and finds nobody. "They can't have got far. We will be back."`); for (const id of two) this.order(id, { do: 'exit' }); return;
    }
    // Stepping out while they are still at the door is as good as calling them.
    if (h.gone && !h.here && !g.hiding.now && two.some(id => { const n = this.person(id); return n && g.roomAt(n) === g.room; })) { delete h.gone; return close(); }
    if (!h.here) { if ((h.wait -= dt) > 0) return; h.here = true; delete h.gone; this.meeting = 0; const out = g.hiding.now ? g.story.hall ?? this.door.at : null; two.forEach((id, i) => this.enter(id, { do: 'wait', time: i * 0.7 }, { do: 'go', to: out ?? L.id, near: 1.7 + i * 0.5, run: true }, ...(out ? [] : [{ do: 'face' as const, who: L.id }]), { do: 'wait', time: 60 })); g.say('dm', 'The front door flies open, and two wardens in green come through it.'); return; }
    if ((this.meeting += dt) > 9 || two.some(id => { const n = this.person(id); return n && dist(n, L) < 2.3; })) this.hearing(h);
  }
  private hearing(h: Harm) {
    const g = this.game, two = this.wardens(), first = g.story.guests![two[0]], fine = g.story.fine?.(), done = (words: string, back = true) => () => { delete this.memo.harm; g.manners.settle(back); for (const id of Object.keys(this.memo.away)) if (this.memo.away[id] > 0) this.memo.away[id] = 8 + g.random() * 12; g.tell(words); for (const id of two) { this.memo.guests[id] = 30; this.order(id, { do: 'go', to: g.story.hall ?? { ...g.leader }, near: 1.5 }); } g.checkpoint(); };
    const fight = { label: 'Draw your weapons on the wardens', hint: 'There is no way back from this', run: () => this.defy() };
    if (h.killed.length) return g.ask({ title: 'The wardens', face: first.face, text: `${first.name} looks at the floor, and at what is lying on it, for a long time. "${this.names(h.killed)} never hurt a soul," the warden says quietly. "Put down your weapons. You are coming with us, all of you."`, choices: [
      { label: 'Give yourselves up', hint: 'The adventure ends here', run: () => { g.flags.lostWords = 'The cell has one window and a view of a hill. Now and then, when the wind is right, it smells of hops.'; g.defeat('You unbuckle your belts and hold out your hands. Nobody says a word as they lead you down the hill.'); } }, fight] });
    const owed = g.manners.owed, can = g.passive(g.leader.id, 'persuasion') - 10;
    g.ask({ title: 'The wardens', face: first.face, text: `"Weapons away. Now." ${first.name} steps between you and the others. "${h.goods ? `They tell me you ${h.goods}` : h.hurt.length ? `${this.names(h.hurt)} got hurt` : 'You frightened these people half to death'}, and you are the ones holding the steel. So. Tell me why I shouldn't march you all down the hill."`, choices: [
      ...(fine ? [{ label: fine.label, hint: fine.hint, run: () => { fine.pay(); done('The warden writes it down, slowly, and makes you sign. "We will stay a little while. Behave."', false)(); } }] : []), ...(h.goods && owed.length && g.manners.thief ? [{ label: 'Give back what you took', hint: list(owed), run: done(`${first.name} counts it twice and nods. "Back where it came from. That was the easy way. Keep to it."`) }] : []),
      { label: 'Explain yourselves', hint: `Persuasion ${can < 0 ? '−' : '+'}${Math.abs(can)}, 15 or more`, run: () => { if (g.check(g.leader.id, 'persuasion', 15).ok) done('It takes a while, but the warden\'s hand comes off the sword. "Nerves. Fine. Everyone is on edge with those rats. Once. You get this once."')(); else if (fine) { fine.pay(); done(`"I have heard better stories from my goat," says ${first.name}. You pay for the damage after all: ${fine.hint.toLowerCase()}.`, false)(); } else done('"I have heard better stories from my goat. You have nothing worth taking, so take a warning. Next time it is the cells."')(); } },
      fight] });
  }
  private defy() {
    const g = this.game, m = this.memo, two = this.wardens().map(id => this.person(id)).filter(n => !!n); if (!two.length) return; m.brawl = { ids: [], mercy: false, law: true }; this.felled.clear();
    const rest = g.world.npcs.filter(n => !two.includes(n) && !n.down); this.join(two); g.fight({ id: 'wardens', name: 'The wardens', surprised: [], intro: 'Steel rasps out of leather on both sides. "So be it," says the warden.' }); this.react(rest.map(n => ({ who: n.id, do: 'flee' })));
  }

  /** After loading: puts everyone where the save says they are. */
  restore() {
    const g = this.game, m = this.memo, l = g.world.npcs; this.orders.clear(); for (const id of this.strangers) if (!m.made?.[id]) { delete g.story.people[id]; this.strangers.delete(id); } for (const id of Object.keys(m.made ?? {})) this.introduce(id); this.shut = 0; const out = new Set([...m.dead, ...Object.keys(m.away), ...(m.brawl?.ids ?? [])]);
    l.splice(0, l.length, ...this.all.filter(n => !out.has(n.id)), ...Object.keys(m.guests).filter(id => !out.has(id)).flatMap(id => this.guest(id) ?? [])); for (const n of l) n.down = n.id in m.downed;
    if (m.harm?.here) { delete m.harm.here; m.harm.wait = 1; }
  }
}
