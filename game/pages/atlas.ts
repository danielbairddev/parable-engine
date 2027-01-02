/** Shows a campaign map by map, painted by the game itself, with everything that is prepared for each area. Nothing here can change a save. */
import { ac, type Creature } from '../../rules-engine/src/index'
import { gather, loadArt } from '../src/art'
import { levelOf } from '../src/build'
import { button, face, make } from '../src/dom'
import { T, View } from '../src/render'
import { open } from './campaigns'
import { KINDS, type Area, type Cast, type Chart, type Floor, type Kind, type Person, type Spot } from './guide'
import { bounds, cells, edgeAt, type Box } from './plan'

const $ = <E extends HTMLElement = HTMLElement>(q: string) => document.querySelector<E>(q)!, panel = $('#panel'), pins = $('#pins'), stage = $('#stage'), paper = $<HTMLCanvasElement>('#view'), over = $<HTMLCanvasElement>('#over'), bar = $('.atlas > header');
const id = new URLSearchParams(location.search).get('campaign') ?? 'sample', { game, guide, added } = await open(id).catch(e => { panel.replaceChildren(make('p', {}, e.message)); throw e; });
await loadArt(); gather(await fetch('/pictures').then(r => r.json()).catch(() => ({})));
let charts: Chart[] = []; try { charts = await guide.charts?.() ?? []; } catch (e) { console.warn('The notes are not here', e); }

const map = game.story.map, edges = game.state.board.edges ?? {}, pages = [...guide.floors.map(f => f.id), ...charts.map(c => c.id)], names = new Map([...guide.floors, ...charts].map(f => [f.id, f.name]));
// Turning the lights on must not move a room to another floor, so every room keeps the one it has.
map.level = Object.fromEntries(Object.keys(map.names).map(r => [r, levelOf(map, r)])); const dark = [...map.bright], everywhere = [...new Set(map.rooms.filter((r): r is string => !!r))];
const moods: Record<string, string> = Object.fromEntries(guide.places.map(p => [p.id, p.moods?.[0].id ?? '']));
let view = new View(paper, over, game), lit = true, marks = true, page = '', area: string | null = null, tab: 'area' | 'campaign' = 'area', cast: Cast[] = [], box: Box = { x0: 0, y0: 0, x1: 1, y1: 1 }, cam = { x: 0, y: 0, s: 2 }, whole = true, pulse: { at: Spot[]; until: number } | null = null;
const floor = (): Floor | undefined => guide.floors.find(f => f.id === page), chart = (): Chart | undefined => charts.find(c => c.id === page);
document.title = `${game.story.title} maps`; $('header h1').textContent = game.story.title;

// ---- The map ----
const narrow = () => innerWidth < 820, room = () => narrow() ? { w: innerWidth, h: innerHeight * 0.5, top: bar.offsetHeight } : { w: innerWidth - 420, h: innerHeight - 64, top: bar.offsetHeight };
const fitted = () => { const r = room(), w = box.x1 - box.x0 + 1.5, h = box.y1 - box.y0 + 2.5; return Math.min(r.w / (w * T), (r.h - r.top) / (h * T), 5); };
/** The camera in squares, seen from the middle of the free part of the window. */
function aim() {
  const r = room(), px = cam.s * T, x = cam.x + (innerWidth - r.w) / 2 / px, y = cam.y + (innerHeight / 2 - (r.top + r.h) / 2) / px;
  if (view.zoomed !== cam.s) view.zoomed = cam.s; view.free = { x: x * T, y: y * T };
}
function fit() { whole = true; cam = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 - 0.5, s: fitted() }; }
function zoom(k: number, at?: Spot) { const s = Math.max(Math.min(0.5, fitted()), Math.min(6, cam.s * k)); if (at) { const p = world(at); cam.x = p.x + (cam.x - p.x) * cam.s / s; cam.y = p.y + (cam.y - p.y) * cam.s / s; } cam.s = s; whole = false; }
const centre = () => { const r = room(); return { x: r.w / 2, y: (r.top + r.h) / 2 }; };
const world = (p: Spot): Spot => { const c = centre(), px = cam.s * T; return { x: cam.x + (p.x - c.x) / px, y: cam.y + (p.y - c.y) / px }; }, screen = (p: Spot): Spot => { const c = centre(), px = cam.s * T; return { x: c.x + (p.x - cam.x) * px, y: c.y + (p.y - cam.y) * px }; };

/** Puts everybody in place for this floor. The heroes are there too, out of sight, because the game paints the floor they are on. */
function people() {
  const f = floor(); for (const b of [...game.foes]) game.remove(b.id); cast = f ? guide.cast(f.place, moods[f.place] || undefined) : []; if (!f) return;
  const here = cells(map, f.room).find(p => game.world.open(p.x, p.y)) ?? cells(map, f.room)[0], fixed = cast.filter(c => c.at);
  for (const b of game.party) { Object.assign(b, { x: here.x + 0.5, y: here.y + 0.5, gone: true, path: [] }); game.state.creatures[b.id].pos = { ...here }; }
  game.place(fixed.map(c => ({ ...c.creature, id: key(c), pos: { ...c.at! }, team: 'monsters' })));
  for (const b of game.party) Object.assign(b, { x: here.x + 0.5, y: here.y + 0.5, gone: true }); for (const b of game.foes) { b.hidden = false; b.dir = 'down'; }
}
const key = (c: Cast) => `show-${c.creature.id}`;
function light(on: boolean) { lit = on; map.bright = on ? everywhere : dark; view = new View(paper, over, game); $('#light').setAttribute('aria-pressed', String(on)); }

// ---- Words about somebody ----
const dice = (d: { n: number; sides: number; bonus?: number }) => `${d.n}d${d.sides}${d.bonus ? `+${d.bonus}` : ''}`;
function weapons(c: Creature) { return Object.values(c.attacks).map(w => `${w.name}${w.hit !== undefined ? ` +${w.hit}` : ''}, ${dice(w.dice)} ${w.damage}${w.range ? `, ${w.range[0]} ft` : ''}`); }
const groups = (list: Cast[]) => { const all = new Map<string, Cast[]>(); for (const c of list) { const k = `${c.creature.name}|${c.creature.maxHp}|${c.when ?? ''}`; all.set(k, [...(all.get(k) ?? []), c]); } return [...all.values()]; };
const crowd = (list: Cast[]) => [...new Set(list.map(c => c.creature.name))].map(n => { const many = list.filter(c => c.creature.name === n).length; return many > 1 ? `${many} × ${n}` : n; }).join(', ');
/** Everybody of one kind who does the same thing gets one card. */
function somebody(list: Cast[]) {
  const { creature: c, when, friend } = list[0], look = game.foes.find(b => b.id === key(list[0]))?.face ?? game.story.looks?.[c.name] ?? c.name.toLowerCase().replace(/\W+/g, '_'), spots = list.flatMap(x => x.at ? [x.at] : []), person = guide.people.find(p => p.look === look), stats = [`${c.maxHp} hit points`, `armour class ${ac(c)}`, c.cr !== undefined && c.cr > 0 && `challenge ${({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' } as Record<number, string>)[c.cr] ?? c.cr}`].filter(Boolean).join(', ');
  const row = make('div', { className: `who${friend ? ' friend' : ''}` }, face(look), make('div', {}, make('b', {}, `${list.length > 1 ? `${list.length} × ` : ''}${person?.name ?? c.name}`), friend && make('em', {}, 'Friendly'), when && make('p', {}, when), person && make('p', {}, person.about), make('small', {}, stats), make('small', {}, weapons(c).join('. ')), c.features.length > 0 && make('small', {}, c.features.join(', '))));
  if (spots.length) { row.onmouseenter = () => pulse = { at: spots, until: Infinity }; row.onmouseleave = () => pulse = null; } return row;
}
const note = ([kind, text]: [Kind, string]) => make('li', { className: kind }, make('b', {}, KINDS[kind]), make('span', {}, text));
const say = (title: string, ...kids: (Node | false | null)[]) => { const all = kids.filter((k): k is Node => !!k); return all.length ? make('section', {}, make('h3', {}, title), ...all) : null; };
const nameOf = (r: string) => guide.areas[r]?.name ?? map.names[r] ?? r, numbered = (r: string) => guide.areas[r]?.number ? `${guide.areas[r].number}. ${nameOf(r)}` : nameOf(r);
const floorOf = (r: string) => guide.floors.find(f => f.areas.includes(r));
const things = (r: string) => game.story.things.filter(t => (t.show?.() ?? true) && t.at.some(p => game.roomAt({ x: p.x + 0.5, y: p.y + 0.5 }) === r));

const folks = (r: string) => guide.people.filter(p => p.room === r), count = (n: number, one: string, many: string) => n > 0 && `${n} ${n > 1 ? many : one}`;

/** The rooms somebody can get to from here: through a door, an open side, a hidden door, or by stairs. */
function ways(r: string): { to: string; how: string }[] {
  const out = new Map<string, string>(), add = (to: string | null | undefined, how: string) => { if (to && to !== r && !out.has(to)) out.set(to, how); };
  const look = (k: string, a: Spot, b: Spot) => { const at = (p: Spot) => map.rooms[p.y * map.w + p.x] ?? null, other = at(a) === r ? at(b) : at(a), e = edges[k], secret = guide.secrets.find(s => s.edge === k); if (!other || other === r) return; if (secret) add(other, secret.name.toLowerCase()); else if (!e) add(other, 'open'); else if (e.kind === 'door') add(other, 'door'); };
  for (const p of cells(map, r)) { look(`h:${p.x},${p.y}`, p, { x: p.x, y: p.y - 1 }); look(`h:${p.x},${p.y + 1}`, p, { x: p.x, y: p.y + 1 }); look(`v:${p.x},${p.y}`, p, { x: p.x - 1, y: p.y }); look(`v:${p.x + 1},${p.y}`, p, { x: p.x + 1, y: p.y }); }
  for (const t of game.story.things) if (t.leads && t.at.some(p => game.roomAt({ x: p.x + 0.5, y: p.y + 0.5 }) === r)) add(t.leads, t.label.toLowerCase()); return [...out].map(([to, how]) => ({ to, how })).filter(w => floorOf(w.to));
}

// ---- The panel ----
function tabs() { return make('div', { className: 'tabs', role: 'tablist' }, ...(['area', 'campaign'] as const).map(t => button(t === 'area' ? 'This map' : 'The campaign', () => { tab = t; show(); }, { cls: tab === t ? 'on' : '' }))); }
function folk(list: Person[]) { return list.map(p => make('div', { className: 'who' }, face(p.look), make('div', {}, make('b', {}, p.name), make('em', {}, p.role), make('p', {}, p.about), p.floor && p.room && button(`${names.get(p.floor)}: ${nameOf(p.room)}`, () => go(p.floor!, p.room!), { cls: 'way' })))); }
/** The few marks of Markdown such a list uses. */
function listed(text: string) { const out: Node[] = []; for (const line of text.split('\n')) { const head = /^##+ (.+)/.exec(line)?.[1], item = /^[-*] (.+)/.exec(line)?.[1]; if (head) out.push(make('h4', {}, head)); else if (item) { const last = out.at(-1); (last instanceof HTMLUListElement ? last : (out.push(make('ul')), out.at(-1) as HTMLElement)).append(make('li', {}, item)); } else if (line.trim() && !line.startsWith('# ')) out.push(make('p', {}, line)); } return out; }
function about() {
  return [make('h2', {}, game.story.title), make('p', {}, guide.about || game.story.tagline), say('Chapters', ...guide.chapters.map(c => make('div', { className: `chapter ${c.state.replace(' ', '-')}` }, c.floor && pages.includes(c.floor) ? button(c.name, () => go(c.floor!), { cls: 'way' }) : make('b', {}, c.name), make('em', {}, c.state === 'playable' ? 'Playable' : c.state === 'notes' ? 'Notes only' : 'Not started'), make('p', {}, c.about)))),
    say(guide.floors.some(f => f.areas.length) && guide.people.length ? 'Who is who' : 'People', ...folk(guide.people)), added && say('What is not from the book', make('div', { className: 'added' }, ...listed(added)))];
}
function overview(f: Floor) {
  const place = guide.places.find(p => p.id === f.place), loose = cast.filter(c => !c.at && c.floor === f.id);
  return [make('h2', {}, f.name), f.about && make('p', {}, f.about), place?.moods && make('div', { className: 'moods', role: 'group', ariaLabel: 'How things stand' }, ...place.moods.map(m => button(m.name, () => { moods[f.place] = m.id; people(); show(); }, { cls: moods[f.place] === m.id ? 'on' : '' }))),
    loose.length > 0 && say('On the move here', ...groups(loose).map(somebody)),
    say('Areas', make('div', { className: 'areas' }, ...f.areas.map(r => { const who = cast.filter(c => c.at && c.room === r), kinds = [...new Set((guide.areas[r]?.notes ?? []).map(n => n[0]))].filter(k => k !== 'note'); const b = button('', () => go(f.id, r), { cls: 'area' }); b.replaceChildren(make('i', {}, String(guide.areas[r]?.number ?? '')), make('span', {}, nameOf(r), (who.length > 0 || kinds.length > 0 || !guide.areas[r]) && make('small', {}, [who.length && crowd(who), ...kinds.map(k => KINDS[k].toLowerCase()), !guide.areas[r] && count(folks(r).length, 'person', 'people'), !guide.areas[r] && count(things(r).filter(t => !t.leads).length, 'thing to use', 'things to use')].filter(Boolean).join(' · ')))); b.onmouseenter = () => pins.querySelector(`[data-room="${r}"]`)?.classList.add('on'); b.onmouseleave = () => pins.querySelector(`[data-room="${r}"]`)?.classList.toggle('on', area === r); return b; }))),
    !guide.people.length ? null : say('People on this map', ...folk(guide.people.filter(p => p.floor === f.id)))];
}
function detail(f: Floor, r: string) {
  const a: Area = guide.areas[r] ?? {}, who = cast.filter(c => c.at && c.room === r), objects = things(r).filter(t => !t.leads), place = guide.places.find(p => p.id === f.place), i = f.areas.indexOf(r), size = cells(map, r).length * 25;
  return [make('div', { className: 'crumbs' }, button('Whole map', () => go(f.id), { cls: 'way' }), i > 0 && button('Previous area', () => go(f.id, f.areas[i - 1]), { cls: 'way' }), i >= 0 && i < f.areas.length - 1 && button('Next area', () => go(f.id, f.areas[i + 1]), { cls: 'way' })),
    make('h2', {}, numbered(r)), a.read && make('blockquote', {}, a.read.replaceAll('*', '')), say(place?.moods ? `Who is here: ${place.moods.find(m => m.id === moods[f.place])!.name.toLowerCase()}` : 'Who is here', ...groups(who).map(somebody), ...folk(guide.people.filter(p => p.room === r && !who.some(c => (game.foes.find(b => b.id === key(c))?.face ?? '') === p.look)))),
    a.notes?.length ? say('For the dungeon master', make('ul', { className: 'notes' }, ...a.notes.map(note))) : null,
    objects.length > 0 && say('Things to use', make('ul', { className: 'things' }, ...objects.map(t => { const li = make('li', {}, make('b', {}, t.label), t.about && make('span', {}, t.about)); li.onmouseenter = () => pulse = { at: t.at, until: Infinity }; li.onmouseleave = () => pulse = null; return li; }))),
    say('Ways out', make('div', { className: 'ways' }, ...ways(r).map(w => button(numbered(w.to), () => go(floorOf(w.to)!.id, w.to), { cls: 'way', hint: w.how })))), make('p', { className: 'size' }, `${size.toLocaleString('en')} square feet`)];
}
function notes(c: Chart) {
  const p = c.pins.find(x => x.id === area); if (!p) return [make('h2', {}, c.name), make('p', { className: 'warning' }, c.about), say('Places', make('div', { className: 'areas' }, ...c.pins.map(x => { const b = button('', () => go(c.id, x.id), { cls: 'area' }); b.replaceChildren(make('i', {}, String(x.number ?? '')), make('span', {}, x.name, !!x.people?.length && make('small', {}, x.people.map(y => y.name).join(', ')))); return b; })))];
  return [make('div', { className: 'crumbs' }, button(c.name, () => go(c.id), { cls: 'way' })), make('h2', {}, `${p.number ? `${p.number}. ` : ''}${p.name}`), make('p', { className: 'warning' }, 'Notes only. Not playable yet.'), make('p', {}, p.about), p.people?.length ? say('Who is here', ...p.people.map(x => make('div', { className: 'who text' }, make('div', {}, make('b', {}, x.name), make('em', {}, x.role), make('p', {}, x.about))))) : null, p.notes?.length ? say('For the dungeon master', make('ul', { className: 'notes' }, ...p.notes.map(note))) : null];
}
function show() {
  const f = floor(), c = chart(); panel.replaceChildren(...[tabs(), ...(tab === 'campaign' ? about() : c ? notes(c) : f ? area ? detail(f, area) : overview(f) : [])].filter((n): n is HTMLElement => !!n)); panel.scrollTop = 0;
  const line = $('#floors'); line.replaceChildren(...[...guide.places.map(p => [p.name, guide.floors.filter(x => x.place === p.id)] as const), ['Notes', charts] as const].filter(([, l]) => l.length).map(([name, l]) => make('div', {}, make('small', {}, name), ...l.map(x => { const b = button(x.name, () => go(x.id), { cls: x.id === page ? 'on' : '' }); if (x.id === page) b.ariaCurrent = 'page'; return b; }))));
  line.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); mark();
}
/** Numbers for the areas, a frame around everybody, and the hidden doors. */
const spotted: { e: HTMLElement; at: Spot }[] = [];
function mark() {
  spotted.length = 0; pins.replaceChildren(); const put = (e: HTMLElement, at: Spot) => { spotted.push({ e, at }); pins.append(e); }, c = chart(), f = floor(); pins.classList.toggle('plain', !marks);
  if (c) for (const p of c.pins) { const b = button(String(p.number ?? '•'), () => go(c.id, p.id), { cls: `pin${area === p.id ? ' on' : ''}`, title: p.name }); b.dataset.room = p.id; put(b, { x: p.x + 0.5, y: p.y + 0.5 }); }
  if (!f) return;
  for (const r of f.areas) { const all = cells(map, r), top = Math.min(...all.map(p => p.y)), row = all.filter(p => p.y === top), b = button(String(guide.areas[r]?.number ?? (f.areas.some(x => guide.areas[x]?.number) ? '•' : nameOf(r))), () => go(f.id, r), { cls: `pin${area === r ? ' on' : ''}`, title: nameOf(r) }); b.dataset.room = r; put(b, { x: row[Math.floor((row.length - 1) / 2)].x + 0.5, y: top + 0.45 }); }
  for (const who of cast) if (who.at && f.areas.includes(who.room)) { const big = who.creature.size === 'large', b = button('', () => go(f.id, who.room), { cls: `body${who.friend ? ' friend' : ''}`, title: `${who.creature.name}${who.when ? `. ${who.when}` : ''}` }); put(b, { x: who.at.x + (big ? 1 : 0.5), y: who.at.y + (big ? 1 : 0.5) }); }
  for (const s of guide.secrets) { const l = edgeAt(s.edge), near = [[l.x0, l.y0], [l.x0 - 1, l.y0], [l.x0, l.y0 - 1]].map(([x, y]) => map.rooms[y * map.w + x]); if (near.some(r => r && f.areas.includes(r))) put(make('span', { className: 'secret', title: s.name }, '?'), { x: (l.x0 + l.x1) / 2, y: (l.y0 + l.y1) / 2 }); }
}

// ---- Getting about ----
function go(to: string, room: string | null = null) { const next = `#${to}${room ? `/${room}` : ''}`; if (location.hash !== next) location.hash = next; else arrive(); }
function arrive() {
  const [to, room] = location.hash.slice(1).split('/'), next = pages.includes(to) ? to : pages[0], moved = next !== page; page = next; tab = 'area'; area = null; const f = floor(), c = chart();
  if (moved) { people(); show(); box = f ? bounds(map, f) : { x0: 0, y0: 0, x1: c!.rows[0].length, y1: c!.rows.length }; fit(); }
  if (room && (f?.areas.includes(room) || c?.pins.some(p => p.id === room))) { area = room; const all = f ? cells(map, room) : c!.pins.filter(p => p.id === room), at = { x: all.reduce((n, p) => n + p.x, 0) / all.length + 0.5, y: all.reduce((n, p) => n + p.y, 0) / all.length + 0.5 }, p = screen(at), r = innerWidth && centre(); if (r && (Math.abs(p.x - r.x) > r.x * 0.85 || p.y < 110 || p.y > r.y * 1.8)) { cam.x = at.x; cam.y = at.y; whole = false; } }
  show();
}
const step = (n: number) => go(pages[(pages.indexOf(page) + n + pages.length) % pages.length]);
addEventListener('hashchange', arrive); addEventListener('resize', () => { view.resize(); if (whole) fit(); });
const press = (q: string, run: () => void) => { $(q).onclick = run; }; press('#prev', () => step(-1)); press('#next', () => step(1)); press('#in', () => zoom(1.25)); press('#out', () => zoom(0.8)); press('#fit', fit); press('#light', () => light(!lit)); press('#marks', () => { marks = !marks; $('#marks').setAttribute('aria-pressed', String(marks)); mark(); });
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; const run = ({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), Escape: () => go(page), '+': () => zoom(1.25), '=': () => zoom(1.25), '-': () => zoom(0.8), 0: fit, l: () => light(!lit), m: () => $('#marks').click() } as Record<string, () => void>)[e.key]; if (run) { e.preventDefault(); run(); } });
let held: { x: number; y: number; far: boolean } | null = null;
stage.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('button')) return; held = { x: e.clientX, y: e.clientY, far: false }; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', e => { if (!held) return; const dx = e.clientX - held.x, dy = e.clientY - held.y; if (!held.far && Math.hypot(dx, dy) < 4) return; cam.x -= dx / cam.s / T; cam.y -= dy / cam.s / T; whole = false; held = { x: e.clientX, y: e.clientY, far: true }; });
stage.addEventListener('pointerup', e => { const was = held; held = null; if (!was || was.far) return; const p = world({ x: e.clientX, y: e.clientY }), f = floor(); if (!f) return; const r = game.roomAt(p); go(f.id, r && f.areas.includes(r) ? r : null); });
stage.addEventListener('pointercancel', () => held = null); stage.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), { x: e.clientX, y: e.clientY }); }, { passive: false });

const overlay = { hover: null, reach: null, path: [], mark: [], area: null, ring: null, good: true, labels: false, all: false, object: null }, pen = paper.getContext('2d')!; let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000), c = chart(); last = now; aim();
  if (c) { pen.fillStyle = '#121018'; pen.fillRect(0, 0, paper.width, paper.height); const g = pen, k = paper.width / innerWidth, px = cam.s * T * k; c.rows.forEach((row, y) => [...row].forEach((ch, x) => { const p = screen({ x, y }); g.fillStyle = c.colors[ch] ?? '#444'; g.fillRect(Math.floor(p.x * k), Math.floor(p.y * k), Math.ceil(px), Math.ceil(px)); })); over.getContext('2d')!.clearRect(0, 0, over.width, over.height); }
  else view.draw(now / 1000, dt, overlay);
  const size = cam.s * T; for (const { e, at } of spotted) { const p = screen(at); e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`; if (e.classList.contains('body')) e.style.width = e.style.height = `${size}px`; }
  if (pulse && !c) { const g = over.getContext('2d')!; g.strokeStyle = '#ffe08a'; g.lineWidth = 3; for (const q of pulse.at) { const p = screen(q), grow = 3 + Math.sin(now / 160) * 2; g.strokeRect(p.x - grow, p.y - grow, size + grow * 2, size + grow * 2); } }
}
light(true); arrive(); requestAnimationFrame(frame);
Object.assign(window, { atlas: { game, guide, go, pages } });
