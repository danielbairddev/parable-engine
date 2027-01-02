/** Draws the world. Walls stand on the lines between squares, and sink into the floor when they would hide something. */
import { GAMES, levelOf } from './build';
import { audible } from './chatter';
import atlas from '../../art/game/atlas.json';
import { desk } from './client';
import { building, EAVES } from './outdoors';
import { canvasOf, country, figure, gallery, pending, sheets, sprites, tile, walking, lay, painted, woods, timber, dark } from './art';
import { paint, turf, type Ground } from './ground';
import type { Body, Game } from './game';
import { footing, keyOf, kindOf, type Item as Thingy } from './objects';
import { houseOf, walled, type LandMark, type Mark, type Prop } from './place';
import { eyesOf, flicker, lampsOf, Lighting, PER_TILE, type Face } from './light';
import type { Pt, Unit } from './world';

export const T = atlas.tile;
const [AX, AY] = atlas.anchor, CELL = atlas.cell, TALL = 48, CAP = 6;
const tiles = atlas.tiles as Record<string, { sheet: string; x: number; y: number }>;

const VOID = '#07070d', INK = '#201020';
interface Run { x0: number; x1: number; y: number; behind: string | null; front: string | null; t: number; skip: Set<number>; door?: string }
interface Side { x: number; y: number; door?: string; west: number; east: number }
export interface Overlay { hover: Pt | null; reach: Map<string, boolean> | null; path: Pt[]; mark: string[]; area: { x: number; y: number; r: number } | null; ring: string | null; good: boolean; labels: boolean; /** Names every object while a key is held. */ all: boolean; /** The object the pointer is on. */ object: string | null }
/** Pictures of pieces that go by another name. */
const LEFT: Record<string, string> = { door_front_closed: 'door_pieces' };
interface Fire { x: number; y: number; size: 'small' | 'medium' | 'large'; /** How far up the burning thing the second flame sits, in pixels. */ high: number }
interface Drawn { id: string; x: number; y: number; w: number; h: number; pic: string | HTMLCanvasElement }
/** The same numbers every time for the same name, so a broken barrel looks the same after a reload. */
const dice = (name: string) => { let a = [...name].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261); return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
type Item = { y: number; draw(): void };

export class View {
  lighting: Lighting; private built = 0; readonly cam = { x: 0, y: 0 }; scale = 3; vw = 0; vh = 0; private ready = false; private clock = 0;
  private g: CanvasRenderingContext2D; private top: CanvasRenderingContext2D; private ground: HTMLCanvasElement; private lit: HTMLCanvasElement; private lg: CanvasRenderingContext2D; private litData: ImageData;
  private runs: Run[] = []; private sides: Side[] = []; /** Railings: a square's top edge, or its left one. */ private rails: { x: number; y: number; along: 'x' | 'y' }[] = []; private at = 0;
  /** How much of the window's bottom is covered by the hero bar or a conversation, in pixels. The camera aims at the middle of the rest. */
  foot = 0; private seats: Prop[] = [];
  /** Where the player moved the camera to, or null while it follows the party. */
  free: Pt | null = null; private lastFocus = ''; private zoom: number | null = null;
  constructor(private canvas: HTMLCanvasElement, private over: HTMLCanvasElement, private game: Game) {
    this.g = canvas.getContext('2d')!; this.top = over.getContext('2d')!; const map = game.story.map;
    this.lighting = new Lighting(map, () => game.state.board); [this.lit, this.lg] = canvasOf(this.lighting.w, this.lighting.h); this.litData = this.lg.createImageData(this.lighting.w, this.lighting.h);
    this.ground = canvasOf(1, 1)[0]; this.findWalls(); this.resize(); this.reload(); this.built = game.built.version;
  }
  /** The dungeon master changed the map: draw it again, and keep what the party has seen. */
  private remap() {
    const game = this.game, map = game.story.map, old = this.lighting; this.built = game.built.version; this.lighting = new Lighting(map, () => game.state.board); this.lighting.known.set(old.known.subarray(0, this.lighting.known.length)); this.lighting.fog.set(old.fog.subarray(0, this.lighting.fog.length));
    [this.lit, this.lg] = canvasOf(this.lighting.w, this.lighting.h); this.litData = this.lg.createImageData(this.lighting.w, this.lighting.h); const tall = new Map(this.runs.map(r => [`${r.x0},${r.y},${r.front}`, r.t])); this.runs = []; this.sides = []; this.rails = []; this.levels.clear(); this.heaps.clear(); for (const k of this.pixels.keys()) if (typeof k !== 'string') this.pixels.delete(k); this.paved = ''; this.findWalls(); for (const r of this.runs) r.t = tall.get(`${r.x0},${r.y},${r.front}`) ?? r.t;
  }
  /** Sizes at which every art pixel covers a whole number of screen pixels. */
  private get notch() { return devicePixelRatio >= 2 ? 0.5 : 1; }
  private get fitting() { return Math.max(2, Math.round(Math.min(innerWidth / 430, innerHeight / 270))); }
  /** Zooms in or out by some steps, keeping the place under the pointer where it is. */
  zoomBy(steps: number, at: Pt = { x: innerWidth / 2, y: innerHeight / 2 }) { this.zoomTo(this.scale + steps * this.notch, at); }
  zoomTo(size: number, at: Pt) {
    const next = Math.max(1.5, Math.min(8, Math.round(size / this.notch) * this.notch)); if (next === this.scale) return; const before = this.toWorld(at.x, at.y), was = this.free;
    this.zoom = next; this.resize(); if (!was && at.x === innerWidth / 2) return; this.cam.x = before.x * T - at.x / next; this.cam.y = before.y * T - at.y / next; this.hold();
  }
  get zoomed() { return this.zoom; } set zoomed(z: number | null) { this.zoom = z; this.resize(); }
  /** Moves the camera by some screen pixels. It stays there until somebody else's turn starts, or follow() is called. */
  pan(dx: number, dy: number) { this.cam.x -= dx / this.scale; this.cam.y -= dy / this.scale; this.hold(); }
  private hold() { const e = this.level(this.lastRoom), mid = (at: number, size: number, lo: number, hi: number) => Math.max(lo * T, Math.min(hi * T, at + size / 2)); this.free = { x: mid(this.cam.x, this.vw, e.x0, e.x1), y: mid(this.cam.y, this.vh, e.y0, e.y1) }; this.cam.x = this.free.x - this.vw / 2; this.cam.y = this.free.y - this.vh / 2; }
  follow() { this.free = null; }
  /** Switches between following the party and moving freely. */
  toggle() { if (this.free) this.free = null; else this.hold(); }
  resize() {
    this.scale = this.zoom ?? this.fitting; this.vw = Math.ceil(innerWidth / this.scale); this.vh = Math.ceil(innerHeight / this.scale);
    this.canvas.width = this.vw; this.canvas.height = this.vh; Object.assign(this.canvas.style, { width: `${this.vw * this.scale}px`, height: `${this.vh * this.scale}px` });
    const d = devicePixelRatio || 1; this.over.width = innerWidth * d; this.over.height = innerHeight * d; this.top.setTransform(d, 0, 0, d, 0, 0);
  }
  private pictures = 0;
  // ---- Objects on the screen ----
  /** Every object in the order it was painted, so the one on top is the last. */
  private drawn: Drawn[] = []; private tags: { id: string; x: number; y: number; w: number; h: number }[] = []; private heaps = new Map<string, { pic: HTMLCanvasElement; x: number; y: number }>(); private pixels = new Map<string | HTMLCanvasElement, { c: HTMLCanvasElement; a: Uint8ClampedArray; rim: HTMLCanvasElement }>();
  /** A chest is wider than its square. Next to a wall on the left or right it moves over a little, or it would stand in the wall. */
  private beside(p: Prop): number {
    const s = sprites[p.sprite]; if (!s || p.flat || p.wall || p.on) return p.x * T; const x = Math.floor(p.x), y = Math.floor(p.y - 0.05), here = this.room(x, y), half = s.size[0] / 2; if (!here || this.game.story.map.lands?.[here]) return p.x * T;
    const left = this.room(x - 1, y) === here ? 0 : x * T + 4 + half - p.x * T, right = this.room(x + 1, y) === here ? 0 : p.x * T + half - (x + 1) * T + 4; return p.x * T + (left > 0 && right > 0 ? 0 : left > 0 ? Math.min(8, left) : right > 0 ? -Math.min(8, right) : 0);
  }
  private object(p: Prop, x = this.beside(p), y = p.y * T) {
    if (p.broken) { const h = this.heap(p); this.g.drawImage(h.pic, h.x - this.at, h.y - this.atY); this.drawn.push({ id: p.key ?? '', x: h.x, y: h.y, w: h.pic.width, h: h.pic.height, pic: h.pic }); return; }
    const pic = this.look(p); this.sprite(pic, x, y); this.note(keyOf(p), pic, x, y); if (pic !== p.sprite) return;
    if (p.cracked) { const g = this.g, X = Math.round(x - this.at), Y = Math.round(y - this.atY) - 17; g.fillStyle = '#120c18'; g.fillRect(X - 3, Y - 3, 6, 7); for (const [a, b] of [[-5, -5], [-7, 1], [-4, 5], [4, -6], [6, -2], [5, 4], [1, 6], [-1, -6]]) { g.fillRect(X + a, Y + b, 2, 1); g.fillRect(X + Math.sign(a) * 3, Y + Math.sign(b) * 3, 2, 2); } }
  }
  /** The picture of an object as it is now: whole, battered, scorched, or broken where it stands. */
  private look(p: Prop): string {
    const s = p.sprite; if (p.cracked) return `${s}_broken` in sprites ? `${s}_broken` : s; const o = this.things.get(keyOf(p)); return o ? this.worn(s, o) : s;
  }
  private worn(s: string, o: Thingy) {
    if (o.kind.opens && o.open) { const g = this.game, it = s === 'chest_closed' ? 'chest' : s.replace(/_open$/, ''), h = g.hiding.now, bare = !g.objects.pool(o) && !g.objects.inside(o).length, pic = [h?.inside && h.at === o.id ? `${it}_hiding` : '', bare ? `${it}_empty` : '', o.kind.opens === 'lid' ? `${it}_open` : ''].find(n => n in sprites); if (pic) return pic; }
    return this.battered(s, o);
  }
  private battered(s: string, o: Thingy) { const end = o.hp > 0 && o.hp < o.max ? o.scorched && o.hp <= o.max * 0.75 && ['wood', 'cloth', 'straw'].includes(o.kind.of) ? 'burnt' : o.hp <= o.max / 2 ? 'damaged' : '' : ''; return end && `${s}_${end}` in sprites ? `${s}_${end}` : s; }
  private note(id: string, sprite: string, x: number, y: number) { const s = sprites[sprite]; if (s) this.drawn.push({ id, x: Math.round(x - (s.ax ?? AX)), y: Math.round(y - (s.ay ?? AY)), w: s.w ?? CELL, h: s.h ?? CELL, pic: sprite }); }
  /** A picture as pixels, and as a bright line around its edge. */
  private shape(pic: string | HTMLCanvasElement) {
    let p = this.pixels.get(pic); if (p) return p; const s = typeof pic === 'string' ? sprites[pic] : null, w = s ? s.w ?? CELL : (pic as HTMLCanvasElement).width, h = s ? s.h ?? CELL : (pic as HTMLCanvasElement).height, [c, g] = canvasOf(w, h);
    if (s) g.drawImage(sheets[s.sheet], s.x, s.y, w, h, 0, 0, w, h); else g.drawImage(pic as HTMLCanvasElement, 0, 0); const a = g.getImageData(0, 0, w, h).data, [rim, r] = canvasOf(w + 2, h + 2), on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] > 90;
    r.fillStyle = '#fff'; for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) r.fillRect(x + 1, y + 1, 1, 1);
    p = { c, a, rim }; this.pixels.set(pic, p); return p;
  }
  /** What is left of a broken object. Without a picture of it, pieces are cut from its own and scattered over the squares it filled. */
  private heap(p: Prop) {
    const at = footing(p), key = `${p.key}${p.sprite}${p.burnt ? '!' : ''}${at.x},${at.y}`, was = this.heaps.get(key); if (was) return was;
    const k = kindOf(p.sprite), soot = p.burnt ? 0.34 : 1, on = p.on?.length ? p.on : [at], x0 = Math.min(...on.map(s => s.x)), y0 = Math.min(...on.map(s => s.y)), left = LEFT[p.sprite] ?? p.sprite, ready = [...(p.burnt ? [p.flat && /^(rug|straw)$/.test(p.sprite) ? `${left}_burnt` : '', `${left}_ashes`] : []), LEFT[p.sprite] ?? `${left}_broken`].find(n => n in sprites);
    if (ready) { const c = this.shape(ready).c, x1 = Math.max(...on.map(s => s.x)) + 1, y1 = Math.max(...on.map(s => s.y)) + 1, made = { pic: c, x: Math.round((p.on?.length ? (x0 + x1) / 2 : p.x) * T - c.width / 2), y: Math.min(y1 * T, Math.round((y0 + y1) / 2 * T + 2 + c.height / 2)) - c.height }; this.heaps.set(key, made); return made; }
    const pad = 7, [pic, g] = canvasOf((Math.max(...on.map(s => s.x)) - x0 + 1) * T + pad * 2, (Math.max(...on.map(s => s.y)) - y0 + 1) * T + pad * 2), rnd = dice(key), { c, a } = this.shape(p.sprite);
    const solid: number[] = []; for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 90) solid.push(i / 4); const n = Math.max(4, Math.min(11, Math.round(solid.length / on.length / 55))), [bit, b] = canvasOf(24, 24), long = k.of === 'wood', bits: { x: number; y: number }[] = [];
    for (const s of on) for (let i = 0; i < n; i++) { const r = Math.sqrt(rnd()), t = rnd() * Math.PI * 2; bits.push({ x: pad + (s.x - x0 + 0.5) * T + Math.cos(t) * r * 14, y: pad + (s.y - y0 + 0.58) * T + Math.sin(t) * r * 10 }); }
    for (const q of solid.length ? bits.sort((u, v) => u.y - v.y) : []) {
      const from = solid[Math.floor(rnd() * solid.length)], w = long ? 7 + rnd() * 7 : 4 + rnd() * 4, h = long ? 3 + rnd() * 2 : 3 + rnd() * 3, sx = from % c.width, sy = Math.floor(from / c.width);
      b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, 24, 24); b.translate(12, 12); b.rotate((rnd() - 0.5) * (long ? 2.4 : 6)); b.beginPath(); b.moveTo(-w / 2, -h / 2 + rnd() * 2); b.lineTo(w / 2 - rnd() * 3, -h / 2); b.lineTo(w / 2, h / 2 - rnd() * 2); b.lineTo(-w / 2 + rnd() * 3, h / 2); b.closePath(); b.save(); b.clip(); b.drawImage(c, sx, sy, 1, 1, -12, -12, 24, 24); b.drawImage(c, -sx, -sy); b.restore();
      const d = b.getImageData(0, 0, 24, 24).data, X = Math.round(q.x) - 12, Y = Math.round(q.y) - 12; g.fillStyle = INK; for (let i = 0; i < 576; i++) if (d[i * 4 + 3] > 110) g.fillRect(X + i % 24, Y + Math.floor(i / 24) + 1, 1, 1);
      for (let i = 0; i < 576; i++) if (d[i * 4 + 3] > 110) { g.fillStyle = `rgb(${d[i * 4] * soot},${d[i * 4 + 1] * soot},${d[i * 4 + 2] * soot})`; g.fillRect(X + i % 24, Y + Math.floor(i / 24), 1, 1); }
    }
    const made = { pic, x: x0 * T - pad, y: y0 * T - pad }; this.heaps.set(key, made); return made;
  }
  /** The object painted at a place in the world, or null. */
  objectAt(p: Pt): string | null {
    const x = Math.floor(p.x * T), y = Math.floor(p.y * T); for (let i = this.drawn.length - 1; i >= 0; i--) { const d = this.drawn[i], u = x - d.x, v = y - d.y; if (u < -1 || v < -1 || u > d.w || v > d.h) continue; const a = this.shape(d.pic).a; for (const [s, t] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const m = u + s, n = v + t; if (m >= 0 && n >= 0 && m < d.w && n < d.h && a[(n * d.w + m) * 4 + 3] > 90) return d.id; } }
    return null;
  }
  /** The name label at a place on the screen. */
  tagAt(x: number, y: number) { return this.tags.find(t => x >= t.x && y >= t.y && x < t.x + t.w && y < t.y + t.h)?.id ?? null; }
  private listed: { on: unknown[]; list: Map<string, Thingy> } = { on: [], list: new Map() };
  /** All objects by id. Made again only when something changed. */
  get things() { const g = this.game, on = [g.story.props(), g.flags.objects, g.flags.corpses, g.state.board.edges]; if (on.some((v, i) => v !== this.listed.on[i])) this.listed = { on, list: new Map(g.objects.list().map(o => [o.id, o])) }; return this.listed.list; }
  /** After loading a saved game. */
  reload() { if (this.built !== this.game.built.version) this.remap(); this.free = null; this.lighting.known.fill(0); for (const i of this.game.known) this.lighting.known[i] = 1; this.ready = false; }
  toWorld(cx: number, cy: number): Pt { return { x: (cx / this.scale + Math.round(this.cam.x)) / T, y: (cy / this.scale + Math.round(this.cam.y)) / T }; }
  toScreen(p: Pt): Pt { return { x: (p.x * T - Math.round(this.cam.x)) * this.scale, y: (p.y * T - Math.round(this.cam.y)) * this.scale }; }

  private room(x: number, y: number) { const m = this.game.story.map; return x < 0 || y < 0 || x >= m.w || y >= m.h ? null : m.rooms[y * m.w + x]; }
  private levels = new Map<string, { x0: number; y0: number; x1: number; y1: number }>(); private lastRoom: string | null = null;
  /** The outer edges of the floor the party is on, so the view doesn't drift into empty black. */
  private level(room: string | null) {
    const m = this.game.story.map; this.lastRoom = room ?? this.lastRoom; const up = levelOf(m, this.lastRoom ?? ''); let e = this.levels.get(up);
    if (!e) { e = { x0: m.w, y0: m.h, x1: 0, y1: 0 }; for (let i = 0; i < m.rooms.length; i++) { const r = m.rooms[i]; if (!r || levelOf(m, r) !== up) continue; const x = i % m.w, y = Math.floor(i / m.w); e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x + 1); e.y0 = Math.min(e.y0, y); e.y1 = Math.max(e.y1, y + 1); } this.levels.set(up, e); }
    return e;
  }
  /** The ground of a place outdoors, with so many squares more on each side, where whatever lies along the edge goes on. */
  private terrain(l: LandMark, more: number) {
    const m = this.game.story.map, lie = (x: number, y: number): Ground | null => { x = Math.max(l.x, Math.min(l.x + l.w - 1, x)); y = Math.max(l.y, Math.min(l.y + l.h - 1, y)); if (!m.lands?.[this.room(x, y) ?? '']) return null; const f = m.floors[y * m.w + x] ?? ''; return f === 'paved' || f === 'crops' ? f : f.startsWith('grass:') ? 'grass' : 'road'; };
    const w = l.w + more * 2, h = l.h + more * 2, [c, g] = canvasOf(w * T, h * T); g.putImageData(new ImageData(paint(l.x - more, l.y - more, w, h, lie, lay), w * T, h * T), 0, 0); return c;
  }
  /** Only the floor the party is on gets painted, so the world can grow without end. */
  private paved = ''; private low = 0;
  private paintGround(y0: number, y1: number) {
    const m = this.game.story.map, [c, g] = canvasOf(m.w * T, (y1 - y0) * T); this.low = y0; g.translate(0, -y0 * T); g.fillStyle = VOID; g.fillRect(0, y0 * T, c.width, c.height);
    for (let i = y0 * m.w; i < y1 * m.w; i++) { const floor = m.floors[i];
      if (!floor || m.lands?.[m.rooms[i] ?? '']) continue; const x = i % m.w, y = Math.floor(i / m.w), { grass, tile: name } = turf(floor), s = sprites[name];
      if (grass) { const [bit, b] = canvasOf(T, T); b.putImageData(new ImageData(paint(x, y, 1, 1, () => 'grass', lay), T, T), 0, 0); g.drawImage(bit, x * T, y * T); continue; }
      if (s) g.drawImage(sheets[s.sheet], s.x, s.y, T, T, x * T, y * T, T, T); else { const b = tiles[name]; g.drawImage(sheets[b.sheet], b.x + (x % 4) * T, b.y + (y % 4) * T, T, T, x * T, y * T, T, T); }
    }
    for (const l of Object.values(m.lands ?? {})) if (l.y < y1 && l.y + l.h > y0) g.drawImage(this.terrain(l, 0), l.x * T, l.y * T);
    // Soft shadows where the floor meets a wall.
    for (let y = y0; y < y1; y++) for (let x = 0; x < m.w; x++) { const r = this.room(x, y); if (!r || m.lands?.[r]) continue; g.fillStyle = 'rgba(14,12,26,.26)';
      if (walled(m.board.edges, `h:${x},${y}`, this.room(x, y - 1), r)) { g.fillRect(x * T, y * T, T, 6); g.fillRect(x * T, y * T, T, 3); } if (walled(m.board.edges, `v:${x},${y}`, this.room(x - 1, y), r)) g.fillRect(x * T, y * T, 6, T); if (walled(m.board.edges, `v:${x + 1},${y}`, this.room(x + 1, y), r)) g.fillRect(x * T + T - 6, y * T, 6, T); }
    return c;
  }
  private findWalls() {
    const m = this.game.story.map, edges = m.board.edges!;
    for (let y = 0; y <= m.h; y++) { let run: Run | null = null;
      for (let x = 0; x <= m.w; x++) {
        const behind = this.room(x, y - 1), front = this.room(x, y), key = `h:${x},${y}`;
        if (edges[key]?.kind === 'rail') { this.rails.push({ x, y, along: 'x' }); run = null; continue; }
        if (x === m.w || behind === front) { run = null; continue; }
        if (!run || run.behind !== behind || run.front !== front) this.runs.push(run = { x0: x, x1: x, y, behind, front, t: behind ? 0 : front ? 1 : 0, skip: new Set() });
        run.x1 = x + 1; if (!edges[key]) run.skip.add(x); if (edges[key]?.kind === 'door') { run.door = key; }
      } }
    for (let y = 0; y < m.h; y++) for (let x = 0; x <= m.w; x++) { const a = this.room(x - 1, y), b = this.room(x, y); const key = `v:${x},${y}`; if (edges[key]?.kind === 'rail') this.rails.push({ x, y, along: 'y' }); else if (walled(edges, key, a, b)) { this.sides.push({ x, y, west: x - 1, east: x, door: edges[key]?.kind === 'door' ? key : undefined }); } }
    // Where nothing stands between two rooms at all, there is no wall to draw.
    this.runs = this.runs.filter(r => !r.behind || !r.front || r.skip.size < r.x1 - r.x0);
  }
  private knows(x: number, y: number) { const m = this.game.story.map; return x >= 0 && y >= 0 && x < m.w && y < m.h && !!this.lighting.known[y * m.w + x]; }

  sprite(name: string, x: number, y: number, o: { turn?: number; alpha?: number; flash?: string; scale?: number } = {}) {
    const s = sprites[name]; if (!s) return; const g = this.g, w = s.w ?? CELL, h = s.h ?? CELL, ax = s.ax ?? AX, ay = s.ay ?? AY;
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    if (o.turn) { g.save(); g.translate(Math.round(x - this.at), Math.round(y - this.atY)); g.rotate(o.turn); g.drawImage(sheets[s.sheet], s.x, s.y, w, h, -ax, -ay + Math.round(s.size[1] / 2), w, h); g.restore(); }
    else { const k = o.scale ?? 1; g.drawImage(sheets[s.sheet], s.x, s.y, w, h, Math.round(x - ax * k - this.at), Math.round(y - ay * k - this.atY), w * k, h * k); }
    g.globalAlpha = 1;
  }
  private atY = 0;
  private shadow(x: number, y: number, w: number) { const g = this.g; g.fillStyle = 'rgba(14,12,26,.38)'; g.beginPath(); g.ellipse(Math.round(x - this.at), Math.round(y - this.atY) - 1, w, Math.max(2, w * 0.36), 0, 0, 7); g.fill(); }
  private ring(x: number, y: number, w: number, color: string) { const g = this.g; g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.ellipse(Math.round(x - this.at) + 0.5, Math.round(y - this.atY) - 0.5, w, w * 0.45, 0, 0, 7); g.stroke(); }

  seen(b: Body) { if (b.team === 'party') return true; if (b.hidden || b.gone) return false; const n = b.big ? [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] : [[0, 0]]; return n.some(([x, y]) => this.lighting.visible(b.x + x, b.y + y)); }

  /** Stone along the top of a wall, seen from above. */
  private cap(x: number, y: number, w: number, h: number, along: 'x' | 'y', wood = false) {
    const g = this.g, [hi, mid, low] = wood ? ['#c8925a', '#9a6438', '#6a4028'] : ['#909098', '#6c7684', '#485060'];
    g.fillStyle = INK; g.fillRect(x, y, w, h);
    if (along === 'x') { g.fillStyle = mid; g.fillRect(x, y + 1, w, h - 2); g.fillStyle = hi; g.fillRect(x, y + 1, w, 1); g.fillStyle = low; g.fillRect(x, y + h - 2, w, 1); const o = (Math.round(this.at) % 12 + 12) % 12; g.fillStyle = low; for (let k = x + (12 - ((x + o) % 12)) % 12; k < x + w; k += 12) g.fillRect(k, y + 1, 1, h - 2); }
    else { g.fillStyle = mid; g.fillRect(x + 1, y, w - 2, h); g.fillStyle = hi; g.fillRect(x + 1, y, 1, h); g.fillStyle = low; g.fillRect(x + w - 2, y, 1, h); const o = (Math.round(this.atY) % 12 + 12) % 12; for (let k = y + (12 - ((y + o) % 12)) % 12; k < y + h; k += 12) g.fillRect(x + 1, k, w - 2, 1); }
  }

  /** How far each roof is lifted: 0 closed, 1 away. */
  private lifted = new Map<string, number>();
  /** Houses in town keep their roofs on until somebody goes in. */
  private roofs(items: Item[], faces: Face[], dt: number) {
    const game = this.game, houses = game.story.map.houses; if (!houses) return; const [lo, hi] = this.lighting.span, inside = new Set(game.party.map(b => game.roomAt(b))); inside.add(game.room); const rooms = (id: string, m: Mark) => m.rooms ?? [id];
    for (const [id, m] of Object.entries(houses)) {
      if (m.y > hi || m.y + m.h < lo) { this.lifted.delete(id); continue; } const open = rooms(id, m).some(r => inside.has(r)) ? 1 : 0, was = this.lifted.get(id) ?? open, now = Math.max(0, Math.min(1, was + Math.max(-dt * 5, Math.min(dt * 5, open - was)))); this.lifted.set(id, now); if (now >= 1) continue;
      const low = m.y + m.h, edge = /(\d+),(\d+)/.exec(m.door)!, off = m.face === 'n' || m.face === 's' ? Number(edge[1]) - m.x : Number(edge[2]) - m.y; if (now < 0.5) for (let x = m.x; x < m.x + m.w; x++) faces.push({ x0: x, x1: x + 1, line: m.lit ?? low, height: (m.lit ?? low) - m.y + 0.4 });
      items.push({ y: low - 0.02, draw: () => { const g = this.g, pic = building(m, off, painted, gallery.version); g.globalAlpha = 1 - now; g.drawImage(pic, m.x * T - this.at - EAVES, m.y * T - this.atY - EAVES);
        if (m.face === 's') { const e = game.state.board.edges![m.door], open = e?.kind === 'door' && e.open, art = open ? 'door_front_open' : this.hung('door_front', m.door), x = (m.x + off + 0.5) * T; this.sprite(art, x, low * T - 1, { alpha: 1 - now }); if (!now) this.note(`door:${m.door}`, art, x, low * T - 1); } g.globalAlpha = 1; } });
    }
  }
  private roofed(room: string | null) { const id = houseOf(this.game.story.map, room); return !!id && (this.lifted.get(id) ?? 0) <= 0; }

  private walls(items: Item[], faces: Face[], dt: number) {
    const game = this.game, L = game.leader, home = game.room, g = this.g, crowd = game.bodies.filter(b => this.seen(b)), people: Pt[] = [...crowd, ...game.world.npcs.filter(n => game.roomAt(n) === home)];
    const tallAt = new Map<string, number>(), hang = new Map<Run, Prop[]>();
    const [lo, hi] = this.lighting.span; for (const r of this.runs) { if (r.y < lo || r.y > hi) continue; if (this.roofed(r.front) || this.roofed(r.behind)) { r.t = 0; continue; }
      let want = 1;
      if (!r.front) want = 0;
      else if (r.behind) {
        let known = false; for (let x = r.x0; x < r.x1; x++) known ||= this.knows(x, r.y);
        const near = (p: Pt) => p.x > r.x0 - 0.5 && p.x < r.x1 + 0.5 && p.y < r.y && p.y > r.y - 3.2;
        let mine = false; for (let y = r.y - 3; y < r.y && !mine; y++) for (let x = r.x0; x < r.x1; x++) if (home && home !== r.front && this.room(x, y) === home) { mine = true; break; }
        const house = houseOf(game.story.map, r.behind); if (!known || mine || house && house !== houseOf(game.story.map, r.front) || people.some(near) || (L.y < r.y && home !== r.front && near(L))) want = 0;
      }
      r.t += Math.max(-dt * 5, Math.min(dt * 5, want - r.t));
      for (let x = r.x0; x <= r.x1; x++) { const k = `${x},${r.y}`; tallAt.set(k, Math.max(tallAt.get(k) ?? 0, r.t)); }
      if (r.t > 0.05 && r.front) for (let x = r.x0; x < r.x1; x++) if (this.knows(x, r.y)) { const open = !!game.story.map.lands?.[r.front]; /* The sky goes on past the edge of the land, and so does its light. */ faces.push({ x0: open && x === r.x0 ? x - 1 : x, x1: open && x === r.x1 - 1 ? x + 2 : x + 1, line: r.y, height: (r.t * TALL + CAP) / T }); }
    }
    for (const p of game.story.props()) if (p.wall) { const line = Math.ceil(p.y - 0.001), x = Math.floor(p.x), r = this.runs.find(r => r.y === line && x >= r.x0 && x < r.x1); if (r) hang.set(r, [...(hang.get(r) ?? []), p]); }
    const lands = game.story.map.lands ?? {}, /* Places without an edge: the land runs on, and so does the sea at night. */ vast = (room: string | null) => !!room && (!!lands[room] || game.story.map.walls?.[room] === 'night'), under = (room: string | null) => !!room && game.story.map.walls?.[room] === 'open', known = (r: Run, x: number) => this.knows(x, r.y) || this.knows(x, r.y - 1);
    for (const r of this.runs) if (r.y >= lo && r.y <= hi && !(!r.front && vast(r.behind)) && !this.roofed(r.front) && !this.roofed(r.behind)) items.push({ y: r.y, draw: () => {
      const line = r.y * T - this.atY, h = Math.round(r.t * TALL), look = game.story.map.walls?.[r.front ?? ''] ?? 'wall', open = ['open', 'woods', 'night'].includes(look) && !r.behind, wall = tiles[look] ?? tiles.wall, fence = !r.front && under(r.behind);
      for (let x = r.x0; x < r.x1; x++) {
        if (!known(r, x)) continue; const X = x * T - this.at, edge = r.skip.has(x);
        if (h && open) g.drawImage(look === 'woods' ? woods() : look === 'night' ? dark() : country(!lands[r.front!]), (x % 4) * T, 0, T, h, X, line - h, T, h); else if (h) { if (look === 'timber' || look === 'night') g.drawImage(timber(), (x % 4) * T, 0, T, h, X, line - h, T, h); else g.drawImage(sheets[wall.sheet], wall.x + (x % 4) * T, wall.y, T, h, X, line - h, T, h); g.fillStyle = 'rgba(14,12,26,.3)'; g.fillRect(X, line - 3, T, 3); }
        if (!(open && h) && (!edge || h)) this.cap(X, h ? line - h - CAP : line - 4, T, h ? CAP : 8, 'x', fence);
        const key = `h:${x},${r.y}`; if (r.door === key) { const e = game.state.board.edges![key], open = e.kind === 'door' && e.open;
          if (r.t > 0.6) { const pic = open ? 'door_front_open' : this.hung('door_front', key); this.sprite(pic, (x + 0.5) * T, r.y * T - 1); this.note(`door:${key}`, pic, (x + 0.5) * T, r.y * T - 1); } else if (open) { g.fillStyle = '#151019'; g.fillRect(X + 3, line - 4, T - 6, 8); } else this.sprite('door_low_closed', (x + 0.5) * T, r.y * T + 3); if (r.t <= 0.6) this.note(`door:${key}`, 'door_low_closed', (x + 0.5) * T, r.y * T + 3); }
      }
      if (r.t > 0.85) for (const p of hang.get(r) ?? []) if (known(r, Math.floor(p.x))) this.object(p);
    } });
    for (const s of this.sides) { const west = this.room(s.west, s.y), east = this.room(s.east, s.y); if (s.y < lo || s.y > hi || vast(west) && !east || vast(east) && !west || this.roofed(west) || this.roofed(east)) continue;
      if (!this.knows(s.west, s.y) && !this.knows(s.east, s.y)) continue;
      const a = this.room(s.west, s.y), b = this.room(s.east, s.y), fence = !a && under(b) || !b && under(a), up = fence ? 0 : Math.round((tallAt.get(`${s.x},${s.y}`) ?? 0) * TALL);
      items.push({ y: s.y + 0.01, draw: () => {
        const X = s.x * T - this.at - 4, Y = s.y * T - this.atY, from = up ? Y - up - CAP : Y - 4;
        if (s.door) { const e = game.state.board.edges![s.door], open = e.kind === 'door' && e.open;
          if (up) this.cap(X, from, 8, Y - from, 'y'); this.cap(X, Y - 2, 8, 4, 'y'); this.cap(X, Y + T - 2, 8, 4, 'y');
          const pic = open ? 'door_side_open' : this.hung('door_side', s.door), low = (s.y + 1) * T - (open ? 1 : 0); this.sprite(pic, s.x * T, low); this.note(`door:${s.door}`, pic, s.x * T, low);
        } else { const start = up || !this.sides.some(o => o.x === s.x && o.y === s.y - 1) ? from : Y; this.cap(X, start, 8, Y + T + (this.sides.some(o => o.x === s.x && o.y === s.y + 1) ? 0 : 4) - start, 'y', fence); }
      } });
    }
  }

  /** Railings: low enough to see over, too high to step across. */
  private railings(items: Item[]) {
    const [lo, hi] = this.lighting.span, g = this.g, post = (x: number, y: number) => { g.fillStyle = INK; g.fillRect(x - 2, y - 13, 5, 14); g.fillStyle = '#9a6438'; g.fillRect(x - 1, y - 12, 3, 12); g.fillStyle = '#c8925a'; g.fillRect(x - 1, y - 12, 1, 12); };
    for (const r of this.rails) { if (r.y < lo || r.y > hi) continue; const a = r.along === 'x', other = a ? { x: r.x, y: r.y - 1 } : { x: r.x - 1, y: r.y }; if (this.roofed(this.room(r.x, r.y)) || this.roofed(this.room(other.x, other.y)) || !this.knows(r.x, r.y) && !this.knows(other.x, other.y)) continue;
      items.push({ y: r.y + (a ? 0 : 0.99), draw: () => { const X = r.x * T - this.at, Y = r.y * T - this.atY;
        if (a) { post(X, Y); post(X + T, Y); g.fillStyle = INK; g.fillRect(X, Y - 11, T, 5); g.fillRect(X, Y - 5, T, 3); g.fillStyle = '#c8925a'; g.fillRect(X, Y - 10, T, 1); g.fillStyle = '#9a6438'; g.fillRect(X, Y - 9, T, 2); g.fillStyle = '#6a4028'; g.fillRect(X, Y - 4, T, 1); }
        else { post(X, Y); post(X, Y + T); g.fillStyle = INK; g.fillRect(X - 2, Y - 11, 5, T); g.fillStyle = '#9a6438'; g.fillRect(X - 1, Y - 11, 3, T); g.fillStyle = '#c8925a'; g.fillRect(X - 1, Y - 11, 1, T); } } }); }
  }

  /** A closed door, whole or battered. */
  private hung(kind: 'door_front' | 'door_side', edge: string) { const o = this.things.get(`door:${edge}`), pic = `${kind}_closed`; if (!o || o.hp <= 0 || o.hp > o.max / 2) return pic; return o.scorched && `${pic}_burnt` in sprites ? `${pic}_burnt` : `${kind}_damaged`; }

  /** Somebody who stands upright falls on their side. An animal rolls over. */
  private upright(stand: string) { const [w, h] = sprites[stand]?.size ?? [20, 32]; return h >= 32 && w <= h + 2; }
  private unit(u: Unit, items: Item[]) {
    figure(u.sprite, (u as { name?: string }).name);
    const b = u as Partial<Body> & Unit, x = u.x * T, y = u.y * T + (b.big ? 14 : 5), step = Math.floor(u.walked * 2.4), stand = `${u.sprite}_${u.dir}`, pic = u.moving && !b.dead && !b.down ? walking(u.sprite, u.dir, step) : stand;
    const up = !u.moving && !b.down && this.seats.some(p => Math.floor(p.x) === Math.floor(u.x) && Math.floor(p.y - 0.05) === Math.floor(u.y)) ? 5 : 0;
    if (b.gone || this.game.hiding.now?.inside && u === this.game.leader) return; const size = sprites[stand]?.size[0] ?? 20, w = Math.min(b.big ? 22 : 11, size * 0.4), fallen = b.dead || b.down;
    items.push({ y: fallen ? u.y - 0.35 : u.y, draw: () => {
      this.shadow(x, y, fallen ? 11 : w); const own = this.game.party.includes(u as Body), invisible = b.conds?.includes('Invisible') || own && b.hidden, load = own && !fallen ? this.game.bags.carried[u.id!] : undefined;
      if (this.game.fighting ? this.game.turn === u.id && !fallen : u === this.game.leader && !fallen) this.ring(x, y, w + 2, b.team && b.team !== 'party' ? '#ff7a66' : '#ffd678');
      if (fallen) { if (b.team === 'party' || this.upright(`${u.sprite}_down`) || (u as { down?: boolean }).down && !b.team || (b.id && this.game.town.look(b.id))) this.sprite(`${u.sprite}_down`, x, y - 5, { turn: Math.PI / 2, alpha: b.dead ? 0.55 : 1 }); else this.sprite(stand, x, y - 6, { turn: Math.PI, alpha: 0.85 }); }
      else { const hop = pic === stand && u.moving && step % 2 ? 1 : 0; this.sprite(pic, x, y - hop - up, { alpha: invisible ? 0.5 : undefined, scale: b.conds?.includes('Enlarged') ? 1.35 : undefined }); if (load) this.sprite(load.sprite, x, y - hop - up - Math.round((sprites[stand]?.size[1] ?? 30) * 0.72)); }
      if (b.conds?.includes('Webbed')) this.sprite('web', x, y);
    } });
  }

  draw(time: number, dt: number, o: Overlay) {
    if (this.built !== this.game.built.version) { if (Math.floor(this.built / GAMES) === Math.floor(this.game.built.version / GAMES)) this.remap(); else this.reload(); }
    if (this.pictures !== gallery.version) { this.pictures = gallery.version; this.pixels.clear(); this.heaps.clear(); }
    const game = this.game, map = game.story.map, g = this.g, L = game.leader, focus = (game.focus && game.fighting ? game.find(game.focus) : null) ?? L; this.clock = time; const foot = this.foot / this.scale;
    const here = this.room(Math.floor(focus.x), Math.floor(focus.y)), e = this.level(here), land = map.lands?.[here ?? ''] ?? map.lands?.[map.houses?.[houseOf(map, here) ?? '']?.land ?? '']; this.lighting.span = [Math.max(0, e.y0 - 4), Math.min(map.h, e.y1 + 3)]; const floor = `${this.built}:${this.lighting.span}`; if (floor !== this.paved) { this.paved = floor; this.ground = this.paintGround(...this.lighting.span); } const fit = (at: number, size: number, lo: number, hi: number) => hi - lo <= size ? (lo + hi - size) / 2 : Math.max(lo, Math.min(hi - size, at));
    const tx = fit(focus.x * T - this.vw / 2, this.vw, e.x0 * T - 130, e.x1 * T + 130), ty = fit(focus.y * T - (this.vh - foot * 0.6) / 2 - 6, this.vh, e.y0 * T - 105, e.y1 * T + Math.max(62, foot + 14));
    // Somebody else's turn, or another leader, brings the camera back.
    // So does a new place. Otherwise the camera would go on staring at the one they left.
    const who = `${game.fighting}${focus.id}:${e.x0},${e.y0},${e.x1}`; if (who !== this.lastFocus) { this.lastFocus = who; this.free = null; }
    if (this.free) { this.ready = true; this.cam.x = this.free.x - this.vw / 2; this.cam.y = this.free.y - this.vh / 2; } else
    if (!this.ready || Math.hypot(tx - this.cam.x, ty - this.cam.y) > 420) { this.cam.x = tx; this.cam.y = ty; this.ready = true; } else { const k = 1 - Math.exp(-dt * 7); this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; }
    const jolt = game.shake > 0 ? Math.sin(time * 70) * game.shake * 7 : 0; this.at = Math.round(this.cam.x + jolt); this.atY = Math.round(this.cam.y);
    const eyes = eyesOf(game), lamps = lampsOf(game); this.fires = this.flaming();
    // Flames light up the room. Those close together count as one, so a big fire costs no more than a small one.
    for (const f of this.fires) if (lamps.length < 10 && !lamps.some(l => Math.hypot(l.x - f.x - 0.5, l.y - f.y - 0.5) < 2.5)) lamps.push({ x: f.x + 0.5, y: f.y + 0.5, radius: 4 });
    if (this.lighting.look(eyes.length ? eyes : game.party.map(b => ({ x: b.x, y: b.y, dark: 1 })), lamps, !!game.flags.everything)) game.known = Array.from(this.lighting.known.keys()).filter(i => this.lighting.known[i]);

    g.imageSmoothingEnabled = false; g.fillStyle = '#000'; g.fillRect(0, 0, this.vw, this.vh); g.drawImage(this.ground, -this.at, this.low * T - this.atY);
    for (const p of game.story.marks()) { g.strokeStyle = 'rgba(255,222,110,.55)'; g.strokeRect(p.x * T - this.at + 1.5, p.y * T - this.atY + 1.5, T - 3, T - 3); }
    this.pools(); this.drawn = []; const items: Item[] = [], faces: Face[] = [], props = game.story.props(); this.seats = props.filter(p => p.seat); for (const p of props) tile(p.sprite, p.flat, p.on?.length);
    for (const p of props) if (p.flat && this.knows(Math.floor(p.x), Math.floor(p.y - 0.05))) this.object(p);
    for (const p of props) if (p.cracked && this.knows(footing(p).x, footing(p).y)) this.sprite('shards_0', p.x * T, (footing(p).y + 0.75) * T);
    for (const [i, c] of ((game.flags.corpses as { sprite: string; x: number; y: number; big?: boolean; person?: boolean }[] | undefined) ?? []).entries()) if (this.knows(Math.floor(c.x), Math.floor(c.y)) && (figure(c.sprite.replace(/_(up|down|left|right)$/, '')), true)) items.push({ y: c.y - 0.6, draw: () => { this.shadow(c.x * T, c.y * T + (c.big ? 12 : 5), c.big ? 18 : 9); this.sprite(c.sprite, c.x * T, c.y * T + (c.big ? 6 : -1), { turn: c.person ? Math.PI / 2 : Math.PI, alpha: 0.8 }); this.note(`corpse@${i}`, c.sprite, c.x * T, c.y * T + sprites[c.sprite].size[1] / 2); } });
    this.roofs(items, faces, dt); this.walls(items, faces, dt); this.railings(items);
    for (const p of props) if (!p.flat && !p.wall && !p.hidden && !this.roofed(this.room(Math.floor(p.x), Math.floor(p.y - 0.05))) && this.knows(Math.floor(Math.min(p.x, map.w - 1)), Math.floor(p.y - 0.05)))
      items.push({ y: p.seat ? Math.floor(p.y - 0.05) : p.y - 0.12, draw: () => { if (p.shadow !== false) this.shadow(this.beside(p), p.y * T, sprites[p.sprite].size[0] * 0.47); this.object(p); } });
    for (const b of game.bodies) if (this.seen(b)) this.unit(b, items);
    for (const n of game.world.npcs) if (this.lighting.visible(n.x, n.y)) this.unit(n, items);
    items.sort((a, b) => a.y - b.y).forEach(i => i.draw());

    this.lighting.paint(this.litData.data, time, dt, faces); this.lg.putImageData(this.litData, 0, 0, 0, this.lighting.span[0] * PER_TILE, this.lighting.w, (this.lighting.span[1] - this.lighting.span[0]) * PER_TILE);
    g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.drawImage(this.lit, -this.at, -this.atY, this.lit.width * T / PER_TILE, this.lit.height * T / PER_TILE);
    g.globalCompositeOperation = 'source-over'; if (land) { g.imageSmoothingEnabled = false; this.haze(land, time); } g.globalCompositeOperation = 'lighter'; this.glows(time, o); g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false;
    this.zones(time); this.marks(o, time); this.effects(time); this.writing(o);
  }

  private rim = new Map<string, HTMLCanvasElement>();
  /** Around a place under the open sky the country goes on a little, and then fades into haze. Mist lies where a road leads somewhere nobody has written yet. */
  private haze(l: LandMark, time: number) {
    const g = this.g, m = this.game.story.map, B = 7, sky = '#c3dce6', far = '#aebfc0', X = l.x * T - this.at, Y = l.y * T - this.atY, W = l.w * T, H = l.h * T, top = Y - TALL, key = `${this.built}:${l.x},${l.y}`;
    let c = this.rim.get(key); if (!c) { this.rim.clear(); const [made, q] = canvasOf((l.w + B * 2) * T, (l.h + B) * T); c = made; q.drawImage(this.terrain(l, B), 0, -B * T);
      const fade = (x0: number, y0: number, x1: number, y1: number, x: number, y: number, w: number, h: number) => { const f = q.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, 'rgba(174,191,192,0)'); f.addColorStop(0.75, far); f.addColorStop(1, far); q.fillStyle = f; q.fillRect(x, y, w, h); }, b = B * T;
      fade(b, 0, 0, 0, 0, 0, b, c.height); fade(b + W, 0, b * 2 + W, 0, b + W, 0, b, c.height); fade(0, H, 0, H + b, 0, H, c.width, b); this.rim.set(key, c); }
    const b = B * T, part = (sx: number, sy: number, w: number, h: number) => g.drawImage(c!, sx, sy, w, h, X - b + sx, Y + sy, w, h); part(0, 0, b, H + b); part(b + W, 0, b, H + b); part(b, H, W, b);
    // Beyond that there is only sky above, and haze on the other sides.
    g.fillStyle = far; g.fillRect(0, Y + H + b, this.vw, this.vh); g.fillRect(0, Y, X - b, this.vh); g.fillRect(X + W + b, Y, this.vw, this.vh); g.fillStyle = sky; g.fillRect(0, 0, this.vw, top); const view = m.walls?.[this.room(l.x, l.y) ?? ''] === 'woods' ? woods() : country(false);
    for (let x = X - T; x > -T; x -= T) g.drawImage(view, ((Math.round((x + this.at) / T) % 4 + 4) % 4) * T, 0, T, TALL, x, top, T, TALL); for (let x = X + W; x < this.vw; x += T) g.drawImage(view, (Math.round((x + this.at) / T) % 4) * T, 0, T, TALL, x, top, T, TALL);
    for (const w of l.roads) if (!w.open) for (const p of w.at) for (let k = 0; k < 7; k++) { const [dx, dy] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[w.side], along = k * 0.45 - 0.9, sway = Math.sin(time * 0.6 + k * 1.7 + p.x + p.y) * 7, r = 15 + Math.sin(time * 0.9 + k * 2.3 + p.y) * 3, a = (p.x + 0.5 + dx * along) * T - this.at + (dy ? sway : 0), q = (p.y + 0.5 + dy * along) * T - this.atY + (dx ? sway : 0), f = g.createRadialGradient(a, q, 0, a, q, r); f.addColorStop(0, `rgba(226,236,238,${0.2 + k * 0.05})`); f.addColorStop(1, 'rgba(226,236,238,0)'); g.fillStyle = f; g.fillRect(a - r, q - r, r * 2, r * 2); }
  }
  private glow(x: number, y: number, r: number, color: string, a: number) { const g = this.g, X = x * T - this.at, Y = y * T - this.atY, q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, `rgba(${color},${a})`); q.addColorStop(1, `rgba(${color},0)`); g.fillStyle = q; g.fillRect(X - r, Y - r, r * 2, r * 2); }
  private glows(time: number, _: Overlay) {
    const game = this.game, map = game.story.map;
    map.lights.forEach((l, k) => { if (!l.flame || !this.lighting.visible(l.x, l.y)) return; this.glow(l.flame[0], l.flame[1], 26, '255,150,50', 0.36 * flicker(time, k));
      for (let i = 0; i < 5; i++) { const age = (time * 0.7 + i * 0.2 + k * 0.37) % 1, sway = Math.sin(time * 2 + i * 9 + k * 4) * 3 * age; this.g.fillStyle = `rgba(255,${200 - age * 110 | 0},70,${1 - age})`; this.g.fillRect(Math.round(l.flame[0] * T - this.at + sway + (i - 2) * 1.5), Math.round(l.flame[1] * T - this.atY - 2 - age * 15), 1, 1); } });
    for (const p of game.story.glows()) if (this.knows(Math.floor(p.x), Math.floor(p.y))) this.glow(p.x, p.y, p.r, p.color, 0.3 + 0.08 * Math.sin(time * 1.7));
    for (const b of game.bodies) { if (!this.seen(b)) continue;
      if (b.conds.includes('Light')) this.glow(b.x, b.y - 0.5, 20, '255,240,200', 0.22); if (b.conds.includes('Torch')) this.glow(b.x, b.y - 0.8, 22, '255,150,50', 0.3 * flicker(time, 3));
      if (b.sprite === 'fire_spider' && !b.dead) this.glow(b.x, b.y - 0.4, 44, '255,110,30', 0.34 * flicker(time, 9)); if (b.conds.includes('Webbed')) this.glow(b.x, b.y - 0.5, 20, '255,120,40', 0.4 * flicker(time, 5)); if (b.conds.includes('Blessed')) this.glow(b.x, b.y, 14, '255,220,120', 0.2); }
  }
  private box(x: number, y: number, color: string, inset = 1.5) { const g = this.g; g.strokeStyle = color; g.lineWidth = 1; g.strokeRect(x * T - this.at + inset, y * T - this.atY + inset, T - inset * 2, T - inset * 2); }
  private marks(o: Overlay, time: number) {
    const g = this.g, game = this.game;
    if (o.reach) {
      for (const [k] of o.reach) { const [x, y] = k.split(',').map(Number); g.fillStyle = 'rgba(120,190,255,.10)'; g.fillRect(x * T - this.at, y * T - this.atY, T, T);
        g.fillStyle = 'rgba(150,210,255,.55)'; const X = x * T - this.at, Y = y * T - this.atY; if (!o.reach.has(`${x},${y - 1}`)) g.fillRect(X, Y, T, 1); if (!o.reach.has(`${x},${y + 1}`)) g.fillRect(X, Y + T - 1, T, 1); if (!o.reach.has(`${x - 1},${y}`)) g.fillRect(X, Y, 1, T); if (!o.reach.has(`${x + 1},${y}`)) g.fillRect(X + T - 1, Y, 1, T); }
    }
    o.path.forEach((p, i) => { const last = i === o.path.length - 1; g.fillStyle = o.good ? '#ffffff' : '#ffb25e'; const s = last ? 4 : 2; g.fillRect(Math.round((p.x + 0.5) * T - this.at - s / 2), Math.round((p.y + 0.5) * T - this.atY - s / 2), s, s); if (last) this.box(p.x, p.y, o.good ? 'rgba(255,255,255,.9)' : 'rgba(255,178,94,.95)'); });
    if (o.area) { const X = o.area.x * T - this.at, Y = o.area.y * T - this.atY; g.fillStyle = o.good ? 'rgba(200,160,255,.16)' : 'rgba(220,80,70,.14)'; g.strokeStyle = o.good ? 'rgba(214,184,255,.9)' : 'rgba(230,100,90,.9)'; g.beginPath(); g.arc(X, Y, o.area.r * T, 0, 7); g.fill(); g.stroke(); }
    const lit = o.object && this.drawn.filter(d => d.id === o.object); if (lit) for (const d of lit) { g.globalAlpha = 0.85; g.drawImage(this.shape(d.pic).rim, d.x - 1 - this.at, d.y - 1 - this.atY); g.globalAlpha = 1; }
    if (o.ring) { const b = game.find(o.ring); if (b) this.ring(b.x * T, b.y * T + (b.big ? 14 : 5), (b.big ? 24 : 13) + Math.sin(time * 6), b.team === 'party' ? '#9be68f' : '#ff7a66'); }
    if (o.hover && !o.object && !game.fighting && !game.scene) { const x = Math.floor(o.hover.x), y = Math.floor(o.hover.y); if (this.game.world.open(x, y) && this.knows(x, y)) this.box(x, y, 'rgba(255,255,255,.3)'); }
    if (game.world.marker && !game.fighting) this.box(Math.floor(game.world.marker.x), Math.floor(game.world.marker.y), 'rgba(255,214,120,.85)');
    // A small glint on everything that can be used.
    if (!game.fighting) for (const t of game.story.things) if (t.show?.() ?? true) { const p = t.at[Math.floor(t.at.length / 2)], x = p.x + 0.5, y = p.y + 0.35; if (!this.lighting.visible(p.x + 0.5, p.y + 0.5)) continue; const near = Math.hypot(x - game.leader.x, y - game.leader.y); if (near > 6 && !o.labels) continue;
      const k = (time * 0.7 + p.x * 0.37 + p.y * 0.21) % 1.6; if (k > 0.6) continue; const r = Math.round(Math.sin(k / 0.6 * Math.PI) * 3), X = Math.round(x * T - this.at), Y = Math.round(y * T - this.atY - 8); g.fillStyle = '#fff6c8'; g.fillRect(X - r, Y, r * 2 + 1, 1); g.fillRect(X, Y - r, 1, r * 2 + 1); }
  }
  private effects(time: number) {
    const g = this.g;
    for (const f of this.game.fx) {
      const k = f.age / f.life, X = f.x * T - this.at, Y = f.y * T - this.atY;
      if (f.kind === 'ring') { g.strokeStyle = f.color; g.globalAlpha = 1 - k; g.lineWidth = 2; g.beginPath(); g.ellipse(X, Y + 3, (f.tx ?? 1) * T * (0.3 + 0.7 * k), (f.tx ?? 1) * T * (0.3 + 0.7 * k) * 0.6, 0, 0, 7); g.stroke(); for (let i = 0; i < 8; i++) { const a = i * 0.785 + time; g.fillStyle = f.color; g.fillRect(Math.round(X + Math.cos(a) * 10), Math.round(Y - k * 26 + Math.sin(a) * 4), 1, 2); } g.globalAlpha = 1; g.lineWidth = 1; }
      if (f.kind === 'splash') this.sprite(`splash_${f.look}_${Math.min(3, Math.floor(k * 4))}`, f.x * T, f.y * T + 8);
      if (f.kind === 'burst') { g.fillStyle = f.color; g.globalAlpha = 1 - k; for (let i = 0; i < 10; i++) { const a = i * 2.4, d = 3 + k * (9 + i % 4 * 3); g.fillRect(Math.round(X + Math.cos(a) * d), Math.round(Y + Math.sin(a) * d * 0.8 + k * k * 8), 2, 2); } g.globalAlpha = 1; }
      if (f.kind === 'shot') {
        const from = f.look === 'sacredFlame' ? { x: f.tx!, y: f.ty! - 4 } : f, x = (from.x + (f.tx! - from.x) * k) * T - this.at, y = (from.y + (f.ty! - from.y) * k) * T - this.atY, a = Math.atan2(f.ty! - from.y, f.tx! - from.x);
        g.save(); g.translate(Math.round(x), Math.round(y));
        if (f.look === 'arrow') { g.rotate(a); g.fillStyle = '#d8b07a'; g.fillRect(-7, 0, 12, 1); g.fillStyle = '#e8ecf4'; g.fillRect(5, -1, 3, 3); g.fillStyle = '#c04040'; g.fillRect(-8, -1, 3, 3); }
        else if (f.look === 'axe') { g.rotate(k * 18); g.fillStyle = '#9a6438'; g.fillRect(-1, -6, 2, 12); g.fillStyle = '#d6dce6'; g.fillRect(-1, -6, 6, 5); }
        else if (f.look?.startsWith('prop:')) { const s = sprites[f.look.slice(5)]; if (s) { g.translate(0, -Math.sin(k * Math.PI) * 14); g.rotate(k * 7); g.drawImage(sheets[s.sheet], s.x, s.y, s.w ?? CELL, s.h ?? CELL, -(s.ax ?? AX), -(s.ay ?? AY) + Math.round(s.size[1] / 2), s.w ?? CELL, s.h ?? CELL); } }
        else { const c = ({ fireBolt: ['255,140,40', '255,230,140'], rayOfFrost: ['120,200,255', '235,250,255'], magicMissile: ['190,110,255', '245,220,255'], web: ['255,130,50', '255,220,170'], sacredFlame: ['255,210,90', '255,250,220'], guidingBolt: ['255,220,120', '255,255,235'] } as Record<string, string[]>)[f.look!] ?? ['255,255,255', '255,255,255']; g.rotate(a); for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${c[0]},${0.9 - i * 0.1})`; g.fillRect(-i * 3, Math.round(Math.sin(time * 40 + i * 2) * i * 0.35) - 1, 3, 3); } g.fillStyle = `rgb(${c[1]})`; g.fillRect(-1, -2, 4, 4); }
        g.restore();
      }
    }
  }
  /** Crisp text and health bars, on their own layer. */
  /**
   * What people say, in slightly see-through bubbles. The party only reads what it can hear: words nobody can make out are squiggles,
   * and far away even the length of the sentence stays hidden. Newer bubbles push older ones up.
   */
  private bubbles() {
    const t = this.top, game = this.game, put: { x: number; y: number; w: number; h: number }[] = [];
    for (const f of game.fx.filter(f => f.kind === 'bubble').sort((a, b) => a.age - b.age)) {
      const n = game.world.npcs.find(n => n.id === f.look); if (!n || !this.lighting.visible(n.x, n.y)) continue;
      const c = f.loud ? 1 : game.hears(n), size = Math.round(11 + 3 * c), gap = size * 0.3; t.font = `${size}px "Trebuchet MS", system-ui, sans-serif`;
      const lines: { word: string | null; w: number }[][] = [[]]; let wide = 0, now = 0;
      for (const [i, word] of audible(f.text!, c).entries()) { const w = word === null ? 14 + (i * 7) % 16 : t.measureText(word).width; if (now && now + gap + w > 205) { lines.push([]); now = 0; } lines.at(-1)!.push({ word, w }); now += (now ? gap : 0) + w; wide = Math.max(wide, now); }
      const row = size + 4, w = wide + 18, h = lines.length * row + 9, p = this.toScreen({ x: n.x, y: n.y - 1.55 }), x = Math.max(8, Math.min(innerWidth - w - 8, p.x - w / 2)); let y = Math.max(8, p.y - h);
      for (let i = 0; i < 6; i++) { const hit = put.find(o => x < o.x + o.w + 4 && o.x < x + w + 4 && y < o.y + o.h + 4 && o.y < y + h + 4); if (!hit) break; y = hit.y - h - 6; } put.push({ x, y, w, h });
      const fade = Math.min(1, (f.life - f.age) * 3, f.age * 8), ink = 0.45 + 0.55 * c; t.globalAlpha = fade * (0.34 + 0.46 * c); t.fillStyle = '#f4ecd8'; t.beginPath(); t.roundRect(x, y, w, h, 6);
      const tail = Math.max(x + 10, Math.min(x + w - 10, p.x)), low = y + h; if (p.y - low < 30) { t.moveTo(tail - 5, low - 1); t.lineTo(tail, low + 7); t.lineTo(tail + 5, low - 1); } t.fill();
      t.globalAlpha = fade * ink; t.fillStyle = t.strokeStyle = '#221c2c'; t.lineWidth = 1.5; t.textAlign = 'left';
      lines.forEach((l, i) => { let at = x + (w - l.reduce((s, q) => s + q.w + gap, -gap)) / 2; const base = y + 5 + row * (i + 0.8); for (const q of l) { if (q.word !== null) t.fillText(q.word, at, base); else { t.beginPath(); for (let k = 0; k <= q.w; k += 2) t.lineTo(at + k, base - size * 0.28 + Math.sin(k * 0.9 + this.clock * 5 + i) * size * 0.16); t.stroke(); } at += q.w + gap; } });
      t.globalAlpha = 1; t.textAlign = 'center';
    }
  }
  private fires: Fire[] = [];
  /** Every square with flames on it: burning floor, and burning objects. */
  private flaming() {
    const out = new Map<string, Fire>(); for (const z of this.game.hazards.zones) if (z.kind === 'fire') out.set(`${z.x},${z.y}`, { x: z.x, y: z.y, size: 'medium', high: 0 });
    for (const key of this.game.objects.burning) { const o = this.things.get(key); if (o) for (const s of o.squares) out.set(`${s.x},${s.y}`, { x: s.x, y: s.y, size: o.kind.size === 'large' ? 'large' : o.kind.size === 'medium' ? 'medium' : 'small', high: o.kind.size === 'large' || o.kind.size === 'medium' ? 10 : 2 }); } return [...out.values()];
  }
  private puddles = new Map<string, { pic: HTMLCanvasElement; x: number; y: number }>();
  /** One puddle over all its squares: the drawn one for a single square, and for more a shape that runs together like a liquid, in the same colours. */
  private puddle(kind: string, l: Pt[]) {
    const key = `${kind}:${l.map(p => `${p.x},${p.y}`).join(';')}`, was = this.puddles.get(key); if (was) return was; if (this.puddles.size > 60) this.puddles.clear();
    const keep = (pic: HTMLCanvasElement, x: number, y: number) => { const made = { pic, x, y }; this.puddles.set(key, made); return made; };
    if (l.length === 1) { const { c } = this.shape(`puddle_${kind}_medium`); return keep(c, l[0].x * T + T / 2 - c.width / 2, l[0].y * T + T / 2 - c.height / 2); }
    const large = this.shape(`puddle_${kind}_large`).a, count = new Map<number, number>(); for (let i = 0; i < large.length; i += 4) if (large[i + 3]) { const c = large[i] << 16 | large[i + 1] << 8 | large[i + 2]; count.set(c, (count.get(c) ?? 0) + 1); }
    const rgb = (c: number) => [c >> 16, c >> 8 & 255, c & 255], sum = (c: number) => rgb(c).reduce((n, v) => n + v, 0), often = [...count].sort((u, v) => v[1] - u[1]).map(c => c[0]), body = often[0], light = often.find(c => sum(c) > sum(body) + 40) ?? body, dark = rgb(body).map(v => v * 0.74);
    const x0 = Math.min(...l.map(p => p.x)) * T - 12, y0 = Math.min(...l.map(p => p.y)) * T - 12, [pic, g] = canvasOf(Math.max(...l.map(p => p.x)) * T + T + 12 - x0, Math.max(...l.map(p => p.y)) * T + T + 12 - y0), w = pic.width, field = new Float32Array(w * pic.height), out = g.createImageData(w, pic.height), d = out.data, rnd = dice(key);
    for (const p of l) { const cx = (p.x + 0.5) * T - x0, cy = (p.y + 0.5) * T - y0, r = 23 + (p.x * 7 + p.y * 5) % 4; for (let y = Math.max(0, cy - r); y < Math.min(pic.height, cy + r); y++) for (let x = Math.max(0, cx - r); x < Math.min(w, cx + r); x++) { const k = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r); if (k > 0) field[y * w + x] += k * k; } }
    const wet = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < pic.height && field[y * w + x] > 0.66 + 0.1 * Math.sin((x + x0) * 0.33 + (y + y0) * 0.21) + 0.07 * Math.sin((y + y0) * 0.47 - (x + x0) * 0.13);
    const ink = (x: number, y: number, c: number[], a: number) => { const t = (y * w + x) * 4; d[t] = c[0]; d[t + 1] = c[1]; d[t + 2] = c[2]; d[t + 3] = a; };
    for (let y = 0; y < pic.height; y++) for (let x = 0; x < w; x++) if (wet(x, y)) ink(x, y, wet(x, y + 1) && wet(x, y + 2) ? wet(x, y - 1) ? rgb(body) : rgb(body).map(v => Math.min(255, v * 1.14)) : dark, 205);
    for (let n = l.length * 3; n > 0; n--) { const p = l[n % l.length], x = Math.round((p.x + rnd() * 0.8) * T - x0), y = Math.round((p.y + 0.1 + rnd() * 0.75) * T - y0), long = 2 + Math.floor(rnd() * 5); for (let i = 0; i < long; i++) if (wet(x + i, y - 2) && wet(x + i, y + 3) && wet(x + i + 2, y) && wet(x + i - 2, y)) ink(x + i, y, rgb(light), 215); }
    g.putImageData(out, 0, 0); return keep(pic, x0, y0);
  }
  /** What was spilled, under everybody's feet. Squares next to each other run together. */
  private pools() {
    const by = new Map<string, Pt[]>(); for (const z of this.game.hazards.zones) if (`puddle_${z.kind}_medium` in sprites && this.knows(z.x, z.y)) by.set(z.kind, [...by.get(z.kind) ?? [], z]);
    for (const [kind, all] of by) { const left = new Map(all.map(p => [`${p.x},${p.y}`, p]));
      while (left.size) { const group: Pt[] = [], todo = [left.values().next().value!]; left.delete(`${todo[0].x},${todo[0].y}`); while (todo.length) { const p = todo.pop()!; group.push(p); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${p.x + x},${p.y + y}`, q = left.get(k); if (q) { left.delete(k); todo.push(q); } } }
        const p = this.puddle(kind, group); this.g.drawImage(p.pic, p.x - this.at, p.y - this.atY); } }
  }
  /** Flames on one square, in front of whatever burns there. */
  private flames(f: Fire, time: number) {
    const seed = f.x * 13 + f.y * 7, X = (f.x + 0.5) * T, Y = (f.y + 1) * T - 3, frame = (n: number) => Math.floor(time * 9 + seed + n) % 4; this.glow(f.x + 0.5, f.y + 0.4, f.size === 'large' ? 42 : 34, '255,140,50', 0.42 * flicker(time, seed));
    this.sprite(`smoke_${Math.floor(time * 4 + seed) % 4}`, X + 2, Y - f.high - 22, { alpha: 0.4 }); if (f.high) this.sprite(`flame_${f.size}_${frame(2)}`, X - 3, Y - f.high); this.sprite(`flame_${f.size}_${frame(0)}`, X + (f.high ? 3 : 0), Y);
  }
  /** Fire, smoke and light on the floor. */
  private zones(time: number) {
    for (const z of this.game.hazards.zones) { if ((z.kind !== 'smoke' && z.kind !== 'glow') || !this.knows(z.x, z.y)) continue; const seed = z.x * 13 + z.y * 7;
      this.glow(z.x + 0.5, z.y + 0.4, z.kind === 'smoke' ? 18 : 30, z.kind === 'glow' ? '190,170,255' : '120,120,130', (z.kind === 'smoke' ? 0.3 : 0.45) * flicker(time, seed)); if (z.kind === 'glow') continue;
      this.sprite(`smoke_${Math.floor(time * 5 + seed) % 4}`, (z.x + 0.5) * T, (z.y + 1) * T - 3, { alpha: 0.8 }); this.sprite(`smoke_${Math.floor(time * 4 + seed + 2) % 4}`, (z.x + 0.4) * T, (z.y + 1) * T - 18, { alpha: 0.5 }); }
    for (const f of [...this.fires].sort((a, b) => a.y - b.y)) if (this.knows(f.x, f.y)) this.flames(f, time);
  }
  /** The first row of an object's picture that has anything in it, in world pixels. */
  private top3(d: Drawn) { const a = this.shape(d.pic).a; for (let i = 3; i < a.length; i += 4) if (a[i] > 90) return d.y + Math.floor((i - 3) / 4 / d.w); return d.y; }
  /** How much of a damaged object is left. */
  private wear(o: Thingy, x: number, y: number) { if (o.broken || o.hp >= o.max) return; const t = this.top; t.fillStyle = 'rgba(12,10,20,.85)'; t.fillRect(x - 23, y, 46, 6); t.fillStyle = '#c9a86a'; t.fillRect(x - 22, y + 1, 44 * o.hp / o.max, 4); }
  /** Every name in sight at once, each on a label that can be clicked. */
  private naming() {
    const t = this.top, game = this.game, all = this.things, seen = new Set<string>(), put = this.tags; t.font = '600 12px "Trebuchet MS", system-ui, sans-serif'; t.textAlign = 'center';
    for (const d of [...this.drawn].sort((a, b) => b.y + b.h - a.y - a.h)) { const o = all.get(d.id); if (!o || o.kind.grime || o.broken || seen.has(d.id) || !o.squares.some(s => this.lighting.visible(s.x + 0.5, s.y + 0.5))) continue; seen.add(d.id);
      const useful = game.story.things.some(h => !h.plain && (h.show?.() ?? true) && h.at.some(p => o.squares.some(s => s.x === p.x && s.y === p.y))), w = t.measureText(o.name).width + 12, h = 18, p = this.toScreen({ x: (d.x + d.w / 2) / T, y: this.top3(d) / T }), x = p.x - w / 2; let y = p.y - h; if (x + w < 0 || x > innerWidth || y > innerHeight || y + h < 0) continue;
      for (let i = 0; i < 8; i++) { const hit = put.find(q => x < q.x + q.w + 2 && q.x < x + w + 2 && y < q.y + q.h + 1 && q.y < y + h + 1); if (!hit) break; y = hit.y - h - 2; } put.push({ id: d.id, x, y, w, h });
      t.fillStyle = 'rgba(16,14,26,.86)'; t.beginPath(); t.roundRect(x, y, w, h, 3); t.fill(); t.strokeStyle = useful ? '#c9a24a' : '#4c4c62'; t.lineWidth = 1; t.stroke(); t.fillStyle = useful ? '#ffe6a8' : '#dfe3ee'; t.fillText(o.name, p.x, y + 13); this.wear(o, p.x, y + h - 2); }
    for (const n of game.world.npcs) if (this.lighting.visible(n.x, n.y)) { const p = this.toScreen({ x: n.x, y: n.y - 1.5 }); t.lineWidth = 4; t.strokeStyle = 'rgba(12,10,20,.9)'; t.strokeText(n.name, p.x, p.y); t.fillStyle = '#ffe6a8'; t.fillText(n.name, p.x, p.y); }
  }
  /** A sign at the end of every road: where it goes, and whether somebody is still writing it. */
  private signs(text: (str: string, x: number, y: number, size: number, color: string, a?: number) => void, time: number) {
    const game = this.game, map = game.story.map, room = this.room(Math.floor(game.leader.x), Math.floor(game.leader.y)), l = map.lands?.[room ?? '']; if (!l || game.fighting || game.scene) return; const job = desk().job;
    for (const w of l.roads) { const p = w.at[Math.floor(w.at.length / 2)]; if (!p) continue; const far = Math.hypot(p.x - game.leader.x, p.y - game.leader.y); if (far > 13) continue; const a = Math.min(1, (13 - far) / 4), q = this.toScreen({ x: p.x + 0.5 + (w.side === 'e' ? -1.6 : w.side === 'w' ? 1.6 : 0), y: p.y + (w.side === 'n' ? 1.2 : w.side === 's' ? -0.6 : -1.4) }), busy = job?.road === `road:${room}:${w.side}`, arrow = { n: '↑', s: '↓', e: '→', w: '←' }[w.side];
      text(`${arrow} ${w.to}`, q.x, q.y, 15, '#ffe6a8', a); if (!w.open) text(busy ? `being written${'.'.repeat(1 + Math.floor(time * 2) % 3)}` : 'in the mist', q.x, q.y + 17, 12, busy ? '#ffd678' : '#dfe9ee', a); }
  }
  private writing(o: Overlay) {
    const t = this.top, game = this.game, s = this.scale; t.clearRect(0, 0, innerWidth, innerHeight); t.textAlign = 'center'; t.lineJoin = 'round';
    const text = (str: string, x: number, y: number, size: number, color: string, a = 1) => { t.globalAlpha = a; t.font = `700 ${size}px "Trebuchet MS", system-ui, sans-serif`; t.strokeStyle = 'rgba(12,10,20,.9)'; t.lineWidth = 4; t.strokeText(str, x, y); t.fillStyle = color; t.fillText(str, x, y); t.globalAlpha = 1; };
    this.signs(text, this.clock);
    if (game.fighting) for (const b of game.bodies) { if (b.dead || !this.seen(b) || (b.team === 'party' && b.down)) continue; const p = this.toScreen({ x: b.x, y: b.y + (b.big ? 0.75 : 0.42) }), w = (b.big ? 30 : 18) * s, k = b.hp / b.maxHp; t.fillStyle = 'rgba(12,10,20,.85)'; t.fillRect(p.x - w / 2 - 1, p.y - 1, w + 2, 7); t.fillStyle = b.team === 'party' ? (k > 0.5 ? '#7fce7a' : k > 0.25 ? '#e8b84a' : '#e0604f') : '#d0503f'; t.fillRect(p.x - w / 2, p.y, w * k, 5);
      if (b.conds.includes('Asleep')) text('z z', p.x, p.y - 30 * s, 14, '#d8c0ff'); }
    const roof = o.hover && this.room(Math.floor(o.hover.x), Math.floor(o.hover.y));
    // Nobody can see what is under a roof, but everybody knows whose house it is.
    if (o.hover && !game.scene && !game.fighting && roof && this.roofed(roof)) { const m = game.story.map.houses![houseOf(game.story.map, roof)!], p = this.toScreen({ x: m.x + m.w / 2, y: m.y + m.h - 2.2 }); text(m.name ?? game.story.map.names[roof] ?? 'A house', p.x, p.y, 15, '#ffe6a8'); }
    else if (o.hover && !game.scene) { const n = game.world.personAt(o.hover.x, o.hover.y), b = game.bodyAt(o.hover.x, o.hover.y), th = game.fighting ? undefined : game.thingAt(Math.floor(o.hover.x), Math.floor(o.hover.y));
      if (b && !b.gone && this.seen(b)) { if (!game.fighting) { const p = this.toScreen({ x: b.x, y: b.y - (b.big ? 1.7 : 1.45) }); text(b.name, p.x, p.y, 14, b.team === 'party' ? '#d8f0ff' : '#ffc0b0'); } }
      else if (n && !game.fighting && this.lighting.visible(n.x, n.y)) { const p = this.toScreen({ x: n.x, y: n.y - 1.5 }); text(n.name, p.x, p.y, 14, '#ffe6a8'); }
      else if (o.object && !o.all && (!th || th.plain)) { const it = this.things.get(o.object), d = this.drawn.find(d => d.id === o.object); if (it && d) { const top = this.top3(d), p = this.toScreen({ x: (d.x + d.w / 2) / T, y: top / T - 0.15 }); text(it.name, p.x, p.y, 14, '#dfe3ee'); this.wear(it, p.x, p.y + 4); } }
      else if (th && !o.labels && this.lighting.visible(Math.floor(o.hover.x) + 0.5, Math.floor(o.hover.y) + 0.5)) { const p = this.toScreen({ x: o.hover.x, y: Math.floor(o.hover.y) - 0.15 }); text(th.label, p.x, p.y, 14, '#ffe6a8'); } }
    // A paper stand-in says what it stands for.
    if (!o.all && !game.scene) { for (const n of game.world.npcs) if (pending(`${n.sprite}_down`) && this.lighting.visible(n.x, n.y)) { const p = this.toScreen({ x: n.x, y: n.y - 1.5 }); text(n.name, p.x, p.y, 12, '#e4cf9c'); }
      for (const d of this.drawn) { const it = typeof d.pic === 'string' && pending(d.pic) ? this.things.get(d.id) : null; if (it && it.squares.some(s => this.lighting.visible(s.x + 0.5, s.y + 0.5))) { const p = this.toScreen({ x: (d.x + d.w / 2) / T, y: d.y / T - 0.1 }); text(it.name, p.x, p.y, 12, '#e4cf9c'); } } }
    this.tags = []; if (o.all) this.naming();
    if (o.labels && !o.all && !game.fighting) { for (const th of game.story.things) if (th.show?.() ?? true) { const q = th.at[Math.floor(th.at.length / 2)]; if (this.lighting.visible(q.x + 0.5, q.y + 0.5)) { const p = this.toScreen({ x: q.x + 0.5, y: q.y + 0.1 }); text(th.label, p.x, p.y, 13, '#ffe6a8'); } } for (const n of game.world.npcs) if (this.lighting.visible(n.x, n.y)) { const p = this.toScreen({ x: n.x, y: n.y - 1.5 }); text(n.name, p.x, p.y, 13, '#ffe6a8'); } }
    for (const f of game.fx) if (f.kind === 'text') { const k = f.age / f.life, p = this.toScreen({ x: f.x, y: f.y - k * 0.8 }); text(f.text!, p.x, p.y, 20, f.color, Math.min(1, (1 - k) * 2.5)); }
    this.bubbles();
    void this.clock;
  }
}
