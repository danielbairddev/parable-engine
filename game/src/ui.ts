
/** Everything around the picture: party, actions, turn order, cards, menus, and turning clicks into orders. */
import { apply, condition, current, items, speed, type Point } from '../../rules-engine/src/index';
import { AT_ONCE, Conversation, desk, send } from './client';
import { local } from './perf';
import { amid } from './land';
import { actionsFor, armour, itemName, mainAttack, movement, plan, reach, SPELL_NAMES, type Action, type Plan } from './combat';

import { $, button, face, icon, make, rich, thumb } from './dom';
import { some } from './goods';
import { drinkable } from './drinks';
import { target as targetOf, type Item } from './objects';
import { heading, tossChance, unwieldy } from './hands';
import { pretty, type Body, type Game, type Save } from './game';
import { levelOf } from './build';
import { houseOf } from './place';

import type { Overlay, View } from './render';
import { type Sound, VOICES, type VoiceName } from './sound';

import { centre, dist, square, type Pt } from './world';

export interface Settings { effects: number; music: number; voices: number; pace: number; /** How fast words appear in a conversation, and how long speech bubbles and the narration stay. 1 is normal. */ talk: number; linger: number; autoReact: boolean; /** Ends a turn when nothing is left to do in it, or only steps, or never. */ autoEnd: 'never' | 'nothing' | 'steps'; barks: boolean; labels: boolean;  }
type Page = 'journal' | 'bag' | 'map' | 'rest' | 'menu' | 'help' | 'admin' | 'end' | 'lost';
/** Test games, by hand (?test) or by the scripted player, keep their saves apart from the player's. */
const KEY = import.meta.env.DEV && /[?&]test/.test(globalThis.location?.search ?? '') ? 'dndtest:' : 'dnd:', signed = (n: number) => n < 0 ? `−${-n}` : `+${n}`;
export const loadSettings = (): Settings => ({ effects: 0.6, music: 0.35, voices: 0.6, pace: 1, talk: 1, linger: 1, autoReact: true, autoEnd: 'nothing', barks: true, labels: false, ...read<Partial<Settings>>('settings') });
export function read<T>(k: string): T | null { try { return JSON.parse(localStorage.getItem(KEY + k) ?? 'null') as T | null; } catch { return null; } }
export function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch { return false; } }
export const readSave = (k: string) => { const s = read<Save>(k); return s?.v === 2 ? s : null; };

export class Ui {
  readonly talk = new Conversation(); page: Page | null = null; hover: Pt | null = null; mouse = { x: 0, y: 0 }; started = false; quit: () => void = () => {}; report: () => void = () => {};
  overlay: Overlay = { hover: null, reach: null, path: [], mark: [], area: null, ring: null, good: true, labels: false, all: false, object: null };
  /** Picking somebody to attack, outside a fight. */ private threat = false; /** Something in hand, waiting for a square. */ private carried: { id: string; how: 'push' | 'throw' | 'down' | 'lay' | 'hurl' } | null = null; /** The menu shows what could go in. */ private putting = false;
  private aim: Action | null = null; private darts: string[] = []; private shown = new Map<string, string>(); private told: { text: string; until: number; since: number }[] = []; private toastUntil = 0;
  private seenLog = 0; private away = new AbortController(); private bagPick: { from: string; item: string } | null = null;

  constructor(private game: Game, private view: View, private sound: Sound, private options: Settings) {

    game.heard = s => { if (!s.startsWith('voice:')) return sound.play(s); const [, who, clear] = s.split(':'); sound.phrase(this.voiceOf(who), 7, clear === undefined ? 1 : Number(clear)); }; this.talk.murmur = (who, letter) => sound.murmur(this.voiceOf(who), letter); this.talk.command = t => this.slash(t); game.spoke = t => { const now = this.told[0]; if (now?.until && game.time - now.since > 3) this.told.shift(); this.told.push({ text: t, until: 0, since: 0 }); if (this.told.length > 4) this.told.splice(1, 1); };
    game.saved = () => write('auto', game.serialize(this.where())); this.apply();
    const tools: [string, number, Page, string][] = [['Journal', 29, 'journal', 'J'], ['Bags and heroes', 27, 'bag', 'I'], ['Map', 31, 'map', 'M'], ['Rest', 28, 'rest', 'R'], ['Help', -1, 'help', 'H'], ['Menu', -2, 'menu', 'Esc']];
    $('#tools').replaceChildren(...tools.map(([t, i, p, k]) => button(t, () => this.open(p), { icon: i, title: `${t} (${k})`, cls: i < 0 ? 'sign' : '' })));
    $('#told').onclick = () => this.skip(); $('#free').onclick = () => this.view.follow();
    const form = $<HTMLFormElement>('#feed form'), box = form.querySelector('input')!; box.placeholder = 'Tell the DM what you do… (Enter)';

    form.onsubmit = e => { e.preventDefault(); const t = box.value.trim(); if (!t) { box.blur(); return; } box.value = ''; box.blur(); if (!local(t)) { if (t.startsWith('/')) this.slash(t); else send({op:'say',text:t}); } };
    $('#held button').onclick = () => send({op:'release'});

  }
  /** Everyone sounds a little different. The campaign can pick a voice, and the others get one by name. */
  private voiceOf(who: string): VoiceName { const names = Object.keys(VOICES) as VoiceName[], own: Record<string, VoiceName> = { fighter: 'gruff', wizard: 'old', rogue: 'hushed', cleric: 'warm' }; return this.game.story.people[who]?.murmur ?? own[who] ?? names[[...who].reduce((n, c) => n + c.charCodeAt(0), 0) % names.length]; }

  apply() { this.sound.effects = this.options.effects; this.sound.music = this.options.music; this.sound.voices = this.options.voices; this.sound.levels(); this.game.options.pace = this.options.pace; this.game.options.linger = this.options.linger; this.talk.speed = this.options.talk; this.game.options.autoReact = this.options.autoReact; this.overlay.labels = this.options.labels; if (this.game.life) this.game.life.chatty = this.options.barks; write('settings', this.options); }
  private where() { const r = this.game.room; return r ? this.game.story.map.names[r] : this.game.story.title; }
  toast(t: string) { const e = $('#toast'); e.textContent = t; e.hidden = false; this.toastUntil = this.game.time + 2.4; }
  skip() { this.told.shift(); $('#told').hidden = true; }
  /** Reads out the last thing the Dungeon Master said, for example the opening of a new game. */
  recap() { const l = [...this.game.log].reverse().find(l => l.kind === "dm"); if (l) this.told = [{ text: l.text, until: 0, since: 0 }]; }
  dispose() { this.away.abort(); this.talk.forget(); }

  // ---- Orders ----
  private get actor() { return this.game.fighting ? this.game.mine : this.game.leader.down ? null : this.game.leader.id; }
  private actions() { const id = this.actor; return id ? actionsFor(this.game.state, id) : []; }
  cancel() { this.shut(); this.threat = false; this.carried = null; this.aim = null; this.darts = []; }
  choose(a: Action) {
    if (!a.ok) return this.toast(a.why!); this.sound.play('click');
    if (this.aim?.key === a.key) return this.cancel(); this.cancel();
    if (a.aim === 'now') return this.order(a, []); this.aim = a;
  }
  private order(a: Action, targets: string[], at?: Point, p?: Plan) {
    const g = this.game, id = this.actor; if (!id) return; const cmd = a.make(targets, at), walk = p?.path.length ? [{ type: 'move' as const, actor: id, path: p.path }, cmd] : [cmd];
    const why = g.command(walk[0], walk.slice(1)); if (why) return this.toast(why); this.cancel(); if (!g.fighting) { g.witness(a.key === 'cure' || a.key === 'potion' ? 1 : 2, `${g.name(id)} uses ${a.label}${targets[0] ? ` on ${g.name(targets[0])}` : ''}, out in the open.`); g.checkpoint(); }
  }
  private target(id: string) {
    const g = this.game, me = this.actor, t = g.state.creatures[id]; if (!me || !t) return; const foe = t.team !== 'party', a = this.aim ?? (foe && g.fighting ? mainAttack(g.state, me, id) : null);
    if (!a) { if (g.fighting && foe) this.toast('Nothing left to attack with this turn'); return; }
    if ((a.aim === 'foe' || a.aim === 'darts') && !foe) return this.toast('Pick an enemy'); if ((a.aim === 'friend' || a.aim === 'body') && foe) return this.toast('Pick one of your own');
    const state = g.fighting ? g.state : g.together(), p = plan(state, me, a, id); if (!p) return this.toast(a.key === 'mageArmor' && t.armor ? 'They already wear armour' : 'Out of reach or out of sight');
    if (a.aim === 'darts') { if (p.path.length) return this.toast('No clear line from here. Move first'); this.darts.push(id); this.sound.play('click'); if (this.darts.length === 3) { const all = this.darts; this.darts = []; this.order(a, all); } return; }
    this.order(a, [id], undefined, p);
  }
  /** The object under the pointer, or the name label of one. */
  private pointed(p: Pt): Item | undefined { const id = this.overlay.all ? this.view.tagAt(this.mouse.x, this.mouse.y) ?? this.view.objectAt(p) : this.view.objectAt(p); return id ? this.view.things.get(id) : undefined; }
  /** What an attack on an object would be like, in a fight. */
  private blow(o: Item, me: string) { const key = `${me}${this.aim?.key}${o.id}${o.hp}`; if (this.blowFor.state === this.game.state && this.blowFor.key === key) return this.blowFor.it; const id = targetOf(o.id), s = this.game.objects.stage(this.game.state, [id], me), a = typeof s === 'string' ? null : this.aim ? actionsFor(s, me).find(a => a.key === this.aim!.key) ?? null : mainAttack(s, me, id), p = a && typeof s !== 'string' ? plan(s, me, a, id) : null, it = typeof s === 'string' ? { why: s } : a && p ? { a, p } : { why: a ? 'Out of reach' : 'Nothing left to attack with this turn' }; this.blowFor = { state: this.game.state, key, it }; return it; }
  private blowFor: { state: unknown; key: string; it: { why: string } | { a: Action; p: Plan } } = { state: null, key: '', it: { why: '' } };
  private strike(o: Item) { const g = this.game; if (!g.fighting) return void g.smash(o.id); const me = g.mine; if (!me) return this.toast('Wait for your turn'); const b = this.blow(o, me); if ('why' in b) return this.toast(b.why); if (b.a.aim !== 'foe') return this.toast('Pick an enemy'); this.order(b.a, [targetOf(o.id)], undefined, b.p); }
  private menuAt: { x: number; y: number; id: string; npc?: boolean } | null = null;
  get aiming() { return !!this.aim || this.threat || !!this.carried; }
  private lift(id: string, how: 'push' | 'throw' | 'down' | 'lay' | 'hurl') { this.cancel(); this.carried = { id, how }; this.toast(`${how === 'push' ? 'Click the side to push it to' : how === 'down' || how === 'lay' ? 'Click where to put it' : 'Click where to throw it, or who at'}. Esc to stop`); }
  /** What is being aimed: an object in the room, in somebody's hands, or still in the bag. */
  private get moving(): Item | undefined { const c = this.carried, B = this.game.bags; return !c ? undefined : c.how === 'lay' || c.how === 'hurl' ? B.sample(c.id) : this.view.things.get(c.id) ?? [B.held()].find(o => o?.id === c.id); }
  /** Where something would end up, and why it can't if it can't. */
  private aimed(o: Item, p: Pt): { at: Pt; why: string | null } { const g = this.game, x = Math.floor(p.x), y = Math.floor(p.y), how = this.carried!.how; if (how === 'down' || how === 'lay') return { at: { x, y }, why: g.world.open(x, y) ? null : 'No room for it there' }; if (how !== 'push') { const b = g.fighting && g.mine ? g.state.creatures[g.mine].pos : this.view.things.has(o.id) ? o.squares[0] : square(g.leader), far = Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) * 5; return { at: { x, y }, why: far > 60 ? 'Too far to throw' : null }; } const by = heading(o, { x, y }), s = o.squares[0]; return { at: { x: s.x + by.x, y: s.y + by.y }, why: o.squares.some(s => s.x === x && s.y === y) ? 'Pick the side to push it to' : o.squares.every(s => { const t = { x: s.x + by.x, y: s.y + by.y }; return o.squares.some(q => q.x === t.x && q.y === t.y) || g.world.open(t.x, t.y); }) ? null : 'Something is in the way' }; }
  get menuOpen() { return !!this.menuAt; }
  shut() { if (!this.menuAt) return; this.menuAt = null; this.putting = false; $('#menu').hidden = true; this.shown.delete('#menu'); }
  /** Everything that can be done with what is at this place. Returns whether there is anything. */
  menu(p: Pt): boolean {
    const g = this.game; this.shut(); if (!this.started || g.scene || desk().held || g.over || this.page || this.talk.isOpen) return false;
    const npc = g.fighting ? undefined : g.world.personAt(p.x, p.y), o = npc ? undefined : this.pointed(p) ?? this.standing(p); if (!npc && !o) return false;
    this.menuAt = { ...this.mouse, id: npc ? npc.id : o!.id, npc: !!npc }; this.sound.play('click'); this.drawMenu(); return true;
  }
  /** What fills the square itself, for a click beside the picture. */
  private standing(p: Pt) { const x = Math.floor(p.x), y = Math.floor(p.y), t = this.game.fighting ? undefined : this.game.thingAt(x, y); return t && [...this.view.things.values()].find(o => !o.kind.grime && o.squares.some(s => t.at.some(q => q.x === s.x && q.y === s.y))); }
  private drawMenu() {
    const at = this.menuAt; if (!at) return; const g = this.game, box = $('#menu'), does = (label: string, run: () => void, hint = '') => button(label, () => { this.shut(); run(); }, { hint });
    if (at.npc) { const n = g.world.npcs.find(n => n.id === at.id); if (!n || g.fighting) return this.shut(); this.part('#menu', n.id, () => [make('b', {}, n.name), does('Talk', () => void g.world.talkTo(n, () => this.talk.open(n.id))), does('Attack', () => void g.town.assault(n.id), 'You are asked first')]); }
    else {
      const o = this.view.things.get(at.id); if (!o) return this.shut(); const me = g.mine, why = o.broken || o.fixed, home = Object.entries(g.story.map.houses ?? {}).find(([id, h]) => o.edge === h.door && houseOf(g.story.map, g.roomAt(g.leader)) !== houseOf(g.story.map, id)), use = g.fighting ? undefined : g.story.things.find(t => !t.plain && (t.show?.() ?? true) && t.at.some(p => o.squares.some(s => s.x === p.x && s.y === p.y)));
      const b = g.fighting && !why ? me ? this.blow(o, me) : { why: 'Wait for your turn' } : null, chance = b && 'p' in b && b.p.chance !== null ? `${Math.round(b.p.chance * 100)}% to hit, about ${Math.round(b.p.damage!)} damage${b.p.cost ? `, after walking ${b.p.cost} ft` : ''}` : b && 'why' in b ? b.why : g.fighting ? '' : 'The leader hits it until it breaks';
      this.part('#menu', `${o.id}${o.hp}${o.burning}${g.mine}${g.mine && g.state.creatures[g.mine].action}${chance}${use?.id}${o.open}${g.objects.inside(o)}${!!g.objects.pool(o)}${this.putting}${g.hiding.blocked(o)}${o.kind.roomy && g.hiding.blocked(o, true)}${g.stash.length}${Object.keys(g.bags.carried)}${g.flags.hidden ? 1 : 0}${g.mine && g.state.creatures[g.mine].interaction}`, () => [make('b', {}, o.name), ...(o.kind.grime || o.broken ? [] : [make('p', {}, `${o.kind.of[0].toUpperCase()}${o.kind.of.slice(1)}${o.fixed ? '' : `. Armour class ${o.ac}, ${o.hp < o.max ? `${o.hp} of ${o.max}` : o.max} hit points`}`)]), ...(use ? [does(use.leads && g.story.map.houses?.[use.leads] ? 'Go in' : use.label, () => { if (!g.use(use)) this.toast('No way there'); }, use.leads && g.story.map.houses?.[use.leads] ? use.label : '')] : home && !g.fighting ? [does('Go in', () => { if (!this.enter(home[0])) this.toast('No way there'); }, g.story.map.names[home[0]] ?? '')] : []), does('Look', () => void g.look(o.id)), ...this.goods(o, does), ...this.handles(o, does), ...(why ? [] : [Object.assign(does('Smash', () => this.strike(o), chance), { disabled: !!b && 'why' in b })])]);
    }
    box.hidden = false; const w = box.offsetWidth, h = box.offsetHeight; box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.x + 10))}px`; box.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, at.y - 12))}px`;
  }
  /** Opening it, what is in it, taking and putting away, carrying it off and hiding by it. The list stays up while things are taken. */
  private goods(o: Item, does: (label: string, run: () => void, hint?: string) => HTMLButtonElement): Node[] {
    const g = this.game, B = g.bags, H = g.hiding, me = g.mine; if (o.broken || o.kind.grime) return []; const c = me ? g.state.creatures[me] : null, stop = !g.fighting ? null : !c ? 'Wait for your turn' : !c.action && !c.interaction ? 'Action already used' : null, free = !g.fighting ? '' : c?.interaction ? 'Free, once a turn' : 'Takes your action';
    const off = (b: HTMLButtonElement, why: string | null) => Object.assign(b, { disabled: !!why }), one = (label: string, run: () => void, hint = free) => off(does(label, run, stop ?? hint), stop), stay = (kids: Node[], run: () => void, hint = '') => { const b = make('button', { type: 'button', onclick: run, disabled: !!stop }, ...kids, hint && make('small', {}, hint)); return b; }, words = (t: string) => make('span', {}, t);
    const sip = (hint: string) => { const no = !g.fighting ? null : !c ? 'Wait for your turn' : !c.action ? 'Action already used' : null; return off(does('Drink', () => void g.drinks.drink(o.id), no ?? (g.fighting ? 'Takes your action' : hint)), no); };
    if (o.loose) return [one('Take', () => B.take(o.id)), ...(drinkable(o.loose) ? [sip('')] : [])]; const out: Node[] = [], inside = g.objects.inside(o), pool = g.objects.pool(o), full = B.full(o);
    if (!B.shut(o)) {
      if (!o.open) out.push(stay([words(o.kind.opens === 'lid' ? 'Open' : 'Search')], () => B.open(o.id), stop ?? free));
      else {
        out.push(make('div', { className: 'inside' }, ...(inside.length ? inside.map(n => stay([thumb(n), words(n)], () => B.take(o.id, n), 'Take')) : [make('p', {}, pool ? `Full of ${pool.of}` : 'Empty')]), ...(inside.length > 1 ? [stay([words('Take everything')], () => B.take(o.id))] : [])));
        const mine = [...new Set(g.stash)]; if (mine.length && !full) out.push(stay([words(this.putting ? 'Never mind' : 'Put something in…')], () => { this.putting = !this.putting; this.drawMenu(); })); if (this.putting && !full) out.push(make('div', { className: 'inside' }, ...mine.map(n => stay([thumb(n), words(n)], () => B.put(o.id, n), 'Put in'))));
        if (o.kind.opens === 'lid') out.push(stay([words('Close')], () => B.close(o.id), stop ?? free));
      }
    }
    if (pool && pool.of !== 'blood' && (o.open || !o.kind.opens)) out.push(sip(`Some ${pool.of}`));
    if (pool && !g.objects.moored(o) && (o.open || !o.kind.opens)) { const spent = g.fighting && (!c ? 'Wait for your turn' : !c.action ? 'Action already used' : null) || null; out.push(off(does('Pour out', () => B.pour(o.id), spent ?? (g.fighting ? 'Takes your action' : `${pool.of[0].toUpperCase()}${pool.of.slice(1)} all over the floor`)), spent)); }
    const heavy = B.heavy(o, me ?? g.leader.id); if (!heavy || heavy === 'Your hands are full') out.push(off(does('Pick up', () => B.lift(o.id), stop ?? heavy ?? (free || `${o.weight} pounds, in both hands`)), stop ?? heavy));
    if (!H.poor(o)) { const no = g.fighting && !c ? 'Wait for your turn' : H.blocked(o); out.push(off(does('Hide behind', () => H.hide(o.id), no ?? (g.fighting ? 'Walks there, then hides' : 'Where nobody looks. Everyone rolls Stealth')), no)); }
    if (o.kind.roomy && !g.fighting) { const no = H.blocked(o, true); out.push(off(does('Hide inside', () => H.hide(o.id, true), no ?? 'With advantage on Stealth'), no)); }
    return out;
  }
  /** What hands can do with it. Anything that never works with this object is left out. */
  private handles(o: Item, does: (label: string, run: () => void, hint?: string) => HTMLButtonElement) {
    const g = this.game, me = g.mine; if (o.broken || o.kind.grime || o.fixed) return []; const busy = g.fighting ? !me ? 'Wait for your turn' : !g.state.creatures[me].action ? 'Action already used' : null : null, one = (label: string, run: () => void, hint: string) => Object.assign(does(label, run, busy ?? hint), { disabled: !!busy }), cost = g.fighting ? 'Takes your action' : '';
    return [...(g.objects.moored(o) ? [] : [one('Push', () => this.lift(o.id, 'push'), `${o.weight} pounds${cost ? `. ${cost}` : ''}`)]), ...(g.objects.moored(o, true) || unwieldy(o, g.state.creatures[me ?? g.leader.id].scores.str) ? [] : [one('Throw', () => this.lift(o.id, 'throw'), cost || (o.kind.holds ? `It is full of ${o.kind.holds}` : ''))]), ...(o.burning ? [one('Put out', () => g.hands.douse(o.id), cost)] : g.objects.damp(o) ? [] : [one('Set on fire', () => g.hands.burn(o.id), cost || 'It spreads to what stands close')])];
  }
  /** The house whose closed roof or wall is at this square. */
  private house(x: number, y: number) { const g = this.game, m = g.story.map, id = houseOf(m, m.rooms[y * m.w + x]); return id && houseOf(m, g.roomAt(g.leader)) !== id ? id : null; }
  /** Walks to its door and in. A locked one stops the party, and asks. */
  private enter(id: string): boolean {
    const g = this.game, door = g.story.things.find(t => t.id === `door:${id}` && (t.show?.() ?? true)); if (door) return g.use(door);
    const back = g.story.map.houses![id].hall && g.story.things.find(t => t.id === `back:${g.story.map.houses![id].land}`); if (back) return g.use(back);
    const m = g.story.map, [, side, a, b] = /^([hv]):(\d+),(\d+)$/.exec(m.houses![id].door)!, x = Number(a), y = Number(b), other = side === 'h' ? { x, y: y - 1 } : { x: x - 1, y }, to = houseOf(m, m.rooms[y * m.w + x]) === id ? { x, y } : other; return g.world.go(to.x, to.y);
  }
  /** A click in the world. */
  click(p: Pt) {
    const g = this.game, x = Math.floor(p.x), y = Math.floor(p.y); if (!this.started || g.scene || desk().held || g.over || this.page || this.talk.isOpen) return;
    if (this.carried) { const o = this.moving, to = { x, y }, { how, id } = this.carried, w = o && this.aimed(o, p); if (w?.why) return this.toast(w.why); this.cancel(); if (!o) return; if (how === 'push') g.hands.push(o.id, to); else if (how === 'down') g.bags.down(to); else if (how === 'lay') g.bags.drop(id, to); else { const b = g.bodyAt(p.x, p.y), at = b && this.view.seen(b) ? { x: Math.floor(b.x), y: Math.floor(b.y) } : to; if (how === 'hurl') g.bags.hurl(id, at); else g.hands.toss(o.id, at); } return; }
    const body = g.bodyAt(p.x, p.y), seen = body && this.view.seen(body) ? body : undefined;
    if (g.fighting) {
      const id = g.mine; if (!id) { if (!g.acting) this.toast('Wait for your turn'); return; } const a = this.aim;
      if (a?.aim === 'spot') return this.order(a, [], { x, y });
      if (seen && (a || seen.team !== 'party')) return this.target(seen.id);
      const mark = a?.aim === 'foe' ? this.pointed(p) : undefined; if (mark) return this.strike(mark);
      if (a) return this.toast('Pick a target, or press Esc');
      const r = this.steps(id).find(r => r.at.x === x && r.at.y === y); if (r) { const why = g.command({ type: 'move', actor: id, path: r.path }); if (why) this.toast(why); } else if (g.world.open(x, y)) this.toast('Too far for this turn');
      return;
    }
    if (this.aim) { if (seen?.team === 'party') this.target(seen.id); else this.cancel(); return; }
    if (seen && seen.team !== 'party') return g.story.provoke(seen);
    if (this.threat) { const n = g.world.personAt(p.x, p.y); this.cancel(); if (n) g.town.assault(n.id); return; }
    const home = this.house(x, y); if (home) { if (!this.enter(home)) this.toast('No way there'); return; }
    const thing = g.thingAt(x, y), npc = g.world.personAt(p.x, p.y); if (npc && (!thing || (Math.floor(npc.x) === x && Math.floor(npc.y) === y))) { if (!g.world.talkTo(npc, () => this.talk.open(npc.id))) this.toast('No way there'); return; }
    const o = this.pointed(p), dirt = !o || o.broken || o.kind.grime || o.prop?.flat; if (thing && !thing.plain) { if (!g.use(thing)) this.toast('No way there'); return; }
    if (o && (!dirt || o.loose && !o.broken) || thing) { if (this.menu(p)) return; if (thing && !g.use(thing)) this.toast('No way there'); return; }
    if (seen && seen !== g.leader) return g.world.setLeader(g.party.indexOf(seen));
    if (this.view.lighting.known[y * g.story.map.w + x] && !g.world.go(x, y) && g.world.open(x, y)) this.toast('No way there');
  }
  /** Typed with a slash: the owner speaks, not a hero. Works in a fight and in the middle of a conversation too. */
  private slash(line: string) { const words = line.replace(/^\/admin\b\s*/i, '').replace(/^\//, '').trim(); if (words) this.wish(words); if (!words || /^help$/i.test(words)) { if (this.page !== 'admin') this.open('admin'); } }
  private wish(text: string) { if (/^undo$/i.test(text)) { this.told = []; $('#told').hidden = true; } send({op:'owner',text}); }
  /** The dungeon master's light, its objections, and the sign that it is holding the world. */
  private table() {
    const g = this.game, d = desk(), light = $('#feed form .dm'), job = d.job, doing = d.master === 'off' ? 'No Dungeon Master at the table. The game goes on without one' : d.master === 'error' ? 'The Dungeon Master can\'t reach its model' : !job ? 'The Dungeon Master is listening' : { hear: 'The Dungeon Master heard you and is about to start', answer: 'The Dungeon Master is writing its answer to you', order: 'The Dungeon Master is carrying out your order', place: `The Dungeon Master is writing ${amid(job.about ?? 'the next place')}`, muse: 'The Dungeon Master thinks about what comes next', read: 'The Dungeon Master is reading the rules first' }[job.task], wait = !!job && /hear|answer|order/.test(job.task), strip = $('#work');
    strip.className = d.master === 'off' || d.master === 'error' ? 'off' : wait ? 'wait' : job ? 'busy' : 'on'; if (strip.dataset.doing !== doing) { strip.dataset.doing = doing; strip.querySelector('b')!.textContent = doing; } const secs = job && job.secs > 3 ? `${job.secs} s` : ''; if (strip.querySelector('i')!.textContent !== secs) strip.querySelector('i')!.textContent = secs;
    const at = { off: ['off', 'The Dungeon Master isn\'t running. The game works without it.'], on: ['on', 'The Dungeon Master is here'], busy: ['busy', 'The Dungeon Master is thinking'], error: ['off', 'The Dungeon Master has trouble reaching its model'] }[d.master]; light.className = `dm ${at[0]}`; light.title = at[1];
    this.part('#dispute', JSON.stringify([d.dispute, d.hope]), () => { const box = $<HTMLInputElement>('#feed form input'); box.placeholder = d.dispute ? 'Answer the DM, or do something else…' : d.hope ? `What do you hope to find? (${d.hope})` : 'Tell the DM what you do… (Enter)'; if (d.hope) setTimeout(() => box.focus()); if (!d.dispute) return []; return [...(d.dispute.firm === 'warn' ? [button('Do it anyway', () => send({op:'answer',what:'do'}))] : []), button('Argue', () => box.focus()), button('Never mind', () => send({op:'answer',what:'drop'}))]; });
    const held = $('#held'), text = d.held && `${d.held.replace(/[.…\s]+$/, '')}…`; held.hidden = !text; if (text && held.querySelector('p')!.textContent !== text) { held.querySelector('b')!.textContent = 'The Dungeon Master is holding the world'; held.querySelector('p')!.textContent = text; } document.body.classList.toggle('held', !!text); if (text && this.page && this.page !== 'admin') this.close();
    const log = this.page === 'admin' && !g.scene ? document.querySelector('#card pre') : null, lines = this.adminText(); if (log && log.textContent !== lines) { log.textContent = lines; log.scrollTop = log.scrollHeight; }
  }
  private adminText() { const d = desk(); return [...d.lines.slice(-30), ...(d.wishes && d.master !== 'off' ? ['…'] : [])].join('\n') || 'You can change anything here, and undo takes it back. Type a wish in your own words, or type help to see the short commands.'; }
  private portrait(b: Body) { const g = this.game; if (this.aim) return this.target(b.id); this.view.follow(); if (b.down) return this.toast(b.dead ? `${b.name} is dead` : `${b.name} is down`); if (!g.fighting) { g.world.setLeader(g.party.indexOf(b)); this.sound.play('click'); } else if (g.turn !== b.id) this.toast(g.mine ? `It is ${g.name(g.mine)}'s turn` : 'Wait for your turn'); }
  private end() { const id = this.game.mine; if (id) { this.cancel(); this.game.command({ type: 'end', actor: id }); } }
  private toggle(what: 'sneak' | 'group') { const g = this.game; if (what === 'sneak') { g.flags.sneaking = !g.flags.sneaking; send({op:'settings',sneaking:!!g.flags.sneaking}); this.toast(g.flags.sneaking ? 'Moving quietly' : 'Walking normally'); } else { g.world.together = !g.world.together; send({op:'settings',together:g.world.together}); this.toast(g.world.together ? 'The party follows the leader' : 'The others wait here'); } this.sound.play('click'); }
  /** The way to start a fight with somebody who isn't an enemy. */
  private threaten() { const on = !this.threat; this.cancel(); this.threat = on; if (on) this.toast('Click on the person to attack. Esc to stop'); this.sound.play('click'); }
  interact() { const n = this.game.near(); if (n?.npc) this.game.world.talkTo(n.npc, () => this.talk.open(n.npc!.id)); else if (n?.thing) this.game.use(n.thing); else this.toast('Nothing within reach'); }

  key(e: KeyboardEvent): boolean {
    const g = this.game, typing = e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox';
    if (desk().held && e.key === 'Escape') { send({op:'release'}); return true; }
    if (this.talk.isOpen) { this.talk.key(e); return true; }
    if (typing) { if (e.key === 'Escape') { (e.target as HTMLElement).blur(); if (this.page) this.close(); } return true; }
    if (e.metaKey || e.ctrlKey || e.altKey) return true;

    if (desk().held) { if (e.code === 'Backquote') { e.preventDefault(); this.open('admin'); } else if (e.key === 'Enter') { e.preventDefault(); $<HTMLInputElement>('#feed input').focus(); } return true; }
    if (g.scene) { const c = g.scene.choices[Number(e.key) - 1] ?? (g.scene.choices.length === 1 && [' ', 'Enter', 'Escape'].includes(e.key) ? g.scene.choices[0] : null); if (c) { e.preventDefault(); c.run(); } return true; }
    if (this.page) { if (e.key === 'Escape' && this.page !== 'lost') this.close(); return true; } if (!this.started) return true;
    if (e.key === 'Escape') { if (this.menuAt) this.shut(); else if (this.aiming) this.cancel(); else if (this.told.length) this.skip(); else this.open('menu'); return true; }
    const page = ({ KeyJ: 'journal', KeyI: 'bag', KeyM: 'map', KeyR: 'rest', KeyH: 'help', Backquote: 'admin' } as Record<string, Page>)[e.code]; if (page) { e.preventDefault(); this.open(page); return true; }
    if (e.key === 'Enter') { e.preventDefault(); $<HTMLInputElement>('#feed input').focus(); return true; }
    if (e.code === 'KeyF') { this.view.toggle(); return true; } if (e.key === '+' || e.key === '=' || e.key === '-') { this.view.zoomBy(e.key === '-' ? -1 : 1); write('zoom', this.view.zoomed); return true; }
    if (e.code === 'KeyL') { this.options.labels = !this.options.labels; this.apply(); return true; }
    const n = Number(e.key);
    if (g.fighting) { if (e.code === 'Space') { e.preventDefault(); this.end(); } else if (n >= 1) { const a = this.actions()[n - 1]; if (a) this.choose(a); } return true; }
    if (e.code === 'Space' && this.told.length) { e.preventDefault(); this.skip(); return true; }
    if (e.code === 'KeyE') { this.interact(); return true; } if (e.code === 'KeyX') { this.threaten(); return true; } if (e.code === 'KeyC') { this.toggle('sneak'); return true; } if (e.code === 'KeyG') { this.toggle('group'); return true; }
    if (n >= 1 && n <= 4) { this.portrait(g.party[n - 1]); return true; } return false;
  }
  // ---- What is on screen ----
  /** Rebuilds a part of the page only when what it shows has changed. */
  private part(id: string, key: string, build: () => (Node | string)[]) { if (this.shown.get(id) === key) return; this.shown.set(id, key); $(id).replaceChildren(...build()); }
  update(dt: number) {
    this.talk.update(); this.table();
    const g = this.game, s = g.state, busy = this.talk.isOpen, id = g.mine, me = id ? s.creatures[id] : null;
    if (this.aim && !this.actor) this.cancel(); if (!g.fighting) g.world.speed = g.flags.sneaking ? 0.55 : 1;

    const goals = g.goals(); this.part('#place', `${g.room}|${goals}`, () => [make('b', {}, this.where()), ...goals.map(t => make('p', { className: t.startsWith('✓') ? 'done' : '' }, t))]);
    const order = $('#order'); order.hidden = !g.fighting;
    if (g.fighting) { const list = s.order.map(i => g.find(i)).filter((b): b is Body => !!b && !b.gone && (!b.dead || b.team === 'party') && (b.team === 'party' || !b.hidden)); this.part('#order', list.map(b => `${b.id}${b.hp}${b.id === g.turn}`).join(), () => list.map(b => make('div', { className: `${b.team === 'party' ? 'hero' : 'foe'}${b.id === g.turn ? ' now' : ''}`, title: `${b.name} ${b.hp}/${b.maxHp}` }, face(b.face), make('i', { style: `width:${b.hp / b.maxHp * 100}%` })))); }
    $('#bar').hidden = busy; $('#feed').hidden = busy;
    const over = this.talk.isOpen ? $('#talk') : busy ? null : $('#bar'); this.view.foot = over ? Math.max(0, innerHeight - over.getBoundingClientRect().top) : 0;
    this.part('#party', g.party.map(b => `${b.hp}/${b.maxHp}${b.conds}${b.dead}${b.down}${(g.fighting ? g.turn : g.leader.id) === b.id}${s.creatures[b.id].slots}`).join('|'), () => g.party.map((b, i) => { const c = s.creatures[b.id], on = (g.fighting ? g.turn : g.leader.id) === b.id;
      return make('button', { type: 'button', className: `${b.down ? 'down' : ''}${b.hp <= b.maxHp / 3 ? ' low' : ''}`, ariaPressed: String(on), title: `${b.name}, level ${c.level}. ${b.conds.join(', ')}${c.maxSlots ? ` ${c.slots} of ${c.maxSlots} spell slots.` : ''} (${i + 1})`, onclick: () => this.portrait(b) }, face(b.face), b.conds.length ? make('span', { className: 'conds' }, b.conds.slice(0, 2).join(', ')) : '', make('span', { className: 'hp' }, make('i', { style: `width:${Math.max(0, b.hp / b.maxHp * 100)}%` }), make('span', {}, b.dead ? 'Dead' : `${b.hp}/${b.maxHp}`))); }));
    const hero = g.fighting ? (g.turn && g.find(g.turn)?.team === 'party' ? g.turn : this.lastHero) : this.actor; if (hero) this.lastHero = hero;
    const acts = hero && s.creatures[hero] ? actionsFor(s, hero) : [], wait = g.fighting && !id, done = !!me && !me.action && !me.bonus && movement(me) < 5;
    const H = g.hiding.now, bag = g.bags.held(hero || g.leader.id); this.part('#load', `${bag?.id}${H?.at}${H?.inside}${g.fighting && !id}`, () => [...(bag ? [make('b', {}, 'In both hands:'), bag.kind.name, button('Put down', () => this.lift(bag.id, 'down'), { disabled: g.fighting && !id }), button('Throw', () => this.lift(bag.id, 'throw'), { disabled: g.fighting && !id })] : []), ...(H ? [make('b', {}, 'Hidden'), `${H.inside ? 'inside' : 'behind'} ${g.objects.the(H.at)}. Walk away to come out`] : [])]);
    this.part('#turn', !g.fighting ? '' : `${g.turn}${id}${me?.action}${me?.bonus}${me && movement(me)}${me?.slots}${this.aim?.key}${this.darts.length}${g.options.auto.size}`, () => {
      if (!g.fighting) return []; if (!me) return [make('b', {}, g.turn ? `${g.find(g.turn)?.hidden && g.find(g.turn)?.team !== 'party' ? 'Something in the dark' : g.name(g.turn)}'s turn` : '…')];
      if (this.aim) return [make('b', {}, this.aim.label), this.aim.aim === 'darts' ? `Pick a target for dart ${this.darts.length + 1} of 3` : this.aim.aim === 'spot' ? 'Pick the middle of the area' : this.aim.aim === 'foe' ? 'Pick an enemy, or anything that can break' : 'Pick a friend, in the world or by portrait', button('Cancel', () => this.cancel())];
      return [make('b', {}, g.name(id!)), make('span', { className: `dot${me.action ? '' : ' spent'}` }, 'Action'), make('span', { className: `dot bonus${me.bonus ? '' : ' spent'}` }, 'Bonus'), make('span', {}, `Move ${movement(me)} ft`), ...(me.maxSlots ? [make('span', {}, `Spell slots ${me.slots}`)] : [])]; });
    this.part('#actions', `${hero}${wait}${g.fighting}${acts.map(a => `${a.key}${a.ok}${a.left}`)}${this.aim?.key}${g.flags.sneaking}${g.world.together}${done}${this.bagPick}${this.threat}${!g.fighting && g.world.npcs.some(n => g.roomAt(n) === g.room)}`, () => {
      this.tip(null);
      const list: Node[] = acts.map((a, i) => { const b = button(a.label, () => this.choose(a), { icon: a.icon, cls: `${a.cost === 'bonus' ? 'bonus' : ''}${this.aim?.key === a.key ? ' on' : ''}` }); b.ariaLabel = a.label; if (!a.ok || wait) b.style.opacity = wait ? '.55' : '.4'; if (wait) b.disabled = true; b.append(...(g.fighting && i < 9 ? [make('b', {}, `${i + 1}`)] : []), ...(a.left !== undefined ? [make('i', {}, `${a.left}`)] : []));
        const about = () => this.tip([make('b', {}, a.label), a.tip, make('p', { className: a.ok ? '' : 'bad' }, a.why ?? { action: 'Uses your action.', bonus: 'Uses your bonus action.', free: '' }[a.cost])]); this.explain(b, about); return b; });
      if (g.fighting) { list.push(button('End turn', () => this.end(), { icon: 23, disabled: wait, cls: `wide${done ? ' glow' : ''}`, title: 'End turn (Space)', hint: 'Space' }));
        const who = hero; if (who) list.push(button(g.options.auto.has(who) ? 'Take over' : 'Auto', () => { const a = g.options.auto; if (a.has(who)) a.delete(who); else a.add(who); send({op:'settings',auto:[...a]}); this.cancel(); }, { cls: 'wide', title: 'Let this hero fight on their own' })); }
      else list.push(button('Sneak', () => this.toggle('sneak'), { icon: 19, cls: g.flags.sneaking ? 'on' : '', title: 'Move quietly (C)' }), button('Stay together', () => this.toggle('group'), { icon: 38, cls: g.world.together ? 'on' : '', title: 'The party follows the leader (G)' }), ...(g.world.npcs.some(n => g.roomAt(n) === g.room) ? [button('Attack', () => this.threaten(), { icon: 0, cls: this.threat ? 'on' : '', title: 'Attack somebody who isn\'t an enemy (X). You are asked first' })] : []));
      return list; });

    this.part('#feed .lines', `${g.log.length}${g.log.at(-1)?.text}`, () => { setTimeout(() => { const f = $('#feed .lines'); f.scrollTop = f.scrollHeight; }); return [...g.log.slice(-60).map(l => make('p', { className: l.kind }, l.who ? make('b', {}, `${l.who}: `) : '', ...rich(l.text)))]; });
    const told = $('#told'), now = this.told[0], quiet = !!g.scene || busy || !!this.page || !this.started; /* Another game was loaded, and its clock is behind. */ if (now?.until && now.since! > g.time) { this.told.length = 0; told.hidden = true; return; } if (now && !now.until && !quiet) { now.since = g.time; now.until = g.time + (3 + now.text.length * 0.045) * this.options.linger; told.replaceChildren(...rich(now.text)); } told.hidden = !now?.until || quiet; if (now?.until && g.time > now.until) this.skip();
    if (g.time > this.toastUntil) $('#toast').hidden = true; $('#free').hidden = !this.view.free || busy;
    if (g.scene) { const sc = g.scene; $('#cover').hidden = false; this.part('#card', `scene${g.time < 0}${sc.title}${sc.text}${sc.choices.length}`, () => { const card = $('#card'); card.className = ''; return [make('div', { className: 'top' }, sc.face !== undefined && face(sc.face, 'big'), make('div', {}, make('h2', {}, sc.title), make('p', { className: 'tale' }, ...rich(sc.text)))), make('div', { className: 'choices' }, ...sc.choices.map((c, i) => button(`${i + 1}. ${c.label}`, c.run, { hint: c.hint })))]; }); }
    else if (!this.page) { if (!$('#cover').hidden) { $('#cover').hidden = true; this.shown.delete('#card'); } }
    if (this.started) { if (g.over === 'lost' && this.page !== 'lost' && !g.acting) this.open('lost'); if (g.flags.finished && !g.flags.shownEnd && !busy && !g.scene) { g.flags.shownEnd = true; this.open('end'); }  }
    if (this.menuAt) { if (g.scene || this.page || this.talk.isOpen || g.over) this.shut(); else this.drawMenu(); }
    this.look();
  }
  /** Hovering shows what an action does. So does a long press or a right click, which then doesn't use it. */
  private explain(b: HTMLButtonElement, about: () => void) {
    let timer = 0, held = false; const stop = () => clearTimeout(timer), run = b.onclick;
    b.onpointerenter = e => { if (e.pointerType !== 'touch') about(); }; b.onpointerleave = () => { stop(); this.tip(null); };
    b.onpointerdown = e => { held = false; this.mouse = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'touch') timer = window.setTimeout(() => { held = true; about(); }, 320); };
    b.onpointerup = stop; b.onpointercancel = stop; b.oncontextmenu = e => { e.preventDefault(); about(); };
    b.onclick = e => { if (held) { held = false; e.preventDefault(); return; } run?.call(b, e); };
  }
  private tip(kids: (Node | string)[] | null) { const t = $('#tip'); this.fixed = !!kids; t.hidden = !kids; if (kids) { t.replaceChildren(...kids); this.place(); } }
  private fixed = false; private lastHero: string | null = null;
  private place() { const t = $('#tip'), w = t.offsetWidth, h = t.offsetHeight; t.style.left = `${Math.min(innerWidth - w - 8, this.mouse.x + 16)}px`; t.style.top = `${this.mouse.y + h + 24 > innerHeight ? this.mouse.y - h - 14 : this.mouse.y + 18}px`; }
  /** What the pointer is over, and what a click there would do. */
  private look() {
    const g = this.game, o = this.overlay, p = this.hover, id = g.mine, s = g.state; Object.assign(o, { hover: g.scene || this.page || this.talk.isOpen ? null : p, reach: null, path: [], area: null, ring: null, good: true, object: this.menuAt && !this.menuAt.npc ? this.menuAt.id : null }); if (this.menuAt) o.hover = null;
    if (id && !this.aim) o.reach = this.squares(id); let tip: (Node | string)[] | null = null;
    if (o.hover && p) {
      const x = Math.floor(p.x), y = Math.floor(p.y), b = g.bodyAt(p.x, p.y), seen = b && this.view.seen(b) ? b : undefined, thing = seen || g.world.personAt(p.x, p.y) ? undefined : this.pointed(p);
      if (thing && !thing.kind.grime && !(thing.broken && !o.all) && (!g.fighting || this.aim?.aim === 'foe')) o.object = thing.id;
      const held = this.moving, how = this.carried?.how;
      if (held) { const w = this.aimed(held, p), foe = id && seen && seen.team !== 'party' && (how === 'throw' || how === 'hurl') ? tossChance(s, id, seen.id, held) : null; o.object = held.id; o.area = { ...centre(w.at.x, w.at.y), r: 0.6 }; o.good = !w.why; o.reach = null; tip = w.why ? [w.why] : [make('b', {}, `${how === 'push' ? 'Push' : how === 'down' || how === 'lay' ? 'Put down' : 'Throw'} the ${held.kind.name.toLowerCase()}${seen && how !== 'down' && how !== 'lay' ? ` at ${seen.name}` : ''}`), ...(foe ? [make('p', {}, `${Math.round(foe.hitChance * 100)}% to hit, about ${Math.round(foe.averageDamage)} damage`)] : [])]; }
      else if (id) {
        if (this.aim?.aim === 'spot') { o.area = { ...centre(x, y), r: 4 }; o.good = this.canCast(this.aim, x, y); if (!o.good) tip = ['Out of range or behind a wall']; }
        else if (seen && (this.aim || seen.team !== 'party')) { o.ring = seen.id; const a = this.aim ?? mainAttack(s, id, seen.id), w = a && ((a.aim === 'foe' || a.aim === 'darts') === (seen.team !== 'party')) ? this.preview(id, a, seen.id) : null;
          if (a && w) { o.path = w.path; o.good = !w.provokes.length; tip = [make('b', {}, `${a.label} → ${seen.name}`), ...(w.chance !== null ? [make('p', {}, `${Math.round(w.chance * 100)}% to hit, about ${Math.round(w.damage!)} damage`)] : []), ...w.notes.map(n => make('p', { className: n[0] === '+' ? 'good' : 'bad' }, n)), ...(w.cost ? [make('p', {}, `Walks ${w.cost} ft first`)] : []), ...(w.provokes.length ? [make('p', { className: 'bad' }, `${w.provokes.map(i => g.name(i)).join(', ')} may strike as you leave`)] : [])]; }
          else if (a) tip = [make('b', {}, seen.name), 'Out of reach']; else tip = [make('b', {}, seen.name), `${seen.hp} of ${seen.maxHp} hit points. ${seen.conds.join(', ')}`]; }
        else if (o.object && thing) { const b = this.blow(thing, id); if ('why' in b) tip = [make('b', {}, thing.name), b.why]; else { o.path = b.p.path; o.good = !b.p.provokes.length; tip = [make('b', {}, `${b.a.label} → ${thing.name}`), make('p', {}, `${Math.round((b.p.chance ?? 1) * 100)}% to hit, about ${Math.round(b.p.damage ?? 0)} damage. ${thing.hp} of ${thing.max} hit points`)]; } }
        else if (!this.aim) { const r = this.steps(id).find(r => r.at.x === x && r.at.y === y); if (r) { o.path = r.path; o.good = !r.provokes.length; tip = [`${r.cost} ft`, ...(r.provokes.length ? [make('p', { className: 'bad' }, `${r.provokes.map(i => g.name(i)).join(', ')} may strike as you leave`)] : [])]; } }
      } else if (seen && g.fighting) { o.ring = seen.id; tip = [make('b', {}, seen.name), `${seen.hp} of ${seen.maxHp} hit points. ${seen.conds.join(', ')}`]; }
      if (!g.fighting) document.body.style.cursor = seen || g.world.personAt(p.x, p.y) || g.thingAt(x, y) || o.object && !thing?.prop?.flat ? 'pointer' : ''; else document.body.style.cursor = this.aim ? 'crosshair' : '';
    }
    if (!this.fixed) { const t = $('#tip'); t.hidden = !tip; if (tip) { t.replaceChildren(...tip); this.place(); } }
  }
  private squaresFor: unknown = null; private squareMap = new Map<string, boolean>();
  private squares(id: string) { if (this.squaresFor !== this.game.state) { this.squaresFor = this.game.state; this.squareMap = new Map(this.steps(id).map(r => [`${r.at.x},${r.at.y}`, !r.provokes.length])); } return this.squareMap; }
  /** Squares this hero can walk to, leaving out what the party has never seen. */
  private steps(id: string) { const w = this.game.story.map.w, known = this.view.lighting.known; return reach(this.game.state, id).filter(r => known[r.at.y * w + r.at.x]); }
  /** Asks the rules whether a spell could land here, without casting it. */
  private canCast(a: Action, x: number, y: number) { const key = `${a.key}${x},${y}`; if (this.spot.state !== this.game.state || this.spot.key !== key) this.spot = { state: this.game.state, key, ok: apply(this.game.state, a.make([], { x, y })).ok }; return this.spot.ok; }
  private spot: { state: unknown; key: string; ok: boolean } = { state: null, key: '', ok: true };
  private previewFor: { state: unknown; key: string; plan: Plan | null } = { state: null, key: '', plan: null };
  private preview(id: string, a: Action, to: string) { const key = `${id}${a.key}${to}`; if (this.previewFor.state !== this.game.state || this.previewFor.key !== key) this.previewFor = { state: this.game.state, key, plan: plan(this.game.state, id, a, to) }; return this.previewFor.plan; }

  // ---- Pages ----
  open(p: Page) { if (this.game.scene || this.talk.isOpen) return; if (this.page === p) return this.close(); this.page = p; this.cancel(); this.bagPick = null; this.tip(null); this.sound.play('page'); this.render(); }
  close() { this.page = null; $('#cover').hidden = true; this.shown.delete('#card'); }
  private render() {
    if (!this.page) return; const card = $('#card'); card.className = this.page === 'bag' || this.page === 'map' ? 'wide' : ''; this.shown.delete('#card'); $('#cover').hidden = false;
    const body = this[`${this.page}Page` as const](), closable = this.page !== 'lost'; card.replaceChildren(...body, ...(closable ? [make('div', { className: 'row' }, button('Close', () => this.close(), { cls: 'right', title: 'Close (Esc)' }))] : [])); (card.querySelector('input:not([type=range]):not([type=checkbox])') as HTMLInputElement | null)?.focus();
  }
  private journalPage() { const g = this.game; return [make('h2', {}, 'Journal'), make('h3', {}, 'To do'), make('ul', {}, ...g.goals().map(t => make('li', {}, t))), make('h3', {}, 'What you know'), g.notes.length ? make('ul', {}, ...g.notes.map(t => make('li', {}, t))) : make('p', {}, 'Nothing yet.')]; }
  private bagPage() {
    const g = this.game, s = g.state, quiet = !g.fighting, pick = this.bagPick;
    return [make('h2', {}, 'Heroes and bags'), make('p', {}, `Gold: ${g.gold}. ${g.stash.length ? 'What you picked up:' : 'You haven\'t picked anything up yet.'}`), make('div', { className: 'found' }, ...[...new Set(g.stash)].map(n => { const many = g.stash.filter(s => s === n).length, aim = (how: 'lay' | 'hurl') => () => { this.close(); this.lift(n, how); }, no = g.fighting && !g.mine; return make('div', {}, thumb(n), make('span', {}, many > 1 ? `${n} × ${many}` : n), ...(drinkable(n) ? [button('Drink', () => { this.close(); g.drinks.drink(n); }, { disabled: no })] : []), button('Put down', aim('lay'), { disabled: no, title: `Put ${some(n)} on the floor` }), button('Throw', aim('hurl'), { disabled: no })); })), ...(pick ? [make('div', { className: 'row' }, make('b', {}, `Give the ${itemName(pick.item).toLowerCase()} to:`), ...g.party.filter(b => b.id !== pick.from && !b.dead).map(b => button(b.name, () => { send({op:'give',from:pick.from,to:b.id,item:pick.item}); this.bagPick = null; this.render(); })), button('Never mind', () => { this.bagPick = null; this.render(); }))] : []),
      ...g.party.map(b => { const c = s.creatures[b.id], have = Object.entries(c.inventory).filter(([k, n]) => n > 0 && k in items);
        return make('div', { className: 'hero' }, face(b.face, 'big'), make('div', {}, make('b', {}, `${b.name}, level ${c.level}`), make('p', { className: 'dim', style: 'margin:3px 0' }, `Hit points ${c.hp}/${c.maxHp}. Armour class ${armour(c)}. Speed ${speed(c)} ft. Experience ${c.xp}. Hit dice ${c.hd}/${c.maxHd}.${c.maxSlots ? ` Spell slots ${c.slots}/${c.maxSlots}.` : ''}`), make('p', { className: 'dim', style: 'margin:3px 0' }, Object.entries(c.scores).map(([k, n]) => `${k.toUpperCase()} ${n} (${signed(Math.floor((n - 10) / 2))})`).join('  ')),
          make('p', { style: 'margin:3px 0' }, `Weapons: ${Object.values(c.attacks).map(w => w.name).join(', ')}.${Object.keys(c.spells).length ? ` Spells: ${Object.keys(c.spells).map(k => SPELL_NAMES[k] ?? pretty(k)).join(', ')}.` : ''}`),
          b.conds.length ? make('p', { style: 'margin:3px 0' }, b.conds.join(', ')) : '', make('div', { className: 'row' }, ...have.flatMap(([k, n]) => [make('span', {}, `${itemName(k)} × ${n}`), ...(quiet && !b.down ? [button('Use', () => { const a = actionsFor(g.state, b.id).find(a => a.key === k); if (!a) return; g.world.setLeader(g.party.indexOf(b)); this.close(); this.choose(a); }), button('Give', () => { this.bagPick = { from: b.id, item: k }; this.render(); })] : [])])))); })];
  }
  private mapPage() {
    const g = this.game, m = g.story.map, L = g.room, here = levelOf(m, L ?? ''), up = here === 'up', cells = m.rooms.map((r, i) => ({ r, x: i % m.w, y: Math.floor(i / m.w) })).filter(c => c.r && levelOf(m, c.r) === here), x0 = Math.min(...cells.map(c => c.x)), y0 = Math.min(...cells.map(c => c.y)), w = Math.max(...cells.map(c => c.x)) - x0 + 1, h = Math.max(...cells.map(c => c.y)) - y0 + 1, k = Math.floor(Math.min(820 / w, (innerHeight - 220) / h, 30));
    const c = make('canvas', { width: w * k + 8, height: h * k + 8 }), q = c.getContext('2d')!; q.translate(4, 4); const known = (x: number, y: number) => !!this.view.lighting.known[y * m.w + x];
    for (const p of cells) if (known(p.x, p.y)) { q.fillStyle = p.r === L ? '#5a5870' : '#3c3c50'; q.fillRect((p.x - x0) * k, (p.y - y0) * k, k, k); q.strokeStyle = '#4e4e64'; q.strokeRect((p.x - x0) * k + 0.5, (p.y - y0) * k + 0.5, k, k); }
    q.lineWidth = 3; for (const [key, e] of Object.entries(m.board.edges!)) { const [d, at] = key.split(':'), [x, y] = at.split(',').map(Number), a = d === 'h' ? [x, y - 1] : [x - 1, y]; if (!known(x, y) && !known(a[0], a[1])) continue; if (x < x0 || y < y0 || x > x0 + w || y > y0 + h) continue; q.strokeStyle = e.kind === 'door' ? '#c8925a' : e.kind === 'rail' ? '#7a5a3a' : '#b9bccb'; q.beginPath(); q.moveTo((x - x0) * k, (y - y0) * k); q.lineTo((x - x0 + (d === 'h' ? 1 : 0)) * k, (y - y0 + (d === 'v' ? 1 : 0)) * k); q.stroke(); }
    q.textAlign = 'center'; q.font = `600 ${Math.max(11, k * 0.5)}px "Trebuchet MS", sans-serif`; for (const [r, name] of Object.entries(m.names)) { const mine = cells.filter(c => c.r === r && known(c.x, c.y)); if (!mine.length) continue; const x = mine.reduce((n, c) => n + c.x + 0.5, 0) / mine.length, y = mine.reduce((n, c) => n + c.y + 0.5, 0) / mine.length; q.lineWidth = 4; q.strokeStyle = '#12121c'; q.strokeText(name, (x - x0) * k, (y - y0) * k); q.fillStyle = '#ece6d8'; q.fillText(name, (x - x0) * k, (y - y0) * k); }
    for (const b of g.party) { q.fillStyle = b === g.leader ? '#ffd678' : '#8fd98a'; q.beginPath(); q.arc((b.x - x0) * k, (b.y - y0) * k, k * 0.22, 0, 7); q.fill(); }
    return [make('h2', {}, here.startsWith('place:') ? m.names[here.slice(6)] : g.story.words.levels[up ? 0 : 1]), c, make('p', { className: 'dim' }, 'One square is 5 feet. Brown lines are doors.')];
  }
  private restPage() { const g = this.game, go = (long: boolean) => { const why = g.rest(long); this.close(); if (why) this.toast(why); }; const no = g.fighting ? 'Not during a fight' : g.story.danger();
    return [make('h2', {}, 'Rest'), ...(no ? [make('p', { className: 'tale' }, `${no}.`)] : [make('div', { className: 'choices' }, button('Short rest', () => go(false), { hint: `An hour. Heroes spend hit dice to heal, and ${g.the('wizard')} gets a spell slot back once a day. The unconscious wake up.` }), button('Long rest', () => go(true), { hint: 'Eight hours, once a day. Everyone is healed, and all spells return.' }))])]; }
  private helpPage() { const row = (k: string, t: string) => make('tr', {}, make('td', { style: 'white-space:nowrap' }, ...k.split(' ').map(x => make('kbd', {}, x))), make('td', {}, t));
    return [make('h2', {}, 'How to play'), make('p', {}, 'Click the floor to walk, and click people or things to use them. Things you can use glint now and then. In a fight, click a blue square to move and an enemy to attack. Hold the pointer over anything first to see your chances. Right click anything for everything you can do with it: every barrel, shelf and door can be looked at, and most can be smashed, pushed or set on fire. Barrels, crates and chests open, shelves and desks can be searched, and what you take goes in your bag (I), where you can put it down or throw it. Small furniture can be picked up, carried off and thrown. Hide behind anything big when nobody is looking, or climb into an empty barrel. What is in a barrel runs out when it breaks. Oil burns, water puts fires out. On a touch screen, press and hold instead. The green dot is your action, the orange dot your bonus action.'), make('p', {}, 'You can also type what you do in the box at the bottom left. The Dungeon Master decides what happens, and asks for a roll if it could fail. It may also push back. Then you can argue: a good point changes its mind, or earns you a roll.'), make('p', {}, 'When the picture turns grey, the Dungeon Master is holding the world to work out something big. Esc carries on without it. To give orders as the owner of the game, type /admin and anything at all, such as /admin make it rain frogs. That is always done, and /undo takes it back. /perf shows how smoothly the game runs.'),
      make('table', {}, row('W A S D', 'Walk, or move the camera while it is free. The arrow keys do the same'), row('+ −', 'Zoom. The mouse wheel and pinching work too'), row('F', 'Free the camera, or make it follow the party again. Dragging the picture also frees it'), row('E', 'Use or talk to what is nearest'), row('1 2 3 4', 'Pick a hero. In a fight, 1 to 9 pick an action'), row('Space', 'End your turn, or skip the narration'), row('X', 'Attack somebody who isn\'t an enemy'), row('C', 'Sneak'), row('G', 'Keep the party together, or leave the others waiting'), row('L', 'Name everything you can use'), row('Alt', 'Hold it to name every object in sight. Click a name to choose it'), row('J I M R', 'Journal, bags, map, rest'), row('Enter', 'Tell the Dungeon Master what you do'), row('B', 'Report a problem or an idea'), row('`', 'Admin commands. You have full authority there')) ]; }

  private adminPage() { const log = make('pre', {}, this.adminText()), box = make('input', { maxLength: 300, placeholder: 'heal all   or   put two giant rats in here', ariaLabel: 'Admin command', style: 'flex:1' }), form = make('form', { className: 'row' }, box, make('button', { type: 'submit' }, 'Do it')); setTimeout(() => { log.scrollTop = log.scrollHeight; });
    form.onsubmit = e => { e.preventDefault(); const t = box.value.trim(); if (t) { box.value = ''; this.wish(t); } }; return [make('h2', {}, 'Admin'), log, form]; }
  private menuPage() {
    const g = this.game, o = this.options, slide = (label: string, k: 'effects' | 'music' | 'voices') => { const i = make('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(o[k]) }); i.oninput = () => { o[k] = Number(i.value); this.apply(); }; i.onchange = () => k === 'voices' ? this.sound.phrase('warm', 9) : this.sound.play('good'); return make('label', {}, i, label); }, tick = (label: string, k: 'autoReact' | 'barks' | 'labels') => { const i = make('input', { type: 'checkbox', checked: o[k] }); i.onchange = () => { o[k] = i.checked; this.apply(); }; return make('label', {}, i, label); };
    const timing = (label: string, k: 'talk' | 'linger', max: number, top?: string) => { const shown = make('small'), i = make('input', { type: 'range', min: '0.5', max: String(max), step: '0.25', value: String(o[k]) }), show = () => { shown.textContent = o[k] === 1 ? 'normal' : top && o[k] >= max ? top : `${o[k]} times`; }; i.oninput = () => { o[k] = Number(i.value); show(); this.apply(); }; show(); return make('label', {}, i, label, shown); };
    const busy = g.over ? '' : g.acting || (g.fighting && !g.mine) ? 'You can save on a hero\'s turn.' : '';
    const slot = (k: string, name: string) => { const s = readSave(k); return make('div', { className: 'row' }, make('span', { style: 'min-width:260px' }, `${name}: ${s ? `${s.place}, ${new Date(s.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'empty'}`), ...(k !== 'auto' ? [button('Save', () => { this.toast(write(k, g.serialize(this.where())) ? 'Saved' : 'The browser had no room to save'); this.render(); }, { disabled: !!busy })] : []), button('Load', () => { if (s) this.load(s); }, { disabled: !s })); };
    return [make('h2', {}, 'Menu'), make('h3', {}, 'Saved games'), slot('auto', 'Automatic'), slot('1', 'Slot 1'), slot('2', 'Slot 2'), slot('3', 'Slot 3'), busy ? make('small', {}, busy) : '', make('h3', {}, 'Settings'), slide('Sound effects', 'effects'), slide('Music', 'music'), slide('Voices', 'voices'),
      timing('How fast people\'s words appear in a talk', 'talk', AT_ONCE, 'all at once'), timing('How long speech bubbles and narration stay', 'linger', 4),
      make('div', { className: 'row' }, 'Fight speed', ...([1, 1.7, 3] as const).map((n, i) => button(['Normal', 'Fast', 'Very fast'][i], () => { o.pace = n; this.apply(); this.render(); }, { cls: o.pace === n ? 'main' : '' }))),
      make('div', { className: 'row' }, 'End a turn by itself', ...([['nothing', 'When nothing is left to do'], ['steps', 'When only walking is left'], ['never', 'Never']] as const).map(([k, n]) => button(n, () => { o.autoEnd = k; this.apply(); this.render(); }, { cls: o.autoEnd === k ? 'main' : '' }))),
      tick('Strike automatically when an enemy moves away', 'autoReact'), tick('People talk to themselves', 'barks'), tick('Always name everything you can use (L)', 'labels'), make('div', { className: 'row' }, button('DM view', () => window.open('./watch.html', '_blank', 'noopener')), button('Report a problem or idea', () => this.report()), button('Admin commands', () => { this.page = 'admin'; this.render(); }), button('Back to the title screen', () => { this.close(); this.quit(); }))];
  }
  load(s: Save) { this.talk.forget(); this.told = []; $('#told').hidden = true; this.close(); this.game.restore(s); this.game.options.auto.clear(); this.view.reload(); this.shown.clear(); this.seenLog = this.game.log.length; }
  private lostPage() { const g = this.game, auto = readSave('auto'); return [make('h2', {}, 'The party has fallen'), make('p', { className: 'tale' }, String(g.flags.lostWords ?? g.story.words.lost)), make('div', { className: 'choices' }, ...(g.canRetry ? [button('Try again', () => { this.close(); g.tryAgain(); this.told = []; this.view.reload(); this.shown.clear(); }, { hint: 'From just before things went wrong' })] : auto ? [button('Load the last save', () => this.load(auto))] : []), button('Back to the title screen', () => { this.close(); this.quit(); }))]; }
  private endPage() { const g = this.game, alive = g.party.filter(b => !b.dead); return [make('h2', {}, g.story.words.won[0]), make('p', { className: 'tale' }, String(g.flags.wonWords ?? g.story.words.won[1])),
    make('ul', {}, make('li', {}, `Gold earned: ${g.gold}`), ...g.stash.map(t => make('li', {}, `Found: ${t}`)), ...alive.map(b => make('li', {}, `${b.name}: level ${g.state.creatures[b.id].level}, ${g.state.creatures[b.id].xp} experience`)), ...g.party.filter(b => b.dead).map(b => make('li', {}, `Remembered: ${g.the(b.id)}`))), make('div', { className: 'choices' }, button('Stay a while', () => this.close(), { hint: 'Everywhere stays open' }), button('Back to the title screen', () => { this.close(); this.quit(); }))]; }
}
void condition; void current; void icon;
