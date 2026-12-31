/** The game owner's commands. They change anything, skip every rule, and can be undone. Only the admin box can reach this. */
import { abilities, applyAdmin, items, monster, type Creature, type Point } from '../../rules-engine/src/index';
import { itemName } from './combat';
import type { Laws } from './laws';
import type { Battle, Game, Save } from './game';
import { square } from './world';

export const HELP: [string, string][] = [
  ['heal [who|all] [n]', 'Restore hit points, all of them if you give no number'], ['hurt who n', 'Take hit points away'], ['revive [who|all]', 'Bring the dead or unconscious back'], ['kill who|foes', 'Kill a creature, a resident, or every enemy'],
  ['spawn rat|giantRat|centipede|spider [n]', 'Put monsters next to the party'], ['give item [n] [who|all]', `n is for each hero. Items: ${Object.keys(items).join(', ')}`], ['gold n', 'Add or take party gold'], ['slots [who|all]', 'Restore spell slots'],
  ['set who what n', 'Change a number: hp, maxhp, ac, str, dex, con, int, wis or cha. Such as: set fighter str 20'], ['banish who', 'Take a resident or visitor out of the world'], ['bring who', 'Bring somebody back, even from the dead'],
  ['go place', 'Move the party to a room'], ['door open|close', 'Open or close every door'], ['reveal', 'Show the whole map'], ['light', 'Make the leader shine'], ['turns', 'Give the current hero a fresh turn'], ['endfight', 'End the fight, won'], ['say words', 'Speak as the dungeon master'], ['routine who words', 'Have the dungeon master write a new daily routine for someone, such as: routine tobin sulk by the fire'], ['dm words', 'Have the dungeon master stop the world and make something happen: people, places, events, even new rules. Such as: dm a tax collector arrives and wants to count the barrels'], ['rules [clear]', 'Show the rules the dungeon master added to the world, or remove them'], ['undo', 'Take back the last command'],
];
export const helpText = HELP.map(([c, t]) => `${c}: ${t}`).join('\n');
const NAMES: Record<string, string> = { giantrat: 'giantRat', rat: 'rat', centipede: 'centipede', spider: 'spider' };

export class Admin {
  private past: { save: Save; battle: Battle | null; label: string }[] = []; private count = 0;
  /** Set by the page: starts writing a routine. The answer comes later. */
  direct: (id: string, wish: string) => void = () => {};
  /** Set by the page: the dungeon master stops the world and changes it. */
  ask: (words: string) => void = () => {}; rules: () => Laws | null = () => null;
  constructor(private game: Game) {}
  /** Runs one command. Always returns what happened, in words. */
  run(raw: string): string {
    const g = this.game, words = raw.trim().replace(/^\//, '').split(/\s+/), cmd = (words.shift() ?? '').toLowerCase(), rest = words.map(w => w.toLowerCase());
    if (cmd === 'undo') { const p = this.past.pop(); if (!p) return 'Nothing to undo.'; g.restore(p.save); g.battle = p.battle; return `Undone: ${p.label}`; }
    if (!HELP.some(([c]) => c.split(' ')[0] === cmd)) return `Unknown command "${cmd}". Type help to see them all.`;
    if (g.acting) return 'Wait for the current move to finish.';
    const before = { save: g.serialize('undo'), battle: g.battle, label: raw.trim() }, said = this.act(cmd, rest, words.join(' '));
    if (said.startsWith('!')) return said.slice(1);
    this.past.push(before); if (this.past.length > 20) this.past.shift(); g.sync(); return said;
  }
  /** One command inside a bigger order. Returns null if it worked, or why it didn't. */
  order(raw: string): string | null { const n = this.past.length, said = this.run(raw); return this.past.length > n ? null : said; }
  /** Makes everything until the returned function is called into one step for undo. */
  begin(label: string): () => void { const g = this.game, before = { save: g.serialize('undo'), battle: g.battle, label }, n = this.past.length; return () => { this.past.splice(n); this.past.push(before); if (this.past.length > 20) this.past.shift(); }; }
  private who(w: string | undefined, all = false): Creature[] {
    const list = Object.values(this.game.state.creatures).filter(c => c.type !== 'object'), heroes = list.filter(c => c.type === 'hero');
    if (!w || w === 'all' || w === 'party') return all ? heroes : [this.game.state.creatures[this.game.leader.id]];
    if (w === 'foes' || w === 'enemies') return list.filter(c => c.type !== 'hero' && !c.dead);
    return list.filter(c => c.id.toLowerCase() === w || this.game.name(c.id).toLowerCase() === w || c.name.toLowerCase() === w).slice(0, 1);
  }
  private act(cmd: string, a: string[], text: string): string {
    const g = this.game, num = a.map(Number).find(n => Number.isInteger(n)), word = a.find(w => Number.isNaN(Number(w))), names = (l: Creature[]) => l.map(c => c.type === 'hero' ? g.name(c.id) : c.name).join(', ');
    switch (cmd) {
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
      case 'reveal': g.flags.everything = !g.flags.everything; return g.flags.everything ? 'The whole map is visible.' : 'The map is dark again.';
      case 'door': { const open = a[0] !== 'close'; for (const [k, e] of Object.entries(g.state.board.edges!)) if (e.kind === 'door') g.door(k, open); return `Every door is ${open ? 'open' : 'closed'}.`; }
      case 'go': { if (g.fighting) return '!Not during a fight.'; const m = g.story.map, want = a.join(' '), room = Object.keys(m.names).find(r => want && (r.includes(want) || want.includes(r) || m.names[r].toLowerCase().includes(want))); if (!room) return `!Places: ${Object.keys(m.names).join(', ')}`;
        const free = m.rooms.flatMap((r, i) => { const p = { x: i % m.w, y: Math.floor(i / m.w) }; return r === room && g.world.open(p.x, p.y) ? [p] : []; }), mid = free[Math.floor(free.length / 2)]; free.sort((p, q) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(q.x - mid.x, q.y - mid.y)); g.flags.below = !m.bright.includes(room); g.move(free.slice(0, 4), 'down'); return `The party is in ${m.names[room]}.`; }
      case 'turns': { const id = g.mine; if (!id) return '!It is not a hero\'s turn.'; g.edit(id, x => { x.action = x.bonus = x.reaction = x.interaction = 1; x.moved = 0; x.dash = 0; }); return `${g.name(id)} can act again.`; }
      case 'routine': { const n = g.world.npcs.find(n => n.id === a[0] || n.name.toLowerCase() === a[0]), wish = text.trim().split(/\s+/).slice(1).join(' '); if (!n || !wish) return `!Say who and what, like: routine ${g.world.npcs[1]?.id ?? 'someone'} sweep the floor and grumble. People: ${g.world.npcs.map(n => n.id).join(', ')}`; this.direct(n.id, wish); return `!The dungeon master is writing a routine for ${n.name}.`; }
      case 'dm': if (!text) return '!Say what should happen, like: dm the barrels start to hum'; this.ask(text); return '!The dungeon master stops the world to work it out.';
      case 'rules': { const r = this.rules(); if (!r) return '!No rules.'; if (a[0] === 'clear') { r.drop(); return 'The dungeon master\'s rules are gone.'; } return `!${r.list.map(l => `${l.about} (${Math.round(l.left / 60)} more minutes at most)`).join('\n') || 'The dungeon master has not added any rules.'}`; }
      case 'say': if (!text) return '!Say what?'; g.tell(text); return 'Said.';
      case 'spawn': {
        const kind = NAMES[word ?? '']; if (!kind) return `!Monsters: ${Object.values(NAMES).join(', ')}`; const from = g.fighting ? g.state.creatures[g.leader.id].pos : square(g.leader), n = Math.max(1, Math.min(8, num ?? 1)), taken = new Set([...Object.values(g.state.creatures).filter(c => !c.dead && c.type !== 'hero').map(c => `${c.pos.x},${c.pos.y}`), ...g.party.map(b => { const s = square(b); return `${s.x},${s.y}`; })]);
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
  private over() { const g = this.game; if (g.fighting && !Object.values(g.state.creatures).some(c => c.type !== 'hero' && c.type !== 'object' && !c.dead)) { const r = applyAdmin(g.state, { field: 'encounter', value: { outcome: 'party' } }); if (r.ok) { g.state = r.state; delete g.state.pending; } } }
}
