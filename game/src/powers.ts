/**
 * What the dungeon master can do to the world. One list of verbs, used by its plans and by the scripts it writes. Every deed is checked here,
 * and one that makes no sense is skipped. Money, treasure, experience, healing and dice are missing on purpose: those belong to the game's rules.
 */
import { abilities } from '../../rules-engine/src/index';
import type { Admin } from './admin';
import { itemName } from './combat';
import type { Game } from './game';
import { centre, dist, square, type Pt } from './world';

export interface Deed { do: Verb; who: string; to: string; text: string; n: number; /** What to build. */ form?: Record<string, unknown> }
export const VERBS = ['tell', 'say', 'go', 'leave', 'enter', 'create', 'attack', 'monsters', 'zone', 'clear', 'danger', 'feel', 'door', 'show', 'note', 'goal', 'find', 'lose', 'routine', 'build', 'write', 'stop', 'command'] as const;
export type Verb = typeof VERBS[number];
export const LOOKS = ['warden', 'farmer', 'carter', 'pedlar', 'worker_a', 'worker_b', 'worker_c', 'worker_d'] as const;
export const ZONES = ['fire', 'smoke', 'water', 'frost', 'glow'] as const;
export interface Zone { x: number; y: number; kind: typeof ZONES[number]; left: number }
const KINDS: Record<string, number> = { rat: 3, giantRat: 3, centipede: 2, spider: 1 };
export const GUIDE = `tell: text = something everyone sees or hears happen.
say: who speaks, text = their words.
go: who walks, to = a place id, a person's id, or "x,y". n = 1 to run.
leave: who goes out by the front door.
enter: who = the id of a listed visitor who comes in.
create: somebody new comes in by the front door. who = a new short lowercase id, to = one of ${LOOKS.join('/')} (what they look like), text = "Name | who they are and what they want | first words", n = how tough: 0 ordinary, 1 trained guard, 2 dangerous.
attack: who (an id, or several with commas) turns on the heroes, and a fight starts.
monsters: to = one of ${Object.keys(KINDS).join('/')}, n = how many. They attack at once.
zone: to = place id, person id or "x,y", text = one of ${ZONES.join('/')}, n = seconds it lasts. Fire burns whoever stands in it.
clear: to = where to put out or remove zones, or "all".
danger: every hero within 10 feet of "to" must save or be hurt. text = strength/dexterity/constitution/wisdom, n = difficulty 8 to 18.
feel: who, text = afraid/angry/calm. How they feel about the heroes from now on.
door: to = open/closed. The front door.
show: who, text = one or two words that float above them.
note: text = a line for the heroes' journal.
goal: text = something new for the heroes to do, to = a short id. The same id with text "done" ticks it off.
find: text = a small object the heroes now carry, such as a brass key or a letter. It has no value in money and no magic.
lose: who = a hero, text = one thing they carry that is broken, used up or taken from them, n = how many.
routine: who, text = how they spend their time from now on.
`;
/** Only for scripts. */ export const STOP = 'build: {do:"build", make:...} with one of the building forms below.\nstop: ends the script that says it.';
/** Only for what follows from something the heroes do. */ export const WRITE = 'write: text = a place or event you have not worked out yet. The world waits while you write it. Use it when the heroes get somewhere that does not exist so far.';

const plain = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
/** Turns anything into a list of deeds, dropping what isn't one. */
export function readDeeds(raw: unknown): Deed[] {
  return (Array.isArray(raw) ? raw : raw ? [raw] : []).slice(0, 8).flatMap(r => { const d = r as Record<string, unknown> | null; return d && typeof d === 'object' && VERBS.includes(d.do as Verb) ? [{ do: d.do as Verb, who: plain(d.who, 60), to: plain(d.to, 40), text: plain(d.text, 300), n: Number.isFinite(d.n) ? Math.round(d.n as number) : 0, ...(d.do === 'build' ? { form: JSON.parse(JSON.stringify(d.form ?? d)) as Record<string, unknown> } : {}) }] : []; });
}

export class Powers {
  /** Set by the page: writes a new routine for somebody. */
  routine: (who: string, wish: string) => void = () => {}; admin: Admin | null = null; private burnt = 0;
  constructor(private game: Game) {}
  get zones(): Zone[] { return (this.game.flags.zones ??= []) as Zone[]; }
  private person(id: string) { return this.game.world.npcs.find(n => n.id === id || n.name.toLowerCase() === id.toLowerCase()); }
  /** A place, a person, a hero or "x,y", as a spot on the floor. */
  spot(to: string): Pt | null {
    const g = this.game, xy = /^\[?\s*(-?\d+)\s*,\s*(-?\d+)\s*\]?$/.exec(to); if (xy) { const x = Number(xy[1]), y = Number(xy[2]), m = g.story.map; return x >= 0 && y >= 0 && x < m.w && y < m.h && m.rooms[y * m.w + x] ? centre(x, y) : null; }
    if (/^(party|heroes|hero|leader)$/i.test(to)) return { ...g.leader }; const p = g.story.places?.find(p => p.id === to); if (p) return centre(p.x, p.y); if (to === 'door' && g.story.door) return centre(g.story.door.at.x, g.story.door.at.y);
    const who = this.person(to) ?? g.party.find(b => b.id === to); return who ? { x: who.x, y: who.y } : null;
  }
  /** Carries out one deed. Returns null if it worked, or why it didn't. */
  run(d: Deed, owner = false): string | null {
    const g = this.game, T = g.town, n = d.who ? this.person(d.who) : undefined; if (g.over) return 'the game is over';
    switch (d.do) {
      case 'tell': if (!d.text) return 'tell needs text'; g.tell(d.text); return null;
      case 'say': if (!n || !d.text) return `nobody called "${d.who}" is here to speak`; if (n.down) return `${n.name} is out cold`; g.bubble(n.id, d.text.slice(0, 160), true); return null;
      case 'go': { if (!n) return `nobody called "${d.who}" is here`; const p = this.spot(d.to); if (!p) return `"${d.to}" is not a place`; T.order(n.id, { do: 'go', to: p, near: this.person(d.to) || /^(party|heroes|hero|leader)$/i.test(d.to) ? 1.8 : 0.9, run: d.n > 0 }, { do: 'wait', time: 4 }); return null; }
      case 'leave': if (!n) return `nobody called "${d.who}" is here`; T.flee(n.id); return null;
      case 'enter': return T.summon(d.who) ? null : `"${d.who}" can't come in now`;
      case 'create': { const [name, role, hello] = d.text.split('|').map(s => s.trim()), id = d.who.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20), look = LOOKS.find(l => l === d.to); if (!id || !name) return 'create needs an id and "Name | who they are | first words"'; if (!look) return `looks are ${LOOKS.join(', ')}`; return T.create(id, { name: name.slice(0, 24), role: (role || 'a stranger').slice(0, 160), hello: (hello ?? '').slice(0, 140), look, tough: Math.max(0, Math.min(2, d.n)) }); }
      case 'attack': { const l = d.who.split(',').map(w => this.person(w.trim())).filter(p => !!p); return l.length ? T.turn(l) : `nobody called "${d.who}" is here`; }
      case 'monsters': { const kind = Object.keys(KINDS).find(k => k.toLowerCase() === d.to.toLowerCase()); if (!kind || !this.admin) return `monsters are ${Object.keys(KINDS).join(', ')}`; if (!owner && g.state.time - Number(g.flags.lastMonsters ?? -999) < 120) return 'monsters came only a moment ago'; g.flags.lastMonsters = g.state.time; const said = this.admin.run(`spawn ${kind} ${Math.max(1, Math.min(KINDS[kind], d.n || 1))}`); return /×/.test(said) ? null : said; }
      case 'zone': {
        const p = this.spot(d.to), kind = ZONES.find(z => z === d.text.toLowerCase()); if (!p) return `"${d.to}" is not a place`; if (!kind) return `zones are ${ZONES.join(', ')}`; const s = square(p), old = this.zones.find(z => z.x === s.x && z.y === s.y), left = Math.max(5, Math.min(600, d.n || 60));
        if (old) Object.assign(old, { kind, left }); else { if (this.zones.length >= 40) return 'there are too many zones already'; this.zones.push({ ...s, kind, left }); } return null;
      }
      case 'clear': { if (d.to === 'all' || !d.to) { this.zones.length = 0; return null; } const p = this.spot(d.to); if (!p) return `"${d.to}" is not a place`; g.flags.zones = this.zones.filter(z => dist(centre(z.x, z.y), p) > 1.6); return null; }
      case 'danger': { if (g.fighting) return 'not during a fight'; const p = this.spot(d.to) ?? { ...g.leader }, stat = abilities.find(a => a === d.text.toLowerCase().slice(0, 3) || a === d.text.toLowerCase()) ?? abilities[1]; this.hurt(p, 2, stat, Math.max(8, Math.min(18, d.n || 12)), 1, 'the danger'); return null; }
      case 'feel': { const s = n && g.story.people[n.id]?.voice.story; if (!s) return `nobody called "${d.who}" is here`; if (d.text === 'calm') delete s.grudge; else if (d.text === 'afraid' || d.text === 'angry') { s.grudge = d.text; delete s.tried.apologise; } else return 'feel is afraid, angry or calm'; return null; }
      case 'door': if (!g.story.door?.key) return 'there is no such door'; g.door(g.story.door.key, d.to === 'open'); return null;
      case 'show': { const who = n ?? g.party.find(b => b.id === d.who); if (!who || !d.text) return `nobody called "${d.who}" is here`; g.float(who, d.text.slice(0, 24), '#d9c9a3', 1.8); return null; }
      case 'note': if (!d.text) return 'note needs text'; g.note(d.text.slice(0, 200)); return null;
      case 'routine': if (!n || !d.text) return `nobody called "${d.who}" is here`; this.routine(n.id, d.text); return null;
      case 'goal': { const l = (g.flags.goals ??= []) as { id: string; text: string; done: boolean }[], id = d.to || d.text.slice(0, 20), old = l.find(t => t.id === id); if (/^done$/i.test(d.text)) { if (!old) return `there is no goal "${id}"`; old.done = true; } else if (old) old.text = d.text; else if (!d.text) return 'goal needs text'; else if (l.length >= 5) return 'there are enough goals'; else l.push({ id, text: d.text.slice(0, 90), done: false }); g.heard('note'); return null; }
      case 'find': { const t = d.text.slice(0, 60); if (!t) return 'find needs text'; if (g.stash.length >= 20) return 'their bags are full of odds and ends'; if (!g.stash.includes(t)) { g.stash.push(t); g.say('good', `Found: ${t}.`); g.heard('good'); } return null; }
      case 'lose': { const l = d.who ? g.party.filter(b => b.id === d.who || b.name.toLowerCase() === d.who.toLowerCase()) : g.party, w = d.text.toLowerCase().trim(); if (!w) return 'lose needs text'; for (const b of l) { const have = g.state.creatures[b.id].inventory, k = Object.keys(have).find(k => have[k] > 0 && (k.toLowerCase() === w || itemName(k).toLowerCase() === w || w.includes(itemName(k).toLowerCase()))); if (!k) continue; const n = Math.max(1, Math.min(have[k], d.n || 1)); g.edit(b.id, x => { if ((x.inventory[k] -= n) <= 0) delete x.inventory[k]; }); g.say('bad', `${b.name} loses ${itemName(k).toLowerCase()}${n > 1 ? ` × ${n}` : ''}.`); return null; } const i = g.stash.findIndex(s => s.toLowerCase().includes(w) || w.includes(s.toLowerCase())); if (i < 0) return `nobody carries "${d.text}"`; g.say('bad', `Lost: ${g.stash[i]}.`); g.stash.splice(i, 1); return null; }
      case 'build': { const f = d.form ?? {}; if (f.make !== 'person') return g.built.make(f); const p = this.spot(f.room ? '' : `${Number(f.x)},${Number(f.y)}`) ?? g.built.inside(String(f.room), Number(f.x), Number(f.y)), look = LOOKS.find(l => l === f.look), id = plain(f.id, 20).toLowerCase().replace(/[^a-z0-9_]/g, ''); if (!p || !look || !id || !plain(f.name, 24)) return 'a person needs an id, a name, a look and a free square';
        return T.create(id, { name: plain(f.name, 24), role: plain(f.role, 160) || 'a stranger', hello: plain(f.hello, 140), look, tough: Math.max(0, Math.min(2, Number(f.tough) || 0)), at: p }); }
      case 'write': if (!d.text) return 'write needs text'; g.built.write(d.text); return null;
      case 'command': { if (!owner || !this.admin) return 'only the game\'s owner can do that'; if (/^\W*(dm|undo|routine)\b/i.test(d.text)) return 'that command can\'t be used here'; return this.admin.order(d.text); }
      case 'stop': return null;
    }
  }
  /** Everyone near a spot saves for half damage. A blow from the story never kills outright on its own. */
  private hurt(at: Pt, reach: number, stat: typeof abilities[number], dc: number, dice: number, by: string) {
    const g = this.game; for (const b of g.party) { if (b.down || g.over || dist(b, at) > reach) continue; const ok = g.check(b.id, stat, dc, { save: true }).ok; let n = 0; for (let i = 0; i < dice; i++) n += 1 + Math.floor(g.random() * 6); g.hurt(b.id, Math.max(1, ok ? Math.floor(n / 2) : n), by); }
  }
  /** Burning floor. Once a round, whoever stands in it saves or burns. */
  tick(dt: number) {
    const g = this.game, l = this.zones; if (!l.length) return; for (const z of l) z.left -= dt; if (l.some(z => z.left <= 0)) g.flags.zones = l.filter(z => z.left > 0);
    if (g.fighting || (this.burnt -= dt) > 0) return; this.burnt = 3; for (const b of g.party) { const s = square(b); if (!b.down && !g.over && l.some(z => z.kind === 'fire' && z.x === s.x && z.y === s.y)) this.hurt(b, 0.1, abilities[1], 12, 1, 'fire'); }
  }
}
