import { abilities } from '../../rules-engine/src/index';
import type { Admin } from './admin';
import { itemName } from './combat';
import type { Game } from './game';
import { centre, dist, square, type Pt } from './world';

export interface Deed { do: string; who: string; to: string; text: string; n: number; /** What to build. */ form?: Record<string, unknown> }
export const LOOKS = ['warden', 'farmer', 'carter', 'pedlar', 'worker_a', 'worker_b', 'worker_c', 'worker_d'] as const;
export const ZONES = ['fire', 'smoke', 'water', 'frost', 'glow'] as const;
export interface Zone { x: number; y: number; kind: typeof ZONES[number]; left: number }

export function readDeeds(raw: unknown): Deed[] {
  return (Array.isArray(raw) ? raw : [raw]).flatMap(d => d && typeof d.do === 'string'
    ? [{ who: '', to: '', text: '', n: 0, ...d, form: d.form ?? d }] : []);
}

export class Powers {

  routine: (who: string, wish: string) => void = () => {}; admin: Admin | null = null; private burnt = 0;
  extend: (d: Deed) => string | null = d => 'Unknown action ' + d.do;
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
  run(d: Deed): string | null {
    const g = this.game, T = g.town, n = d.who ? this.person(d.who) : undefined;
    switch (d.do) {
      case 'tell': if (!d.text) return 'tell needs text'; g.tell(d.text); return null;
      case 'say': if (!n || !d.text) return `nobody called "${d.who}" is here to speak`; if (n.down) return `${n.name} is out cold`; g.bubble(n.id, d.text, true); return null;
      case 'go': { if (!n) return `nobody called "${d.who}" is here`; const p = this.spot(d.to); if (!p) return `"${d.to}" is not a place`; T.order(n.id, { do: 'go', to: p, near: this.person(d.to) || /^(party|heroes|hero|leader)$/i.test(d.to) ? 1.8 : 0.9, run: d.n > 0 }, { do: 'wait', time: 4 }); return null; }
      case 'leave': if (!n) return `nobody called "${d.who}" is here`; T.flee(n.id); return null;
      case 'enter': return T.summon(d.who) ? null : `"${d.who}" can't come in now`;
      case 'create': { const [name, role, hello] = d.text.split('|').map(s => s.trim()), id = d.who.toLowerCase().replace(/[^a-z0-9_]/g, ''), look = d.to || 'farmer'; if (!id || !name) return 'create needs an id and "Name | who they are | first words"'; return T.create(id, { name: name, role: (role || 'a stranger'), hello: (hello ?? ''), look, }); }
      case 'attack': { const l = d.who.split(',').map(w => this.person(w.trim())).filter(p => !!p); return l.length ? T.turn(l) : `nobody called "${d.who}" is here`; }
      case 'monsters': return this.admin ? this.admin.order('spawn ' + d.to + ' ' + (d.n || 1)) : 'No admin attached';
      case 'zone': {
        const p = this.spot(d.to), kind = ZONES.find(z => z === d.text.toLowerCase()); if (!p) return `"${d.to}" is not a place`; if (!kind) return `zones are ${ZONES.join(', ')}`; const s = square(p), old = this.zones.find(z => z.x === s.x && z.y === s.y), left = d.n || 60;
        if (old) Object.assign(old, { kind, left }); else { this.zones.push({ ...s, kind, left }); } return null;
      }
      case 'clear': { if (d.to === 'all' || !d.to) { this.zones.length = 0; return null; } const p = this.spot(d.to); if (!p) return `"${d.to}" is not a place`; g.flags.zones = this.zones.filter(z => dist(centre(z.x, z.y), p) > 1.6); return null; }
      case 'danger': { if (g.fighting) return 'not during a fight'; const p = this.spot(d.to) ?? { ...g.leader }, stat = abilities.find(a => a === d.text.toLowerCase().slice(0, 3) || a === d.text.toLowerCase()) ?? abilities[1]; this.hurt(p, 2, stat, d.n || 12, 1, 'the danger'); return null; }
      case 'feel': { const s = n && g.story.people[n.id]?.voice.story; if (!s) return `nobody called "${d.who}" is here`; if (d.text === 'calm') delete s.grudge; else if (d.text === 'afraid' || d.text === 'angry') { s.grudge = d.text; delete s.tried.apologise; } else return 'feel is afraid, angry or calm'; return null; }
      case 'door': if (!g.story.door?.key) return 'there is no such door'; g.door(g.story.door.key, d.to === 'open'); return null;
      case 'show': { const who = n ?? g.party.find(b => b.id === d.who); if (!who || !d.text) return `nobody called "${d.who}" is here`; g.float(who, d.text, '#d9c9a3', 1.8); return null; }
      case 'note': if (!d.text) return 'note needs text'; g.note(d.text); return null;
      case 'routine': if (!n || !d.text) return 'Expected a resident and script'; this.routine(n.id, d.text); return null;
      case 'goal': { const l = (g.flags.goals ??= []) as { id: string; text: string; done: boolean }[], id = d.to || d.text, old = l.find(t => t.id === id); if (/^done$/i.test(d.text)) { if (!old) return `there is no goal "${id}"`; old.done = true; } else if (old) old.text = d.text; else if (!d.text) return 'goal needs text'; else l.push({ id, text: d.text, done: false }); g.heard('note'); return null; }
      case 'find': { const t = d.text; if (!t) return 'find needs text'; if (!g.stash.includes(t)) { g.stash.push(t); g.say('good', `Found: ${t}.`); g.heard('good'); } return null; }
      case 'lose': { const l = d.who ? g.party.filter(b => b.id === d.who || b.name.toLowerCase() === d.who.toLowerCase()) : g.party, w = d.text.toLowerCase().trim(); if (!w) return 'lose needs text'; for (const b of l) { const have = g.state.creatures[b.id].inventory, k = Object.keys(have).find(k => have[k] > 0 && (k.toLowerCase() === w || itemName(k).toLowerCase() === w || w.includes(itemName(k).toLowerCase()))); if (!k) continue; const n = Math.max(1, Math.min(have[k], d.n || 1)); g.edit(b.id, x => { if ((x.inventory[k] -= n) <= 0) delete x.inventory[k]; }); g.say('bad', `${b.name} loses ${itemName(k).toLowerCase()}${n > 1 ? ` × ${n}` : ''}.`); return null; } const i = g.stash.findIndex(s => s.toLowerCase().includes(w) || w.includes(s.toLowerCase())); if (i < 0) return `nobody carries "${d.text}"`; g.say('bad', `Lost: ${g.stash[i]}.`); g.stash.splice(i, 1); return null; }
      case 'build': { const f = d.form ?? {}; if (f.make !== 'person') return g.built.make(f); const p = this.spot(f.room ? '' : `${Number(f.x)},${Number(f.y)}`) ?? g.built.inside(String(f.room), Number(f.x), Number(f.y)), look = String(f.look ?? 'farmer'), id = String(f.id ?? '').toLowerCase().replace(/[^a-z0-9_]/g, ''); if (!p || !look || !id || !String(f.name ?? '')) return 'a person needs an id, a name, a look and a free square';
        return T.create(id, { name: String(f.name ?? ''), role: String(f.role ?? '') || 'a stranger', hello: String(f.hello ?? ''), look, at: p }); }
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
  /** Burning floor. Once a round, whoever stands in it saves or burns. */
  tick(dt: number) {
    const g = this.game, l = this.zones; if (!l.length) return; for (const z of l) z.left -= dt; if (l.some(z => z.left <= 0)) g.flags.zones = l.filter(z => z.left > 0);
    if (g.fighting || (this.burnt -= dt) > 0) return; this.burnt = 3; for (const b of g.party) { const s = square(b); if (!b.down && !g.over && l.some(z => z.kind === 'fire' && z.x === s.x && z.y === s.y)) this.hurt(b, 0.1, abilities[1], 12, 1, 'fire'); }
  }
}
