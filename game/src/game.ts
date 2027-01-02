/** The game itself, without any drawing: exploring, fights, choices, rests and saving. The rules engine decides every roll. */
import { pictureOf } from './creatures';
import { slug, standing, type Face, type Wanted } from './pictures';
import type { VoiceName } from './sound';
import {
  apply, applyAdmin, current, distance, effect, encounter, hero, items, passive, ruling, suggestCommand,
  type Check, type Command, type Creature, type Event, type Point, type Role, type Ruling, type State,
} from '../../rules-engine/src/index';
import type { Life, Place, Routine, SavedLife } from './life';
import type { GameMap, Prop } from './place';
import { alive, dying, itemName, leftover, mainAttack, plainly, plan, SPELL_NAMES } from './combat';
import type { Dialogue } from './chatter';
import type { Npc as Voice } from './talk';
import { Builder } from './build';
import { isObject, Objects, target as targetOf, type Item, type Material } from './objects';
import { Powers } from './powers';
import { Bags } from './bags';
import { Drinks } from './drinks';
import { Repairs } from './repairs';
import { armed, Hands } from './hands';
import { Hiding } from './hiding';
import { Manners } from './manners';
import { Hazards } from './hazards';
import { Town, type Guest, type Nerve } from './town';
import { centre, dist, square, unit, World, type Npc, type Pt, type Unit } from './world';

export type { Voice };
export interface Body extends Unit { name: string; team: string; face: Face; hp: number; maxHp: number; dead: boolean; down: boolean; hidden: boolean; big: boolean; tiny: boolean; conds: string[]; fade: number; gone?: boolean }
/** `did` is what the dungeon master did with the heroes or the things around them. */
export type LogKind = 'dm' | 'did' | 'roll' | 'info' | 'good' | 'bad' | 'say';
export interface Line { kind: LogKind; text: string; who?: string; at?: number }
export interface Choice { label: string; hint?: string; run(): void }
export interface Scene { title: string; text: string; face?: Face; choices: Choice[]; }
export interface Thing { id: string; label: string; at: Pt[]; /** Looked at from next to it. Stepping on it is something else. */ aside?: boolean; /** Other words people have for it. */ also?: string; show?(): boolean; /** Still there for words when a click means something else. */ told?(): boolean; use(): void; /** Shown to the dungeon master. */ about?: string; /** Nothing to do here but look. */ plain?: boolean; /** The room it leads to. */ leads?: string; /** There is something to drink in it: a potion of the rules or a plain name, whether any is left, and what happens when it is gone. */ drink?: { of: string; name: string; left(): boolean; gone(): void } }
export interface Fx { kind: 'text' | 'shot' | 'burst' | 'ring' | 'bubble' | 'splash'; x: number; y: number; tx?: number; ty?: number; text?: string; color: string; age: number; life: number; look?: string; /** Meant for the party, so they hear every word. */ loud?: boolean; /** The party has heard all of it. */ got?: boolean }
export interface Battle { id: string; name: string; surprised: string[]; flee?: State['flee']; intro?: string }
export interface Story {
  map: GameMap; title: string; tagline: string;
  /** The campaign's own words for the shared screens: names of the two levels, a long rest, losing, and winning (title and text). */
  words: { levels: [string, string]; slept: string; lost: string; won: [string, string] }; 
  /** What happens when a fight is won, by the fight's id. It is told which monsters died; the others got away. */
  ends: Record<string, (dead: string[]) => void>; npcs: Npc[]; begin(): void; restore(): void;
  things: Thing[]; props(): Prop[]; tick(dt: number): void; gate(u: Unit, x: number, y: number): boolean; /** Floor nobody sets foot on by accident. */ wary?(x: number, y: number): boolean; provoke(foe: Body): void;
  /** Lets the story decide a monster's turn. Returns null to use ordinary tactics. */
  /** Asked again and again while a fight goes on: reinforcements, walls that open, people who change sides. */
  during?(): void;
  tactics?(c: Creature): Command | 'done' | null;
  fled?(b: Body): Pt; danger(): string | null; facts(): string; goals(): string[]; people: Record<string, { face: Face; voice: Voice; /** How they sound when they talk. */ murmur?: VoiceName; /** For the dungeon master: who this is, in a few words. */ role?: string; /** How they take a fright. */ nerve?: Nerve }>;
  /** Which picture a creature of this story has, by its name. */ looks?: Record<string, string>;
  /** What residents may talk about among themselves now. */ chats?(): Dialogue[];
  /** People who come and go, where they come in, and where they head first. */ guests?: Record<string, Guest>; door?: { at: Pt; key?: string }; hall?: Pt;
  /** Why this object can't be broken now, if the story has a reason. */ spare?(key: string): string | null; /** An object just broke. */ smashed?(key: string): void; /** The party makes a racket here. */ loud?(at: Pt): void;
  /** Who a room and what is in it belongs to. */ keeper?(room: string): string | undefined;
  /** How the party can make up for hurting somebody, if they have the means. */ fine?(): { label: string; hint: string; pay(): void } | null;
  /** Where residents can go, and the script each of them follows at this point of the story. */ places?: Place[]; routine?(id: string): Routine | null;
  /** Things the dungeon master may replace. The story needs all the others. */ loose?: string[]; /** Squares that must stay free. */ keep?: Pt[];
  ready(): boolean; reward(): void; /** Things this person might say while working. */ barks?(id: string): string[]; /** Safe squares worth outlining, and small lights on the floor or wall. */ marks(): Pt[]; glows(): (Pt & { r: number; color: string })[];
}
interface Beat { time: number; start?(): void; tick?(k: number): void; end?(): void }
export interface Save { v: 2; battle?: Battle; life?: SavedLife; when: number; place: string; state: State; flags: Record<string, unknown>; gold: number; stash: string[]; notes: string[]; log: Line[]; lead: number; at: { id: string; x: number; y: number; dir: Unit['dir'] }[]; known: number[] }

export const ROLES: Role[] = ['fighter', 'wizard', 'rogue', 'cleric'];
const LOOKS: Record<string, { sprite: string; face: Face }> = {
  'Giant Rat': { sprite: 'giant_rat', face: 9 }, 'Giant Centipede': { sprite: 'giant_centipede', face: 10 }, 'Giant Inferno Spider': { sprite: 'fire_spider', face: 11 }, Rat: { sprite: 'rat', face: 12 },
};
const CONDS: Record<string, string> = { prone: 'Prone', restrained: 'Webbed', poisoned: 'Poisoned', paralyzed: 'Paralysed', unconscious: 'Unconscious', invisible: 'Invisible', grappled: 'Held', blinded: 'Blinded', frightened: 'Frightened', stunned: 'Stunned', charmed: 'Charmed', incapacitated: 'Helpless' };
const BUFFS: Record<string, string> = { bless: 'Blessed', mageArmor: 'Mage Armor', faith: 'Shield of Faith', guidance: 'Guidance', light: 'Light', torch: 'Torch', dodge: 'Dodging', disengage: 'Disengaging', shield: 'Shield', frost: 'Slowed', guided: 'Marked by light', vitality: 'Vitality', enlarge: 'Enlarged', dread: 'Shaken', assisted: 'Distracted' };
/** What flies off when something is hit. */
const CHIPS: Record<Material, [color: string, sound: string]> = { cloth: ['#cbb994', 'rip'], straw: ['#d9bf6a', 'rip'], glass: ['#bfe3ea', 'glass'], clay: ['#c98a5c', 'glass'], wood: ['#b98a54', 'crack'], stone: ['#a9a7b2', 'clang'], metal: ['#ffd99a', 'clang'] };
export const pretty = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const signed = (n: number) => n < 0 ? `− ${-n}` : `+ ${n}`;

export class Game {
  state: State; world: World; story: Story; foes: Body[] = [];
  flags: Record<string, unknown> = {}; gold = 0; stash: string[] = []; notes: string[] = []; log: Line[] = [];
  scene: Scene | null = null; battle: Battle | null = null; over: 'won' | 'lost' | null = null;
  fx: Fx[] = []; shake = 0; time = 0; focus: string | null = null; talking = false;
  /** Whose turn is on show. It runs a little behind the rules while things are still being acted out. */
  turn: string | null = null;
  known: number[] = [];
  /** What the residents do all day. Missing in tests, where they just wander. */
  life: Life | null = null; readonly town: Town; readonly powers = new Powers(this); readonly objects = new Objects(this); readonly hazards = new Hazards(this); readonly hands = new Hands(this); readonly bags = new Bags(this); readonly drinks = new Drinks(this); readonly repairs = new Repairs(this); readonly hiding = new Hiding(this); readonly manners = new Manners(this); readonly built: Builder;
  /** Set by the page: something people nearby would notice, from 1 (a small thing) to 5 (blood on the floor). */
  observe: (kind: string, data: unknown) => void = () => {};
  /** Says how the pictures are coming along, if somebody keeps track. */ gallery?: () => string;
  witness: (weight: number, what: string) => void = () => {};
  options = { instant: false, pace: 1, /** How long words stay on screen: 2 is twice as long as usual. */ linger: 1, autoReact: true, /** When a hero's turn ends by itself. */ autoEnd: 'never' as 'never' | 'nothing' | 'steps', auto: new Set<string>() };
  /** The hero with nothing left to do, and for how long the player has been able to see that. */
  private spent = { state: null as State | null, left: 'acts' as ReturnType<typeof leftover>, time: 0 };
  /** Set by the page. */
  heard: (sound: string) => void = () => {}; saved: (why: string) => void = () => {}; spoke: (text: string) => void = () => {};
  private beats: Beat[] = []; private beatAge = -1; private pause = 0; private clock = 0; private queue: Command[] = []; private retry: Save | null = null;

  constructor(make: (g: Game) => Story, seed = Date.now() & 0x7fffffff, load?: Save) {
    this.state = encounter(ROLES.map(r => hero(r, { x: 0, y: 0 })), { width: 1, height: 1, light: 'dark', tiles: {}, edges: {} }, seed);
    const story = this.story = make(this); this.state.board = story.map.board;
    this.world = new World(() => this.state.board, ROLES.map((r, i) => this.body(this.state.creatures[r], { x: 0, y: 0 }, r, i)), story.npcs, this.random);
    this.world.keepClear = (x, y) => this.story.things.some(t => t.at.some(p => p.x === x && p.y === y));
    this.world.gate = (u, x, y) => story.gate(u, x, y); this.world.wary = (x, y) => story.wary?.(x, y) ?? false; this.world.able = u => !this.party.find(b => b.id === u.id)!.down;
    this.town = new Town(this); this.built = new Builder(this); this.world.orders = (n, dt) => this.town.obey(n, dt);
    if (load) this.restore(load); else story.begin();
  }
  /** Chance that has nothing to do with the rules, such as where a worker wanders. */
  random = () => Math.random();

  get party() { return this.world.party as Body[]; }
  get leader() { return this.world.leader as Body; }
  get bodies() { return [...this.party, ...this.foes]; }
  get fighting() { return this.state.order.length > 0; }
  get acting() { return this.beats.length > 0; }
  get room(): string | null { return this.roomAt(this.leader); }
  roomAt(p: Pt): string | null { return this.story.map.rooms[Math.floor(p.y) * this.story.map.w + Math.floor(p.x)] ?? null; }
  /** What there is to do: the story's own goals, and those the dungeon master added. */
  goals() { return [...this.story.goals(), ...(this.flags.goals as { text: string; done: boolean }[] | undefined ?? []).map(t => `${t.done ? '✓ ' : ''}${t.text}`)]; }
  find(id: string) { return this.bodies.find(b => b.id === id); }
  /** "The Wizard" for heroes without a name of their own, or just the name. */
  The(id: string) { const n = this.name(id); return ROLES.includes(id as Role) && n === pretty(id) ? `The ${n}` : n; }
  the(id: string) { return this.The(id).replace(/^The /, 'the '); }
  /** Names the heroes. An empty name keeps the class name. */
  christen(names: Record<string, string>) { const kept: Record<string, string> = {}; for (const r of ROLES) { const n = (names[r] ?? '').replace(/[^\p{L}\p{M}\d' .-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16); if (n) kept[r] = n; } this.flags.names = kept; this.sync(); }
  /** An optional kindness that is not in the rules: six more hit points for everyone. */
  gentle() { if (this.flags.gentle) return; this.flags.gentle = true; for (const r of ROLES) this.edit(r, c => { c.maxHp += 6; c.hp += 6; }); }
  name(id: string) { return isObject(id) ? this.objects.the(id) : this.find(id)?.name ?? this.state.creatures[id]?.name ?? id; }
  /** The hero whose orders the player gives now, or null while others act. */
  get mine(): string | null {
    if (!this.fighting || this.acting || this.scene || this.state.pending || this.queue.length) return null;
    const id = current(this.state)!, c = this.state.creatures[id]; return c?.type === 'hero' && c.team === 'party' && c.hp > 0 && !c.surprised && !this.options.auto.has(id) && !this.helpless(c) ? id : null;
  }
  private helpless(c: Creature) { return c.effects.some(e => ['unconscious', 'paralyzed', 'stunned', 'incapacitated'].includes(e.condition ?? '')); }

  private body(c: Creature, at: Pt, sprite: string, face: Face): Body {
    const b: Body = { ...unit(c.id, sprite, at), name: c.type === 'hero' ? pretty(c.id) : c.name, team: c.team, face, hp: 0, maxHp: 0, dead: false, down: false, hidden: false, big: c.size === 'large', tiny: c.size === 'tiny', conds: [], fade: 1 };
    this.show(b, c); return b;
  }
  private show(b: Body, c: Creature) {
    if (c.type === 'hero') b.name = (this.flags?.names as Record<string, string> | undefined)?.[c.id] ?? pretty(c.id);
    b.team = c.team; b.hp = c.hp; b.maxHp = c.maxHp; b.dead = c.dead; b.down = !c.hp || c.effects.some(e => e.condition === 'unconscious'); b.hidden = c.hidden > 0 || (c.type === 'hero' && !!this.flags?.hidden && !b.down);
    b.conds = [...new Set([...c.effects.flatMap(e => e.condition && !(e.condition === 'prone' && b.down) ? [e.name === 'sleep' ? 'Asleep' : e.name === 'ruling restrained' ? 'Pinned' : CONDS[e.condition]] : []), ...c.effects.flatMap(e => BUFFS[e.name] ? [BUFFS[e.name]] : []),
      ...(c.surprised && this.fighting ? ['Surprised'] : []), ...(dying(c) && c.type === 'hero' ? [c.stable ? 'Stable' : `Dying (${c.successes}✓ ${c.failures}✗)`] : [])].filter(Boolean))];
  }
  /** Makes what is shown match the rules exactly. */
  sync() {
    for (const b of this.party) this.show(b, this.state.creatures[b.id]);
    this.foes = this.foes.filter(b => this.state.creatures[b.id]);
    for (const c of Object.values(this.state.creatures)) {
      if (c.type === 'hero') continue;
      if (c.type === 'object') continue;
      let b = this.foes.find(f => f.id === c.id);
      if (!b) { const own = pictureOf(slug(c.name) || 'stranger'), look = this.town.look(c.id) ?? LOOKS[c.name] ?? (this.story.looks?.[c.name] ? { sprite: this.story.looks[c.name], face: this.story.looks[c.name] } : { sprite: own, face: own }); if (!standing(look.sprite)) this.observe('wanted', { name: look.sprite, kind: 'person', title: c.name, about: `A creature the heroes fight${c.size && c.size !== 'medium' ? `, of ${c.size} size` : ''}.` } satisfies Wanted); this.foes.push(b = this.body(c, this.spot(c), look.sprite, look.face)); }
      this.show(b, c);
    }
    if (this.fighting) this.turn = current(this.state) ?? null; else this.turn = null;
  }
  private spot(c: Creature, p: Point = c.pos): Pt { const n = c.size === 'large' ? 1 : 0.5; return { x: p.x + n, y: p.y + n }; }

  // ---- Words ----
  say(kind: LogKind, text: string, who?: string) { this.observe('log', { kind, text, who }); this.log.push({ kind, text, who, at: Date.now() }); if (this.log.length > 300) this.log.shift(); }
  /** The dungeon master describes something. */
  tell(text: string) { this.say('dm', text); this.spoke(text); }
  note(text: string) { if (!this.notes.includes(text)) { this.notes.push(text); this.heard('note'); } }
  float(p: Pt, text: string, color = '#fff', life = 1.3) { if (!this.options.instant) this.fx.push({ kind: 'text', x: p.x, y: p.y - 1.4, text, color, age: 0, life }); }
  /** How well the party hears somebody: 1 is every word, 0 is only a murmur. Sharp ears near the leader help. */
  hears(p: Pt): number {
    const L = this.leader; if (this.roomAt(p) !== this.room) return 0; const ears = this.party.filter(b => !b.down && dist(b, L) < 4).map(b => this.passive(b.id, 'perception')), clear = 2.8 + Math.max(0, Math.min(1.8, (Math.max(10, ...ears) - 10) * 0.35));
    return Math.max(0, Math.min(1, 1 - (dist(p, L) - clear) / 4));
  }
  /** Words above someone's head. They only count as heard once the party is close enough, unless they are meant for the party. */
  bubble(id: string, text: string, loud = false) {
    const n = this.world.npcs.find(n => n.id === id); if (!n) return; this.fx = this.fx.filter(f => f.kind !== 'bubble' || f.look !== id); loud &&= this.roomAt(n) === this.room; const clear = loud ? 1 : this.hears(n), got = clear >= 1;
    this.observe('speech', { id, text, loud });
    this.fx.push({ kind: 'bubble', x: 0, y: 0, look: id, text, color: '#fff', age: 0, life: (2.6 + text.length * 0.062) * this.options.linger, loud, got }); if (got) this.say('say', text, n.name); this.heard(`voice:${id}:${clear.toFixed(2)}`);
  }
  ask(scene: Scene) {
    const wrap = (c: Choice): Choice => ({ ...c, run: () => { if (this.scene !== shown) return; this.scene = null; c.run(); } });
    const shown: Scene = { ...scene, choices: scene.choices.map(wrap) }; this.world.halt(); this.scene = shown; this.heard('page');
  }

  // ---- Rules ----
  private board() { return this.state.board; }
  /** Admin-level changes: the story and the player's own admin commands. */
  edit(id: string, change: (c: Creature) => void) {
    const c = structuredClone(this.state.creatures[id]); if (!c) return; change(c);
    const r = applyAdmin(this.state, { field: 'creature', id, value: c }); if (r.ok) { this.state = r.state; if (!this.acting) this.sync(); }
  }
  remove(id: string) { const r = applyAdmin(this.state, { field: 'creature', id, value: null }); if (r.ok) this.state = r.state; this.foes = this.foes.filter(f => f.id !== id); }
  door(key: string, open: boolean) { this.observe('door',{key,open}); const e = this.state.board.edges![key]; if (e?.kind === 'door' && e.open !== open) { this.state = { ...this.state, board: { ...this.state.board, edges: { ...this.state.board.edges, [key]: { kind: 'door', open } } } }; this.heard('door'); } }
  /** One ability check by one hero, shown in the log. */
  check(id: string, stat: Check, dc: number, o: { advantage?: boolean; disadvantage?: boolean; save?: boolean; quiet?: boolean } = {}): { ok: boolean; total: number; die: number } {
    if (this.fighting) return { ok: false, total: 0, die: 0 };
    const c = this.state.creatures[id], guidance = !o.save && !!effect(c, 'guidance');
    const r = apply(this.state, { type: o.save ? 'save' : 'check', actor: id, stat, dc, ...(o.advantage ? { advantage: true } : {}), ...(o.disadvantage ? { disadvantage: true } : {}), ...(guidance ? { guidance: true } : {}) });
    if (!r.ok) return { ok: false, total: 0, die: 0 };
    this.state = r.state; const roll = r.events.filter(e => e.type === 'roll').at(-1)!; if (roll.type !== 'roll') return { ok: false, total: 0, die: 0 };
    const ok = roll.outcome === 'success';
    if (!o.quiet) { this.say('roll', `${this.name(id)}: ${pretty(stat)} ${o.save ? 'save' : 'check'}, ${this.sum(roll)} against ${dc}. ${ok ? 'Success.' : 'Failed.'}`); this.float(this.find(id)!, `${roll.total}`, ok ? '#9be68f' : '#f08a78'); this.heard(ok ? 'good' : 'fail'); }
    return { ok, total: roll.total, die: roll.dice.filter(d => d.kept && d.sides === 20).at(-1)?.value ?? 0 };
  }
  /** Everyone tries, and the group succeeds if at least half do. */
  group(stat: Check, dc: number) { const able = this.party.filter(b => !b.down), n = able.filter(b => this.check(b.id, stat, dc).ok).length; return n * 2 >= able.length; }
  private sum(r: Extract<Event, { type: 'roll' }>) {
    const kept = r.dice.filter(d => d.kept).reduce((n, d) => n + d.value, 0), mods = r.modifiers.reduce((n, m) => n + m.value, 0);
    const edge = r.advantages.length && !r.disadvantages.length ? ` (advantage: ${r.advantages.join(', ')})` : r.disadvantages.length && !r.advantages.length ? ` (disadvantage: ${r.disadvantages.join(', ')})` : '';
    return `${kept}${mods ? ` ${signed(mods)}` : ''} = ${r.total}${edge}`;
  }
  hurt(id: string, n: number, type: string) {
    const c = this.state.creatures[id]; if (!n || c.dead) return;
    this.edit(id, c => {
      const over = Math.max(0, n - c.temp) - c.hp; c.temp = Math.max(0, c.temp - n); c.hp = Math.max(0, -over);
      if (!c.hp) { if (over >= c.maxHp) c.dead = true; else { c.effects = c.effects.filter(e => e.name !== 'dying'); c.effects.push({ name: 'dying', source: id, condition: 'unconscious' }, { name: 'prone', source: id, condition: 'prone' }); } }
    });
    this.float(this.find(id)!, `−${n}`, '#ff7a66'); this.shake = 0.25; this.heard('hurt'); this.say('bad', `${this.name(id)} takes ${n} ${type} damage${this.state.creatures[id].hp ? '' : ' and falls'}.`);
    if (this.state.creatures[this.leader.id].hp <= 0) { const up = this.party.findIndex(b => !b.down); if (up >= 0) this.world.setLeader(up); }
    if (this.party.every(b => b.down)) this.defeat();
  }
  roll(n: number, sides: number) { let t = 0; for (let i = 0; i < n; i++) t += 1 + Math.floor(this.random() * sides); return t; }

  /** A command from the player. Returns why it can't be done, or null when it worked. */
  /** Outside a fight, everyone counts as standing next to each other. */
  together(): State { const pos = square(this.leader); return { ...this.state, creatures: Object.fromEntries(Object.entries(this.state.creatures).map(([k, c]) => [k, c.type === 'hero' ? { ...c, pos } : c])) }; }
  command(cmd: Command, then: Command[] = []): string | null {
    if (this.fighting && this.mine !== cmd.actor) return 'Wait for your turn';
    if (this.bags.carried[cmd.actor] && (cmd.type === 'cast' || (cmd.type === 'attack' && cmd.attack !== 'thrown'))) this.bags.release(cmd.actor);
    if (!this.fighting) { this.gather(cmd); if (cmd.type === 'attack' || cmd.type === 'cast') this.hiding.leave(); }
    const why = this.run(cmd); if (!why) this.queue = then; return why;
  }
  /** Outside a fight nobody needs to count squares to hand over a potion. */
  private gather(cmd: Command) {
    const at = square(this.leader), ids = new Set([cmd.actor, ...('targets' in cmd ? cmd.targets : []), ...('target' in cmd && cmd.target ? [cmd.target] : [])]);
    for (const id of ids) if (this.state.creatures[id]?.type === 'hero') this.state = { ...this.state, creatures: { ...this.state.creatures, [id]: { ...this.state.creatures[id], pos: at } } };
  }
  run(cmd: Command): string | null {
    const result=this.resolve(cmd)
    return result.ok ? null : plainly(result.reason.message)
  }

  /** Everything the last command or ruling brought about. */ happened: Event[] = [];
  resolve(cmd: Command) {
    // Objects are only part of the rules while somebody is hitting them.
    const hit = ('targets' in cmd ? cmd.targets : 'target' in cmd && cmd.target ? [cmd.target] : []).filter(isObject), held = cmd.type === 'attack' && cmd.attack === 'thrown' ? this.hands.held : null, item = held && (this.objects.get(held.id) ?? this.bags.held(held.actor)), ready = item ? armed(this.state, cmd.actor, item) : this.state, staged = hit.length ? this.objects.stage(ready, hit, cmd.actor) : ready;
    if (typeof staged === 'string') return { ok: false as const, reason: { code: 'OBJECT', message: staged } };
    const before = staged, r = apply(before, cmd); this.observe('rules', { cmd, ...(r.ok ? { events: r.events } : { error: r.reason }) });
    if (!r.ok) return r; this.happened = r.events;
    if (hit.length) { const after = this.objects.unstage(r.state, hit); this.state = after.state; for (const k of after.broke) this.breaking.add(k); } else this.state = r.state;
    if (held) { const { thrown: _, ...inventory } = this.state.creatures[cmd.actor].inventory, { thrown: __, ...attacks } = this.state.creatures[cmd.actor].attacks; this.state = { ...this.state, creatures: { ...this.state.creatures, [cmd.actor]: { ...this.state.creatures[cmd.actor], inventory, attacks } } }; }
    const at = held && { ...before.creatures[held.target].pos }; this.act(cmd, r.events, before);
    if (held) { this.hands.held = null; this.hands.fly(held.id, this.find(held.actor)!, at!, true); }
    if (cmd.type === 'improvise' || cmd.type === 'handle') { const t = this.hands.trick, roll = r.events.filter(e => e.type === 'roll').at(-1), ok = cmd.type === 'handle' || !cmd.stat || (roll?.type === 'roll' && roll.outcome === 'success'); this.hands.trick = null; if (t?.actor === cmd.actor && t.what === cmd.what) this.beat({ time: 0.25, end: () => t.run(ok) }); }
    if (this.options.instant) this.drain();
    return r;
  }
  /** What the dungeon master decides when no rule has a name for it: a roll, harm or a condition. The rules work out what it does. Returns why not, or the events. */
  rule(r: Ruling): string | Event[] {
    const before = this.state, result = ruling(before, r); this.observe('rules', { ruling: r, ...(result.ok ? { events: result.events } : { error: result.reason }) });
    if (!result.ok) return plainly(result.reason.message);
    this.happened = result.events; this.state = result.state; this.act({ type: 'improvise', actor: r.target, what: '' }, result.events, before); if (this.options.instant) this.drain(); return result.events;
  }
  /** Does something once everything being acted out now is over. */
  later(time: number, start: () => void, end?: () => void) { this.beat({ time, start, ...(end ? { end } : {}) }); if (this.options.instant) this.drain(); }
  /** Whether somebody stands on this square. */
  covers(b: Body | undefined, p: Pt) { if (!b) return false; if (!b.big) { const s = square(b); return s.x === p.x && s.y === p.y; } return p.x >= Math.round(b.x) - 1 && p.x <= Math.round(b.x) && p.y >= Math.round(b.y) - 1 && p.y <= Math.round(b.y); }
  private drain() { while (this.beats.length) { const b = this.beats.shift()!; b.start?.(); b.tick?.(1); b.end?.(); } this.beatAge = -1; this.fx = []; this.shake = 0; }

  // ---- Breaking things ----
  /** Broken by the rules, but still standing on the screen. */
  private breaking = new Set<string>(); private smashing: { id: string; wait: number; blows: number } | null = null;
  /** The moment it goes to pieces. */
  crumble(key: string) {
    if (!this.breaking.delete(key)) return; const o = this.objects.get(key); if (!o) return; const lit = this.objects.marked(key).fire || o.kind.light, pool = this.objects.pool(o), inside = this.objects.inside({ ...o, broken: false }); this.objects.mark(key, { fire: undefined }); this.built.shatter(key); if (inside.length) this.bags.scatter(o, inside, !!this.objects.marked(key).burnt);
    if (pool) this.hazards.spill(o.squares, pool.of, pool.n); if (lit) for (const s of o.squares) this.hazards.kindle(s); this.hazards.paint();
    if (this.smashing?.id === key) this.smashing = null; this.observe('object', { id: key, name: o.kind.name, broken: true }); this.story.smashed?.(key);
  }
  /** Breaks something at once, without a blow, for the dungeon master. */
  wreck(key: string) { const o = this.objects.get(key); if (!o || o.broken) return; this.objects.mark(key, { hp: 0 }); this.breaking.add(key); this.heard(CHIPS[o.kind.of][1]); this.heard('smash'); if (!this.options.instant) this.fx.push({ kind: 'burst', x: o.at.x, y: o.at.y - 0.4, color: CHIPS[o.kind.of][0], age: 0, life: 0.5 }); this.crumble(key); }
  look(id: string): string | null { const o = this.objects.get(id); if (!o) return 'There is nothing like that here';
    const tale = this.fighting || this.acting || this.scene || o.broken ? undefined : this.story.things.find(t => t.plain && (t.show?.() ?? true) && t.at.some(p => o.squares.some(s => s.x === p.x && s.y === p.y))); if (tale && this.use(tale)) return null;
    this.say('info', `${o.name}. ${o.about}`); this.observe('object', { id: o.id, name: o.kind.name, look: true }); return null; }
  /** The best thing in this hero's hands for hitting something that doesn't hit back. */
  private club(c: Creature) { const worth = ([k, w]: [string, Creature['attacks'][string]]) => w.dice.n * ((w.versatile && !c.shield ? w.versatile : w.dice.sides) + 1) / 2 + (k === 'staff' ? 0 : 0.1); return Object.entries(c.attacks).filter(([, w]) => !w.range || w.thrown).sort((a, b) => worth(b) - worth(a))[0]; }
  /** The leader walks up to something and hits it until it breaks. In a fight it is one attack. Returns why not, or null. */
  smash(id: string): string | null {
    const o = this.objects.get(id); if (!o) return 'There is nothing like that here'; const why = this.objects.spared(o); if (why) return why; if (this.smashing?.id === o.id) return null;
    if (this.fighting) { const me = this.mine; if (!me) return 'Wait for your turn'; const s = this.objects.stage(this.state, [targetOf(o.id)], me); if (typeof s === 'string') return s;
      const a = mainAttack(s, me, targetOf(o.id)), p = a && plan(s, me, a, targetOf(o.id)); if (!a || !p) return 'Out of reach'; const hit = a.make([targetOf(o.id)]); return p.path.length ? this.command({ type: 'move', actor: me, path: p.path }, [hit]) : this.command(hit); }
    return this.goTo(o, () => { this.smashing = { id: o.id, wait: 0, blows: 0 }; });
  }
  /** The squares an object can be reached from. */
  sides(o: Item): Pt[] {
    // A door is hit from the square in front of it. Everything else from beside it, or from on top if there is no other way.
    const own = o.squares.filter(p => this.world.open(p.x, p.y)), next = o.edge ? [] : o.squares.flatMap(p => this.world.beside(p.x, p.y)).filter(p => !o.squares.some(q => q.x === p.x && q.y === p.y)); return next.length && !o.prop?.wall && !o.prop?.flat ? next : [...own, ...next];
  }
  /** The leader walks up to an object and does something. Returns why not, or null. */
  goTo(o: { at: Pt } | Item, go: () => void, spots = 'squares' in o ? this.sides(o) : []): string | null {
    if (this.acting || this.scene || this.over) return 'Not now'; if (this.leader.down) return 'Nobody is up to it'; this.smashing = null; const here = square(this.leader); if (!spots.length) return 'There is no way to get at it';
    if (spots.some(p => p.x === here.x && p.y === here.y)) { this.world.halt(); this.world.face(this.leader, o.at.x - this.leader.x, o.at.y - this.leader.y); go(); return null; }
    return this.world.approach(spots, o.at, go) ? null : 'There is no way to get at it';
  }
  private smashTick(dt: number) {
    const job = this.smashing, L = this.leader; if (!job || this.acting || (job.wait -= dt) > 0) return; const o = this.objects.get(job.id), c = this.state.creatures[L.id];
    if (!o || this.objects.spared(o) || L.down || !c) { this.smashing = null; return; } const best = this.club(c); if (!best) { this.smashing = null; return; }
    if (!job.blows++) { this.observe('object', { id: o.id, name: o.kind.name, by: L.id, attacked: true }); this.witness(2, `${this.name(L.id)} starts hacking at ${this.objects.the(o.id)}.`); this.manners.saw('hack', o); }
    const why = this.command({ type: 'attack', actor: L.id, target: targetOf(o.id), attack: best[0], ...(best[1].versatile && !c.shield ? { twoHands: true } : {}) }); if (why) { this.smashing = null; this.say('info', why.endsWith('.') ? why : `${why}.`); return; }
    job.wait = 0.25; if (job.blows > 40) this.smashing = null;
    if (this.objects.get(job.id)?.broken) { this.witness(3, `${this.name(L.id)} smashes ${this.objects.the(o.id)} to pieces.`); this.manners.saw('break', o); }
    this.story.loud?.({ x: L.x, y: L.y });
  }
  get busy() { return !!this.smashing; }

  // ---- Fights ----
  /** Puts creatures into the world without starting a fight. */
  place(list: Creature[]) { this.state = { ...this.state, creatures: { ...this.state.creatures, ...Object.fromEntries(list.map(c => [c.id, c])) } }; this.sync(); }
  /** Heroes stand on the nearest free square of their own. */
  private settle() {
    const taken = new Set(Object.values(this.state.creatures).filter(c => c.type !== 'hero' && !c.dead).flatMap(c => c.size === 'large' ? [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => `${c.pos.x + x},${c.pos.y + y}`) : [`${c.pos.x},${c.pos.y}`]));
    for (const b of [this.leader, ...this.party.filter(p => p !== this.leader)]) {
      const from = square(b), todo = [from], seen = new Set([`${from.x},${from.y}`]); let at = from;
      while (todo.length) {
        const p = todo.shift()!; if (this.world.open(p.x, p.y) && !taken.has(`${p.x},${p.y}`) && !this.gated(b, p)) { at = p; break; }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const k = `${p.x + dx},${p.y + dy}`; if (!seen.has(k) && this.world.steps(p.x, p.y, dx, dy)) { seen.add(k); todo.push({ x: p.x + dx, y: p.y + dy }); } }
      }
      taken.add(`${at.x},${at.y}`); b.path = []; this.state = { ...this.state, creatures: { ...this.state.creatures, [b.id]: { ...this.state.creatures[b.id], pos: at } } };
    }
  }
  private gated(b: Body, p: Pt) { const at = square(b); return (p.x !== at.x || p.y !== at.y) && !this.story.gate(b, p.x, p.y); }
  fight(battle: Battle) {
    this.observe('fight', battle);
    this.life?.fight();
    if (this.fighting) return;
    this.smashing = null; this.world.reset();
    const ambush = this.hiding.ambush(); if (ambush?.surprised.length) battle = { ...battle, surprised: [...new Set([...battle.surprised, ...ambush.surprised])] };
    this.settle(); this.battle = battle; this.queue = []; this.fx = [];
    const starter = this.party.find(b => !b.down); if (!starter) return;
    this.state = { ...this.state, ...(battle.flee ? { flee: battle.flee } : {}) }; if (!battle.flee) delete this.state.flee;
    delete this.state.outcome;
    for (const b of this.party) { const to = this.spot(this.state.creatures[b.id]); this.beat({ time: 0, start: () => this.slide(b, to) }); }
    if (battle.intro) this.tell(battle.intro);
    this.heard('fight');
    const why = this.run({ type: 'start', actor: starter.id, surprised: battle.surprised.filter(id => this.state.creatures[id] && !this.state.creatures[id].dead) });
    if (why) { this.battle = null; throw new Error(`fight did not start: ${why}`); }
    if (ambush) for (const [id, n] of Object.entries(ambush.scores)) if (Object.values(this.state.creatures).every(f => f.type === 'hero' || f.type === 'object' || f.dead || passive(f, 'perception') < n)) this.edit(id, c => { c.hidden = Math.max(1, n); });
  }
  private slide(b: Body, to: Pt) { b.path = []; if (this.options.instant) { b.x = to.x; b.y = to.y; return; } this.sliding.set(b, to); }
  private sliding = new Map<Body, Pt>();

  private beat(b: Beat) { this.beats.push(b); }
  /** Turns what the rules decided into something to watch. */
  private act(cmd: Command, events: Event[], before: State) {
    const s = this.state, fight = !!before.order.length || events.some(e => e.type === 'change' && e.label === 'turn');
    const line = (kind: LogKind, text: string) => this.beat({ time: 0, start: () => this.say(kind, text) });
    const at = (id: string): Pt => this.find(id) ?? (before.creatures[id] ? this.spot(before.creatures[id]) : { x: 0, y: 0 });
    const hp = new Map<string, number>(); const health = (id: string) => hp.get(id) ?? before.creatures[id]?.hp ?? 0;
    const wait = (t: number) => this.beat({ time: t });
    let far = cmd.type !== 'attack', swing: { from: string; to: string; key: string } | null = null, shown = false;
    const strike = (from: string, to: string, look: string, ranged: boolean) => {
      if (ranged) this.beat({ time: 0.26, start: () => { this.turnTo(from, at(to)); const a = at(from), b = at(to); this.fx.push({ kind: 'shot', x: a.x, y: a.y - 0.8, tx: b.x, ty: b.y - 0.7, color: '#fff', age: 0, life: 0.26 / this.options.pace, look }); this.heard(look === 'arrow' ? 'bow' : look === 'web' ? 'web' : 'cast'); } });
      else { let ox = 0, oy = 0; this.beat({ time: 0.26, start: () => { this.turnTo(from, at(to)); const f = this.find(from); if (f) { ox = f.x; oy = f.y; } this.heard(this.find(from)?.team === 'party' ? 'swing' : 'bite'); },
        tick: k => { const f = this.find(from); if (!f) return; const b = at(to), d = Math.hypot(b.x - ox, b.y - oy) || 1, n = Math.sin(k * Math.PI) * 0.42; f.x = ox + (b.x - ox) / d * n; f.y = oy + (b.y - oy) / d * n; }, end: () => { const f = this.find(from); if (f) { f.x = ox; f.y = oy; } } }); }
    };
    for (const e of events) {
      if (e.type === 'admin') continue;
      const id = e.actor, who = this.name(id).replace(/^./, c => c.toUpperCase()), hero = before.creatures[id]?.type === 'hero' || s.creatures[id]?.type === 'hero';
      if (e.type === 'roll') {
        const l = e.label;
        if (l === 'check dex' && events.some(x => x.type === 'change' && x.label === 'turn') && cmd.type === 'start') continue;   // initiative is shown as the turn order
        if (['hit', 'miss', 'critical', 'pending Shield'].includes(e.outcome)) {
          const to = swing?.to ?? ('targets' in cmd ? cmd.targets[0] : 'target' in cmd ? cmd.target! : id), spell = l in SPELL_NAMES, w = swing ? before.creatures[id]?.attacks[swing.key] : undefined;
          far = spell || (!!w?.range && (!w.thrown || distance(before.creatures[id], before.creatures[to] ?? s.creatures[to]) > 5));
          strike(id, to, spell ? l : w?.web ? 'web' : swing?.key === 'thrown' && this.hands.held ? `prop:${(this.objects.get(this.hands.held.id) ?? this.bags.held(this.hands.held.actor))?.prop?.sprite}` : w?.thrown ? 'axe' : 'arrow', far); shown = true;
          const what = spell ? SPELL_NAMES[l] : l, hit = e.outcome !== 'miss';
          line(hit === hero ? 'good' : 'roll', `${who}: ${what} against ${this.name(to)}, ${this.sum(e)} against AC ${e.target}. ${e.outcome === 'critical' ? 'Critical hit!' : e.outcome === 'miss' ? 'Miss.' : 'Hit.'}`);
          if (!hit) this.beat({ time: 0.3, start: () => { this.float(at(to), 'Miss', '#c9ccda'); this.heard('miss'); } });
          else if (e.outcome === 'critical') this.beat({ time: 0.1, start: () => { this.float({ x: at(to).x, y: at(to).y - 0.5 }, 'Critical!', '#ffd678'); this.shake = 0.3; } });
          swing = null;
        } else if (l.startsWith('save ') || l.startsWith('check ') || l === 'death save') {
          const ok = e.outcome === 'success', stat = pretty(l.replace(/^(save|check) /, ''));
          line(ok ? 'good' : 'roll', `${who}: ${l === 'death save' ? 'death save' : `${stat} ${l.startsWith('save') ? 'save' : 'check'}`}, ${this.sum(e)}${e.target === null ? '' : ` against ${e.target}. ${ok ? 'Success.' : 'Failed.'}`}`);
          if (l === 'death save') this.beat({ time: 0.7, start: () => { this.focus = id; this.float(at(id), ok ? 'Holds on' : 'Slipping away', ok ? '#9be68f' : '#f08a78'); this.heard(ok ? 'good' : 'fail'); } });
        } else if (l === 'sleep') line('info', `Sleep reaches ${e.total} hit points of creatures.`);
        continue;
      }
      const v = e.value, l = e.label;
      if (l.startsWith('attack ')) { swing = { from: id, to: String(v), key: l.slice(7) }; continue; }
      if (l === 'cast') {
        const c = 'spell' in cmd ? cmd : null, key = String(v); line('info', `${who} casts ${SPELL_NAMES[key] ?? key}.`);
        const kind = before.creatures[id]?.spells[key]?.effect;
        if (c && kind === 'missile') for (const t of c.targets) strike(id, t, 'magicMissile', true);
        else if (c && kind === 'save') { strike(id, c.targets[0], 'sacredFlame', true); }
        else if (c && kind !== 'attack') { const marks = c.at ? [centre(c.at.x, c.at.y)] : c.targets.map(t => at(t)); this.beat({ time: 0.45, start: () => { for (const p of marks) this.fx.push({ kind: 'ring', x: p.x, y: p.y, color: key === 'sleep' ? '#c9a8ff' : kind === 'heal' ? '#8df08a' : '#ffe08a', age: 0, life: 0.7, tx: c.at ? 4.5 : 0.9 }); this.heard(kind === 'heal' ? 'heal' : 'cast'); } }); }
        continue;
      }
      if (l === 'move') {
        const [x, y] = String(v).split(',').map(Number), c = s.creatures[id] ?? before.creatures[id], to = this.spot(c, { x, y }); let from: Pt;
        this.beat({ time: 0.15, start: () => { const b = this.find(id); if (!b) return; from = { x: b.x, y: b.y }; this.turnTo(id, to); if (!b.hidden || b.team === 'party') this.focus = id; },
          tick: k => { const b = this.find(id); if (!b) return; b.x = from.x + (to.x - from.x) * k; b.y = from.y + (to.y - from.y) * k; b.walked += 0.06; b.moving = true; }, end: () => { const b = this.find(id); if (b) b.moving = false; this.heard('step'); } });
      } else if (l.endsWith(' damage')) {
        const n = Number(v), left = Math.max(0, health(id) - Math.max(0, n - (before.creatures[id]?.temp ?? 0))), kind = l.replace(' damage', ''); hp.set(id, left);
        const object = (before.creatures[id] ?? s.creatures[id])?.type === 'object', target = object ? (before.creatures[id] ?? s.creatures[id])!.webTarget ?? id : id, chips = isObject(id) ? CHIPS[this.objects.get(id)!.kind.of] : null;
        this.beat({ time: 0.34, start: () => { const b = this.find(id), p = at(target); if (b && !object) b.hp = left; this.float(p, `−${n}`, kind === 'fire' ? '#ffac5a' : kind === 'poison' ? '#a8e06a' : kind === 'cold' ? '#a5e0ff' : '#ff7a66'); this.fx.push({ kind: 'burst', x: p.x, y: p.y - 0.6, color: kind === 'fire' ? '#ff9a40' : kind === 'cold' ? '#a5e0ff' : kind === 'radiant' ? '#ffe08a' : kind === 'force' ? '#c890ff' : kind === 'poison' ? '#a8e06a' : chips?.[0] ?? '#d8403c', age: 0, life: 0.35 }); this.heard(hero ? 'hurt' : chips?.[1] ?? 'hit'); if (hero) this.shake = Math.max(this.shake, 0.2); } });
        line(hero ? 'bad' : 'good', isObject(id) ? this.objects.says(id.slice(4), `takes ${n} ${kind} damage.`, `take ${n} ${kind} damage.`) : `${who} takes ${n} ${kind} damage.`); if (kind === 'fire' && isObject(id)) this.beat({ time: 0, start: () => { if (this.objects.marked(id.slice(4)).hp) this.hazards.ignite(id.slice(4)); else this.objects.mark(id.slice(4), { burnt: true }); } });
      } else if (l === 'healed') {
        if (Number(v) > 0) { hp.set(id, health(id) + Number(v)); this.beat({ time: 0.5, start: () => { const b = this.find(id); if (b) { b.hp = health(id); b.down = false; } this.float(at(id), `+${v}`, '#8df08a'); this.fx.push({ kind: 'ring', x: at(id).x, y: at(id).y, tx: 0.9, color: '#8df08a', age: 0, life: 0.6 }); this.heard('heal'); } }); line('good', `${who} regains ${v} hit points.`); }
      } else if (l === 'died' && isObject(id)) {
        this.beat({ time: 0.2, start: () => { this.heard('smash'); this.crumble(id.slice(4)); } }); line('good', this.objects.says(id.slice(4), 'breaks apart.', 'break apart.'));
      } else if (l === 'died') {
        this.beat({ time: 0.45, start: () => { const b = this.find(id); if (b) { b.dead = true; b.down = true; } this.heard(hero ? 'fall' : 'die'); } }); line(hero ? 'bad' : 'good', hero ? `${who} is dead.` : this.town.spares(id, far) ? `${who} goes down, out cold.` : `${who} dies.`);
      } else if (l === 'fled') {
        const b = this.find(id); if (b) { const goal = this.story.fled?.(b) ?? b, path = this.world.route(b, goal) ?? [goal]; let k0 = 0;
          this.beat({ time: 0.09 * path.length + 0.2, start: () => { b.moving = true; this.focus = id; }, tick: k => { const n = Math.min(path.length - 1, Math.floor(k * path.length)); if (n >= k0 && path[n]) { this.turnTo(id, path[n]); b.x += (path[n].x - b.x) * 0.5; b.y += (path[n].y - b.y) * 0.5; k0 = n; } b.walked += 0.05; }, end: () => { b.fade = 0; b.gone = true; } }); }
        line('info', `${who} flees.`);
      } else if (l === 'turn') {
        if (!s.creatures[id]) continue;
        this.beat({ time: hero ? 0.35 : 0.2, start: () => { this.turn = id; const b = this.find(id); if (b && (!b.hidden || hero)) this.focus = id; this.syncConds(); if (hero && s.creatures[id].hp) this.heard('turn'); } });
      } else if (l === 'revealed' || l === 'found') { line('info', `${who} is spotted.`); this.beat({ time: 0.3, start: () => { const b = this.find(id); if (b) b.hidden = false; this.float(at(id), 'Spotted!', '#ffd678'); } }); }
      else if (l === 'stabilized') { line('good', `${who} is stable.`); this.beat({ time: 0.3, start: () => this.float(at(id), 'Stable', '#9be68f') }); }
      else if (l === 'restrained') { line('bad', `${who} is caught in a burning web.`); this.beat({ time: 0.5, start: () => { this.float(at(id), 'Webbed!', '#ffac5a'); this.syncConds(); } }); }
      else if (l === 'escaped web' || l === 'web destroyed') { line('good', 'The web is torn apart.'); this.beat({ time: 0.3, start: () => { this.float(at(before.creatures[id]?.webTarget ?? id), 'Free!', '#9be68f'); this.syncConds(); } }); }
      else if (l === 'asleep') { line('info', `${who} falls asleep.`); this.beat({ time: 0.3, start: () => { this.float(at(id), 'Zzz', '#c9a8ff'); const b = this.find(id); if (b) b.down = true; } }); }
      else if (l === 'concentration ended') { if (v !== 'ready') line('info', `${who} loses concentration on ${SPELL_NAMES[String(v)] ?? v}.`); }
      else if (l === 'afflicted' || l === 'relieved') { const on = l === 'afflicted', word = v === 'restrained' ? 'pinned' : v === 'prone' ? 'on the floor' : String(v); line(on === hero ? 'bad' : 'good', `${who} is ${on ? '' : 'no longer '}${word}.`); this.beat({ time: 0.4, start: () => { if (on) this.float(at(id), word.replace(/^./, c => c.toUpperCase()), '#ffac5a'); this.syncConds(); } }); }
      else if (l === 'clings') { line(hero ? 'bad' : 'good', `The ${v} won't let go of ${who}.`); this.beat({ time: 0.3, start: () => this.float(at(id), 'Held on to!', '#ffac5a') }); }
      else if (l === 'freed') { line('good', `${who} is rid of the ${String(v).split(':')[0]}.`); this.beat({ time: 0.3, start: () => this.float(at(id), 'Free!', '#9be68f') }); }
      else if (l === 'let go') line('info', `${who} is no longer held on to.`);
      else if (l === 'improvise' || l === 'handle') line('info', `${who} ${v}.`);
      else if (l === 'xp') this.gained = Number(v);
      else if (l === 'Shield blocked hit' || l === 'Shield blocked spell') { line('good', `The Shield spell turns the blow aside.`); this.beat({ time: 0.4, start: () => { this.float(at(id), 'Blocked!', '#9cc4ff'); this.heard('shield'); } }); }
      else if (l === 'response' && v === 'opportunity') { line('info', `${who} strikes as the enemy moves away.`); }
      else if (['dash', 'disengage', 'dodge', 'hide', 'help', 'search', 'stand', 'shove'].includes(l)) {
        const text = { dash: 'dashes', disengage: 'disengages', dodge: 'dodges', hide: s.creatures[id]?.hidden ? 'slips out of sight' : 'fails to hide', help: `distracts ${this.name(String(v))}`, search: 'searches the shadows', stand: 'stands up', shove: `${s.creatures[String(v)]?.effects.some(x => x.condition === 'prone') ? 'knocks down' : 'fails to knock down'} ${this.name(String(v))}` }[l]!;
        line('info', `${who} ${text}.`); this.beat({ time: 0.3, start: () => { this.float(at(id), pretty(l), '#d8dcec'); this.syncConds(); } });
      } else if (l in items && l !== 'healing') { line('info', `${who} ${l === 'torch' ? 'uses' : v === id ? 'drinks' : 'pours out'} ${/^[aeiou]/i.test(itemName(l)) ? 'an' : 'a'} ${itemName(l).toLowerCase()}${v === id ? '' : ` for ${this.the(String(v))}`}.`); this.beat({ time: 0.3, start: () => { this.heard('drink'); this.syncConds(); } }); }
    }
    if (shown) wait(0.12);
    if (fight || this.beats.length) this.beat({ time: 0, start: () => { if (this.beats.length === 0) this.sync(); } });
    if (this.options.instant) return;
    if (!this.beats.length) this.sync();
  }
  private gained = 0;
  /** One creature pulls another along the floor. The story decides when. */
  drag(by: string, who: string, way: Point[], both: boolean) {
    const last = way.at(-1)!, prev = way.at(-2) ?? this.state.creatures[who].pos, pulled = [by, who].map(id => this.find(id)!);
    const from = pulled.map(b => ({ x: b.x, y: b.y })), to = [both ? this.spot(this.state.creatures[by], last) : from[0], this.spot(this.state.creatures[who], both ? prev : last)];
    const pos = (id: string, p: Point) => { this.state = { ...this.state, creatures: { ...this.state.creatures, [id]: { ...this.state.creatures[id], pos: { ...p } } } }; };
    if (both) pos(by, last); pos(who, both ? prev : last);
    this.beat({ time: 0.6, start: () => { this.focus = by; this.heard('drag'); }, tick: k => pulled.forEach((b, i) => { b.x = from[i].x + (to[i].x - from[i].x) * k; b.y = from[i].y + (to[i].y - from[i].y) * k; }) });
    if (this.options.instant) this.drain();
  }
  private syncConds() { for (const b of this.bodies) { const c = this.state.creatures[b.id]; if (!c) continue; const { hp, dead, down, hidden } = b; this.show(b, c); Object.assign(b, { hp, dead, down, hidden }); } }
  private turnTo(id: string, p: Pt) { const b = this.find(id); if (b) this.world.face(b, p.x - b.x, p.y - b.y); }

  private fightTick(dt: number) {
    if (this.state.outcome) return this.finish();
    const s = this.state, choice = s.pending?.choices[0], id = choice?.actor ?? current(s)!, c = s.creatures[id];
    if (s.pending) {
      if (c.type === 'hero' && c.team === 'party' && !this.options.auto.has(id)) {
        const kinds = s.pending.choices.map(x => x.kind), reply = (n: number) => { const why = this.run({ type: 'respond', actor: id, choice: n }); if (why) this.run({ type: 'respond', actor: id, choice: 0 }); };
        const shield = kinds.indexOf('shield'), strike = kinds.findIndex(k => k !== 'decline');
        if (shield > 0) {
          const job = s.pending.jobs[0], total = job?.total;
          if (job?.natural === 20) return reply(0);
          this.ask({ title: 'Shield?', face: 1, text: `${total ? `A hit on ${this.the('wizard')} with ${total}.` : `Darts of force fly at ${this.the('wizard')}.`} The Shield spell adds 5 to armour class until the next turn. ${total && total >= 5 + this.acOf(c) ? 'It would not be enough to stop this one.' : 'It would stop this one.'}`,
            choices: [{ label: 'Cast Shield', hint: `${c.slots} spell slot${c.slots === 1 ? '' : 's'} left`, run: () => reply(shield) }, { label: 'Take the hit', run: () => reply(0) }] });
          return;
        }
        if (this.options.autoReact) return reply(strike);
        const target = s.pending.choices[strike]?.command; this.ask({ title: 'Opportunity attack?', face: this.find(id)!.face, text: `${target && 'target' in target ? this.name(target.target!) : 'An enemy'} is moving out of ${this.the(id)}'s reach.`, choices: [{ label: 'Strike', run: () => reply(strike) }, { label: 'Let it go', run: () => reply(0) }] });
        return;
      }
      const cmd = suggestCommand(s, id); if (!cmd || this.run(cmd)) this.run({ type: 'respond', actor: id, choice: 0 });
      return;
    }
    const player = c.type === 'hero' && c.team === 'party' && !this.options.auto.has(id);
    if (player && c.hp > 0 && !c.surprised && !this.helpless(c)) {
      const next = this.queue.shift(); if (next) { if (next.actor !== id || this.run(next)) this.queue = []; }
      if (next || this.options.autoEnd === 'never' || current(this.state) !== id) return;   // the player decides
      if (this.spent.state !== this.state) this.spent = { state: this.state, left: leftover(this.state, id), time: 0 };
      if (this.spent.left === 'nothing' || this.spent.left === 'steps' && this.options.autoEnd === 'steps') { if ((this.spent.time += dt * this.options.pace) > 0.7) this.run({ type: 'end', actor: id }); }
      return;
    }
    this.queue = [];
    if ((this.pause += dt * this.options.pace) < 0.22 && !this.options.instant) return;
    this.pause = 0;
    const own = c.type === 'hero' || c.team === 'party' || c.surprised ? null : this.story.tactics?.(c);
    if (own === 'done') return;
    if (own && !this.run(own)) return;
    const cmd = suggestCommand(s, id); if (!cmd || this.run(cmd)) this.run({ type: 'end', actor: id });
  }
  private acOf(c: Creature) { return (c.naturalAC ?? (c.armor?.base ?? (effect(c, 'mageArmor') ? 13 : 10)) + (c.armor?.dex === false ? 0 : Math.floor((c.scores.dex - 10) / 2))) + (c.shield ? 2 : 0); }

  /** Ends a fight before anybody has won. */
  breakUp() { if (!this.fighting) return; this.beats = []; this.beatAge = -1; for (const k of [...this.breaking]) this.crumble(k); this.state = { ...this.state, order: [], outcome: 'party' }; delete this.state.pending; this.finish(); }
  private finish() {
    const won = this.state.outcome === 'party', battle = this.battle; this.battle = null; this.turn = null; this.queue = [];
    const next = { ...this.state }; delete next.outcome; delete next.flee; delete next.pending; next.order = []; this.state = next;
    if (!won) return this.defeat(this.town.trouble || battle?.id === 'brawl' || battle?.id === 'wardens' ? 'The floorboards come up to meet you. The last thing you hear is a warden\'s whistle.' : undefined);
    const people = this.town.tally();
    this.flags.corpses = [...(this.flags.corpses as object[] ?? []), ...this.foes.filter(b => b.dead && !b.gone && !this.town.asleep(b.id)).map(b => ({ sprite: `${b.sprite}_${b.dir}`, x: b.x, y: b.y, big: b.big, ...(this.town.look(b.id) ? { person: true } : {}) }))];
    const dead = Object.values(this.state.creatures).filter(c => c.dead && c.type !== 'hero' && c.type !== 'object').map(c => c.id);
    // The monsters are cleared away, along with anything that still held a hero.
    this.state = { ...this.state, creatures: Object.fromEntries(Object.entries(this.state.creatures).filter(([, c]) => c.type === 'hero').map(([id, c]) => [id, { ...c, surprised: false, hidden: 0, effects: c.effects.filter(e => e.name !== 'web' && e.condition !== 'grappled' && !e.ongoing?.theirs) }])) };
    this.sync(); this.heard('win');
    if (this.gained) this.say('good', `Each hero gains ${this.gained} XP.`); this.gained = 0;
    this.tend(); if (people) this.town.settle(people); if (battle) this.story.ends[battle.id]?.(dead); this.sync(); this.checkpoint();
  }
  /** After a fight, those still standing bind the wounds of the fallen, six seconds at a time and with real rolls. */
  private tend() {
    for (let i = 0; i < 12; i++) {
      const hurt = alive(this.state, 'party').filter(c => dying(c) && !c.stable), able = alive(this.state, 'party').filter(c => c.hp > 0 && !this.helpless(c)).sort((a, b) => (b.training.medicine ?? 0) - (a.training.medicine ?? 0));
      if (!hurt.length || !able.length) break;
      hurt.forEach((t, n) => { const a = able[n]; if (!a) return; this.gather({ type: 'stabilize', actor: a.id, target: t.id }); const r = apply(this.state, { type: 'stabilize', actor: a.id, target: t.id }); if (r.ok) { this.state = r.state; if (r.state.creatures[t.id].stable) this.say('good', `${this.name(a.id)} binds ${this.name(t.id)}'s wounds.`); } });
      const r = apply(this.state, { type: 'wait', actor: able[0].id, seconds: 6 }); if (r.ok) this.state = r.state;
    }
    this.sync();
    for (const b of this.party) if (b.dead && !this.flags[`mourned:${b.id}`]) { this.flags[`mourned:${b.id}`] = true; this.tell(`${this.The(b.id)} doesn't get up again.`); }
    const down = this.party.filter(b => b.down && !b.dead); if (down.length) this.say('info', `${down.map(b => b.name).join(' and ')} ${down.length > 1 ? 'are' : 'is'} unconscious. Healing wakes them, and so does a rest.`);
    if (this.leader.down) { const up = this.party.findIndex(b => !b.down); if (up >= 0) this.world.setLeader(up); }
  }
  defeat(words = 'The light goes out. Somewhere in the dark, small claws scratch across the stone.') {
    if (this.over) return; this.over = 'lost'; this.scene = null; this.world.reset(); this.heard('lose');
    this.tell(words);
  }
  /** Remembers this moment, to come back to after a defeat. */
  checkpoint() { if (!this.fighting && !this.over) { this.retry = this.serialize(''); this.saved('auto'); } }
  /** Back to the last quiet moment before things went wrong. */
  tryAgain() { const r = this.retry; if (!r) return false; this.restore({ ...r, state: { ...r.state, seed: (Date.now() & 0x7fffffff) } }); return true; }
  get canRetry() { return !!this.retry; }

  // ---- Rest ----
  rest(long: boolean) {
    if (this.fighting || this.acting) return 'Not during a fight';
    const danger = this.story.danger(); if (danger) return danger; if (this.hazards.ablaze(this.room)) return 'Nobody sleeps in a burning room';
    const t0 = this.state.time, up = this.party.filter(b => !b.down); if (!up.length) return 'Nobody is awake to keep watch';
    let hours = long ? 8 : 1; const out = this.party.filter(b => b.down && !b.dead);
    if (!long && out.length) hours = Math.max(1, this.roll(1, 4));
    if (long) for (const b of up) if (t0 - (this.state.lastRest[b.id] ?? -86400) < 86400) return 'One long rest a day';
    for (const b of up) {
      this.state = { ...this.state, time: t0 }; const c = this.state.creatures[b.id];
      const need = c.maxHp - c.hp, dice = long ? 0 : Math.min(c.hd, need >= 4 ? Math.ceil(need / (c.hdSize / 2 + 2)) : 0), recover = !long && c.recovery && c.slots < c.maxSlots;
      const r = apply(this.state, { type: 'rest', actor: b.id, long, ...(long ? {} : { dice, ...(recover ? { recover: true } : {}) }) }); if (!r.ok) return plainly(r.reason.message); this.state = r.state;
      const now = this.state.creatures[b.id]; if (now.hp > c.hp) this.say('good', `${b.name} recovers ${now.hp - c.hp} hit points${dice ? ` with ${dice} hit di${dice > 1 ? 'ce' : 'e'}` : ''}.`);
      if (recover) this.say('good', `${this.The('wizard')} recovers a spell slot.`);
    }
    this.state = { ...this.state, time: t0 + hours * 3600 };
    for (const b of out) this.wake(b.id, long ? 99 : 1);
    this.flags.rested = this.state.time; this.sync(); this.heard('rest'); this.tell(long ? this.story.words.slept : `The party rests for ${hours === 1 ? 'an hour' : `${hours} hours`}, bandaging, sharpening and listening to the dark.`); this.checkpoint();
    return null;
  }
  wake(id: string, hp: number) { this.edit(id, c => { if (c.dead) return; c.hp = Math.min(c.maxHp, Math.max(c.hp, hp)); c.stable = false; c.successes = c.failures = 0; c.effects = c.effects.filter(e => !['dying', 'prone', 'venom', 'venom paralysis'].includes(e.name)); }); }

  // ---- Exploring ----
  /** What words can mean from here: the things of this room, and a way on that is close by. */
  told() { return this.story.things.filter(t => ((t.show?.() ?? true) || t.told?.()) && t.at.some(p => this.roomAt(centre(p.x, p.y)) === this.room || this.world.beside(p.x, p.y).some(q => this.roomAt(centre(q.x, q.y)) === this.room) || !!t.leads && dist(centre(p.x, p.y), this.leader) < 9)); }
  thingAt(x: number, y: number) { return this.story.things.find(t => t.at.some(p => p.x === x && p.y === y) && (t.show?.() ?? true)); }
  foeAt(x: number, y: number) { return this.foes.find(b => !b.hidden && !b.dead && Math.abs(b.x - x) < (b.big ? 1 : 0.5) && y > b.y - (b.big ? 1.6 : 0.9) && y < b.y + (b.big ? 0.9 : 0.4)); }
  /** Whoever stands on this square, or else whoever's upper body is drawn there. */
  bodyAt(x: number, y: number) {
    const here = this.bodies.find(b => !b.gone && !b.dead && !b.big && Math.floor(b.x) === Math.floor(x) && Math.floor(b.y) === Math.floor(y)); if (here) return here;
    return this.foeAt(x, y) ?? this.party.find(b => (this.fighting || b !== this.leader) && Math.abs(b.x - x) < 0.45 && y > b.y - 1.05 && y < b.y + 0.4);
  }
  use(t: Thing) {
    const on = (q: Pt) => t.at.some(p => p.x === q.x && p.y === q.y), spots = t.at.flatMap(p => t.aside ? this.world.beside(p.x, p.y).filter(q => !on(q)) : this.world.open(p.x, p.y) ? [p] : this.world.beside(p.x, p.y)); if (!spots.length) return false;
    const mid = { x: t.at.reduce((n, p) => n + p.x + 0.5, 0) / t.at.length, y: t.at.reduce((n, p) => n + p.y + 0.5, 0) / t.at.length };
    const near = t.aside && on(square(this.leader)) || spots.some(p => dist(centre(p.x, p.y), this.leader) < 0.75); if (near) { this.world.halt(); this.world.face(this.leader, mid.x - this.leader.x, mid.y - this.leader.y); t.use(); return true; }
    return this.world.approach(spots, mid, () => t.use());
  }
  near(): { thing?: Thing; npc?: Npc } | null {
    const L = this.leader; let best: { d: number; thing?: Thing; npc?: Npc } | null = null;
    for (const n of this.world.npcs) { const d = dist(n, L); if (!n.down && d < 2.2 && (!best || d < best.d)) best = { d, npc: n }; }
    for (const t of this.story.things) if (t.show?.() ?? true) for (const p of t.at) { const d = dist(centre(p.x, p.y), L) + 0.2; if (d < 1.8 && this.roomAt(centre(p.x, p.y)) === this.room && (!best || d < best.d)) best = { d, thing: t }; }
    return best;
  }
  /** Moves the whole party, the unconscious included. */
  move(to: Pt[], dir: Unit['dir']) { this.party.forEach((b, i) => { const order = b === this.leader ? 0 : 1 + this.party.filter(p => p !== this.leader).indexOf(b), p = to[Math.min(order, to.length - 1)]; b.x = p.x + 0.5 + (order >= to.length ? 0.15 * i : 0); b.y = p.y + 0.5; b.dir = dir; }); this.world.reset(); this.focus = null; }

  step(dt: number, keys: Pt = { x: 0, y: 0 }) {
    this.time += dt; for (const f of this.fx) f.age += dt; this.fx = this.fx.filter(f => f.age < f.life); this.shake = Math.max(0, this.shake - dt);
    for (const [b, to] of this.sliding) { const d = Math.hypot(to.x - b.x, to.y - b.y), n = Math.min(1, dt * 6 / (d || 1)); b.x += (to.x - b.x) * n; b.y += (to.y - b.y) * n; b.moving = d > 0.05; if (d < 0.02) { b.x = to.x; b.y = to.y; b.moving = false; this.sliding.delete(b); } }
    let left = dt * this.options.pace;
    while (this.beats.length && left > 0) {
      const b = this.beats[0]; if (this.beatAge < 0) { this.beatAge = 0; b.start?.(); if (this.beats[0] !== b) return; }
      this.beatAge += left; const k = b.time ? Math.min(1, this.beatAge / b.time) : 1; b.tick?.(k);
      if (k < 1) return; left = b.time ? this.beatAge - b.time : left; b.end?.(); this.beats.shift(); this.beatAge = -1;
      if (!this.beats.length) this.sync();
    }
    if (this.smashing && (keys.x || keys.y || this.leader.path.length || this.scene || this.talking)) this.smashing = null;
    if ((this.acting && !this.smashing) || this.scene || this.over) return;
    if (this.fighting || this.state.outcome) { this.town.fightTick(dt); this.hazards.tick(); this.bags.tick(); if (this.acting) return; if (this.fighting) { this.story.during?.(); if (this.acting || this.scene) return; } if (this.fighting || this.state.outcome) this.fightTick(dt); return; }
    if (this.talking) { if (this.hiding.now) this.hiding.leave('You step out of hiding.'); this.world.step(dt); return; }
    this.focus = null; this.town.tick(dt); this.hazards.tick(); this.bags.tick(); this.hiding.tick(dt); this.manners.tick(dt); this.built.tick(); this.life?.tick(dt); this.world.step(dt, keys); this.smashTick(dt); this.story.tick(dt);
    for (const f of this.fx) if (f.kind === 'bubble' && !f.got) { const n = this.world.npcs.find(n => n.id === f.look); if (n && this.hears(n) >= 1) { f.got = true; this.say('say', f.text!, n.name); } }
    if ((this.clock += dt) >= 6) { this.clock -= 6; const a = this.party.find(b => !b.down); if (a && !this.fighting) { const r = apply(this.state, { type: 'wait', actor: a.id, seconds: 6 }); if (r.ok) {
      for (const b of this.party) { const lost = this.state.creatures[b.id].hp - r.state.creatures[b.id].hp; if (lost > 0) { this.say('bad', `${b.name} takes ${lost} damage, and it isn't over yet.`); this.float(b, `−${lost}`, '#ff7a66'); this.heard('hurt'); } }
      this.state = r.state; for (const b of this.party) this.show(b, this.state.creatures[b.id]); } } }
  }
  passive(id: string, stat: Check) { return passive(this.state.creatures[id], stat); }

  // ---- Saving ----
  serialize(place: string): Save { return structuredClone(this.sheet(place)); }
  /** The same without a copy, for somebody who only reads it and is done before the next tick. */
  sheet(place: string): Save {
    const { board, ...rest } = this.state;
    return { v: 2 as const, ...(this.battle ? { battle: this.battle } : {}), ...(this.life ? { life: this.life.save() } : {}), when: Date.now(), place, state: { ...rest, board }, flags: this.flags, gold: this.gold, stash: this.stash, notes: this.notes, log: this.log.slice(-80), lead: this.world.lead,
      at: this.party.map(b => ({ id: b.id, x: b.x, y: b.y, dir: b.dir })), known: this.known };
  }
  restore(s: Save) {
    const c = structuredClone(s); this.beats = []; this.beatAge = -1; this.sliding.clear(); this.queue = []; this.fx = []; this.scene = null; this.over = null; this.battle = c.battle ?? null; this.talking = false; this.foes = []; this.breaking.clear(); this.smashing = null; this.hands.held = this.hands.trick = null;
    this.state = c.state; Object.assign(this, { flags: c.flags, gold: c.gold, stash: c.stash, notes: c.notes, log: c.log, known: c.known });
    const was = c.state.board.width, wide = this.story.map.w; if (was !== wide) this.known = this.known.map(i => Math.floor(i / was) * wide + i % was);
    for (const a of c.at) Object.assign(this.party.find(b => b.id === a.id)!, a); this.world.lead = c.lead; this.world.partner = null; this.built.rebuild(); this.hazards.restore(); this.world.reset(); this.sync(); this.story.restore(); this.town.restore(); this.life?.again(c.life);
  }
}
