/** Starts everything and keeps it moving. */
import './style.css';
import { $, button, face, make } from './dom';
import { Feedback, remember } from './feedback';
import { watchVersion } from './fresh';
import { Game, pretty, type Save, type Story } from './game';
import { ScriptRunner } from '../../npc-scripts/src/index';
import { Life } from './life';
import { loadArt, View } from './render';
import { Sound } from './sound';
import { loadSettings, read, readSave, Ui, write } from './ui';

// Campaigns are private and may be missing, for example in a fresh copy of the project.
const found = import.meta.glob('./campaign/story.ts') as Record<string, () => Promise<Record<string, unknown>>>;
/** These walk the party. While the camera is free, or in a fight, they move the camera instead. */
const MOVE: Record<string, [number, number]> = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

async function start() {
  remember();
  $('#title').replaceChildren(make('p', {}, 'Lighting the torches…')); const load = Object.values(found)[0]; if (!load) { $('#title').replaceChildren(make('h1', {}, 'No campaign yet'), make('p', {}, 'Put a campaign in game/src/campaign and start again.')); return; }
  const make_ = Object.values(await load()).find(f => typeof f === 'function') as (g: Game) => Story; await loadArt();
  const canvas = $<HTMLCanvasElement>('#view'), sound = new Sound(), settings = loadSettings(), scripts = new ScriptRunner(), keys = new Set<string>(); let game: Game, view: View, ui: Ui; const feedback = new Feedback(() => ({ game, ui }));
  const begin = (save?: Save) => { ui?.dispose(); game = new Game(make_, undefined, save); new Life(game, scripts, save?.life); view = new View(canvas, $<HTMLCanvasElement>('#over'), game); view.zoomed = read<number>('zoom'); ui = new Ui(game, view, sound, settings); ui.quit = title; ui.report = () => void feedback.open(); if (import.meta.env.DEV) Object.assign(window, { game, view, ui }); };
  const play = (save?: Save) => { if (save) begin(save); sound.wake(); ui.started = true; $('#title').hidden = true; $('#ui').hidden = false; if (!save) ui.recap(); game.checkpoint(); };
  const title = () => {
    begin(); $('#ui').hidden = true; const t = $('#title'), auto = readSave('auto'), slots = ['1', '2', '3'].map(k => [k, readSave(k)] as const).filter(([, s]) => s); t.hidden = false;
    t.replaceChildren(make('h1', {}, game.story.title), make('p', {}, game.story.tagline), auto ? button('Continue', () => play(auto), { cls: 'main', hint: auto.place }) : '', button('New game', () => setup(!!auto), { cls: auto ? '' : 'main' }),
      ...slots.map(([k, s]) => button(`Load slot ${k}`, () => play(s!), { hint: s!.place })));
  };
  /** Name the heroes and pick how kind the dice are. */
  const setup = (replaces: boolean) => {
    const t = $('#title'), old = read<Record<string, string>>('names') ?? {}, inputs = game.party.map(b => make('input', { maxLength: 16, value: old[b.id] ?? '', placeholder: pretty(b.id), autocomplete: 'off', spellcheck: false }));
    const kind = make('input', { type: 'checkbox', checked: read<boolean>('gentle') ?? false });
    const go = () => { const names = Object.fromEntries(game.party.map((b, i) => [b.id, inputs[i].value])); write('names', names); write('gentle', kind.checked); game.christen(names); if (kind.checked) game.gentle(); play(); };
    t.replaceChildren(make('h2', {}, 'Your party'), make('form', { onsubmit: (e: Event) => { e.preventDefault(); go(); } },
      make('div', { className: 'heroes' }, ...game.party.map((b, i) => make('label', {}, face(b.face, 'big'), make('b', {}, pretty(b.id)), inputs[i]))),
      make('label', { className: 'kind' }, kind, make('span', {}, 'Gentler fights', make('small', {}, 'Every hero gets 6 more hit points. Off means the adventure as written, which can kill.'))), make('button', { type: 'submit', hidden: true })),
      replaces ? make('small', {}, 'This replaces the automatic save. Your save slots are kept.') : '', button('Begin', go, { cls: 'main' }), button('Back', title));
  };
  title();
  // Refreshing the page puts you straight back where you were. In a fight, that is the last quiet moment before it.
  const again = `${location.pathname}${location.search}:again`, back = sessionStorage.getItem(again), auto = readSave('auto'); sessionStorage.removeItem(again);
  if (back && auto && !new URLSearchParams(location.search).has('tester')) play(auto);
  addEventListener('pagehide', () => { if (!ui.started || game.over) return; game.checkpoint(); sessionStorage.setItem(again, '1'); });
  if (import.meta.env.DEV) void watchVersion();
  if (import.meta.env.DEV) { const run = new URLSearchParams(location.search).get('tester'); if (run !== null) { const { Tester } = await import('./tester'), t = new Tester(() => ({ game, view, ui, feedback }), Number(run) || 150); Object.assign(window, { tester: t, tested: t.run() }); } Object.assign(window, { play }); for (const f of Object.values(import.meta.glob('./*.local.js'))) void f(); }
  addEventListener('resize', () => view.resize());
  addEventListener('keydown', e => {
    if (feedback.isOpen) return;
    if (e.code === 'KeyB' && !e.repeat && !e.altKey && (e.metaKey || e.ctrlKey || !(e.target instanceof HTMLInputElement && e.target.type !== 'checkbox' && e.target.type !== 'range'))) { e.preventDefault(); keys.clear(); void feedback.open(); return; }
    if ($('#title').hidden) { sound.wake(); if (ui.key(e)) { if (!(e.code in MOVE) || ui.page || ui.talk.isOpen || game.scene || e.target instanceof HTMLInputElement) return; } if (e.code in MOVE && !(e.target instanceof HTMLInputElement) && !ui.page && !ui.talk.isOpen && !game.scene) { keys.add(e.code); e.preventDefault(); } } });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  addEventListener('pointermove', e => { ui.mouse = { x: e.clientX, y: e.clientY }; ui.hover = e.target === canvas ? view.toWorld(e.clientX, e.clientY) : null; });
  // One finger or the mouse: a click acts, a drag moves the camera. Two fingers pinch.
  const down = new Map<number, { x: number; y: number }>(); let from = { x: 0, y: 0 }, dragged = false, gap = 0, size = 0;
  const middle = () => { const p = [...down.values()]; return { x: p.reduce((n, q) => n + q.x, 0) / p.length, y: p.reduce((n, q) => n + q.y, 0) / p.length }; }, spread = () => { const [a, b] = [...down.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', e => { sound.wake(); (document.activeElement as HTMLElement | null)?.blur(); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch { /* not a real pointer */ } from = middle(); if (down.size === 1) dragged = false; else { dragged = true; gap = spread(); size = view.scale; } ui.mouse = { x: e.clientX, y: e.clientY }; ui.hover = view.toWorld(e.clientX, e.clientY); });
  canvas.addEventListener('pointermove', e => {
    const p = down.get(e.pointerId); if (!p) return; down.set(e.pointerId, { x: e.clientX, y: e.clientY }); const m = middle(); if (!ui.started) return;
    if (!dragged && Math.hypot(m.x - from.x, m.y - from.y) < 8) return; dragged = true; view.pan(m.x - from.x, m.y - from.y); from = m; if (down.size === 2 && gap > 0) { view.zoomTo(size * spread() / gap, m); keepZoom(); }
  });
  const lift = (e: PointerEvent, click: boolean) => { if (!down.delete(e.pointerId)) return; if (down.size) { from = middle(); return; } if (dragged || !click) return; if (e.button === 2) ui.cancel(); else if (e.button === 0) ui.click(view.toWorld(e.clientX, e.clientY)); };
  canvas.addEventListener('pointerup', e => { lift(e, true); if (e.pointerType === 'touch') ui.hover = null; }); canvas.addEventListener('pointercancel', e => lift(e, false));
  const keepZoom = () => write('zoom', view.zoomed); let rolled = 0;
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); if (!ui.started) return; const at = { x: e.clientX, y: e.clientY };
    // Two fingers sliding on a trackpad move the camera. A mouse wheel, or a pinch, zooms.
    if (!e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 50)) { view.pan(-e.deltaX, -e.deltaY); return; }
    rolled += e.ctrlKey ? e.deltaY * 4 : Math.sign(e.deltaY) * 60; if (Math.abs(rolled) >= 60) { view.zoomBy(-Math.sign(rolled), at); rolled = 0; keepZoom(); }
  }, { passive: false });
  // A long press or right click never opens the browser's menu over the game, except where text can be typed.
  addEventListener('contextmenu', e => { if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || $('#report').contains(e.target as Node))) e.preventDefault(); });
  let last = performance.now();
  const frame = (now: number) => {
    const passed = Math.min((now - last) / 1000, 0.5), steps = Math.max(1, Math.ceil(passed / 0.05)); last = now; if (ui.page || ui.talk.isOpen || game.scene || feedback.isOpen) keys.clear();
    const held = [...keys].reduce((p, k) => ({ x: p.x + MOVE[k][0], y: p.y + MOVE[k][1] }), { x: 0, y: 0 }), roam = !!view.free || game.fighting, push = roam ? { x: 0, y: 0 } : held;
    if (roam && (held.x || held.y)) view.pan(-Math.sign(held.x) * passed * 900, -Math.sign(held.y) * passed * 900);
    // Slow frames are split into short steps, so walking speed doesn't depend on the frame rate.
    if (feedback.isOpen) { /* The game stands still. */ } else if (game.held) { /* The dungeon master is thinking. */ } else if (ui.started && !ui.page) for (let i = 0; i < steps; i++) game.step(passed / steps, { x: Math.sign(push.x), y: Math.sign(push.y) }); else if (!ui.started) { game.life?.tick(passed); game.world.step(passed); }
    if (ui.started && !feedback.isOpen) ui.update(passed); view.draw(now / 1000, passed, ui.overlay);
    sound.tick(!ui.started ? 'off' : game.fighting ? 'fight' : game.room && game.story.map.bright.includes(game.room) ? 'day' : 'dark'); requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
start().catch(e => { console.error(e); document.body.textContent = `The game could not start: ${e}`; });
