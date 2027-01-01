/**
 * Keeping out of sight, behind something big or inside something empty. By the rules nobody can hide from someone who sees them clearly,
 * so it takes a side of the barrel that nobody is looking at. Everyone rolls Stealth, and the party is as well hidden as its better half.
 */
import { cover, passive, screened, sees } from '../../rules-engine/src/index';
import type { Game } from './game';
import { clearLine } from './light';
import type { Item } from './objects';
import { centre, dist, square, type Npc, type Pt } from './world';

/** Where the party hides, and how well. Kept with the save. */
export interface Hidden { at: string; inside?: true; x: number; y: number; scores: Record<string, number> }
/** Whether the straight line between two people runs through one of these squares. */
export function through(squares: Pt[], a: Pt, b: Pt): boolean {
  return squares.some(s => { let lo = 0, hi = 1; for (const [from, d, min] of [[a.x, b.x - a.x, s.x], [a.y, b.y - a.y, s.y]] as const) { if (Math.abs(d) < 1e-9) { if (from <= min || from >= min + 1) return false; continue; } const p = (min - from) / d, q = (min + 1 - from) / d; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); } return hi - lo > 1e-6; });
}
const AHEAD: Record<string, Pt> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

export class Hiding {
  private clock = 0;
  constructor(private game: Game) {}
  get now() { return this.game.flags.hidden as Hidden | undefined; }
  /** The Stealth somebody has to beat to find them: at least half the party does as well as this. */
  get score() { const l = Object.values(this.now?.scores ?? {}).sort((a, b) => b - a); return l[Math.ceil(l.length / 2) - 1] ?? 0; }
  /** Whether somebody awake looks this way with nothing in between. They see what is up to 60 degrees to either side, and whoever stands right next to them. */
  private looks(n: Npc, p: Pt, behind?: Item) { const g = this.game, way = AHEAD[n.dir], dx = p.x - n.x, dy = p.y - n.y; if (n.down || g.roomAt(n) !== g.roomAt(p)) return false; return (dist(n, p) < 1.2 || dx * way.x + dy * way.y > dist(n, p) / 2) && clearLine(g.state.board, n.x, n.y, p.x, p.y) && !(behind && through(behind.squares, n, p)); }
  private watcher(p: Pt, behind?: Item) { return this.game.world.npcs.find(n => this.looks(n, p, behind)); }

  /** Why this is no place to hide, or null. */
  poor(o: Item, inside = false): string | null {
    const g = this.game; if (o.broken) return 'Only pieces are left of it.'; if (o.burning) return g.objects.says(o.id, 'is on fire.', 'are on fire.');
    if (!inside) return !o.prop?.on || o.prop.flat || o.prop.wall || o.kind.size === 'tiny' ? 'There is nothing there to hide behind' : null;
    return g.fighting ? 'There is no time for that in a fight' : !o.kind.roomy ? 'Nobody fits in there' : g.objects.claimed(o) ? 'Have a closer look at it instead.' : g.objects.pool(o) ? `It is full of ${g.objects.pool(o)!.of}` : !o.open ? 'Open it first' : g.objects.inside(o).length ? 'There are things in the way. Empty it first' : null;
  }
  /** The sides nobody is looking at now, or who is. */
  private sides(o: Item, inside: boolean): Pt[] | string { const all = this.game.sides(o), by = all.map(p => this.watcher(centre(p.x, p.y), inside ? undefined : o)), free = all.filter((_, i) => !by[i]); return free.length ? free : by[0] ? `${by[0].name} is looking this way` : 'There is no way to get at it'; }
  /** Why nobody can hide here right now, or null. The same as `poor`, and somebody may be watching. */
  blocked(o: Item, inside = false): string | null { const s = this.poor(o, inside) ?? (this.game.fighting ? null : this.sides(o, inside)); return typeof s === 'string' ? s : null; }
  /** The party gets out of sight. In a fight it is the hero whose turn it is, by the rules for hiding. */
  hide(id: string, inside = false): string | null {
    const g = this.game, o = g.objects.get(id); if (!o) return 'There is nothing like that here'; const why = this.poor(o, inside); if (why) return why; if (g.fighting) return this.duck(o); if (this.now?.at === id && !!this.now.inside === inside) return 'You are hidden there already';
    const spots = this.sides(o, inside); if (typeof spots === 'string') return /looking/.test(spots) ? `${spots}. Wait until they turn away` : spots;
    return g.hands.act(o, inside ? `climbs into ${g.objects.the(id)}` : `ducks behind ${g.objects.the(id)}`, () => {
      const now = g.objects.get(id), L = g.leader, n = this.watcher(L, inside ? undefined : o); if (!now || this.poor(now, inside)) return; if (n) return g.say('bad', `${n.name} looks up, straight at you.`);
      const scores: Record<string, number> = {}; for (const b of g.party) if (!b.down) scores[b.id] = g.check(b.id, 'stealth', 1, { quiet: true, ...(inside ? { advantage: true } : {}) }).total;
      g.flags.hidden = { at: id, ...(inside ? { inside: true as const } : {}), x: L.x, y: L.y, scores } satisfies Hidden; g.heard('bag'); g.say('roll', `Stealth: ${Object.entries(scores).map(([id, n]) => `${g.name(id)} ${n}`).join(', ')}. Whoever looks for you has to beat ${this.score}.`); g.observe('hidden', { at: id, inside, score: this.score }); g.sync();
    }, { sides: spots });
  }
  private duck(o: Item): string | null {
    const g = this.game, me = g.mine; if (!me) return 'Wait for your turn'; const s = g.state, c = s.creatures[me], foes = Object.values(s.creatures).filter(f => f.team !== c.team && !f.dead && f.hp > 0);
    const spots = g.sides(o).filter(pos => { const t = { ...s, creatures: { ...s.creatures, [me]: { ...c, pos } } }; return foes.every(f => !sees(t, f, t.creatures[me]) || (Number.isFinite(cover(t, f, t.creatures[me])) && screened(t, f, t.creatures[me]))); }); if (!spots.length) return 'They can see every side of it'; const way = g.hands.walk(me, spots);
    if (typeof way === 'string') return way; if (!c.action && !(c.bonus && c.features.includes('Cunning Action'))) return 'Action already used'; return way.length ? g.command({ type: 'move', actor: me, path: way }, [{ type: 'hide', actor: me }]) : g.command({ type: 'hide', actor: me });
  }
  /** Back in the open. */
  leave(words?: string) { const g = this.game; if (!this.now) return; delete g.flags.hidden; if (words) g.say('info', words); g.observe('hidden', { over: true }); g.sync(); }
  /** Somebody finds them. */
  found(by: string) { const g = this.game; if (!this.now) return; this.leave(); g.say('bad', `${by} finds you.`); g.float(g.leader, '!', '#ffd678', 1.2); g.heard('fail'); g.witness(3, `${by} finds the party hiding.`); }
  /** Whether somebody who goes looking finds them. `skill` is what they add to the roll. */
  search(by: string, skill: number): boolean { const g = this.game; if (!this.now) return true; const n = g.roll(1, 20) + skill, ok = n > this.score; g.say('roll', `${by} looks around: ${n} against your Stealth of ${this.score}. ${ok ? 'Found.' : 'Nothing.'}`); if (ok) this.found(by); return ok; }
  tick(dt: number) {
    const g = this.game, h = this.now; if (!h) return; const o = g.objects.get(h.at), L = g.leader; if (Math.hypot(L.x - h.x, L.y - h.y) > 0.45 || g.talking) return this.leave('You step out of hiding.');
    if (!o || o.broken || o.burning || !o.squares.some(s => Math.max(Math.abs(s.x - square(L).x), Math.abs(s.y - square(L).y)) <= 1)) return this.leave('You have nothing left to hide behind.');
    // Somebody who walks around it sees them, and no roll helps.
    if (h.inside || (this.clock += dt) < 0.5) return; this.clock = 0; const n = this.watcher(L, o); if (n) this.found(n.name);
  }
  /** A fight breaks out. Foes who didn't notice anybody are caught by surprise. */
  ambush(): { scores: Record<string, number>; surprised: string[] } | null {
    const g = this.game, h = this.now; if (!h) return null; const foes = Object.values(g.state.creatures).filter(c => c.type !== 'hero' && c.type !== 'object' && !c.dead); delete g.flags.hidden; const low = Math.min(...Object.values(h.scores)); return { scores: h.scores, surprised: foes.filter(f => passive(f, 'perception') < low).map(f => f.id) };
  }
}
