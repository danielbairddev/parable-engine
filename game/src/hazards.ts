/**
 * Fire and spills. Anything of wood, cloth or straw burns, and what is in a barrel runs out when it breaks. Oil catches fire, water puts
 * it out, and both are part of the rules: flames hurt whoever steps in, oil is slow going. Everything here moves in rounds of six seconds,
 * in a fight and outside of one.
 */
import type { SaveEffect, Tile } from '../../rules-engine/src/index';
import type { Game } from './game';
import { LIQUIDS, type Item, type Liquid } from './objects';
import { square, type Pt } from './world';

export const ZONES = ['fire', 'smoke', 'frost', 'glow', ...LIQUIDS] as const;
export type ZoneKind = typeof ZONES[number];
/** Something on one square of floor, and the time by the rules' own clock when it is gone. */
export interface Zone { x: number; y: number; kind: ZoneKind; until: number }

/** Seconds until it burns out, clears or dries up. */
const LASTS: Record<ZoneKind, number> = { fire: 60, smoke: 60, frost: 60, glow: 60, water: 600, ale: 600, wine: 600, oil: 3600, acid: 120, blood: 3600 };
/** Burning oil is gone in three rounds. */ const FLARE = 18;
/** No more than this much burns by spreading, so one candle doesn't cost the whole house. */ const MOST = 8;
const ROUND = 6, CATCH: Record<string, number> = { wood: 0.12, cloth: 0.4, straw: 0.5 };
const wet = (k?: ZoneKind) => k === 'water' || k === 'ale' || k === 'wine', same = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;
const HARM: Partial<Record<ZoneKind, SaveEffect>> = {
  fire: { ability: 'dex', dc: 12, dice: { n: 1, sides: 6 }, damage: 'fire', half: true }, acid: { ability: 'dex', dc: 12, dice: { n: 1, sides: 6 }, damage: 'acid', half: true },
};

export class Hazards {
  private last = 0; /** When each hero can be hurt by the floor again. */ private sore = new Map<string, number>();
  constructor(private game: Game) {}
  get zones() { return (this.game.flags.zones ?? []) as Zone[]; }
  private set zones(l: Zone[]) { this.game.flags.zones = l; this.paint(); }
  private get now() { return this.game.state.time; }
  at(p: Pt) { return this.zones.find(z => same(z, p)); }
  /** Whether anything burns in this room. */
  ablaze(room: string | null) { const g = this.game, here = (p: Pt) => g.roomAt({ x: p.x + 0.5, y: p.y + 0.5 }) === room; return this.zones.some(z => z.kind === 'fire' && here(z)) || g.objects.burning.some(k => g.objects.get(k)?.squares.some(here)); }

  // ---- On the floor ----
  private set(s: Pt, kind: ZoneKind, secs = LASTS[kind]) { this.zones = [...this.zones.filter(z => !same(z, s)), { x: s.x, y: s.y, kind, until: this.now + secs }]; }
  /** Puts something on one square, whatever was there before. */
  put(s: Pt, kind: ZoneKind, secs?: number) {
    if (kind === 'fire' && this.at(s)?.kind === 'oil') this.flare(s); this.set(s, kind, secs); if (kind === 'fire') for (const o of this.on(s)) if (!this.game.objects.damp(o)) this.ignite(o.id); if (wet(kind)) this.quench(s);
  }
  /** Takes away what is on the floor near a spot, or everywhere. */
  clear(p?: Pt, reach = 1.6) { this.zones = p ? this.zones.filter(z => Math.hypot(z.x + 0.5 - p.x, z.y + 0.5 - p.y) > reach) : []; }
  /** A liquid meets what is there already: water puts out a fire, oil feeds it. */
  private pour(s: Pt, of: Liquid) {
    const old = this.at(s)?.kind, hot = old === 'fire' || this.on(s).some(o => o.burning);
    if (wet(of)) { this.quench(s); if (hot) { this.game.heard('hiss'); return this.set(s, 'smoke', 12); } } else if (of === 'oil' && hot) return this.set(s, 'fire', FLARE);
    this.set(s, of);
  }
  /** Something runs out over the nearest open squares. */
  spill(from: Pt[], of: Liquid, n: number) {
    const W = this.game.world, seen = new Set<string>(), todo = from.filter(p => W.open(p.x, p.y)), key = (p: Pt) => `${p.x},${p.y}`; if (!todo.length) todo.push(...from.flatMap(p => W.beside(p.x, p.y)).slice(0, 1)); todo.forEach(p => seen.add(key(p)));
    this.game.heard('splash'); for (let i = 0; i < todo.length && i < n; i++) { const p = todo[i]; this.pour(p, of); if (wet(of)) this.soak(p); if (i < 3 && !this.game.options.instant) this.game.fx.push({ kind: 'splash', x: p.x + 0.5, y: p.y + 0.5, look: of, color: '', age: 0, life: 0.45 }); for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) { const q = { x: p.x + dx, y: p.y + dy }; if (!seen.has(key(q)) && W.steps(p.x, p.y, dx, dy)) { seen.add(key(q)); todo.push(q); } } }
    if (of === 'oil') this.settle(todo.slice(0, n));
  }
  /** A puddle can't run under a table, but it laps at its feet: that is enough to put it out. */
  private soak(p: Pt) { const g = this.game, hot = g.objects.burning.filter(k => { const o = g.objects.get(k); return !!o && this.touching([p], o.squares); }); if (!hot.length) return; for (const k of hot) this.douse(k); this.set(p, 'smoke', 12); }
  /** Oil goes up all at once, as far as the puddle reaches. */
  private flare(s: Pt) {
    const todo = [s], lit = new Set<Zone>(); while (todo.length) { const p = todo.pop()!; for (const z of this.zones) if (z.kind === 'oil' && !lit.has(z) && Math.abs(z.x - p.x) + Math.abs(z.y - p.y) <= 1) { lit.add(z); todo.push(z); } }
    if (!lit.size) return; this.zones = this.zones.map(z => lit.has(z) ? { ...z, kind: 'fire', until: this.now + FLARE } : z); this.game.heard('flare'); this.game.witness(4, 'Spilled oil goes up in flames.');
    for (const z of lit) for (const o of this.on(z)) if (!this.game.objects.damp(o)) this.ignite(o.id);
  }
  /** An open flame that stands in oil lights it: a burning table, a brazier, but not a torch up on its wall. */
  settle(squares: Pt[]) { const s = squares.find(s => this.at(s)?.kind === 'oil' && this.on(s).some(o => o.burning || (o.kind.light && !o.prop?.wall))); if (s) this.flare(s); }
  /** A flame touches this square. Only what can burn does. */
  kindle(s: Pt) { if (this.at(s)?.kind === 'oil') this.flare(s); if (wet(this.at(s)?.kind)) return; for (const o of this.on(s)) if (!this.game.objects.damp(o)) this.ignite(o.id); }

  // ---- Burning things ----
  private on(s: Pt): Item[] { return this.game.objects.list().filter(o => !o.broken && o.squares.some(q => same(q, s))); }
  /** Sets one object on fire. Returns why not, or null. */
  ignite(key: string): string | null {
    const g = this.game, o = g.objects.get(key); if (!o) return 'There is nothing like that here'; const why = g.objects.damp(o); if (why) return why;
    g.objects.mark(key, { fire: true }); this.paint(); g.heard('flare'); g.observe('object', { id: key, name: o.kind.name, burning: true }); g.witness(4, g.objects.says(key, 'is on fire.', 'are on fire.')); for (const s of o.squares) if (this.at(s)?.kind === 'oil') this.flare(s); return null;
  }
  /** Puts out one object. */
  douse(key: string) { const g = this.game; if (!g.objects.marked(key).fire) return; const o = g.objects.get(key); g.objects.mark(key, { fire: undefined, ...(o && o.hp < o.max ? { burnt: true as const } : {}) }); this.paint(); g.heard('hiss'); g.observe('object', { id: key, name: g.objects.get(key)?.kind.name, burning: false }); }
  private quench(s: Pt) { for (const o of this.on(s)) if (o.burning) this.douse(o.id); }
  /** Every fire in the world goes out, or those near a spot. */
  calm(p?: Pt) { const g = this.game; for (const k of g.objects.burning) { const o = g.objects.get(k); if (!p || o?.squares.some(s => Math.hypot(s.x + 0.5 - p.x, s.y + 0.5 - p.y) <= 1.6)) this.douse(k); } this.zones = this.zones.filter(z => z.kind !== 'fire' || (p && Math.hypot(z.x + 0.5 - p.x, z.y + 0.5 - p.y) > 1.6)); }
  /** Next to each other, with no wall between. */
  private touching(a: Pt[], b: Pt[]) { return a.some(p => b.some(q => same(p, q) || (Math.abs(p.x - q.x) + Math.abs(p.y - q.y) === 1 && this.game.world.crosses(p.x, p.y, q.x, q.y)))); }

  /** Six seconds of burning. */
  private round() {
    const g = this.game, all = g.objects.list().filter(o => !o.broken && !o.kind.grime), hot = all.filter(o => o.burning); let n = hot.length;
    const fires = [...hot.map(o => o.squares), ...this.zones.filter(z => z.kind === 'fire').map(z => [{ x: z.x, y: z.y }])];
    for (const squares of fires) {
      for (const o of all) { if (n >= MOST || g.objects.damp(o) || !this.touching(squares, o.squares)) continue; const on = o.squares.some(s => squares.some(q => same(s, q))); if (g.random() < CATCH[o.kind.of] * (on ? 2.5 : 1) && !this.ignite(o.id)) n++; }
      for (const z of this.zones) if (z.kind === 'oil' && this.touching(squares, [z])) this.flare(z);
    }
    for (const o of hot) {
      const hp = g.objects.get(o.id)!.hp - g.roll(1, 6); if (!g.objects.marked(o.id).fire) continue; if (hp > 0) { g.objects.mark(o.id, { hp }); continue; }
      const ashes = g.objects.says(o.id, 'burns down to charcoal.', 'burn down to charcoal.'); g.objects.mark(o.id, { burnt: true }); g.wreck(o.id); if (o.squares.some(s => g.roomAt({ x: s.x + 0.5, y: s.y + 0.5 }) === g.room)) g.say('info', ashes);
    }
  }
  /** Called while the world moves, in fights too. */
  tick() {
    const g = this.game, t = this.now; if (t < this.last) this.last = t; let n = Math.floor((t - this.last) / ROUND);
    if (n) { this.last += n * ROUND; if (this.zones.length || g.objects.burning.length) { for (n = Math.min(n, 40); n > 0; n--) this.round(); if (this.zones.some(z => z.until <= t)) this.zones = this.zones.filter(z => z.until > t); this.paint(); } }
    if (!g.fighting) this.feet();
  }
  /** Outside a fight the floor hurts at once, and then once a round. */
  private feet() {
    const g = this.game; for (const b of g.party) {
      if (b.down || g.over) continue; const s = square(b), h = g.state.board.tiles[`${s.x},${s.y}`]?.hazard; if (!h || (this.sore.get(b.id) ?? 0) > g.time) continue; this.sore.set(b.id, g.time + ROUND);
      const ok = g.check(b.id, h.ability, h.dc, { save: true }).ok, n = g.roll(h.dice.n, h.dice.sides); g.hurt(b.id, Math.max(1, ok ? Math.floor(n / 2) : n), h.damage);
    }
  }
  /** Writes what burns and what is slippery into the map the rules use. */
  paint() {
    const g = this.game, want = new Map<string, Pick<Tile, 'hazard' | 'slick'>>(); for (const z of this.zones) { const hazard = HARM[z.kind]; if (hazard) want.set(`${z.x},${z.y}`, { hazard }); else if (z.kind === 'oil' || z.kind === 'frost') want.set(`${z.x},${z.y}`, { slick: true }); }
    for (const k of g.objects.burning) for (const s of g.objects.get(k)?.squares ?? []) want.set(`${s.x},${s.y}`, { hazard: HARM.fire });
    const b = g.state.board; let tiles: Record<string, Tile> | null = null;
    for (const k of new Set([...want.keys(), ...Object.keys(b.tiles).filter(k => b.tiles[k].hazard || b.tiles[k].slick)])) { const { hazard, slick, ...t } = b.tiles[k] ?? {}, w = want.get(k); if (hazard?.damage === w?.hazard?.damage && !!slick === !!w?.slick) continue; (tiles ??= { ...b.tiles })[k] = { ...t, ...w }; }
    if (tiles) g.state = { ...g.state, board: { ...b, tiles } };
  }
  /** After loading a saved game. Older saves counted down instead. */
  restore() { const t = this.now; this.last = t; this.sore.clear(); if (this.game.flags.zones) this.game.flags.zones = (this.game.flags.zones as (Zone & { left?: number })[]).map(({ left, ...z }) => ({ ...z, until: z.until ?? t + (left ?? 60) })); this.paint(); }
}
