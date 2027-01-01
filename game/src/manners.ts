/**
 * What people make of it when the heroes help themselves to a room. They only mind what they can see or hear, they say so before they
 * get angry, and they warn before they send for the wardens. They also fetch water when something burns and mop up afterwards.
 * The dungeon master may change all of it: whose things they are, how angry people are, and whether they react by themselves at all.
 */
import type { Game } from './game';
import { good, list, some } from './goods';
import type { ZoneKind } from './hazards';
import type { Item } from './objects';
import type { Order } from './town';
import { centre, dist, type Npc, type Pt } from './world';

export type Act = 'open' | 'lift' | 'push' | 'throw' | 'hack' | 'take' | 'pour' | 'break' | 'burn' | 'help';
/** How much each one upsets people. */
const WEIGHT: Record<Act, number> = { open: 0, lift: 0, push: 0, throw: 0.25, hack: 0.25, take: 1, pour: 1, break: 1, burn: 2, help: -1 };
/** Nobody has to look to notice these. */ const LOUD: Act[] = ['throw', 'hack', 'break', 'burn', 'help'];
/** From here on somebody warns them, and from there on somebody runs for the wardens. */ export const WARN = 3, CALL = 5;
/** Seconds after which one thing is forgotten. */ const FORGET = 180;
const REMARKS: Record<Act, string[]> = {
  open: ['Looking for something?', 'Did you lose something in {the}?', 'You could just ask, you know.'], lift: ['Careful with {the}!', 'And where is {the} going?'], push: ['{The} stood there for a reason.', 'Redecorating, are we?'],
  throw: ['Not indoors!', 'Hey! Mind people\'s heads!'], hack: ['Oi! What did {the} ever do to you?', 'Stop that! It isn\'t yours!'], take: ['That isn\'t yours. Put it back, please.', 'I saw that. Back where it was, if you don\'t mind.'],
  pour: ['All over the floor! Who do you think mops that?', 'What a waste!'], break: ['Somebody is going to have to pay for that!', '{The}! Look at it!'], burn: ['Are you out of your mind? There are people in here!', 'You set fire to {the}!'], help: ['Thank you. That was decent of you.', 'Well. Thanks for that.'],
};
const SAID: Record<Act, string> = { open: 'went through', lift: 'picked up', push: 'pushed', throw: 'threw', hack: 'hacked at', take: 'took', pour: 'poured out', break: 'broke', burn: 'set fire to', help: 'helped with' };
const ENOUGH = ['That is enough. One more thing and I send for the wardens.', 'Stop it, all of you. I mean it. Next time I fetch the wardens.'], /** Where there are no wardens to fetch. */ ALONE = ['That is enough. I mean it.', 'Stop it, all of you. You are no longer welcome to anything here.'], RUN = ['That does it! Somebody get the wardens!', 'I warned you! Wardens!'];
const GOSSIP: [string, string][] = [['Did you see what they did to {the}?', 'I saw. I\'m saying nothing.'], ['They just {did} {the}. Just like that.', 'Keep your voice down. They\'re armed.'], ['Heroes, he said.', 'He said cheap. It isn\'t the same thing.']];
/** Puddles somebody would mop up, and how long each stays wet by itself. */ const MESS: Partial<Record<ZoneKind, number>> = { water: 600, ale: 600, wine: 600, blood: 3600, oil: 3600 };

export interface Sight { act: Act; id: string; the: string; names?: string[]; who: string[]; at: number }
export interface Memo {
  anger: number; warned?: true; /** Somebody holds a grudge because of this, and not because of blood. */ cross?: string; /** The dungeon master wants to run people without any reflexes. */ quiet?: true;
  seen: Sight[]; /** What people saw the heroes take, and from where. */ loot: { name: string; from: string }[]; /** What they took without anybody noticing. */ secret: string[]; /** Things the heroes brought themselves. */ ours: string[];
  /** What was gone without anybody seeing it. */ missed: { id: string; names: string[]; at: number }[]; /** Whose an object is, when it isn't the one who runs the place. */ owners: Record<string, string>;
}

export class Manners {
  private clock = 0; private spoke = -99; private last = ''; private fire = 0; private hands: string[] = []; private mop = 50; private gossip: { at: number; s: Sight } | null = null;
  constructor(private game: Game) {}
  get memo(): Memo { return (this.game.flags.manners ??= { anger: 0, seen: [], loot: [], secret: [], ours: [], missed: [], owners: {} } satisfies Memo) as Memo; }
  get state(): Memo | undefined { return this.game.flags.manners as Memo | undefined; }
  private get now() { return this.game.state.time; }
  private pick<T>(l: T[]) { return l[Math.floor(this.game.random() * l.length)]; }
  /** Everybody awake in the room, wardens too. */
  private get around() { const g = this.game; return g.world.npcs.filter(n => !n.down && g.roomAt(n) === g.room); }
  /** Those who live, work and drink here. */
  private get here() { return this.around.filter(n => !this.game.story.guests?.[n.id]?.law); }
  private nerve(n: Npc) { return this.game.story.people[n.id]?.nerve ?? 'steady'; }

  /** Whose this is: a person, `party`, or nobody at all. */
  owner(o: Item): string | undefined { const g = this.game, own = this.state?.owners[o.id]; if (own) return own === 'nobody' ? undefined : own; const room = g.roomAt(o.at) ?? g.room; return room ? g.story.keeper?.(room) : undefined; }
  /** Something of the heroes' own leaves the bag, or comes back into it. */
  lend(name: string) { const g = this.game, o = this.state; if (o?.loot.some(l => l.name === name) || o?.secret.includes(name)) return; if (g.room && g.story.keeper?.(g.room)) this.memo.ours.push(name); }
  private theirs(names: string[]) { const m = this.state; return names.filter(n => { const i = m?.ours.indexOf(n) ?? -1; if (i >= 0) m!.ours.splice(i, 1); return i < 0; }); }

  /** A hero just did something to an object. Whoever could notice makes up their mind about it. */
  saw(act: Act, o: Item, names?: string[]) {
    const g = this.game; if (names) { names = this.theirs(names); if (!names.length) return; } const owner = this.owner(o); if (!owner || owner === 'party' || g.fighting || g.town.feud || g.town.gone(owner)) return;
    const here = this.around, seers = LOUD.includes(act) ? here : here.filter(n => g.hiding.looks(n, g.leader)), m = this.memo, weight = WEIGHT[act];
    if (!seers.length) { if (act === 'take' && names) { m.secret.push(...names); m.missed = [...m.missed, { id: o.id, names, at: this.now + 60 + g.random() * 60 }].slice(-4); } return; }
    const sight: Sight = { act, id: o.id, the: g.objects.the(o.id), ...(names ? { names } : {}), who: seers.map(n => n.id), at: this.now }; m.anger = Math.max(0, Math.min(9, m.anger + weight));
    if (weight > 0) { m.seen = [...m.seen, sight].slice(-8); if (seers.length > 1 && weight >= 1) this.gossip = { at: this.now + 25 + g.random() * 20, s: sight }; } if (act === 'take' && names) m.loot.push(...names.map(name => ({ name, from: o.id })));
    const step = weight >= 1 && m.anger >= CALL && m.warned ? 'wardens' : weight >= 1 && m.anger >= WARN && !m.warned ? 'warning' : 'remark', by = seers.find(n => n.id === owner) ?? [...seers].sort((a, b) => dist(a, g.leader) - dist(b, g.leader))[0];
    const silent = !!m.quiet || g.town.trouble; g.observe('people', { act, object: o.id, ...(names ? { names } : {}), seen: sight.who, anger: m.anger, step: silent ? 'none' : step, by: by.id }); if (silent) return;
    if (step === 'wardens') return this.call(by, seers); if (step === 'warning') { m.warned = true; this.sour(owner); return this.speak(by, this.pick(g.town.keepers().length ? ENOUGH : ALONE), true); }
    // Nobody comments on every lid and every chair.
    if (this.now - this.spoke < (weight ? 4 : 45)) return; this.speak(by, this.fill(this.pick(REMARKS[act]), sight), weight >= 1);
  }
  private fill(text: string, s: Sight) { return text.replace('{the}', s.act === 'take' && s.names ? list(s.names) : s.the).replace('{The}', s.the[0].toUpperCase() + s.the.slice(1)).replace('{did}', SAID[s.act]); }
  private speak(n: Npc, text: string, stern = false) { const g = this.game, T = g.town; this.spoke = this.now; this.last = n.id; if (T.busy(n.id) || g.world.partner === n) return g.bubble(n.id, text, true); T.order(n.id, { do: 'face', who: g.leader.id }, { do: 'say', text, loud: true }, ...(stern ? [{ do: 'go' as const, to: g.leader.id, near: 2.4 }, { do: 'face' as const, who: g.leader.id }] : []), { do: 'wait', time: 2.5 }); }
  /** The owner won't bargain until somebody says sorry. */
  private sour(id: string) { const s = this.game.story.people[id]?.voice.story; if (!s || s.grudge) return; s.grudge = 'angry'; delete s.tried.apologise; this.memo.cross = id; }
  private sweeten() { const m = this.memo, s = m.cross ? this.game.story.people[m.cross]?.voice.story : undefined; if (s?.grudge === 'angry') delete s.grudge; delete m.cross; }
  /** What they did, the way somebody would tell the wardens. */
  tale() {
    const by = new Map<Act, string[]>(), and = (l: string[]) => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]; for (const s of (this.state?.seen ?? []).filter(s => WEIGHT[s.act] >= 1).slice(-5)) { const l = by.get(s.act) ?? [], what = s.names ? list(s.names) : s.the; if (!l.includes(what)) l.push(what); by.set(s.act, l); }
    return and([...by].map(([act, l]) => `${SAID[act]} ${and(l)}`)) ?? 'made trouble';
  }
  /** Somebody runs for the wardens. False if there are none to fetch. */
  call(by = this.here[0], seers = this.here): boolean | void {
    const g = this.game; if (!g.town.report(this.tale())) { if (by) this.speak(by, this.pick(ALONE), true); return false; } if (!by) return true;
    const runner = seers.find(n => n !== by && !g.town.busy(n.id)) ?? by; this.spoke = this.now; g.bubble(by.id, this.pick(RUN), true); g.town.flee(runner.id); return true;
  }
  /** It is dealt with. What was taken goes back unless it was paid for. */
  settle(back: boolean) {
    const g = this.game, m = this.state; if (!m) return; const gone: string[] = []; if (back) for (const l of m.loot) { const c = good(l.name).coins, i = g.stash.indexOf(l.name); if (c) g.gold = Math.max(0, g.gold - c); else if (i < 0) continue; else g.stash.splice(i, 1); const o = g.objects.get(l.from); if (o && !o.broken && o.kind.opens) g.bags.stow(l.from, l.name); gone.push(l.name); } if (gone.length) g.say('info', `You give back ${list(gone)}.`);
    this.sweeten(); Object.assign(m, { anger: 0, seen: [], loot: [], secret: [], missed: [] }); delete m.warned; this.gossip = null;
  }
  /** Things the heroes took that are still in the bag. */
  get owed() { return (this.state?.loot ?? []).map(l => l.name).filter(n => good(n).coins || this.game.stash.includes(n)); }
  /** Whether stealing is all they did. */
  get thief() { const l = (this.state?.seen ?? []).filter(s => WEIGHT[s.act] >= 1); return !!l.length && l.every(s => s.act === 'take'); }
  /** Something goes back into a box or down on the floor. */
  returned(o: Item, name: string) {
    const m = this.state, hid = m?.secret.indexOf(name) ?? -1; if (hid >= 0) { m!.secret.splice(hid, 1); m!.missed = m!.missed.flatMap(x => { const names = x.names.filter(n => n !== name); return names.length ? [{ ...x, names }] : []; }); return; }
    const i = m?.loot.findIndex(l => l.name === name) ?? -1; if (i < 0) return this.lend(name); m!.loot.splice(i, 1); this.saw('help', o);
  }

  // ---- For the dungeon master ----
  mood(n: number) { const m = this.memo; if (n <= 0) return this.settle(false); m.anger = Math.min(9, n); if (n < WARN) { delete m.warned; this.sweeten(); } }
  own(o: Item, who: string) { this.memo.owners[o.id] = who; }
  quiet(on: boolean) { if (on) this.memo.quiet = true; else delete this.memo.quiet; }

  // ---- Time goes by ----
  tick(dt: number) {
    const g = this.game, m = this.state; if (m?.anger) { m.anger = Math.max(0, m.anger - dt / FORGET); if (m.anger < 1 && m.warned) { delete m.warned; this.sweeten(); } }
    // They said sorry, and it was good enough.
    if (m?.cross && !g.story.people[m.cross]?.voice.story.grudge) { delete m.cross; delete m.warned; m.anger = 0; m.loot = []; m.seen = []; }
    if ((this.clock += dt) < 0.5) return; const step = this.clock; this.clock = 0; if (g.scene || g.over || m?.quiet || g.town.feud) return; if (this.blaze(step) || g.town.trouble || g.talking) return; this.chores(step);
  }
  /** Free to do something other than their own routine. */
  private free(n: Npc) { const g = this.game; return !g.town.busy(n.id) && g.world.partner !== n && !(g.life?.chatter.talking ?? []).includes(n.id); }
  private blaze(dt: number): boolean {
    const g = this.game, here = this.here; if (!g.hazards.ablaze(g.room)) { if (this.fire) { const n = here.find(n => this.hands.includes(n.id)); if (n && this.fire > 1) this.speak(n, this.pick(['That was close. Much too close.', 'It\'s out. Everybody still has their eyebrows?'])); this.fire = 0; this.hands = []; } return false; }
    const first = !this.fire; this.fire += dt; const at = this.flames(); if (!here.length || !at) return true; const owner = g.room ? g.story.keeper?.(g.room) : undefined, near = [...here].filter(n => g.world.partner !== n).sort((a, b) => dist(a, at.spot) - dist(b, at.spot)); if (!near.length) return true;
    if (first) { const brave = (n: Npc) => n.id === owner ? 0 : ({ bold: 1, steady: 2, timid: 3 })[this.nerve(n)]; this.hands = near.filter(n => brave(n) < 3 && this.busyless(n)).sort((a, b) => brave(a) - brave(b)).slice(0, 3).map(n => n.id); const crier = near.find(n => n.id !== this.last || this.now - this.spoke > 4); if (crier) g.bubble(crier.id, this.pick(['Fire! Fire!', 'Water! Somebody get water!']), true); for (const n of near) if (!this.hands.includes(n.id) && this.busyless(n)) this.shy(n, at.spot); g.observe('people', { fire: at.to, helping: this.hands }); }
    for (const id of this.hands) { const n = near.find(n => n.id === id); if (n && !g.town.busy(id)) this.fetch(n, at); }
    if (this.fire > 45) for (const n of near) if (!this.hands.includes(n.id) && g.town.door && !g.town.leaving(n.id)) g.town.flee(n.id);
    return true;
  }
  private busyless(n: Npc) { return !this.game.town.leaving(n.id); }
  /** Where it burns, and what to aim a bucket at. */
  private flames(): { to: string; spot: Pt } | null {
    const g = this.game, k = g.objects.burning.find(k => { const o = g.objects.get(k); return o && (g.roomAt(o.at) === g.room || o.squares.some(s => g.roomAt(centre(s.x, s.y)) === g.room)); }); if (k) { const s = g.objects.get(k)!.squares[0]; return { to: k, spot: centre(s.x, s.y) }; }
    const z = g.hazards.zones.find(z => z.kind === 'fire' && g.roomAt(centre(z.x, z.y)) === g.room); return z ? { to: `${z.x},${z.y}`, spot: centre(z.x, z.y) } : null;
  }
  private shy(n: Npc, from: Pt) { const g = this.game, far = (g.story.places ?? []).map(p => centre(p.x, p.y)).filter(p => g.roomAt(p) === g.room).sort((a, b) => dist(b, from) - dist(a, from))[0]; g.town.order(n.id, ...(far ? [{ do: 'go' as const, to: far, near: 1.2, run: true }] : []), { do: 'wait', time: 6 }); }
  /** One trip: to whatever holds something wet, and back to the flames with it. */
  private fetch(n: Npc, at: { to: string; spot: Pt }) {
    const g = this.game, close = (l: Pt[], p: Pt) => l.map(s => centre(s.x, s.y)).sort((a, b) => dist(a, p) - dist(b, p))[0], hot = (p: Pt) => !!g.state.board.tiles[`${p.x},${p.y}`]?.hazard;
    const wet = g.objects.list(g.room).filter(o => !o.broken && !o.burning && ['water', 'ale', 'wine'].includes(g.objects.pool(o)?.of ?? '')).map(o => close(g.sides(o), n)).filter(p => !!p).sort((a, b) => dist(a, n) - dist(b, n))[0];
    const round: Pt[] = []; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const p = { x: Math.floor(at.spot.x) + x, y: Math.floor(at.spot.y) + y }; if (g.world.open(p.x, p.y) && !hot(p) && g.roomAt(centre(p.x, p.y)) === g.room) round.push(p); }
    const to = close(round, wet ?? n), steps: Order[] = [...(wet ? [{ do: 'go' as const, to: wet, near: 0.9, run: true }] : []), { do: 'wait', time: wet ? 0.8 : 7 }, ...(to ? [{ do: 'go' as const, to, near: 0.6, run: true }] : []), { do: 'deed', deed: { do: wet ? 'spill' : 'douse', who: '', to: at.to, text: wet ? 'water' : '', n: 5 } }, { do: 'wait', time: 0.6 }]; g.town.order(n.id, ...steps);
  }
  /** The small things nobody asked for: talk, a mop, and wondering where the rope went. */
  private chores(dt: number) {
    const g = this.game, m = this.state, free = this.here.filter(n => this.free(n)); if (!free.length) return;
    if (this.gossip && this.now >= this.gossip.at) { const { s } = this.gossip, [a, b] = free.filter(n => s.who.includes(n.id)); this.gossip = null; if (a && b && dist(a, g.leader) > 2) { const [ask, answer] = this.pick(s.act === 'burn' || s.act === 'break' ? GOSSIP : GOSSIP.slice(0, 1)), tell = (t: string) => this.fill(t, s); g.town.order(a.id, { do: 'go', to: b.id, near: 1.9 }, { do: 'face', who: b.id }, { do: 'say', text: tell(ask) }, { do: 'wait', time: 4 }); g.town.order(b.id, { do: 'wait', time: 5 }, { do: 'face', who: a.id }, { do: 'say', text: tell(answer) }, { do: 'wait', time: 2 }); return; } }
    const gone = m?.missed.find(x => this.now >= x.at); if (gone) { m!.missed = m!.missed.filter(x => x !== gone); const o = g.objects.get(gone.id), n = free[0], p = o && !o.loose ? g.sides(o).map(s => centre(s.x, s.y)).sort((a, b) => dist(a, n) - dist(b, n))[0] : undefined; if (o && p && !o.broken && g.roomAt(o.at) === g.room) { g.town.order(n.id, { do: 'go', to: p, near: 0.5 }, { do: 'say', text: `Wasn't there ${some(gone.names[0])} in here this morning?` }, { do: 'wait', time: 2 }); return; } }
    if (!g.room || !g.story.keeper?.(g.room) || (this.mop -= dt) > 0) return; this.mop = 20;
    const old = g.hazards.zones.find(z => MESS[z.kind] && z.until - this.now < MESS[z.kind]! - 45 && g.roomAt(centre(z.x, z.y)) === g.room); if (!old) return; const n = free.sort((a, b) => dist(a, old) - dist(b, old))[0];
    g.town.order(n.id, { do: 'go', to: centre(old.x, old.y), near: 1.1 }, { do: 'say', text: this.pick(['Look at this floor.', 'Mop, bucket, mop, bucket…', 'I only did this floor this morning.']) }, { do: 'wait', time: 4 }, { do: 'deed', deed: { do: 'clear', who: '', to: `${old.x},${old.y}`, text: '', n: 0 } });
  }
}
