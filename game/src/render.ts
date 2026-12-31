/** Draws the world. Walls stand on the lines between squares, and sink into the floor when they would hide something. */
import { levelOf } from './build';
import { audible } from './chatter';
import atlas from '../../art/game/atlas.json';
import type { Body, Game } from './game';
import type { Prop } from './place';
import { flicker, Lighting, PER_TILE, type Face } from './light';
import type { Pt, Unit } from './world';

export const T = atlas.tile;
const [AX, AY] = atlas.anchor, CELL = atlas.cell, TALL = 48, CAP = 6;
interface Piece { sheet: string; x: number; y: number; size: [number, number]; w?: number; h?: number; ax?: number; ay?: number }
const sprites = atlas.sprites as unknown as Record<string, Piece>, tiles = atlas.tiles as Record<string, { sheet: string; x: number; y: number }>;
const urls = import.meta.glob('../../art/game/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const sheets: Record<string, HTMLImageElement> = {};
export const loadArt = () => Promise.all(Object.entries(urls).map(async ([path, url]) => { const img = new Image(); await new Promise((done, fail) => { img.onload = done; img.onerror = () => fail(new Error(`missing picture: ${path}`)); img.src = url; }); sheets[path.split('/').pop()!] = img; }));
export const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; return [c, g] as const; };

const VOID = '#07070d', INK = '#201020';
interface Run { x0: number; x1: number; y: number; behind: string | null; front: string | null; t: number; skip: Set<number>; door?: string }
interface Side { x: number; y: number; door?: string; west: number; east: number }
export interface Overlay { hover: Pt | null; reach: Map<string, boolean> | null; path: Pt[]; mark: string[]; area: { x: number; y: number; r: number } | null; ring: string | null; good: boolean; labels: boolean }
type Item = { y: number; draw(): void };

export class View {
  lighting: Lighting; private built = 0; readonly cam = { x: 0, y: 0 }; scale = 3; vw = 0; vh = 0; private ready = false; private clock = 0;
  private g: CanvasRenderingContext2D; private top: CanvasRenderingContext2D; private ground: HTMLCanvasElement; private lit: HTMLCanvasElement; private lg: CanvasRenderingContext2D; private litData: ImageData;
  private runs: Run[] = []; private sides: Side[] = []; private at = 0;
  /** How much of the window's bottom is covered by the hero bar or a conversation, in pixels. The camera aims at the middle of the rest. */
  foot = 0; private seats: Prop[] = [];
  /** Where the player moved the camera to, or null while it follows the party. */
  free: Pt | null = null; private lastFocus = ''; private zoom: number | null = null;
  constructor(private canvas: HTMLCanvasElement, private over: HTMLCanvasElement, private game: Game) {
    this.g = canvas.getContext('2d')!; this.top = over.getContext('2d')!; const map = game.story.map;
    this.lighting = new Lighting(map, () => game.state.board); [this.lit, this.lg] = canvasOf(this.lighting.w, this.lighting.h); this.litData = this.lg.createImageData(this.lighting.w, this.lighting.h);
    this.ground = this.paintGround(); this.findWalls(); this.resize(); this.reload(); this.built = game.built.version;
  }
  /** The dungeon master changed the map: draw it again, and keep what the party has seen. */
  private remap() {
    const game = this.game, map = game.story.map, old = this.lighting; this.built = game.built.version; this.lighting = new Lighting(map, () => game.state.board); this.lighting.known.set(old.known.subarray(0, this.lighting.known.length)); this.lighting.fog.set(old.fog.subarray(0, this.lighting.fog.length));
    [this.lit, this.lg] = canvasOf(this.lighting.w, this.lighting.h); this.litData = this.lg.createImageData(this.lighting.w, this.lighting.h); const tall = new Map(this.runs.map(r => [`${r.x0},${r.y},${r.front}`, r.t])); this.runs = []; this.sides = []; this.levels.clear(); this.ground = this.paintGround(); this.findWalls(); for (const r of this.runs) r.t = tall.get(`${r.x0},${r.y},${r.front}`) ?? r.t;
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
  private paintGround() {
    const m = this.game.story.map, [c, g] = canvasOf(m.w * T, m.h * T); g.fillStyle = VOID; g.fillRect(0, 0, c.width, c.height);
    m.floors.forEach((name, i) => {
      if (!name) return; const grass = name.startsWith('grass:'); if (grass) name = name.slice(6); const x = i % m.w, y = Math.floor(i / m.w), s = sprites[name];
      if (s) g.drawImage(sheets[s.sheet], s.x, s.y, T, T, x * T, y * T, T, T); else { const b = tiles[name]; g.drawImage(sheets[b.sheet], b.x + (x % 4) * T, b.y + (y % 4) * T, T, T, x * T, y * T, T, T); }
      if (grass) { g.fillStyle = 'rgba(62,96,44,.82)'; g.fillRect(x * T, y * T, T, T); for (let k = 0; k < 16; k++) { const n = (x * 73 + y * 151 + k * 37) * 2654435761 >>> 0; g.fillStyle = ['#4f7a34', '#5f8d3e', '#2f5226', '#6d9a48'][n % 4]; g.fillRect(x * T + (n >>> 4) % (T - 1), y * T + (n >>> 12) % (T - 2), 1, 2 + (n >>> 20) % 2); } }
    });
    // Soft shadows where the floor meets a wall.
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { const r = this.room(x, y); if (!r) continue; g.fillStyle = 'rgba(14,12,26,.26)';
      if (this.room(x, y - 1) !== r) { g.fillRect(x * T, y * T, T, 6); g.fillRect(x * T, y * T, T, 3); } if (this.room(x - 1, y) !== r) g.fillRect(x * T, y * T, 6, T); if (this.room(x + 1, y) !== r) g.fillRect(x * T + T - 6, y * T, 6, T); }
    return c;
  }
  private findWalls() {
    const m = this.game.story.map, edges = m.board.edges!;
    for (let y = 0; y <= m.h; y++) { let run: Run | null = null;
      for (let x = 0; x <= m.w; x++) {
        const behind = this.room(x, y - 1), front = this.room(x, y), key = `h:${x},${y}`;
        if (x === m.w || behind === front) { run = null; continue; }
        if (!run || run.behind !== behind || run.front !== front) this.runs.push(run = { x0: x, x1: x, y, behind, front, t: behind ? 0 : front ? 1 : 0, skip: new Set() });
        run.x1 = x + 1; if (!edges[key]) run.skip.add(x); if (edges[key]?.kind === 'door') { run.door = key; }
      } }
    for (let y = 0; y < m.h; y++) for (let x = 0; x <= m.w; x++) { const a = this.room(x - 1, y), b = this.room(x, y); if (a !== b) { const key = `v:${x},${y}`; this.sides.push({ x, y, west: x - 1, east: x, door: edges[key]?.kind === 'door' ? key : undefined }); } }
  }
  private knows(x: number, y: number) { const m = this.game.story.map; return x >= 0 && y >= 0 && x < m.w && y < m.h && !!this.lighting.known[y * m.w + x]; }

  sprite(name: string, x: number, y: number, o: { turn?: number; alpha?: number; flash?: string } = {}) {
    const s = sprites[name]; if (!s) return; const g = this.g, w = s.w ?? CELL, h = s.h ?? CELL, ax = s.ax ?? AX, ay = s.ay ?? AY;
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    if (o.turn) { g.save(); g.translate(Math.round(x - this.at), Math.round(y - this.atY)); g.rotate(o.turn); g.drawImage(sheets[s.sheet], s.x, s.y, w, h, -ax, -ay + Math.round(s.size[1] / 2), w, h); g.restore(); }
    else g.drawImage(sheets[s.sheet], s.x, s.y, w, h, Math.round(x - ax - this.at), Math.round(y - ay - this.atY), w, h);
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

  private walls(items: Item[], faces: Face[], dt: number) {
    const game = this.game, L = game.leader, home = game.room, g = this.g, crowd = game.bodies.filter(b => this.seen(b)), people: Pt[] = [...crowd, ...game.world.npcs.filter(n => game.roomAt(n) === home)];
    const tallAt = new Map<string, number>(), hang = new Map<Run, Prop[]>();
    for (const r of this.runs) {
      let want = 1;
      if (!r.front) want = 0;
      else if (r.behind) {
        let known = false; for (let x = r.x0; x < r.x1; x++) known ||= this.knows(x, r.y);
        const near = (p: Pt) => p.x > r.x0 - 0.5 && p.x < r.x1 + 0.5 && p.y < r.y && p.y > r.y - 3.2;
        let mine = false; for (let y = r.y - 3; y < r.y && !mine; y++) for (let x = r.x0; x < r.x1; x++) if (home && home !== r.front && this.room(x, y) === home) { mine = true; break; }
        if (!known || mine || people.some(near) || (L.y < r.y && home !== r.front && near(L))) want = 0;
      }
      r.t += Math.max(-dt * 5, Math.min(dt * 5, want - r.t));
      for (let x = r.x0; x <= r.x1; x++) { const k = `${x},${r.y}`; tallAt.set(k, Math.max(tallAt.get(k) ?? 0, r.t)); }
      if (r.t > 0.05 && r.front) for (let x = r.x0; x < r.x1; x++) if (this.knows(x, r.y)) faces.push({ x0: x, x1: x + 1, line: r.y, height: (r.t * TALL + CAP) / T });
    }
    for (const p of game.story.props()) if (p.wall) { const line = Math.ceil(p.y - 0.001), x = Math.floor(p.x), r = this.runs.find(r => r.y === line && x >= r.x0 && x < r.x1); if (r) hang.set(r, [...(hang.get(r) ?? []), p]); }
    const known = (r: Run, x: number) => this.knows(x, r.y) || this.knows(x, r.y - 1);
    for (const r of this.runs) items.push({ y: r.y, draw: () => {
      const line = r.y * T - this.atY, h = Math.round(r.t * TALL), wall = tiles[game.story.map.wall?.(r.front ?? '', r.x0) ?? 'wall'];
      for (let x = r.x0; x < r.x1; x++) {
        if (!known(r, x)) continue; const X = x * T - this.at, edge = r.skip.has(x);
        if (h) { g.drawImage(sheets[wall.sheet], wall.x + (x % 4) * T, wall.y, T, h, X, line - h, T, h); g.fillStyle = 'rgba(14,12,26,.3)'; g.fillRect(X, line - 3, T, 3); }
        if (!edge || h) this.cap(X, h ? line - h - CAP : line - 4, T, h ? CAP : 8, 'x');
        const key = `h:${x},${r.y}`; if (r.door === key) { const e = game.state.board.edges![key], open = e.kind === 'door' && e.open;
          if (r.t > 0.6) this.sprite(open ? 'door_front_open' : 'door_front_closed', (x + 0.5) * T, r.y * T - 1); else if (open) { g.fillStyle = '#151019'; g.fillRect(X + 3, line - 4, T - 6, 8); } else this.sprite('door_low_closed', (x + 0.5) * T, r.y * T + 3); }
      }
      if (r.t > 0.85) for (const p of hang.get(r) ?? []) if (known(r, Math.floor(p.x))) this.sprite(p.sprite, p.x * T, p.y * T);
    } });
    for (const s of this.sides) {
      if (!this.knows(s.west, s.y) && !this.knows(s.east, s.y)) continue;
      const up = Math.round((tallAt.get(`${s.x},${s.y}`) ?? 0) * TALL);
      items.push({ y: s.y + 0.01, draw: () => {
        const X = s.x * T - this.at - 4, Y = s.y * T - this.atY, from = up ? Y - up - CAP : Y - 4;
        if (s.door) { const e = game.state.board.edges![s.door], open = e.kind === 'door' && e.open;
          if (up) this.cap(X, from, 8, Y - from, 'y'); this.cap(X, Y - 2, 8, 4, 'y'); this.cap(X, Y + T - 2, 8, 4, 'y');
          if (open) this.sprite('door_side_open', s.x * T, (s.y + 1) * T - 1); else this.sprite('door_side_closed', s.x * T, (s.y + 1) * T);
        } else { const start = up || !this.sides.some(o => o.x === s.x && o.y === s.y - 1) ? from : Y; this.cap(X, start, 8, Y + T + (this.sides.some(o => o.x === s.x && o.y === s.y + 1) ? 0 : 4) - start, 'y'); }
      } });
    }
  }

  private unit(u: Unit, items: Item[]) {
    const b = u as Partial<Body> & Unit, x = u.x * T, y = u.y * T + (b.big ? 14 : 5), step = Math.floor(u.walked * 2.4), frame = `${u.sprite}_${u.dir}_${step % 4}`, stand = `${u.sprite}_${u.dir}`, walks = frame in sprites;
    const up = !u.moving && !b.down && this.seats.some(p => Math.floor(p.x) === Math.floor(u.x) && Math.floor(p.y - 0.05) === Math.floor(u.y)) ? 5 : 0;
    if (b.gone) return; const size = sprites[stand]?.size[0] ?? 20, w = Math.min(b.big ? 22 : 11, size * 0.4), fallen = b.dead || b.down;
    items.push({ y: fallen ? u.y - 0.35 : u.y, draw: () => {
      this.shadow(x, y, fallen ? 11 : w); const invisible = b.conds?.includes('Invisible');
      if (this.game.fighting ? this.game.turn === u.id && !fallen : u === this.game.leader && !fallen) this.ring(x, y, w + 2, b.team && b.team !== 'party' ? '#ff7a66' : '#ffd678');
      if (fallen) { if (b.team === 'party' || (u as { down?: boolean }).down && !b.team || (b.id && this.game.town.look(b.id))) this.sprite(`${u.sprite}_down`, x, y - 5, { turn: Math.PI / 2, alpha: b.dead ? 0.55 : 1 }); else this.sprite(stand, x, y - 6, { turn: Math.PI, alpha: 0.85 }); }
      else { const hop = !walks && u.moving && step % 2 ? 1 : 0; this.sprite(walks && u.moving ? frame : stand, x, y - hop - up, { alpha: invisible ? 0.4 : undefined }); }
      if (b.conds?.includes('Webbed')) this.sprite('web', x, y);
    } });
  }

  draw(time: number, dt: number, o: Overlay) {
    if (this.built !== this.game.built.version) this.remap();
    const game = this.game, map = game.story.map, g = this.g, L = game.leader, focus = (game.focus && game.fighting ? game.find(game.focus) : null) ?? L; this.clock = time; const foot = this.foot / this.scale;
    const e = this.level(this.room(Math.floor(focus.x), Math.floor(focus.y))), fit = (at: number, size: number, lo: number, hi: number) => hi - lo <= size ? (lo + hi - size) / 2 : Math.max(lo, Math.min(hi - size, at));
    const tx = fit(focus.x * T - this.vw / 2, this.vw, e.x0 * T - 130, e.x1 * T + 130), ty = fit(focus.y * T - (this.vh - foot * 0.6) / 2 - 6, this.vh, e.y0 * T - 105, e.y1 * T + Math.max(62, foot + 14));
    // Somebody else's turn, or another leader, brings the camera back.
    const who = `${game.fighting}${focus.id}`; if (who !== this.lastFocus) { this.lastFocus = who; this.free = null; }
    if (this.free) { this.ready = true; this.cam.x = this.free.x - this.vw / 2; this.cam.y = this.free.y - this.vh / 2; } else
    if (!this.ready || Math.hypot(tx - this.cam.x, ty - this.cam.y) > 420) { this.cam.x = tx; this.cam.y = ty; this.ready = true; } else { const k = 1 - Math.exp(-dt * 7); this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; }
    const jolt = game.shake > 0 ? Math.sin(time * 70) * game.shake * 7 : 0; this.at = Math.round(this.cam.x + jolt); this.atY = Math.round(this.cam.y);
    const eyes = game.party.filter(b => !b.down).map(b => ({ x: b.x, y: b.y, dark: b.id === 'wizard' || b.id === 'cleric' ? 12 : 0 }));
    const lamps = game.party.filter(b => b.conds.includes('Light') || b.conds.includes('Torch')).map(b => ({ x: b.x, y: b.y, radius: 8 }));
    if (this.lighting.look(eyes.length ? eyes : game.party.map(b => ({ x: b.x, y: b.y, dark: 1 })), lamps, !!game.flags.everything)) game.known = Array.from(this.lighting.known.keys()).filter(i => this.lighting.known[i]);

    g.imageSmoothingEnabled = false; g.fillStyle = '#000'; g.fillRect(0, 0, this.vw, this.vh); g.drawImage(this.ground, -this.at, -this.atY);
    for (const p of game.story.marks()) { g.strokeStyle = 'rgba(255,222,110,.55)'; g.strokeRect(p.x * T - this.at + 1.5, p.y * T - this.atY + 1.5, T - 3, T - 3); }
    const items: Item[] = [], faces: Face[] = [], props = game.story.props(); this.seats = props.filter(p => p.seat);
    for (const p of props) if (p.flat && this.knows(Math.floor(p.x), Math.floor(p.y - 0.05))) this.sprite(p.sprite, p.x * T, p.y * T);
    for (const c of (game.flags.corpses as { sprite: string; x: number; y: number; big?: boolean; person?: boolean }[] | undefined) ?? []) if (this.knows(Math.floor(c.x), Math.floor(c.y))) items.push({ y: c.y - 0.6, draw: () => { this.shadow(c.x * T, c.y * T + (c.big ? 12 : 5), c.big ? 18 : 9); this.sprite(c.sprite, c.x * T, c.y * T + (c.big ? 6 : -1), { turn: c.person ? Math.PI / 2 : Math.PI, alpha: 0.8 }); } });
    this.walls(items, faces, dt);
    for (const p of props) if (!p.flat && !p.wall && !p.hidden && this.knows(Math.floor(Math.min(p.x, map.w - 1)), Math.floor(p.y - 0.05)))
      items.push({ y: p.seat ? Math.floor(p.y - 0.05) : p.y - 0.12, draw: () => { if (p.shadow !== false) this.shadow(p.x * T, p.y * T, sprites[p.sprite].size[0] * 0.47); this.sprite(p.sprite, p.x * T, p.y * T); } });
    for (const b of game.bodies) if (this.seen(b)) this.unit(b, items);
    for (const n of game.world.npcs) if (this.lighting.visible(n.x, n.y)) this.unit(n, items);
    items.sort((a, b) => a.y - b.y).forEach(i => i.draw());

    this.lighting.paint(this.litData.data, time, dt, faces); this.lg.putImageData(this.litData, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.drawImage(this.lit, -this.at, -this.atY, this.lit.width * T / PER_TILE, this.lit.height * T / PER_TILE);
    g.globalCompositeOperation = 'lighter'; this.glows(time, o); g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false;
    this.zones(time); this.marks(o, time); this.effects(time); this.writing(o);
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
    if (o.ring) { const b = game.find(o.ring); if (b) this.ring(b.x * T, b.y * T + (b.big ? 14 : 5), (b.big ? 24 : 13) + Math.sin(time * 6), b.team === 'party' ? '#9be68f' : '#ff7a66'); }
    if (o.hover && !game.fighting && !game.scene) { const x = Math.floor(o.hover.x), y = Math.floor(o.hover.y); if (this.game.world.open(x, y) && this.knows(x, y)) this.box(x, y, 'rgba(255,255,255,.3)'); }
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
      if (f.kind === 'burst') { g.fillStyle = f.color; g.globalAlpha = 1 - k; for (let i = 0; i < 10; i++) { const a = i * 2.4, d = 3 + k * (9 + i % 4 * 3); g.fillRect(Math.round(X + Math.cos(a) * d), Math.round(Y + Math.sin(a) * d * 0.8 + k * k * 8), 2, 2); } g.globalAlpha = 1; }
      if (f.kind === 'shot') {
        const from = f.look === 'sacredFlame' ? { x: f.tx!, y: f.ty! - 4 } : f, x = (from.x + (f.tx! - from.x) * k) * T - this.at, y = (from.y + (f.ty! - from.y) * k) * T - this.atY, a = Math.atan2(f.ty! - from.y, f.tx! - from.x);
        g.save(); g.translate(Math.round(x), Math.round(y));
        if (f.look === 'arrow') { g.rotate(a); g.fillStyle = '#d8b07a'; g.fillRect(-7, 0, 12, 1); g.fillStyle = '#e8ecf4'; g.fillRect(5, -1, 3, 3); g.fillStyle = '#c04040'; g.fillRect(-8, -1, 3, 3); }
        else if (f.look === 'axe') { g.rotate(k * 18); g.fillStyle = '#9a6438'; g.fillRect(-1, -6, 2, 12); g.fillStyle = '#d6dce6'; g.fillRect(-1, -6, 6, 5); }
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
  /** Fire, smoke and the like that the dungeon master put on the floor. */
  private zones(time: number) {
    const g = this.g; for (const z of this.game.powers.zones) {
      if (!this.knows(z.x, z.y)) continue; const X = z.x * T - this.at, Y = z.y * T - this.atY, k = Math.min(1, z.left / 2), seed = z.x * 13 + z.y * 7;
      if (z.kind === 'water' || z.kind === 'frost') { g.fillStyle = z.kind === 'water' ? `rgba(70,120,190,${0.45 * k})` : `rgba(200,230,255,${0.45 * k})`; g.beginPath(); g.ellipse(X + T / 2, Y + T / 2, T * 0.56, T * 0.46, 0, 0, 7); g.fill(); g.fillStyle = `rgba(255,255,255,${0.5 * k})`; g.fillRect(X + 5 + seed % 9, Y + 6 + seed % 7, 3, 1); continue; }
      this.glow(z.x + 0.5, z.y + 0.4, z.kind === 'smoke' ? 18 : 30, z.kind === 'fire' ? '255,140,50' : z.kind === 'glow' ? '190,170,255' : '120,120,130', (z.kind === 'smoke' ? 0.3 : 0.45) * k * flicker(time, seed));
      if (z.kind === 'glow') continue; for (let i = 0; i < 12; i++) { const age = (time * (z.kind === 'fire' ? 1.1 : 0.35) + i / 12 + seed * 0.31) % 1, x = X + 3 + (i * 7 + seed) % (T - 6) + Math.sin(time * 2 + i) * 2 * age, size = z.kind === 'fire' ? Math.ceil(4 * (1 - age)) : 2 + Math.round(4 * age);
        g.fillStyle = z.kind === 'fire' ? `rgba(255,${210 - age * 150 | 0},60,${(1 - age) * k})` : `rgba(150,148,156,${0.42 * (1 - age) * k})`; g.fillRect(Math.round(x - size / 2), Math.round(Y + T - 3 - age * (z.kind === 'fire' ? 20 : 34)), size, size); }
    }
  }
  private writing(o: Overlay) {
    const t = this.top, game = this.game, s = this.scale; t.clearRect(0, 0, innerWidth, innerHeight); t.textAlign = 'center'; t.lineJoin = 'round';
    const text = (str: string, x: number, y: number, size: number, color: string, a = 1) => { t.globalAlpha = a; t.font = `700 ${size}px "Trebuchet MS", system-ui, sans-serif`; t.strokeStyle = 'rgba(12,10,20,.9)'; t.lineWidth = 4; t.strokeText(str, x, y); t.fillStyle = color; t.fillText(str, x, y); t.globalAlpha = 1; };
    if (game.fighting) for (const b of game.bodies) { if (b.dead || !this.seen(b) || (b.team === 'party' && b.down)) continue; const p = this.toScreen({ x: b.x, y: b.y + (b.big ? 0.75 : 0.42) }), w = (b.big ? 30 : 18) * s, k = b.hp / b.maxHp; t.fillStyle = 'rgba(12,10,20,.85)'; t.fillRect(p.x - w / 2 - 1, p.y - 1, w + 2, 7); t.fillStyle = b.team === 'party' ? (k > 0.5 ? '#7fce7a' : k > 0.25 ? '#e8b84a' : '#e0604f') : '#d0503f'; t.fillRect(p.x - w / 2, p.y, w * k, 5);
      if (b.conds.includes('Asleep')) text('z z', p.x, p.y - 30 * s, 14, '#d8c0ff'); }
    if (o.hover && !game.scene) { const n = game.world.personAt(o.hover.x, o.hover.y), b = game.bodyAt(o.hover.x, o.hover.y), th = game.fighting ? undefined : game.thingAt(Math.floor(o.hover.x), Math.floor(o.hover.y));
      if (b && !b.gone && this.seen(b)) { if (!game.fighting) { const p = this.toScreen({ x: b.x, y: b.y - (b.big ? 1.7 : 1.45) }); text(b.name, p.x, p.y, 14, b.team === 'party' ? '#d8f0ff' : '#ffc0b0'); } }
      else if (n && !game.fighting && this.lighting.visible(n.x, n.y)) { const p = this.toScreen({ x: n.x, y: n.y - 1.5 }); text(n.name, p.x, p.y, 14, '#ffe6a8'); }
      else if (th && !o.labels && this.lighting.visible(Math.floor(o.hover.x) + 0.5, Math.floor(o.hover.y) + 0.5)) { const p = this.toScreen({ x: o.hover.x, y: Math.floor(o.hover.y) - 0.15 }); text(th.label, p.x, p.y, 14, '#ffe6a8'); } }
    if (o.labels && !game.fighting) { for (const th of game.story.things) if (th.show?.() ?? true) { const q = th.at[Math.floor(th.at.length / 2)]; if (this.lighting.visible(q.x + 0.5, q.y + 0.5)) { const p = this.toScreen({ x: q.x + 0.5, y: q.y + 0.1 }); text(th.label, p.x, p.y, 13, '#ffe6a8'); } } for (const n of game.world.npcs) if (this.lighting.visible(n.x, n.y)) { const p = this.toScreen({ x: n.x, y: n.y - 1.5 }); text(n.name, p.x, p.y, 13, '#ffe6a8'); } }
    for (const f of game.fx) if (f.kind === 'text') { const k = f.age / f.life, p = this.toScreen({ x: f.x, y: f.y - k * 0.8 }); text(f.text!, p.x, p.y, 20, f.color, Math.min(1, (1 - k) * 2.5)); }
    this.bubbles();
    void this.clock;
  }
}
