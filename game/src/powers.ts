import { abilities, conditions, damages, distance, type Ability } from '../../rules-engine/src/index';
import type { Admin } from './admin';
import { actionsFor, alive, dying, itemName, mainAttack, plan, plainly, reach } from './combat';
import type { Game } from './game';
import { named } from './goods';
import { ZONES } from './hazards';
import { LIQUIDS } from './objects';
import { houseOf } from './place';
import { centre, dist, square, type Pt } from './world';

export interface Deed { do: string; who: string; to: string; text: string; n: number; /** What to build. */ form?: Record<string, unknown> }
export const LOOKS = ['warden', 'farmer', 'carter', 'pedlar', 'worker_a', 'worker_b', 'worker_c', 'worker_d'] as const;

export function readDeeds(raw: unknown): Deed[] {
  return (Array.isArray(raw) ? raw : [raw]).flatMap(d => d && typeof d.do === 'string'
    ? [{ who: '', to: '', text: '', n: 0, ...d, form: d.form ?? d }] : []);
}

export class Powers {

  routine: (who: string, wish: string) => void = () => {}; admin: Admin | null = null;
  extend: (d: Deed) => string | null = d => 'Unknown action ' + d.do;
  constructor(private game: Game) {}
  get zones() { return this.game.hazards.zones; }
  /** By id, by name, or the way the state lists them: "guard2 Ada". */
  private person(id: string) { const w = id.trim().toLowerCase(), l = this.game.world.npcs; return l.find(n => n.id === id) ?? l.find(n => [n.id, n.name, `${n.id} ${n.name}`, `${n.name} (${n.id})`].some(t => t.toLowerCase() === w)); }
  /** A place, a person, a hero or "x,y", as a spot on the floor. */
  spot(to: string): Pt | null {
    const g = this.game, xy = /^\[?\s*(-?\d+)\s*,\s*(-?\d+)\s*\]?$/.exec(to); if (xy) { const x = Number(xy[1]), y = Number(xy[2]), m = g.story.map; return x >= 0 && y >= 0 && x < m.w && y < m.h && m.rooms[y * m.w + x] ? centre(x, y) : null; }
    if (/^(party|heroes|hero|leader)$/i.test(to)) return { ...g.leader }; const p = g.story.places?.find(p => p.id === to); if (p) return centre(p.x, p.y); if (to === 'door' && g.story.door) return centre(g.story.door.at.x, g.story.door.at.y);
    const who = this.person(to) ?? g.party.find(b => b.id === to); return who ? { x: who.x, y: who.y } : null;
  }
  /** Walks the heroes somewhere. What they are sent to is used as if the player had clicked on it, so the adventure answers by itself. */
  private lead(to: string, hero?: string): string | null {
    const g = this.game, W = g.world, m = g.story.map, want = to.trim().toLowerCase().replace(/^the /, ''), at = /@(\d+),(\d+)$/.exec(want); if (!want) return 'go needs a place in "to"';
    if (g.fighting) return 'the heroes move by their turns in a fight. For an order of the owner, { "do": "command", "text": "go <room>" } ends the fight and puts them there'; if (g.scene || g.over || g.acting) return 'not now: the player has a choice to make first';
    const room = Object.keys(m.names).find(r => r === want || m.names[r].toLowerCase().replace(/^the /, '') === want), told = g.told(), land = m.houses?.[houseOf(m, g.room) ?? '']?.land;
    // From inside a house, what is out in the street counts too. They walk out of the door first.
    const things = land ? [...told, ...g.story.things.filter(t => !told.includes(t) && (t.show?.() ?? true) && t.at.some(p => g.roomAt(centre(p.x, p.y)) === land))] : told;
    const thing = things.find(t => t.id.toLowerCase() === want && room !== want || t.label.toLowerCase().replace(/^the /, '') === want || room === want && room === g.room && t.id.toLowerCase() === want || !!at && t.at.some(p => p.x === Number(at[1]) && p.y === Number(at[2]))) ?? things.find(t => !!room && room !== g.room && t.leads === room); if (room && room === g.room && !thing) return `they are in ${m.names[room]} already`;
    if (hero) { const i = g.party.findIndex(b => b.id === hero); if (g.party[i].down) return `${g.party[i].name} is down`; if (g.party[i] !== g.leader) W.setLeader(i); }
    const free = () => m.rooms.flatMap((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; return r === room && W.open(p.x, p.y) ? [p] : []; }).sort((p, q) => dist(centre(p.x, p.y), g.leader) - dist(centre(q.x, q.y), g.leader));
    // Sent into a room, they don't stop on the doorstep once the door is open. The leader goes in far enough for the others to come in too.
    const enter = () => { if (!g.scene && !g.fighting && !g.over && g.roomAt(g.leader) !== room) { const deep = (p: Pt) => Math.abs(dist(centre(p.x, p.y), g.leader) - 5); free().sort((p, q) => deep(p) - deep(q)).slice(0, 6).some(p => W.go(p.x, p.y)); } };
    if (thing) return g.use(room ? { ...thing, use: () => { thing.use(); enter(); } } : thing) ? null : `there is no way to get to ${thing.label}`;
    if (room) return free().slice(0, 6).some(p => W.go(p.x, p.y)) || g.built.visit(room) ? null : `there is no way to walk to ${m.names[room]} from here. { "do": "command", "text": "go ${room}" } puts them there at once`;
    const o = g.objects.find(to), p = o ? undefined : this.spot(to); if (o) return g.goTo(o, () => {}); if (!p) return `"${to}" is not a place, a room or a thing here`; const s = square(p); return W.go(s.x, s.y) || W.approach(W.beside(s.x, s.y), p, () => {}) ? null : 'there is no way to walk there';
  }
  /** What the player wants a hero to do by the rules: an attack, a spell, a potion, a few steps, the end of the turn. It works as a click does, and walks into reach first. */
  private act({ who, text, to }: Deed): string | null {
    const g = this.game, flat = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, ''), named = who ? g.party.find(b => flat(b.id) === flat(who) || flat(b.name) === flat(who)) : undefined; if (who && !named) return `"${who}" is not one of the heroes`;
    if (g.scene || g.over || g.acting && !g.fighting) return 'not now: the player has a choice to make first'; const me = g.fighting ? g.mine : (named ?? g.leader).id; if (!me) return 'it is not a hero\'s turn yet';
    if (named && named.id !== me) return `it is ${g.The(me)}'s turn, not ${g.The(named.id)}'s. "turn" in the state says what they can do`;
    const what = flat(text), s = g.fighting ? g.state : g.together(), c = s.creatures[me], all = Object.values(s.creatures).filter(t => t.type !== 'object' && !t.dead), near = (l: typeof all) => l.sort((a, b) => distance(c, a) - distance(c, b)), send = (...cmds: Parameters<Game['command']>[0][]) => { const why = g.command(cmds[0], cmds.slice(1)); return why && plainly(why); };
    if (/^(end|endturn|wait|done|pass)$/.test(what)) return g.fighting ? send({ type: 'end', actor: me }) : 'there is no turn to end';
    const wants = to.split(',').map(flat), foes = near(all.filter(t => t.team !== c.team && !t.hidden && t.hp > 0)), at = /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(to), spot = at ? { x: Number(at[1]), y: Number(at[2]) } : null;
    const find = (w: string, of: typeof all) => of.find(t => flat(t.id) === w) ?? of.find(t => flat(g.name(t.id)) === w) ?? (spot ? of.find(t => t.pos.x === spot.x && t.pos.y === spot.y) : undefined) ?? (!w || /^(the)?(nearest|closest|next)/.test(w) ? of[0] : undefined);
    if (/^(move|walk|go|step|run)$/.test(what)) { if (!g.fighting) return 'outside a fight, use go'; const goal = spot ?? find(wants[0], foes)?.pos ?? find(wants[0], all)?.pos; if (!goal) return `"${to}" is not a square or anybody here`; const far = (p: Pt) => Math.hypot(p.x - goal.x, p.y - goal.y), r = [...reach(s, me)].sort((a, b) => far(a.at) - far(b.at) || a.provokes.length - b.provokes.length || a.cost - b.cost)[0]; return r && far(r.at) < far(c.pos) ? send({ type: 'move', actor: me, path: r.path }) : 'they can\'t get any closer this turn'; }
    const list = actionsFor(s, me), can = () => `${g.The(me)} can: ${list.filter(a => a.ok).map(a => a.key).join(', ') || 'only end the turn'}`, foe = find(wants[0], foes);
    const a = !what || /^(attack|hit|strike|shoot)$/.test(what) ? foe && mainAttack(s, me, foe.id) : list.find(a => flat(a.key) === what || flat(a.label) === what) ?? list.find(a => a.ok && (flat(a.label).includes(what) || what.includes(flat(a.label)) || what.includes(flat(a.key))));
    if (!a) return (foe || what && !/^(attack|hit|strike|shoot)$/.test(what) ? `"${text || 'attack'}" is nothing they can do now` : `there is no enemy "${to}" in sight`) + `. ${can()}`; if (!a.ok) return `${a.label}: ${a.why}. ${can()}`;
    if (a.aim === 'now') return send(a.make([])); if (a.aim === 'spot') { const p = spot ?? find(wants[0], foes)?.pos; return p ? send(a.make([], p)) : `${a.label} needs a square or an enemy in "to"`; }
    const mates = near(all.filter(t => t.team === c.team)), of = a.aim === 'foe' || a.aim === 'darts' ? foes : a.aim === 'body' ? mates.filter(t => t.id !== me && (dying(t) || a.key === 'wake')) : mates, picks = wants.map(w => find(w, of)); if (!picks[0] || picks.some(t => !t)) return `"${to}" is nobody that ${a.label} works on. There is: ${of.map(t => t.id).join(', ') || 'nobody'}`;
    const ids = picks.map(t => t!.id), p = plan(s, me, a, ids[0]); if (!p) return `${a.label} can't reach ${ids[0]} this turn. text "move" gets closer. ${can()}`; const cmd = a.make(a.aim === 'darts' ? [0, 1, 2].map(i => ids[i % ids.length]) : [ids[0]]);
    return p.path.length ? send({ type: 'move', actor: me, path: p.path }, cmd) : send(cmd);
  }
  /** Whoever some words mean, among everybody the rules keep track of: an id, a name, or everybody on one side. */
  private hit(who: string): string[] | string {
    const g = this.game, flat = (t: string) => t.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]/g, ''), all = Object.values(g.state.creatures).filter(c => c.type !== 'object' && !c.dead && (g.fighting || c.type === 'hero')), out: string[] = [];
    for (const raw of who.split(',')) {
      const w = flat(raw); if (/^(foes|enemies|party|heroes|all|everybody|everyone)$/.test(w)) { const heroes = /^(party|heroes)$/.test(w); out.push(...all.filter(c => /^(all|every)/.test(w) || (c.team === 'party') === heroes).map(c => c.id)); continue; }
      const c = all.find(c => flat(c.id) === w) ?? all.find(c => flat(g.name(c.id)) === w) ?? (w.length > 2 ? all.find(c => flat(g.name(c.id)).includes(w)) : undefined); if (!c) return `"${raw.trim()}" is nobody who can be hurt here. There is: ${all.map(c => c.id).join(', ')}`; out.push(c.id);
    }
    return [...new Set(out)];
  }
  /** Damage by dice, for whatever no rule has a name for. In "to" and n: a saving throw that avoids it, or halves it. */
  private harm({ who, to, text, n }: Deed): string | null {
    const g = this.game, ids = this.hit(who); if (typeof ids === 'string') return ids; const m = /(\d+)(?:\s*d\s*(\d+))?(?:\s*([+-])\s*(\d+))?/i.exec(text), of = damages.find(t => text.toLowerCase().includes(t)) ?? (/crush|blunt/i.test(text) ? 'bludgeoning' : /burn|heat/i.test(text) ? 'fire' : /cut/i.test(text) ? 'slashing' : /stab/i.test(text) ? 'piercing' : undefined);
    if (!m || !of) return `harm needs dice and a kind of damage in "text", like "2d6 bludgeoning". Kinds: ${damages.join(', ')}`; const plus = m[4] ? Number(m[3] + m[4]) : 0, dice = m[2] ? { n: Number(m[1]), sides: Number(m[2]), bonus: Math.max(0, plus) } : { n: 0, sides: 6, bonus: Number(m[1]) };
    const ability = to ? abilities.find(a => a === to.toLowerCase().slice(0, 3)) : undefined; if (to && !ability) return `"${to}" is no ability. "to" is the saving throw: ${abilities.join(', ')}`; const save = ability ? { ability, dc: n || 12, half: /half/i.test(text) } : undefined;
    if (dice.n > 40 || dice.sides > 100 || dice.sides < 1) return 'at most 40 dice of 100 sides';
    for (const id of ids) {
      if (g.fighting) { const r = g.rule({ type: 'harm', target: id, dice, damage: of, ...(save ? { save } : {}) }); if (typeof r === 'string') return r; continue; }
      const safe = !!save && g.check(id, save.ability as Ability, save.dc, { save: true }).ok; if (safe && !save!.half) continue; const all = g.roll(dice.n, dice.sides) + dice.bonus; g.hurt(id, safe ? Math.floor(all / 2) : all, of);
    }
    return null;
  }
  /** Pinned, blinded, knocked down: for some of their own turns. */
  private afflict({ who, to, text, n }: Deed): string | null {
    const g = this.game, ids = this.hit(who); if (typeof ids === 'string') return ids; const low = text.toLowerCase(), condition = conditions.find(c => low.includes(c)) ?? (/pin|stuck|trap|tie|net/.test(low) ? 'restrained' : /blind/.test(low) ? 'blinded' : /floor|fall|down/.test(low) ? 'prone' : /scare|afraid|fear/.test(low) ? 'frightened' : /stun|daze/.test(low) ? 'stunned' : undefined);
    if (!condition) return `"${text}" is no condition. There is: ${conditions.join(', ')}`; if (!g.fighting) return 'conditions are counted in turns, so they only mean something in a fight';
    for (const id of ids) { const r = g.rule({ type: 'afflict', target: id, condition, turns: to === 'off' ? 0 : Math.max(1, Math.min(100, Math.round(n) || 1)) }); if (typeof r === 'string') return r; }
    return null;
  }
  /** Carries out one deed. Returns null if it worked, or why it didn't. */
  run(d: Deed): string | null {
    const g = this.game, T = g.town, n = d.who ? this.person(d.who) : undefined;
    switch (d.do) {
      case 'tell': if (!d.text) return 'tell needs text'; g.tell(d.text); return null;
      case 'say': if (!n && g.party.some(b => [b.id, b.name.toLowerCase()].includes(d.who.toLowerCase()))) { /* Only the player puts words in a hero's mouth. What the DM meant to say still gets across. */ const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); if (d.text && !g.log.slice(-12).some(l => l.kind === 'say' && plain(l.text) === plain(d.text))) g.tell(d.text); return null; } if (!n || !d.text) return `nobody called "${d.who}" is here to speak`; if (n.down) return `${n.name} is out cold`; g.bubble(n.id, d.text, true); return null;
      case 'go': { const hero = g.party.find(b => b.id === d.who.toLowerCase() || b.name.toLowerCase() === d.who.toLowerCase()); if (hero || !d.who && d.to || /^(the )?(party|heroes|hero|leader|everyone)$/i.test(d.who)) return this.lead(d.to, hero?.id); if (!n) return `nobody called "${d.who}" is here`; const p = this.spot(d.to); if (!p) return `"${d.to}" is not a place`; T.order(n.id, { do: 'go', to: p, near: this.person(d.to) || /^(party|heroes|hero|leader)$/i.test(d.to) ? 1.8 : 0.9, run: d.n > 0 }, { do: 'wait', time: 4 }); return null; }
      case 'act': return this.act(d);
      case 'drink': { const hero = d.who ? g.party.find(b => b.id === d.who.toLowerCase() || b.name.toLowerCase() === d.who.toLowerCase())?.id : undefined, what = d.to || d.text; if (d.who && !hero && !/^(the )?(party|heroes|hero|leader)$/i.test(d.who)) return `"${d.who}" is not one of the heroes`; const why = g.drinks.drink(what, hero, d.to ? d.text : ''); return why === undefined ? `there is no "${what}" to drink here. There is: ${g.drinks.offer(hero) || 'nothing'}` : why; }
      case 'leave': if (!n) return `nobody called "${d.who}" is here`; T.flee(n.id); return null;
      case 'enter': return T.summon(d.who) ? null : `"${d.who}" can't come in now`;
      case 'create': { const [name, role, hello] = d.text.split('|').map(s => s.trim()), id = d.who.toLowerCase().replace(/[^a-z0-9_]/g, ''), look = d.to || 'farmer'; if (!id || !name) return 'create needs an id and "Name | who they are | first words"'; return T.create(id, { name: name, role: (role || 'a stranger'), hello: (hello ?? ''), look, }); }
      case 'harm': return this.harm(d); case 'afflict': return this.afflict(d);
      case 'attack': { const l = d.who.split(',').map(w => this.person(w.trim())).filter(p => !!p); return l.length ? T.turn(l) : `nobody called "${d.who}" is here`; }
      case 'monsters': return this.admin ? this.admin.order('spawn ' + d.to + ' ' + (d.n || 1)) : 'No admin attached';
      case 'zone': {
        const p = this.spot(d.to), kind = ZONES.find(z => z === d.text.toLowerCase()); if (!p) return `"${d.to}" is not a place`; if (!kind) return `zones are ${ZONES.join(', ')}`; g.hazards.put(square(p), kind, d.n || undefined); return null;
      }
      case 'clear': { if (d.to === 'all' || !d.to) { g.hazards.clear(); return null; } const p = this.spot(d.to); if (!p) return `"${d.to}" is not a place`; g.hazards.clear(p); return null; }
      case 'danger': { if (g.fighting) return 'not during a fight'; const p = this.spot(d.to) ?? { ...g.leader }, stat = abilities.find(a => a === d.text.toLowerCase().slice(0, 3) || a === d.text.toLowerCase()) ?? abilities[1]; this.hurt(p, 2, stat, d.n || 12, 1, 'the danger'); return null; }
      case 'feel': { const s = n && g.story.people[n.id]?.voice.story; if (!s) return `nobody called "${d.who}" is here`; if (d.text === 'calm') delete s.grudge; else if (d.text === 'afraid' || d.text === 'angry') { s.grudge = d.text; delete s.tried.apologise; } else return 'feel is afraid, angry or calm'; return null; }
      case 'mood': if (d.n < 0 || d.n > 9) return 'mood needs n: 0 is calm, 3 gets a warning, 5 and more gets the wardens'; g.manners.mood(d.n); return null;
      case 'own': { const o = g.objects.find(d.to), w = d.who.toLowerCase(); if (!o) return `there is no object "${d.to}" here`; const who = /^(party|heroes)$/.test(w) ? 'party' : w === 'nobody' ? w : n?.id; if (!who) return `own needs who: a person, party or nobody`; g.manners.own(o, who); return null; }
      case 'quiet': if (!/^(on|off)$/i.test(d.text)) return 'quiet needs text: on or off'; g.manners.quiet(/on/i.test(d.text)); return null;
      case 'wardens': if (/^off$/i.test(d.to)) return T.dismiss() ? null : 'nobody has sent for them'; return T.report(d.text || g.manners.tale()) ? null : 'they can\'t come now: there are none, or they are on their way already';
      case 'door': if (!g.story.door?.key) return 'there is no such door'; g.door(g.story.door.key, d.to === 'open'); return null;
      case 'show': { const who = n ?? g.party.find(b => b.id === d.who); if (!who || !d.text) return `nobody called "${d.who}" is here`; g.float(who, d.text, '#d9c9a3', 1.8); return null; }
      case 'break': { const o = g.objects.find(d.to || d.text || d.who); if (!o) return `there is no object "${d.to || d.text || d.who}" here`; if (o.broken) return `${o.id} is broken already`; if (o.fixed) return `${o.id} can't be broken: ${o.fixed}`; g.wreck(o.id); return null; }
      case 'open': case 'close': { const o = g.objects.find(d.to || d.text || d.who); if (!o) return `there is no object "${d.to || d.text || d.who}" here`; const way = g.story.things.find(t => !t.plain && t.leads && o.squares.some(s => t.at.some(p => p.x === s.x && p.y === s.y))); if (way) return `the heroes use ${o.id} themselves: { "do": "go", "who": "party", "to": "${way.id}" }`; if (o.broken || !o.kind.opens) return `${o.id} can't be opened`; if (d.do === 'open') g.bags.unlid(o.id, d.who || undefined); else { g.objects.mark(o.id, { open: undefined }); g.heard('lid'); } return null; }
      case 'put': { const l = d.text.split(/\s*[,;\n]\s*/).filter(Boolean), o = g.objects.find(d.to), p = o?.kind.opens && !o.broken ? null : this.spot(d.to) ?? (o && centre(o.squares[0].x, o.squares[0].y)); if (!l.length) return 'put needs text: what it is'; if (!o && !p) return `there is no object or place "${d.to}" here`; for (const n of l) if (p) g.bags.lay(n, square(p)); else g.bags.stow(o!.id, n); g.observe('object', { id: o?.id ?? '', put: l, to: d.to }); return null; }
      case 'take': { const o = g.objects.find(d.to || d.who); if (!o) return `there is no object "${d.to || d.who}" here`; if (o.loose) { g.bags.sweep(o.id); return null; } const have = g.objects.inside(o), n = d.text ? named(have, d.text) : undefined; if (!have.length || d.text && !n) return `${d.text ? `"${d.text}"` : 'nothing'} is in ${o.id}`.replace(/^("[^]*") is/, '$1 is not'); const left = [...have]; if (n) left.splice(left.indexOf(n), 1); g.objects.mark(o.id, { in: n ? left : [] }); return null; }
      case 'drop': { const who = g.party.find(b => b.id === d.who || b.name.toLowerCase() === d.who.toLowerCase())?.id ?? Object.keys(g.bags.carried)[0]; if (!who || !g.bags.carried[who]) return 'nobody carries anything in their hands'; g.bags.release(who); return null; }
      case 'reveal': if (!g.hiding.now) return 'nobody is hiding'; g.hiding.found(n?.name ?? (d.who || 'Somebody')); return null;
      case 'mend': { const w = d.to || d.text || (g.party.some(b => b.id === d.who.toLowerCase()) ? '' : d.who), all = /^all$/i.test(w), hero = g.party.find(b => b.id === d.who.toLowerCase() || b.name.toLowerCase() === d.who.toLowerCase())?.id, o = all ? undefined : g.objects.find(w); if (!all && (/\b(holes?|gap|opening|breach|walls?)\b/i.test(w) || o && /^hole\b/i.test(o.kind.name))) { const why = g.repairs.repair(o && /^hole\b/i.test(o.kind.name) ? 'hole' : w, hero); return why === undefined ? `no wall here has a hole in it. What needs mending: ${g.repairs.offer()}` : why; }
        if (!all && !o) return `there is no object "${w}" here. What needs mending: ${g.repairs.offer()}`; if (o && !o.broken && o.hp >= o.max && !o.scorched && !o.burning) return `${o.id} is whole already. What needs mending: ${g.repairs.offer()}`; return g.built.mend(all ? Object.keys((g.flags.objects ?? {}) as object) : [o!.id]); }
      case 'burn': { const w = d.to || d.text || d.who, o = g.objects.find(w); if (o) { const why = g.hazards.ignite(o.id); return why && o.kind.light ? `${o.id} is a flame already. Use tip to knock it over, or burn the "x,y" it should reach` : why; } const p = this.spot(w); if (!p) return `there is no object or place "${w}" here`; g.hazards.put(square(p), 'fire', d.n || undefined); return null; }
      case 'douse': { const w = d.to || d.text || d.who; if (!w || /^all$/i.test(w)) { g.hazards.calm(); return null; } const o = g.objects.find(w), p = this.spot(w); if (p) g.hazards.calm(p); else if (o) g.hazards.douse(o.id); else return `there is no object or place "${w}" here`; return null; }
      case 'spill': { const o = g.objects.find(d.to), p = o ? null : this.spot(d.to), of = LIQUIDS.find(l => l === d.text.toLowerCase()) ?? (o && g.objects.pool(o)?.of); if (!o && !p) return `there is no object or place "${d.to}" here`; if (!of) return `liquids are ${LIQUIDS.join(', ')}`; g.hazards.spill(o ? o.squares : [square(p!)], of, Math.max(1, Math.min(20, d.n || (o && g.objects.pool(o)?.n) || 4))); return null; }
      case 'tip': {
        const o = g.objects.find(d.to || d.who); let p = d.text ? this.spot(d.text) : null; if (!o) return `there is no object "${d.to || d.who}" here`; if (d.text && !p) return `"${d.text}" is not a place`; if (o.broken || o.edge || o.kind.grime || o.kind.stays || o.kind.rooted || o.fixed) return `${o.id} can't be knocked over`;
        // Coals skitter on toward oil close to where they were aimed, or close by if nobody aimed.
        const hot = !!o.kind.light || !!o.burning, mid = p ?? centre(o.squares[0].x, o.squares[0].y), oil = hot ? g.hazards.zones.filter(z => z.kind === 'oil').map(z => centre(z.x, z.y)).filter(z => dist(z, mid) <= (p ? 2 : 3.2)).sort((a, b) => dist(a, mid) - dist(b, mid))[0] : undefined; p = oil ?? p;
        const pool = g.objects.pool(o), near = o.squares.flatMap(s => [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([x, y]) => ({ x: s.x + x, y: s.y + y })).filter(q => g.world.crosses(s.x, s.y, q.x, q.y) && !o.squares.some(s => s.x === q.x && s.y === q.y)));
        const to = near.sort((a, b) => p ? Math.hypot(a.x + 0.5 - p.x, a.y + 0.5 - p.y) - Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) : 0)[0] ?? o.squares[0];
        if (pool) { g.objects.mark(o.id, { spent: true }); g.hazards.spill([to], pool.of, pool.n); } if (o.kind.light || o.burning) { if (o.kind.light) g.wreck(o.id); g.hazards.put(to, 'fire', 18); for (let at = to, n = 0; p && n < 2; n++) { const goal = square(p), dx = goal.x - at.x, dy = goal.y - at.y, next = Math.abs(dx) > Math.abs(dy) ? { x: at.x + Math.sign(dx), y: at.y } : { x: at.x, y: at.y + Math.sign(dy) }; if (!dx && !dy || !g.world.crosses(at.x, at.y, next.x, next.y)) break; g.hazards.put(next, 'fire', 18); at = next; } }
        g.heard('drag'); g.observe('object', { id: o.id, name: o.kind.name, tipped: to }); g.story.loud?.(centre(to.x, to.y)); return null;
      }
      case 'move': { const o = g.objects.find(d.who || d.text), p = this.spot(d.to); if (!o && (n || g.party.some(b => b.id === d.who.toLowerCase()))) return this.run({ ...d, do: 'go' }); if (!o) return `there is no object "${d.who || d.text}" here`; if (!p) return `"${d.to}" is not a place`; if (o.broken || o.edge || o.kind.grime || o.kind.stays) return `${o.id} can't be moved`; const to = square(p), s = o.squares[0], why = g.built.shift(o.id, { x: to.x - s.x, y: to.y - s.y }, true); if (!why) g.heard('drag'); return why; }
      case 'throw': { const o = g.objects.find(d.text), from = this.person(d.who) ?? g.party.find(b => b.id === d.who), p = this.spot(d.to); if (!from) return `nobody called "${d.who}" is here`; if (!p) return `"${d.to}" is not a place`; if (!o || o.broken || o.edge || o.kind.grime) return `there is no object "${d.text}" to throw here`; g.hands.fly(o.id, from, square(p)); if (!g.fighting) g.later(0, () => this.hurt(p, 0.6, abilities[1], d.n || 12, 1, 'bludgeoning')); return null; }
      case 'note': if (!d.text) return 'note needs text'; g.note(d.text); return null;
      case 'routine': if (!n || !d.text) return 'Expected a resident and script'; this.routine(n.id, d.text); return null;
      case 'goal': { const l = (g.flags.goals ??= []) as { id: string; text: string; done: boolean }[], finished = /^(done|finished|completed?)$/i.test(d.text), word = finished || /^(active|open|new|started?|in progress|ongoing|current|to ?do)$/i.test(d.text), id = d.to || d.text, old = l.find(t => t.id === id || t.text === id); if (finished) { if (!old) return `there is no goal "${id}"`; old.done = true; } else if (word) { if (old) old.done = false; else if (/\s/.test(d.to)) l.push({ id, text: d.to, done: false }); else return `"${d.text}" is not a goal: put what there is to do in text`; } else if (old) old.text = d.text; else if (!d.text) return 'goal needs text'; else l.push({ id, text: d.text, done: false }); g.heard('note'); return null; }
      case 'find': { const t = d.text; if (!t) return 'find needs text'; if (!g.stash.includes(t)) { g.stash.push(t); g.say('good', `Found: ${t}.`); g.heard('good'); } return null; }
      case 'lose': { const l = d.who ? g.party.filter(b => b.id === d.who || b.name.toLowerCase() === d.who.toLowerCase()) : g.party, w = d.text.toLowerCase().trim(); if (!w) return 'lose needs text'; for (const b of l) { const have = g.state.creatures[b.id].inventory, k = Object.keys(have).find(k => have[k] > 0 && (k.toLowerCase() === w || itemName(k).toLowerCase() === w || w.includes(itemName(k).toLowerCase()))); if (!k) continue; const n = Math.max(1, Math.min(have[k], d.n || 1)); g.edit(b.id, x => { if ((x.inventory[k] -= n) <= 0) delete x.inventory[k]; }); g.say('bad', `${b.name} loses ${itemName(k).toLowerCase()}${n > 1 ? ` × ${n}` : ''}.`); return null; } const i = g.stash.findIndex(s => s.toLowerCase().includes(w) || w.includes(s.toLowerCase())); if (i < 0) return `nobody carries "${d.text}"`; g.say('bad', `Lost: ${g.stash[i]}.`); g.stash.splice(i, 1); return null; }
      case 'build': { const f = d.form ?? {}; if (f.make !== 'person') { const why = g.built.make(f); if (!why) g.built.keep(f); return why; } const p = this.spot(f.room ? '' : `${Number(f.x)},${Number(f.y)}`) ?? g.built.inside(String(f.room), Number(f.x), Number(f.y)), look = String(f.look ?? 'farmer'), id = String(f.id ?? '').toLowerCase().replace(/[^a-z0-9_]/g, ''); if (!p || !look || !id || !String(f.name ?? '')) return 'a person needs an id, a name, a look and a free square';
        const made = T.create(id, { name: String(f.name ?? ''), role: String(f.role ?? '') || 'a stranger', hello: String(f.hello ?? ''), look, at: p }); if (!made) g.built.keep(f); return made; }
      case 'write': if (!d.text) return 'write needs text'; g.built.write(d.text); return null;
      case 'command': return this.admin ? this.admin.order(d.text) : 'No admin attached';
      case 'stop': return null;
      default: return this.extend(d);
    }
  }
  /** Everyone near a spot saves for half damage. A blow from the story never kills outright on its own. */
  private hurt(at: Pt, reach: number, stat: typeof abilities[number], dc: number, dice: number, by: string) {
    const g = this.game; for (const b of g.party) { if (b.down || g.over || dist(b, at) > reach) continue; const ok = g.check(b.id, stat, dc, { save: true }).ok; let n = 0; for (let i = 0; i < dice; i++) n += 1 + Math.floor(g.random() * 6); g.hurt(b.id, Math.max(1, ok ? Math.floor(n / 2) : n), by); }
  }
}
