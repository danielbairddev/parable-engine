/** Console commands shared by direct interventions and world scripts. */
import { sketched } from './outdoors';
import { abilities, applyAdmin, items, monster, type Creature, type Point } from '../../rules-engine/src/index';
import { itemName } from './combat';
import type { Battle, Game, Save } from './game';
import { LIQUIDS } from './objects';
import { drawn, slug, type Wanted } from './pictures';
import { centre, dist, square } from './world';

export const HELP: [string, string][] = [
  ['redraw what: words', 'Ask for a better picture of something, like: redraw well: older, with moss'], ['final what', 'You are happy with a picture, so nobody changes it'], ['pictures', 'Which pictures are final, being redrawn, or still stand-ins'],
  ['heal [who|all] [n]', 'Restore hit points, all of them if you give no number'], ['hurt who n', 'Take hit points away'], ['revive [who|all]', 'Bring the dead or unconscious back'], ['kill who|foes', 'Kill a creature, a resident, or every enemy'],
  ['spawn rat|giantRat|centipede|spider [n]', 'Put monsters next to the party'], ['guards [n]', 'Put guards next to the party. They are on nobody\'s side'], ['fight who|all', 'Make the people here attack the party'], ['give item [n] [who|all]', `n is for each hero. Items: ${Object.keys(items).join(', ')}`], ['gold n', 'Add or take party gold'], ['slots [who|all]', 'Restore spell slots'],
  ['set who what n', 'Change a number: hp, maxhp, ac, str, dex, con, int, wis or cha. Such as: set fighter str 20'], ['banish who', 'Take a resident or visitor out of the world'], ['bring who', 'Bring somebody back, even from the dead'],
  ['go place', 'Move the party to a room'], ['door open|close', 'Open or close every door'], ['smash what', 'Break the nearest one, like: smash barrel'], ['mend what|all', 'Make broken things whole again'], ['burn what', 'Set something on fire'], ['douse', 'Put out every fire'], ['spill liquid [n]', `Pour something out by the leader: ${LIQUIDS.join(', ')}`], ['push what [up|down|left|right]', 'Move something one square'], ['open what', 'Open it from here, and see what is in it'], ['item words [in what]', 'Make up a thing and put it somewhere, like: item golden key in crate. Without "in" it lies on the floor by the leader'], ['clean', 'Dry up every puddle and take away smoke and fire'], ['reveal', 'Show the whole map'], ['light', 'Make the leader shine'], ['turns', 'Give the current hero a fresh turn'], ['endfight', 'End the fight, won'], ['say words', 'Speak as the dungeon master'], ['undo', 'Take back the last command'],
];
/** What the ground is called in everyday words, and which picture that is. */
const GROUND: Record<string, string> = { grass: 'ground_grass', meadow: 'ground_grass', road: 'ground_road', dirt_road: 'ground_road', path: 'ground_road', street: 'ground_paved', paving: 'ground_paved', cobbles: 'ground_paved', cobblestones: 'ground_paved', crops: 'ground_crops', barley: 'ground_crops' };
const MANY: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
/** The short command that some plain words come down to, or null. Whoever wants more than that wants the dungeon master. */
export function short(words: string): string | null {
  const w = words.trim().replace(/[.!]+$/, ''); let m: RegExpExecArray | null;
  if ((m = /^(?:please )?(?:teleport|take|move|bring|send|put)(?: me| us| the party| party| the heroes| everyone| everybody|(?: the)? (?:fighter|wizard|rogue|cleric))?(?: back| down| up)? (?:to|into) (?:the )?([\w' -]{2,30})$/i.exec(w))) return `go ${m[1]}`;
  if ((m = /^(?:please )?(?:add|spawn|summon|call|bring|send|put)(?: in)? ?(?:some|a few|a couple of|a|the|(\d+|two|three|four|five|six))? ?(?:more )?(?:guard|warden)(s?)(?: (?:in|into|to|here|next to|at|inside)\b.{0,30})?$/i.exec(w))) return `guards ${m[1] ? MANY[m[1].toLowerCase()] ?? m[1] : m[2] ? 2 : 1}`;
  if ((m = /^(?:please )?(?:start|begin) (?:a )?(?:fight|combat|battle)(?: with (?:the )?([\w' -]{2,30}))?$/i.exec(w))) return `fight ${m[1] ?? 'all'}`;
  return null;
}
export const helpText = HELP.map(([c, t]) => `${c}: ${t}`).join('\n');
const NAMES: Record<string, string> = { giantrat: 'giantRat', rat: 'rat', centipede: 'centipede', spider: 'spider' };

export class Admin {
  private past: { save: Save; battle: Battle | null; label: string; back?: () => void }[] = []; private count = 0;
  /** How many commands have worked. */ done = 0;
  constructor(private game: Game) {}
  /** Runs one command. Always returns what happened, in words. */
  run(raw: string): string {
    const g = this.game, words = raw.trim().replace(/^\//, '').split(/\s+/), cmd = (words.shift() ?? '').toLowerCase(), rest = words.map(w => w.toLowerCase());
    if (cmd === 'undo') { const p = this.past.pop(); if (!p) return 'Nothing to undo.'; g.restore(p.save); g.battle = p.battle; p.back?.(); this.done++; return `Undone: ${p.label}`; }
    if (!HELP.some(([c]) => c.split(' ')[0] === cmd)) return `Unknown command "${cmd}". Type help to see them all.`;
    if (g.acting) return 'Wait for the current move to finish.';
    const before = { save: g.serialize('undo'), battle: g.battle, label: raw.trim() }, said = this.act(cmd, rest, words.join(' '));
    if (said.startsWith('!')) return said.slice(1);
    this.done++; this.past.push(before); if (this.past.length > 20) this.past.shift(); g.sync(); return said;
  }
  /** One command inside a bigger order. Returns null if it worked, or why it didn't. */
  order(raw: string): string | null { const previous = this.past.at(-1), n = this.past.length, said = this.run(short(raw) ?? raw); return this.past.at(-1) !== previous || /^undo$/i.test(raw) && n > 0 ? null : said; }
  /** Makes everything until the returned function is called into one step for undo. */
  begin(label: string, /** Takes back what a save doesn't hold. */ back?: () => void): () => void { const g = this.game, before = { save: g.serialize('undo'), battle: g.battle, label, back }, n = this.past.length; return () => { this.past.splice(n); this.past.push(before); if (this.past.length > 20) this.past.shift(); }; }
  private who(w: string | undefined, all = false): Creature[] {
    const list = Object.values(this.game.state.creatures).filter(c => c.type !== 'object'), heroes = list.filter(c => c.type === 'hero');
    if (!w || w === 'all' || w === 'party') return all ? heroes : [this.game.state.creatures[this.game.leader.id]];
    if (w === 'foes' || w === 'enemies') return list.filter(c => c.type !== 'hero' && !c.dead);
    return list.filter(c => c.id.toLowerCase() === w || this.game.name(c.id).toLowerCase() === w || c.name.toLowerCase() === w).slice(0, 1);
  }
  /** Which picture somebody means: of a person, a thing that is here, the ground, or anything by the name of its file. */
  private picture(words: string): Wanted | null {
    const g = this.game, w = words.trim().replace(/^(the|a|an) /i, ''), key = slug(w); if (!key) return null; if (GROUND[key]) return { name: GROUND[key], kind: 'object', title: w, about: 'A texture of the ground outdoors. It joins up with itself on all sides.', flat: true };
    const n = g.town.known(w); if (n) return { name: n.sprite, kind: 'person', title: n.name, about: '' }; const o = g.objects.find(w); if (o?.prop) return { name: o.prop.sprite, kind: 'object', title: o.name, about: o.about, ...(o.squares.length > 1 && { wide: o.squares.length }) };
    return drawn(key) || sketched(key) || /^(ground|roof|wall)_/.test(key) ? { name: key, kind: 'object', title: w, about: '' } : drawn(`${key}_down`) ? { name: key, kind: 'person', title: w, about: '' } : null;
  }
  private act(cmd: string, a: string[], text: string): string {
    const g = this.game, num = a.map(Number).find(n => Number.isInteger(n)), word = a.find(w => Number.isNaN(Number(w))), names = (l: Creature[]) => l.map(c => c.type === 'hero' ? g.name(c.id) : c.name).join(', ');
    switch (cmd) {
      case 'redraw': case 'final': {
        const [what, ...rest] = text.split(':'), note = rest.join(':').trim(), w = this.picture(what); if (!w) return `!There is no picture of "${what.trim()}" here. Use the name of a thing or a person you can see, or grass, road, street or crops.`;
        if (cmd === 'final') { g.observe('final', w); return `The picture of "${w.title}" is final now. Nobody will change it unless you ask.`; }
        if (!note) return '!Say what should be better, like: redraw well: older, with moss on the stones'; g.observe('redraw', { ...w, better: note.slice(0, 400) }); return `A better picture of "${w.title}" is asked for: ${note}. The one you see stays until the new one is there.`;
      }
      case 'pictures': return g.gallery?.() || '!This game doesn\'t keep a list of pictures.';
      case 'heal': { const l = this.who(word, true).filter(c => !c.dead); if (!l.length) return `!Nobody called "${word}" to heal.`; for (const c of l) { g.wake(c.id, 1); g.edit(c.id, x => { x.hp = Math.min(x.maxHp, num === undefined ? x.maxHp : c.hp + Math.max(1, num)); }); } return `Healed: ${names(l)}.`; }
      case 'revive': { const l = this.who(word, true); if (!l.length) return `!Nobody called "${word}".`; for (const c of l) { g.edit(c.id, x => { x.dead = false; x.exhaustion = 0; }); g.wake(c.id, Math.ceil(c.maxHp / 2)); } return `Back on their feet: ${names(l)}.`; }
      case 'hurt': { const l = this.who(word); if (!l.length || !num) return '!Say who and how much, like: hurt fighter 3'; if (g.fighting) for (const c of l) g.edit(c.id, x => { x.hp = Math.max(c.type === 'hero' ? 1 : 0, x.hp - num); if (!x.hp) x.dead = true; }); else for (const c of l) g.hurt(c.id, Math.abs(num), 'admin'); return `${names(l)}: ${num} damage.`; }
      case 'set': { const c = this.who(a[0])[0], what = a[1] ?? '', n = Number(a[2]); if (!c || !Number.isInteger(n) || n < 0) return '!Say who, what and how much, like: set fighter str 20'; const stat = abilities.find(s => what.startsWith(s)), top = Math.min(n, 999);
        if (stat) g.edit(c.id, x => { x.scores[stat] = Math.max(1, Math.min(30, n)); }); else if (what === 'hp') { if (n > 0) g.wake(c.id, 1); g.edit(c.id, x => { x.hp = Math.min(top, 999); x.maxHp = Math.max(x.maxHp, x.hp); }); } else if (what === 'maxhp') g.edit(c.id, x => { x.maxHp = Math.max(1, top); x.hp = Math.min(x.hp, x.maxHp); }); else if (what === 'ac') g.edit(c.id, x => { x.naturalAC = top - (x.shield ? 2 : 0); }); else return '!You can set hp, maxhp, ac, str, dex, con, int, wis and cha.'; return `${names([c])}: ${what} is ${n}.`; }
      case 'banish': case 'bring': { const id = a.join('_'), n = g.town.known(id) ?? g.town.known(a[0] ?? ''); if (!n) return `!Nobody called "${a.join(' ')}".`; if (g.fighting) return '!Not during a fight.'; return cmd === 'banish' ? (g.town.erase(n.id, false), `${n.name} is gone.`) : (g.town.back(n.id), `${n.name} is here.`); }
      case 'kill': { const them = g.fighting ? null : g.town.known(a[0] ?? ''); if (them) { g.town.erase(them.id, true); return `Dead: ${them.name}.`; } const l = this.who(word ?? 'nobody').filter(c => !c.dead); if (!l.length) return '!Say who, like: kill rat3, or: kill foes'; for (const c of l) g.edit(c.id, x => { x.hp = 0; x.dead = true; x.hidden = 0; }); this.over(); return `Dead: ${names(l)}.`; }
      case 'endfight': { if (!g.fighting) return '!There is no fight.'; for (const c of this.who('foes')) g.edit(c.id, x => { x.hp = 0; x.dead = true; x.hidden = 0; }); this.over(); return 'The fight is over.'; }
      case 'slots': { const l = this.who(word, true); for (const c of l) g.edit(c.id, x => { x.slots = x.maxSlots; }); return 'Spell slots restored.'; }
      case 'gold': if (num === undefined) return '!How much?'; g.gold = Math.max(0, g.gold + num); return `The party has ${g.gold} gold.`;
      case 'give': { const item = Object.keys(items).find(k => a.some(w => k.toLowerCase() === w || itemName(k).toLowerCase().includes(w) && w.length > 3)); if (!item) return `!Items: ${Object.keys(items).join(', ')}`; const to = this.who(a.find(w => /^(all|party|everyone)$/.test(w) || g.party.some(b => b.id === w || b.name.toLowerCase() === w))?.replace('everyone', 'all'), a.some(w => /^(all|party|everyone)$/.test(w))), n = Math.max(1, Math.min(20, num ?? 1)); for (const c of to) g.edit(c.id, x => { x.inventory[item] = (x.inventory[item] ?? 0) + n; }); return `${names(to)} ${to.length > 1 ? 'each receive' : 'receives'} ${n} × ${itemName(item)}.`; }
      case 'light': g.edit(g.leader.id, x => { if (!x.effects.some(e => e.name === 'light')) x.effects.push({ name: 'light', source: x.id }); }); return `${g.leader.name} shines.`;
      case 'smash': { const o = text ? g.objects.find(text) : undefined; if (!o) return `!There is no "${text}" here. Here: ${g.built.furniture(g.room) || 'nothing'}.`; if (o.broken || o.fixed) return `!${o.broken ? `${o.name} is in pieces already.` : o.fixed}`; g.wreck(o.id); return `Smashed: ${o.kind.name.toLowerCase()}.`; }
      case 'burn': { const o = text ? g.objects.find(text) : undefined; if (!o) return `!There is no "${text}" here. Here: ${g.built.furniture(g.room) || 'nothing'}.`; const why = g.hazards.ignite(o.id); return why ? `!${why}` : `On fire: ${o.kind.name.toLowerCase()}.`; }
      case 'douse': g.hazards.calm(); return 'Every fire is out.';
      case 'open': { const o = text ? g.objects.find(text) : undefined; if (!o) return `!There is no "${text}" here. Here: ${g.built.furniture(g.room) || 'nothing'}.`; if (o.broken || !o.kind.opens) return `!${o.name} can't be opened.`; g.bags.unlid(o.id); return g.bags.words(g.objects.get(o.id)!); }
      case 'item': { const m = /^(.+?)(?:\s+(?:in|into|inside)\s+(.+))?$/i.exec(text), o = m?.[2] ? g.objects.find(m[2]) : undefined; if (!m) return '!Say what, like: item golden key in crate'; if (m[2] && (!o || o.broken || !o.kind.opens)) return `!There is nothing called "${m[2]}" here to put it in.`; const name = m[1][0].toUpperCase() + m[1].slice(1); if (o) g.bags.stow(o.id, name); else g.bags.lay(name, square(g.leader)); return o ? `${name} is in ${g.objects.the(o.id)} now.` : `On the floor: ${name}.`; }
      case 'clean': g.hazards.calm(); g.hazards.clear(); return 'The floor is clean.';
      case 'spill': { const of = LIQUIDS.find(l => a.includes(l)); if (!of) return `!Say what, like: spill oil 5. Liquids: ${LIQUIDS.join(', ')}`; const s = square(g.leader), d = { up: [0, -2], down: [0, 2], left: [-2, 0], right: [2, 0] }[g.leader.dir], p = { x: s.x + d[0], y: s.y + d[1] }; g.hazards.spill([g.world.open(p.x, p.y) ? p : s], of, Math.max(1, Math.min(30, num ?? 4))); return `Spilled: ${of}.`; }
      case 'push': { const way = ({ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as Record<string, number[]>)[a.at(-1) ?? ''], name = way ? a.slice(0, -1).join(' ') : text, o = name ? g.objects.find(name) : undefined; if (!o) return `!There is no "${name}" here. Here: ${g.built.furniture(g.room) || 'nothing'}.`; if (o.broken || o.edge || o.kind.grime || o.kind.stays) return `!${o.name} can't be moved.`; const why = g.built.shift(o.id, way ? { x: way[0], y: way[1] } : g.hands.heading(o), true); return why ? `!${why[0].toUpperCase()}${why.slice(1)}.` : `Moved: ${o.kind.name.toLowerCase()}.`; }
      case 'mend': { const all = a[0] === 'all' || !a.length, hurt = Object.keys((g.flags.objects ?? {}) as object), o = all ? undefined : g.objects.list(g.room).filter(o => hurt.includes(o.id) && a.some(w => o.kind.name.toLowerCase().includes(w)))[0] ?? g.objects.get(text); if (!all && !o) return `!Nothing broken here is called "${text}".`; if (!hurt.length) return 'Nothing is broken.'; const why = g.built.mend(all ? hurt : [o!.id]); return why ? `!${why[0].toUpperCase()}${why.slice(1)}.` : `Mended: ${all ? 'everything' : o!.kind.name.toLowerCase()}.`; }
      case 'reveal': g.flags.everything = !g.flags.everything; return g.flags.everything ? 'The whole map is visible.' : 'The map is dark again.';
      case 'door': { const open = a[0] !== 'close'; for (const [k, e] of Object.entries(g.state.board.edges!)) if (e.kind === 'door') g.door(k, open); return `Every door is ${open ? 'open' : 'closed'}.`; }
      case 'go': { const m = g.story.map, want = a.join(' '), room = Object.keys(m.names).find(r => want && (r.includes(want) || want.includes(r) || m.names[r].toLowerCase().includes(want))); if (!room) return `!Places: ${Object.keys(m.names).join(', ')}`; if (g.fighting) this.act('endfight', [], '');
        const free = m.rooms.flatMap((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; return r === room && g.world.open(p.x, p.y) ? [p] : []; }), mid = free[Math.floor(free.length / 2)]; free.sort((p, q) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(q.x - mid.x, q.y - mid.y)); g.flags.below = !m.bright.includes(room); g.move(free.slice(0, 4), 'down'); return `The party is in ${m.names[room].replace(/\.$/, '')}.`; }
      case 'turns': { const id = g.mine; if (!id) return '!It is not a hero\'s turn.'; g.edit(id, x => { x.action = x.bonus = x.reaction = x.interaction = 1; x.moved = 0; x.dash = 0; }); return `${g.name(id)} can act again.`; }
      case 'say': if (!text) return '!Say what?'; g.tell(text); return 'Said.';
      case 'guards': {
        if (g.fighting) return '!Not during a fight.'; const L = square(g.leader), want = Math.min(6, Math.max(1, num ?? 2)), names = ['Aldric', 'Bryn', 'Cade', 'Dunstan', 'Edda', 'Fenna', 'Garrick', 'Hesper', 'Ivo', 'Joan'].filter(n => !g.town.known(`guard_${n.toLowerCase()}`)), came: string[] = [];
        const near = [...Array(81).keys()].map(i => ({ x: L.x + i % 9 - 4, y: L.y + Math.floor(i / 9) - 4 })), far = (p: Point) => Math.hypot(p.x - L.x, p.y - L.y);
        for (const p of near.filter(p => far(p) >= 2 && g.roomAt(centre(p.x, p.y)) === g.room && g.world.open(p.x, p.y)).sort((p, q) => far(p) - far(q))) {
          const name = names[came.length]; if (came.length === want || !name) break; if ([...g.party, ...g.world.npcs].some(u => dist(u, centre(p.x, p.y)) < 1)) continue;
          if (!g.powers.run({ do: 'build', who: '', to: '', text: '', n: 0, form: { make: 'person', id: `guard_${name.toLowerCase()}`, name: `Guard ${name}`, look: 'warden', role: 'a guard who keeps an eye on everybody', x: p.x, y: p.y } })) came.push(name);
        }
        return came.length ? `${came.length === 1 ? 'A guard is' : `${came.length} guards are`} here: ${came.join(', ')}.` : '!There is no room here.';
      }
      case 'fight': {
        const here = g.world.npcs.filter(n => !n.down && g.roomAt(n) === g.room), want = a.filter(w => w !== 'the').join(' '), all = !want || want === 'all' || want === 'everyone', l = all ? here : here.filter(n => n.id === want.replace(/ /g, '_') || n.name.toLowerCase() === want || n.name.toLowerCase().split(' ').includes(want) || /^guards?$/.test(want) && n.sprite === 'warden');
        if (!l.length) return `!${all ? 'Nobody is here' : `Nobody called "${want}" is here`}. For monsters, type something like: spawn giantRat 2`; const why = g.town.turn(l); return why ? `!They can't fight: ${why}.` : `A fight: ${l.map(n => n.name).join(', ')}.`;
      }
      case 'spawn': {
        const kind = NAMES[word ?? '']; if (!kind) return `!Monsters: ${Object.values(NAMES).join(', ')}`; const from = g.fighting ? g.state.creatures[g.leader.id].pos : square(g.leader), n = Math.max(1, num ?? 1), taken = new Set([...Object.values(g.state.creatures).filter(c => !c.dead && c.type !== 'hero').map(c => `${c.pos.x},${c.pos.y}`), ...g.party.map(b => { const s = square(b); return `${s.x},${s.y}`; })]);
        const spots: Point[] = [], seen = new Set([`${from.x},${from.y}`]), todo = [from], big = kind === 'spider', fits = (p: Point) => (big ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]).every(([x, y]) => g.world.open(p.x + x, p.y + y) && !taken.has(`${p.x + x},${p.y + y}`)) && (!big || (g.world.crosses(p.x, p.y, p.x + 1, p.y) && g.world.crosses(p.x, p.y, p.x, p.y + 1) && g.world.crosses(p.x + 1, p.y, p.x + 1, p.y + 1) && g.world.crosses(p.x, p.y + 1, p.x + 1, p.y + 1)));
        while (todo.length && spots.length < n) { const p = todo.shift()!; if (Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y)) >= 2 && fits(p)) { spots.push(p); for (const [x, y] of big ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) taken.add(`${p.x + x},${p.y + y}`); } for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const k = `${p.x + x},${p.y + y}`; if (!seen.has(k) && g.world.steps(p.x, p.y, x, y)) { seen.add(k); todo.push({ x: p.x + x, y: p.y + y }); } } }
        if (!spots.length) return '!There is no room here.';
        const list = spots.map(p => monster(kind, `admin${++this.count}_${g.state.serial}`, p));
        if (g.fighting) { g.place(list); const r = applyAdmin(g.state, { field: 'encounter', value: { order: [...g.state.order, ...list.map(c => c.id)] } }); if (r.ok) g.state = r.state; }
        else { for (const old of g.foes.filter(b => b.dead)) g.remove(old.id); g.place(list); g.fight({ id: 'admin', name: 'A sudden fight', surprised: [], intro: `Out of nowhere: ${list.length > 1 ? `${list.length} × ` : ''}${list[0].name}!` }); }
        return `${list.length} × ${list[0].name}.`;
      }
    }
    return '!That command is not finished yet.';
  }
  /** Ends a fight nobody is left to fight. */
  private over() { const g = this.game; if (g.fighting && !Object.values(g.state.creatures).some(c => c.type !== 'hero' && c.type !== 'object' && !c.dead)) { const r = applyAdmin(g.state, { field: 'encounter', value: { outcome: 'party' } }); if (r.ok) { if (g.state.pending) g.scene = null; g.state = r.state; delete g.state.pending; } } }
}
