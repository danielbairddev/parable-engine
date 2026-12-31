/** The feedback box: a note, a picture of the page, what just happened, and the exact moment, saved to disk by the dev server. */
import { exchanges, status } from './dm';
import { $, button, make } from './dom';
import type { Game, Save } from './game';
import type { Ui } from './ui';

const RECENT = 80, clock = (at?: number) => at ? new Date(at).toLocaleTimeString([], { hour12: false }) : '--:--:--';
const problems: { at: number; text: string }[] = [], inputs: { at: number; text: string }[] = [];
const keep = <T>(list: T[], x: T, n: number) => { list.push(x); if (list.length > n) list.shift(); };
/** Remembers errors and what was pressed, so a report can show them. Typed text is not kept here. */
export function remember() {
  addEventListener('error', e => keep(problems, { at: Date.now(), text: String((e.error as Error | null)?.stack ?? e.message) }, 30));
  addEventListener('unhandledrejection', e => keep(problems, { at: Date.now(), text: String((e.reason as Error | null)?.stack ?? e.reason) }, 30));
  for (const k of ['error', 'warn'] as const) { const old = console[k].bind(console); console[k] = (...a: unknown[]) => { keep(problems, { at: Date.now(), text: `${k}: ${a.map(x => x instanceof Error ? x.stack : String(x)).join(' ')}` }, 30); old(...a); }; }
  const what = (t: EventTarget | null) => t instanceof HTMLElement ? (t.closest('button')?.title || t.closest('button')?.textContent || t.id || t.tagName.toLowerCase()).slice(0, 60) : '';
  addEventListener('pointerdown', e => keep(inputs, { at: Date.now(), text: `click ${Math.round(e.clientX)},${Math.round(e.clientY)} on ${what(e.target)}` }, RECENT), true);
  addEventListener('keydown', e => { const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement; if (!e.repeat && (!typing || e.key.length > 1)) keep(inputs, { at: Date.now(), text: `key ${e.key === ' ' ? 'Space' : e.key}` }, RECENT); }, true);
}

const asData = async (url: string) => { const b = await (await fetch(url)).blob(); return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); }); };
const cache = new Map<string, Promise<string>>();
/** Swaps the pictures a style points at for the pictures themselves, because a drawn page can't load anything. */
async function inline(css: string) { for (const [, url] of [...css.matchAll(/url\("?([^")]+)"?\)/g)]) if (!url.startsWith('data:')) { if (!cache.has(url)) cache.set(url, asData(url)); css = css.replaceAll(url, await cache.get(url)!); } return css; }
/** Draws the page as it is now: the game's two canvases with the panels over them. */
export async function picture(): Promise<string | null> {
  const w = innerWidth, h = innerHeight, view = $<HTMLCanvasElement>('#view'), over = $<HTMLCanvasElement>('#over'), out = make('canvas', { width: w, height: h }), g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false; g.fillStyle = '#07070d'; g.fillRect(0, 0, w, h); const r = view.getBoundingClientRect(); g.drawImage(view, r.x, r.y, r.width, r.height); g.drawImage(over, 0, 0, w, h); const plain = out.toDataURL('image/png');
  try {
    const page = make('div', { style: `position:relative;width:${w}px;height:${h}px;overflow:hidden;color:var(--text);font:14px/1.4 "Trebuchet MS","Segoe UI",system-ui,sans-serif` }), scrolled: HTMLElement[] = [];
    for (const id of ['#ui', '#cover', '#title']) {
      const from = $(id), copy = from.cloneNode(true) as HTMLElement; if (from.hidden) continue; const a = [from, ...from.querySelectorAll<HTMLElement>('*')], b = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
      a.forEach((e, i) => { const c = b[i]; if (e instanceof HTMLCanvasElement) c.replaceWith(make('img', { src: e.toDataURL(), width: e.width, height: e.height })); else if (e instanceof HTMLInputElement) { c.setAttribute('value', e.value); if (e.checked) c.setAttribute('checked', ''); } if (e.scrollTop) { const inner = make('div', { style: `margin-top:${-e.scrollTop}px` }); inner.append(...c.childNodes); c.append(inner); c.style.overflow = 'hidden'; scrolled.push(c); } });
      page.append(copy);
    }
    for (const e of page.querySelectorAll<HTMLElement>('[style*="url("]')) e.setAttribute('style', await inline(e.getAttribute('style')!));
    const css = [...document.styleSheets].flatMap(s => [...s.cssRules].map(r => r.cssText)).join('\n').replace(/animation:[^;]+;/g, ''), style = make('style', { textContent: await inline(css) }); page.prepend(style);
    page.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(page)}</foreignObject></svg>`;
    const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; }); g.drawImage(img, 0, 0); return out.toDataURL('image/png');
  } catch { return plain; }
}

/** Everything about this moment, in words and in full. */
function gather(game: Game, ui: Ui) {
  const g = game, playing = ui.started, open = ui.talk.isOpen ? 'a conversation' : g.scene ? `the question "${g.scene.title}"` : ui.page ? `the ${ui.page} page` : playing ? 'nothing' : 'the title screen';
  const facts = [`- Place: ${g.room ? g.story.map.names[g.room] : 'between rooms'}${playing ? '' : ' (not started)'}`, `- Fight: ${g.battle ? `${g.battle.name}, round ${g.state.round}, ${g.turn ? `${g.name(g.turn)}'s turn` : 'between turns'}` : 'none'}`, `- On screen: ${open}`,
    `- Leader: ${g.leader.name} at ${g.leader.x.toFixed(1)}, ${g.leader.y.toFixed(1)}`, `- Party: ${g.party.map(b => `${b.name} ${b.hp}/${b.maxHp}${b.conds.length ? ` (${b.conds.join(', ')})` : ''}`).join('; ')}`, ...(g.foes.length ? [`- Enemies: ${g.foes.filter(b => !b.gone).map(b => `${b.name} ${b.dead ? 'dead' : `${b.hp}/${b.maxHp}`}`).join('; ')}`] : []),
    `- Local model: ${status.online ? 'answering' : status.online === false ? 'not reachable' : 'not tried yet'}`, `- Window: ${innerWidth} × ${innerHeight}`, ...(g.scene ? ['- moment.json reopens the place and any fight, but not the open question itself'] : [])].join('\n');
  const log = [...g.log.slice(-RECENT).map(l => ({ at: l.at ?? 0, text: `${l.kind.padEnd(5)} ${l.who ? `${l.who}: ` : ''}${l.text}` })), ...problems.map(p => ({ at: p.at, text: `ERROR ${p.text.split('\n')[0]}` }))].sort((a, b) => a.at - b.at).map(l => `${clock(l.at)}  ${l.text}`).join('\n');
  return { facts, log, moment: playing ? g.serialize('Feedback') : null, details: { scene: g.scene && { title: g.scene.title, text: g.scene.text, choices: g.scene.choices.map(c => c.label) }, talk: ui.talk.transcript(), flags: g.flags, inputs: inputs.map(i => `${clock(i.at)} ${i.text}`), errors: problems, model: exchanges, browser: navigator.userAgent } };
}

/** Opens and closes the box. The game stands still meanwhile. */
export class Feedback {
  isOpen = false; private busy = false; private draft = { kind: 'problem', note: '' }; private back: HTMLElement | null = null;
  constructor(private now: () => { game: Game; ui: Ui }) { $('#flag').onclick = () => void this.open(); }
  async open() {
    if (this.isOpen || this.busy) return; this.busy = true; this.back = document.activeElement as HTMLElement | null;
    // Taken before the box shows, so that both match what the player saw.
    const { game, ui } = this.now(), found = gather(game, ui); this.isOpen = true; const shot = await picture().catch(() => null); this.busy = false;
    const note = make('textarea', { value: this.draft.note, placeholder: 'What looked wrong, felt confusing, or would be nice to have?', maxLength: 20000 }), said = make('small', { className: 'said' }), kinds = [['problem', 'Problem'], ['confusing', 'Confusing'], ['idea', 'Idea']] as const;
    const show = make('input', { type: 'checkbox', checked: true }), send = make('button', { type: 'submit', className: 'main right' }, 'Save'), choose = () => row.replaceChildren(...kinds.map(([k, t]) => { const b = button(t, () => { this.draft.kind = k; choose(); note.focus(); }, { cls: this.draft.kind === k ? 'main' : '' }); b.setAttribute('aria-pressed', String(this.draft.kind === k)); return b; })), row = make('div', { className: 'row' }); choose();
    note.oninput = () => { this.draft.note = note.value; };
    const form = make('form', {}, make('h2', {}, 'Feedback'), row, note, shot ? make('img', { src: shot, alt: 'Picture of the page as it was' }) : '', shot ? make('label', { className: 'row' }, show, 'Include the picture') : '',
      make('small', {}, 'Also saved: recent events, errors, and this exact moment so it can be opened again. It stays on this computer.'), said, make('div', { className: 'row' }, make('small', {}, '⌘ or Ctrl + Enter saves'), send, button('Cancel', () => this.close())));
    form.onsubmit = async e => {
      e.preventDefault(); if (!note.value.trim()) { said.textContent = 'Write a few words first.'; note.focus(); return; } send.disabled = true; said.textContent = '';
      const body = JSON.stringify({ kind: this.draft.kind, note: note.value, ...found, screenshot: show.checked ? shot : null });
      try { const r = await fetch('/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }); if (!r.ok) throw new Error(); this.draft.note = ''; this.close(); this.now().ui.toast('Feedback saved'); const f = $('#flag'); f.textContent = 'Saved ✓'; setTimeout(() => { f.textContent = 'Feedback'; }, 2000); }
      catch { send.disabled = false; said.textContent = 'The game server could not save it. Your note is still here. Try again, or download it instead.'; if (!form.querySelector('.file')) said.after(button('Download it', () => { const a = make('a', { href: URL.createObjectURL(new Blob([body], { type: 'application/json' })), download: `feedback-${Date.now()}.json` }); a.click(); }, { cls: 'file' })); }
    };
    const box = $('#report'); box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') this.close(); else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } };
    box.replaceChildren(form); box.hidden = false; note.focus();
  }
  /** Saves a report without opening the box. Used by the AI player. */
  async file(kind: string, note: string, more = '') { const { game, ui } = this.now(), found = gather(game, ui), shot = await picture().catch(() => null); const r = await fetch('/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, note: more ? `${note}\n\n${more}` : note, ...found, screenshot: shot }) }); if (!r.ok) throw new Error('not saved'); }
  close() { this.isOpen = false; $('#report').hidden = true; $('#report').replaceChildren(); this.back?.focus?.(); }
}
export type { Save };
