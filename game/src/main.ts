import atlas from '../../art/game/atlas.json';
import { buildMap, type DungeonMap, type Prop } from './map';
import { World, type Unit } from './world';
import { TalkPanel } from './panel';
import { Lighting, PER_TILE, flicker } from './light';
import './style.css';

const T = atlas.tile, CELL = atlas.cell, [AX, AY] = atlas.anchor;
const urls = import.meta.glob('../../art/game/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
type Box = { sheet: string; x: number; y: number };
const sprites = atlas.sprites as unknown as Record<string, Box & { size: [number, number] }>, tiles = atlas.tiles as Record<string, Box>;
const sheets: Record<string, HTMLImageElement> = {};

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; return [c, g] as const;
};
const VOID = '#0a0a12';

/** Draws everything that never moves, once. */
function drawGround(map: DungeonMap) {
  const [c, g] = canvasOf(map.w * T, map.h * T);
  const put = (name: string, sx: number, sy: number, x: number, y: number) => {
    const b = tiles[name]; g.drawImage(sheets[b.sheet], b.x + sx * T, b.y + sy * T, T, T, x * T, y * T, T, T);
  };
  g.fillStyle = VOID; g.fillRect(0, 0, c.width, c.height);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < map.w && y < map.h && (map.terrain[y * map.w + x] !== 'void' || map.face[y * map.w + x]);
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const t = map.terrain[y * map.w + x];
    if (t === 'floor') put((x * 7 + y * 5) % 6 === 0 ? 'floor_cracked' : 'floor', x % 4, y % 4, x, y);
    else if (t === 'cobble') put('floor_cobble', x % 4, y % 4, x, y);
    else if (t === 'water') put('water', x % 4, 1 + y % 3, x, y);
    else if (t === 'stairs') put('stairs', 1 + (x + 1) % 2, y % 4, x, y);
    else if (map.face[y * map.w + x]) {
      const top = !map.face[(y - 1) * map.w + x], block = Math.floor(x / 4);
      put(y > 10 && block === 3 ? 'wall_ivy' : block % 3 === 1 ? 'wall_cracked' : 'wall', x % 4, top ? 0 : 1, x, y);
    } else {
      const n = inside(x, y - 1), s = inside(x, y + 1), w = inside(x - 1, y), e = inside(x + 1, y);
      if (e) put(`edge_left_${y % 2}`, 0, 0, x, y);
      if (w) put(`edge_right_${y % 2}`, 0, 0, x, y);
      if (s) put(`edge_back_${x % 2}`, 0, 0, x, y);
      if (n) put(`edge_front_${x % 2}`, 0, 0, x, y);
      if (!s && !e && inside(x + 1, y + 1)) put('corner_back_left', 0, 0, x, y);
      if (!s && !w && inside(x - 1, y + 1)) put('corner_back_right', 0, 0, x, y);
      if (!n && !e && inside(x + 1, y - 1)) put('corner_front_left', 0, 0, x, y);
      if (!n && !w && inside(x - 1, y - 1)) put('corner_front_right', 0, 0, x, y);
    }
  }
  // A stone lip around the pool, with a darker drop at the back.
  const wet = (x: number, y: number) => map.terrain[y * map.w + x] === 'water';
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (!wet(x, y)) continue;
    const X = x * T, Y = y * T, bar = (c: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    if (!wet(x, y - 1)) { bar('#23303f', X, Y, T, 6); bar('#8a8478', X, Y - 2, T, 2); bar('#4c463f', X, Y, T, 1); }
    if (!wet(x, y + 1)) { bar('#8a8478', X, Y + T, T, 2); bar('#4c463f', X, Y + T + 2, T, 1); }
    if (!wet(x - 1, y)) { bar('#8a8478', X - 2, Y - (wet(x, y - 1) ? 0 : 2), 2, T + 2); bar('#2c3a48', X, Y, 1, T); }
    if (!wet(x + 1, y)) { bar('#8a8478', X + T, Y - (wet(x, y - 1) ? 0 : 2), 2, T + 2); bar('#2c3a48', X + T - 1, Y, 1, T); }
  }
  // A soft shadow where the back wall meets the floor.
  g.fillStyle = 'rgba(18,16,30,.28)';
  for (let y = 1; y < map.h; y++) for (let x = 0; x < map.w; x++)
    if (map.terrain[y * map.w + x] !== 'void' && map.face[(y - 1) * map.w + x]) { g.fillRect(x * T, y * T, T, 5); g.fillRect(x * T, y * T, T, 2); }
  return c;
}

async function start() {
  await Promise.all(Object.entries(urls).map(async ([path, url]) => {
    const img = new Image(); img.src = url; await img.decode(); sheets[path.split('/').pop()!] = img;
  }));
  const map = buildMap(), world = new World(map), lighting = new Lighting(map), ground = drawGround(map);
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!, g = canvas.getContext('2d')!;
  const [lit, lg] = canvasOf(lighting.w, lighting.h), litData = lg.createImageData(lighting.w, lighting.h);
  let scale = 3; const cam = { x: 0, y: 0, ready: false }, keys = new Set<string>();
  let hover: { x: number; y: number } | null = null;

  const resize = () => {
    scale = Math.max(1, Math.round(Math.min(innerWidth / 440, innerHeight / 270)));
    canvas.width = Math.ceil(innerWidth / scale); canvas.height = Math.ceil(innerHeight / scale);
    canvas.style.width = `${canvas.width * scale}px`; canvas.style.height = `${canvas.height * scale}px`;
  };
  addEventListener('resize', resize); resize();

  // Party portraits
  const bar = document.querySelector<HTMLElement>('#party')!;
  const cards = world.party.map((u, i) => {
    const b = document.createElement('button'), [c, cg] = canvasOf(24, 24), s = sprites[`${u.sprite}_down`];
    cg.drawImage(sheets[s.sheet], s.x + AX - 12, s.y + AY - Math.min(s.size[1] + 1, 37), 24, 24, 0, 0, 24, 24);
    const name = u.sprite[0].toUpperCase() + u.sprite.slice(1);
    b.append(c, Object.assign(document.createElement('span'), { textContent: name }));
    b.title = `Lead with the ${u.sprite} (${i + 1})`;
    b.onclick = () => { lead(i); b.blur(); }; bar.append(b); return b;
  });
  const panel = new TalkPanel(() => world.leader.sprite, () => world.endTalk());
  const lead = (i: number) => { if (!panel.busy) world.setLeader(i); if (panel.isOpen) panel.render(); cards.forEach((c, k) => c.setAttribute('aria-pressed', String(k === world.lead))); };
  lead(0); cards[0].setAttribute('aria-pressed', 'true');

  // Input
  const MOVE: Record<string, [number, number]> = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (panel.isOpen) { panel.key(e); return; }
    if (e.code === 'KeyE') { const near = world.creatures.filter(c => c.kind === 'gnome').find(c => Math.hypot(c.x - world.leader.x, c.y - world.leader.y) < 6); if (near) world.talkTo(near); }
    if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); }
    const n = Number(e.key); if (n >= 1 && n <= 4) lead(n - 1);
  });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  const pointAt = (e: PointerEvent) => ({ x: (e.clientX / scale + cam.x) / T, y: (e.clientY / scale + cam.y) / T });
  canvas.addEventListener('pointermove', e => { hover = pointAt(e); });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointerdown', e => { 
    if (e.button !== 0 || panel.isOpen) return;
    const p = pointAt(e), who = world.personAt(p.x, p.y);
    if (who) world.talkTo(who); else world.clickTile(Math.floor(p.x), Math.floor(p.y));
  });

  const sprite = (name: string, x: number, y: number) => {
    const s = sprites[name]; g.drawImage(sheets[s.sheet], s.x, s.y, CELL, CELL, Math.round(x - AX - cam.x), Math.round(y - AY - cam.y), CELL, CELL);
  };
  const shadow = (x: number, y: number, w: number) => {
    g.fillStyle = 'rgba(14,12,26,.38)'; g.beginPath(); g.ellipse(Math.round(x - cam.x), Math.round(y - cam.y) - 1, w, Math.max(2, w * 0.34), 0, 0, 7); g.fill();
  };
  const outline = (x: number, y: number, color: string) => { g.strokeStyle = color; g.lineWidth = 1; g.strokeRect(x * T - cam.x + 1.5, y * T - cam.y + 1.5, T - 3, T - 3); };
  const embers = map.lights.flatMap((l, k) => Array.from({ length: 5 }, (_, i) => ({ l, k, i })));

  const draw = (time: number) => {
    const L = world.leader, vw = canvas.width, vh = canvas.height;
    const want = (p: number, view: number, full: number) => full <= view ? (full - view) / 2 : Math.max(0, Math.min(full - view, p - view / 2));
    const cx = want(L.x * T, vw, ground.width), cy = panel.isOpen ? Math.max(0, L.y * T - vh * 0.24) : want(L.y * T, vh, ground.height);
    if (!cam.ready) { cam.x = cx; cam.y = cy; cam.ready = true; } else { cam.x += (cx - cam.x) * 0.12; cam.y += (cy - cam.y) * 0.12; }
    const real = { ...cam }; cam.x = Math.round(cam.x); cam.y = Math.round(cam.y);

    g.imageSmoothingEnabled = false; g.fillStyle = VOID; g.fillRect(0, 0, vw, vh); g.drawImage(ground, -cam.x, -cam.y);
    let person: Unit | undefined;
    if (hover && !panel.isOpen) {
      const x = Math.floor(hover.x), y = Math.floor(hover.y), chest = world.propAt(x, y); person = world.personAt(hover.x, hover.y);
      canvas.style.cursor = chest || person ? 'pointer' : 'default';
      if (person) outline(Math.floor(person.x), Math.floor(person.y), 'rgba(255,214,120,.9)');
      else if (chest) outline(x, y, 'rgba(255,214,120,.9)'); else if (world.open(x, y)) outline(x, y, 'rgba(255,255,255,.35)');
    }
    if (world.marker) outline(Math.floor(world.marker.x), Math.floor(world.marker.y), 'rgba(255,214,120,.85)');

    // Things further back are drawn first.
    type Item = { y: number; draw(): void }; const items: Item[] = [];
    const prop = (p: Prop) => () => { if (!p.wall && !p.flat) shadow(p.x * T, p.y * T - (p.blocks.length > 1 ? 9 : 0), sprites[p.sprite].size[0] * 0.46); sprite(p.sprite, p.x * T, p.y * T); };
    for (const p of map.props) items.push({ y: p.flat || p.wall ? -1 : p.y - 0.2, draw: prop(p) });
    const unit = (u: Unit) => () => {
      const x = u.x * T, y = u.y * T + 5, step = Math.floor(u.walked * 2.4), frame = `${u.sprite}_${u.dir}_${step % 4}`, walks = frame in sprites,
        hop = !walks && u.moving && step % 2 ? 1 : 0, small = u.sprite.endsWith('small');
      shadow(x, y, small ? 8 : 9);
      if (u === L) { g.strokeStyle = 'rgba(255,214,120,.8)'; g.beginPath(); g.ellipse(Math.round(x - cam.x), Math.round(y - cam.y) - 1, 10.5, 4.5, 0, 0, 7); g.stroke(); }
      sprite(walks && u.moving ? frame : `${u.sprite}_${u.dir}`, x, y - hop);
    };
    for (const u of [...world.party, ...world.creatures]) items.push({ y: u.y, draw: unit(u) });
    items.sort((a, b) => a.y - b.y).forEach(i => i.draw());

    lighting.paint(litData.data, time, L); lg.putImageData(litData, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true;
    g.drawImage(lit, -cam.x, -cam.y, lit.width * T / PER_TILE, lit.height * T / PER_TILE);
    g.globalCompositeOperation = 'lighter';
    map.lights.forEach((l, k) => {
      const x = l.flame[0] * T - cam.x, y = l.flame[1] * T - cam.y, r = 26, glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgba(255,150,50,${0.38 * flicker(time, k)})`); glow.addColorStop(1, 'rgba(255,120,30,0)');
      g.fillStyle = glow; g.fillRect(x - r, y - r, r * 2, r * 2);
    });
    g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false;
    for (const { l, k, i } of embers) {
      const age = (time * 0.7 + i * 0.2 + k * 0.37) % 1, sway = Math.sin(time * 2 + i * 9 + k * 4) * 3 * age;
      g.fillStyle = `rgba(255,${200 - age * 110 | 0},70,${1 - age})`;
      g.fillRect(Math.round(l.flame[0] * T - cam.x + sway + (i - 2) * 1.5), Math.round(l.flame[1] * T - cam.y - 2 - age * 15), 1, 1);
    }
    cam.x = real.x; cam.y = real.y;
  };

  let last = performance.now();
  const frame = (now: number) => {
    const push = [...keys].reduce((p, k) => ({ x: p.x + MOVE[k][0], y: p.y + MOVE[k][1] }), { x: 0, y: 0 });
    // Slow frames are split into short steps, so walking speed doesn't depend on the frame rate.
    const passed = Math.min((now - last) / 1000, 0.5), steps = Math.max(1, Math.ceil(passed / 0.05)); last = now;
    for (let i = 0; i < steps; i++) world.step(passed / steps, { x: Math.sign(push.x), y: Math.sign(push.y) });
    if (world.partner && !panel.isOpen) { keys.clear(); panel.open(world.partner.sprite); }
    draw(now / 1000); requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  if (import.meta.env.DEV) Object.assign(window, { world, panel });
}
start().catch(e => { document.body.textContent = `The game could not start: ${e}`; });
