import { abilities } from '../../rules-engine/src/index';
import type { Admin } from './admin';
import { itemName } from './combat';
import type { Game } from './game';
import { named } from './goods';
import { ZONES } from './hazards';
import { LIQUIDS } from './objects';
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
      case 'open': case 'close': { const o = g.objects.find(d.to || d.text || d.who); if (!o) return `there is no object "${d.to || d.text || d.who}" here`; if (o.broken || !o.kind.opens) return `${o.id} can't be opened`; if (d.do === 'open') g.bags.unlid(o.id, d.who || undefined); else { g.objects.mark(o.id, { open: undefined }); g.heard('lid'); } return null; }
      case 'put': { const l = d.text.split(/\s*[,;\n]\s*/).filter(Boolean), o = g.objects.find(d.to), p = o?.kind.opens && !o.broken ? null : this.spot(d.to) ?? (o && centre(o.squares[0].x, o.squares[0].y)); if (!l.length) return 'put needs text: what it is'; if (!o && !p) return `there is no object or place "${d.to}" here`; for (const n of l) if (p) g.bags.lay(n, square(p)); else g.bags.stow(o!.id, n); g.observe('object', { id: o?.id ?? '', put: l, to: d.to }); return null; }
      case 'take': { const o = g.objects.find(d.to || d.who); if (!o) return `there is no object "${d.to || d.who}" here`; if (o.loose) { g.bags.sweep(o.id); return null; } const have = g.objects.inside(o), n = d.text ? named(have, d.text) : undefined; if (!have.length || d.text && !n) return `${d.text ? `"${d.text}"` : 'nothing'} is in ${o.id}`.replace(/^("[^]*") is/, '$1 is not'); const left = [...have]; if (n) left.splice(left.indexOf(n), 1); g.objects.mark(o.id, { in: n ? left : [] }); return null; }
      case 'drop': { const who = g.party.find(b => b.id === d.who || b.name.toLowerCase() === d.who.toLowerCase())?.id ?? Object.keys(g.bags.carried)[0]; if (!who || !g.bags.carried[who]) return 'nobody carries anything in their hands'; g.bags.release(who); return null; }
      case 'reveal': if (!g.hiding.now) return 'nobody is hiding'; g.hiding.found(n?.name ?? (d.who || 'Somebody')); return null;
      case 'mend': { const w = d.to || d.text || d.who, all = /^all$/i.test(w), o = all ? undefined : g.objects.find(w); if (!all && !o) return `there is no object "${w}" here`; return g.built.mend(all ? Object.keys((g.flags.objects ?? {}) as object) : [o!.id]); }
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
      case 'move': { const o = g.objects.find(d.who || d.text), p = this.spot(d.to); if (!o) return `there is no object "${d.who || d.text}" here`; if (!p) return `"${d.to}" is not a place`; if (o.broken || o.edge || o.kind.grime || o.kind.stays) return `${o.id} can't be moved`; const to = square(p), s = o.squares[0], why = g.built.shift(o.id, { x: to.x - s.x, y: to.y - s.y }, true); if (!why) g.heard('drag'); return why; }
      case 'throw': { const o = g.objects.find(d.text), from = this.person(d.who) ?? g.party.find(b => b.id === d.who), p = this.spot(d.to); if (!from) return `nobody called "${d.who}" is here`; if (!p) return `"${d.to}" is not a place`; if (!o || o.broken || o.edge || o.kind.grime) return `there is no object "${d.text}" to throw here`; g.hands.fly(o.id, from, square(p)); if (!g.fighting) g.later(0, () => this.hurt(p, 0.6, abilities[1], d.n || 12, 1, 'bludgeoning')); return null; }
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
}
