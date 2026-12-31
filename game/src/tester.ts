/**
 * An AI that plays the game like a stranger would, to find what is broken or confusing. Development only: open the page with ?tester or ?tester=200 (steps).
 * It is kept apart from the dungeon master: its own instructions and memory, no access to notes, hidden creatures or flags.
 * It only gets what the screen shows, and it can only click, press buttons and type. Its saves are separate too (see KEY in ui.ts).
 */
import { model, type Message } from './dm';
import { $, button, make } from './dom';
import type { Feedback } from './feedback';
import type { Game } from './game';
import type { View } from './render';
import type { Ui } from './ui';
import { square, type Pt } from './world';

interface Move { label: string; /** What the game says about it when pointed at. */ tip?: string; run: () => void; words?: (t: string) => void }
interface Answer { happened: string; kind: 'none' | 'problem' | 'confusing' | 'idea'; note: string; plan: string; move: number; words: string }
type Now = () => { game: Game; view: View; ui: Ui; feedback: Feedback };
const nap = (ms: number) => new Promise(r => setTimeout(r, ms)), shown = (e: HTMLElement) => !e.hidden && e.getClientRects().length > 0, words = (e: Element) => (e as HTMLElement).innerText.replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim();
const WAY = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const way = (a: Pt, b: Pt) => WAY[(Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) + 8) % 8], feet = (a: Pt, b: Pt) => Math.max(1, Math.round(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)))) * 5;
const RULES = `You are testing a fantasy role-playing game by playing it for the first time. You lead a party of four: Fighter, Wizard, Rogue, Cleric. You only know what the screen shows you.
Each turn you get the screen as text and a numbered list of moves. Pick one move. Play to finish the goal shown on the screen, and look into things that seem interesting on the way.
Answer with:
- happened: one short sentence. Did your last move do what you expected?
- kind and note: a report for the makers, only if the game itself misbehaved or left you not knowing what to do. Bad luck with dice, a hard fight or a character refusing you is not a problem. Mostly use "none" with an empty note. In a note, say what you did, what you expected and what happened instead.
- plan: what you are trying to do now, in one sentence. You will see it again next turn.
- move: the number of your move.
- words: only for moves that let you type. Otherwise leave it empty.
If a move did nothing, don't repeat it. Try something else.`;
const text = { type: 'string' }, SCHEMA = { type: 'object', properties: { happened: text, kind: { enum: ['none', 'problem', 'confusing', 'idea'] }, note: text, plan: text, move: { type: 'integer' }, words: text }, required: ['happened', 'kind', 'note', 'plan', 'move', 'words'], additionalProperties: false };

export class Tester {
  private step = 0; private paused = false; private stopped = false; private plan = 'Find out what this place is and what to do.'; private past: string[] = []; private journal: string[] = []; private noted: string[] = []; private lastNote = -99;
  private errors: string[] = []; private seenLines = 0; private dull = new Map<string, number>(); private progress = { mark: '', step: 0 }; private file = `${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}`; private says = make('p', {}, 'Getting ready…'); private quit = new AbortController();
  constructor(private now: Now, private steps = 150) {
    addEventListener('error', e => this.errors.push(String((e.error as Error | null)?.stack ?? e.message).slice(0, 500))); addEventListener('unhandledrejection', e => this.errors.push(String((e.reason as Error | null)?.stack ?? e.reason).slice(0, 500)));
    const hold = button('Pause', () => { this.paused = !this.paused; hold.textContent = this.paused ? 'Go on' : 'Pause'; });
    document.body.append(make('div', { id: 'tester', style: 'position:fixed;left:14px;top:150px;width:250px;z-index:7;padding:8px 10px;background:#14141fe6;border-left:3px solid var(--blue);font-size:12px' }, make('b', {}, 'AI player'), this.says, make('div', { className: 'row' }, hold, button('Stop', () => { this.stopped = true; this.quit.abort(); }))));
  }

  // ---- What the screen shows ----
  private look(): { screen: string; moves: Move[] } {
    const { game: g, view, ui } = this.now(), out: string[] = [], moves: Move[] = [], add = (label: string, run: () => void, say?: (t: string) => void) => moves.push({ label, run, words: say });
    const press = (b: HTMLButtonElement, more = '', tip = '') => moves.push({ label: `${(b.ariaLabel || words(b) || b.title).replace(/^\d+\. /, '')}${more}`, tip, run: () => b.click() }), click = (p: Pt) => { const s = view.toScreen(p), c = $('#view'); for (const t of ['pointermove', 'pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, { clientX: s.x, clientY: s.y, button: 0, bubbles: true })); };
    const lines = [...document.querySelectorAll<HTMLElement>('#feed .lines p')].map(p => p.textContent ?? '');
    out.push(`Place and goals: ${words($('#place')) || $('#place').textContent}`, `Party: ${[...document.querySelectorAll<HTMLElement>('#party button')].map(b => `${b.title.split('. ')[0]} ${b.querySelector('.hp')?.textContent}${b.querySelector('.conds')?.textContent ? ` (${b.querySelector('.conds')!.textContent})` : ''}`).join('; ')}`);
    if (lines.length) out.push(`Latest messages:\n${lines.slice(-9).map(l => `  ${l}`).join('\n')}`); if (shown($('#toast'))) out.push(`Short notice on screen: ${$('#toast').textContent}`);
    if (shown($('#cover'))) { out.push(`A window is open:\n${words($('#card')).slice(0, 1500)}`); for (const b of $('#card').querySelectorAll<HTMLButtonElement>('button')) if (!b.disabled && shown(b) && !/title screen|Admin|Report a problem|^Save|^Load/.test(b.textContent ?? '')) press(b); return { screen: out.join('\n'), moves }; }
    if (shown($('#talk'))) {
      out.push(`You are talking. The conversation so far:\n${[...document.querySelectorAll<HTMLElement>('#talk .log p')].slice(-8).map(p => `  ${p.textContent}`).join('\n')}`); for (const b of $('#talk').querySelectorAll<HTMLButtonElement>('.options button')) if (!b.disabled) press(b);
      const box = $<HTMLInputElement>('#talk input'); if (!box.disabled) add('Say something in your own words (put it in "words")', () => {}, t => { box.value = t; box.form!.requestSubmit(); }); press([...$('#talk').querySelectorAll('button')].find(b => b.textContent === 'Leave')!, ' the conversation'); return { screen: out.join('\n'), moves };
    }
    const L = g.fighting && g.mine ? g.find(g.mine)! : g.leader, at = (p: Pt) => `${feet(L, p)} ft ${way(L, p)}`, room = g.room;
    if (g.fighting) out.push(`A FIGHT is on. ${words($('#turn'))}`);
    const foes = g.bodies.filter(b => b.team !== 'party' && !b.dead && view.seen(b)); if (foes.length) out.push(`Enemies in sight: ${foes.map(b => `${b.name} ${b.hp}/${b.maxHp}, ${at(b)}`).join('; ')}`);
    const aiming = !!$('#turn button') && g.fighting; if (aiming) { out.push('You picked an action and must now pick a target.'); press($('#turn').querySelector('button')!); }
    for (const b of foes) add(`Click on ${b.name} (${b.hp}/${b.maxHp}), ${at(b)}`, () => click(b));
    if (aiming || !g.fighting) for (const b of document.querySelectorAll<HTMLButtonElement>('#party button')) add(`Click the portrait of ${b.title.split(',')[0]}`, () => b.click());
    if (!aiming) for (const b of document.querySelectorAll<HTMLButtonElement>('#actions button')) { if (b.disabled) continue; b.onpointerenter?.(new PointerEvent('pointerenter')); const tip = shown($('#tip')) ? words($('#tip')) : b.title; b.onpointerleave?.(new PointerEvent('pointerleave')); press(b, '', tip.slice(0, 150)); }
    if (!g.fighting) {
      const lit = (p: Pt) => view.lighting.visible(p.x + 0.5, p.y + 0.5), things = g.story.things.filter(t => (t.show?.() ?? true) && t.at.some(lit));
      for (const n of g.world.npcs) if (view.lighting.visible(n.x, n.y) && g.roomAt(n) === room) add(`Talk to ${n.name}, ${at(n)}`, () => click({ x: n.x, y: n.y - 0.3 }));
      for (const t of things) { const p = t.at.filter(lit).sort((a, b) => feet(L, a) - feet(L, b))[0], c = { x: p.x + 0.5, y: p.y + 0.5 }; add(`Click on ${t.label}, ${at(c)}`, () => click(c)); }
      add('Tell the Dungeon Master what you do, in your own words (put it in "words")', () => {}, t => { const box = $<HTMLInputElement>('#feed input'); box.value = t; box.form!.requestSubmit(); });
      for (const b of document.querySelectorAll<HTMLButtonElement>('#tools button')) if (!/Menu/.test(b.title)) add(`Open: ${b.title}`, () => b.click());
    }
    if (!aiming) for (const p of this.walks()) add(`Walk ${way(L, p)} ${feet(L, p)} ft${p.edge ? ', to the edge of what you have seen' : ''}`, () => click(p));
    return { screen: out.join('\n'), moves };
  }
  /** A few places to walk to: the furthest and nearest known floor each way, and the nearest places next to the unknown. */
  private walks(): (Pt & { edge?: boolean })[] {
    const { game: g, view, ui } = this.now(), map = g.story.map, known = (x: number, y: number) => x >= 0 && y >= 0 && x < map.w && y < map.h && !!view.lighting.known[y * map.w + x], me = g.fighting && g.mine ? g.find(g.mine)! : g.leader, s = square(me);
    const reach = g.fighting ? ui.overlay.reach as Iterable<Pt> | null : null, list: { x: number; y: number; d: number }[] = [];
    if (g.fighting) for (const p of reach ?? []) list.push({ x: p.x, y: p.y, d: Math.max(Math.abs(p.x - s.x), Math.abs(p.y - s.y)) });
    else { const far = new Map([[`${s.x},${s.y}`, 0]]), line = [{ ...s, d: 0 }]; for (const p of line) { if (p.d) list.push(p); if (p.d < 16) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = p.x + dx, y = p.y + dy; if (!far.has(`${x},${y}`) && known(x, y) && g.world.open(x, y)) { far.set(`${x},${y}`, p.d + 1); line.push({ x, y, d: p.d + 1 }); } } } }
    const spot = (p: Pt, edge = false) => ({ x: p.x + 0.5, y: p.y + 0.5, edge }), picked = new Map<string, Pt & { edge?: boolean }>(), keep = (p: Pt & { edge?: boolean }) => { if (!picked.has(`${p.x},${p.y}`)) picked.set(`${p.x},${p.y}`, p); };
    if (!g.fighting) list.filter(p => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !known(p.x + dx, p.y + dy))).filter(p => p.d > 1).slice(0, 3).forEach(p => keep(spot(p, true)));
    for (const w of WAY) { const those = list.filter(p => p.d && way(me, spot(p)) === w).sort((a, b) => a.d - b.d); if (those.length) { if (!w.includes('-')) keep(spot(those[0])); keep(spot(those.at(-1)!)); } }
    return [...picked.values()].slice(0, 14);
  }
  /** Waits until the game is waiting for the player. */
  private async settle(max = 40_000) {
    // A hidden tab draws no frames, so the game stands still. Wait for somebody to look at it again.
    while (document.hidden && !this.stopped) await nap(500);
    const from = performance.now(); await nap(350);
    for (let calm = 0; calm < 4 && performance.now() - from < max && !this.stopped;) {
      const { game: g } = this.now(), open = shown($('#cover')) || shown($('#talk')), thinking = /considers…$/.test($('#feed .lines').lastElementChild?.textContent ?? '') || /is thinking…$/.test($('#talk .log').lastElementChild?.textContent ?? '');
      const telling = $('#talk .telling'); if (telling) $('#talk .log').click(); const wait = thinking || !!telling || !!g.held || document.hidden || (!open && (g.fighting ? !g.mine || g.acting : g.acting || g.world.leader.path.length > 0)); calm = wait ? 0 : calm + 1; await nap(100);
    }
    return performance.now() - from < max;
  }

  // ---- Reports ----
  private async report(kind: string, note: string, sure = false) {
    const key = new Set(note.toLowerCase().split(/\W+/).filter(w => w.length > 3)), like = this.noted.some(o => { const b = new Set(o.toLowerCase().split(/\W+/).filter(w => w.length > 3)), both = [...key].filter(w => b.has(w)).length; return both / Math.max(1, Math.min(key.size, b.size)) > 0.55; });
    if (like || (!sure && (this.step - this.lastNote < 6 || this.noted.length >= 15))) return; this.noted.push(note); if (!sure) this.lastNote = this.step;
    this.journal.push(`  - REPORT (${kind}): ${note}`); await this.now().feedback.file(kind, `AI player${sure ? ' (noticed automatically)' : ''}: ${note}`, `Step ${this.step} of an automatic playtest. Its journal is in local/playtests/${this.file}.md.\nLast moves:\n${this.past.slice(-8).join('\n')}`).catch(() => {});
  }
  private async write(end = '') { const body = JSON.stringify({ name: this.file, text: `# AI playtest ${this.file}\n\n${this.step} steps, ${this.noted.length} reports.${end ? ` ${end}` : ''}\n\n${this.journal.join('\n')}\n` }); await fetch('/playtest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {}); }

  async run() {
    const press = async (t: RegExp) => { [...document.querySelectorAll<HTMLButtonElement>('#title button')].find(b => t.test(b.textContent ?? ''))?.click(); await nap(400); }; await press(/New game/); await press(/Begin/); this.now().game.options.pace = 3; let end = 'It ran out of steps.', offline = 0;
    while (this.step < this.steps && !this.stopped) {
      if (!await this.settle()) await this.report('problem', `The game did not become ready for the player within 40 seconds, in ${$('#place b')?.textContent}.`, true); while (this.paused && !this.stopped) await nap(300); if (this.stopped) break;
      const { game } = this.now(), { screen, moves } = this.look(); if (!moves.length) { await nap(1000); continue; }
      for (const e of this.errors.splice(0)) await this.report('problem', `The page reported an error: ${e}`, true);
      const mark = `${$('#place').textContent}|${game.party.map(b => b.name).join()}|${game.fighting}`; if (mark !== this.progress.mark) this.progress = { mark, step: this.step }; else if (this.step - this.progress.step === 45) await this.report('confusing', `45 moves without getting anywhere. Place and goal: ${$('#place').textContent}. It was trying to: ${this.plan}`, true);
      const ask: Message[] = [{ role: 'system', content: RULES }, { role: 'user', content: `Your plan: ${this.plan}\n\nYour last moves:\n${this.past.slice(-10).join('\n') || '(none yet)'}\n\nTHE SCREEN NOW\n${screen}\n\nMOVES\n${moves.map((m, i) => `${i + 1}. ${m.label}${m.tip ? ` (${m.tip})` : ''}`).join('\n')}` }]; let a: Answer;
      try { a = await model(ask, SCHEMA, { signal: this.quit.signal, tokens: 350, heat: 0.7, patient: true }) as Answer; offline = 0; } catch { if (this.stopped) break; if (++offline > 4) { end = 'The model stopped answering.'; break; } await nap(3000); continue; }
      const m = moves[a.move - 1]; this.step++; if (!m) { this.past.push(`${this.step}. (picked a move that isn't on the list)`); continue; }
      this.plan = String(a.plan).slice(0, 220); this.says.textContent = `Step ${this.step}: ${this.plan} → ${m.label.slice(0, 70)}`; if (a.kind !== 'none' && a.note.trim().length > 15) await this.report(a.kind, a.note.trim().slice(0, 600));
      const count = (game.log.length), before = this.trace(); let did = m.label; if (m.words) { const t = a.words.trim().slice(0, 280); if (!t) { this.past.push(`${this.step}. ${did}: nothing was typed`); continue; } did = `Typed: "${t}"`; m.words(t); } else m.run();
      const quick = $('#toast'); await nap(150); const notice = shown(quick) ? quick.textContent : ''; await this.settle(); const now = this.now().game, fresh = now.log.slice(count).filter(l => l.kind !== 'say').map(l => l.text).join(' ').slice(0, 260), reply = shown($('#talk')) ? [...document.querySelectorAll('#talk .log p.npc')].at(-1)?.textContent?.slice(0, 260) ?? '' : shown($('#cover')) ? `a window opened: ${$('#card h2')?.textContent}` : '', dead = !notice && !fresh && before === this.trace();
      const line = `${this.step}. ${did} → ${dead ? 'nothing visible happened' : [notice && `notice: ${notice}`, fresh, reply].filter(Boolean).join(' ') || 'the screen changed'}`; this.past.push(line); this.journal.push(`- ${line}  \n  _${a.happened}_ Plan: ${this.plan}`);
      if (dead) { const n = (this.dull.get(did) ?? 0) + 1; this.dull.set(did, n); if (n === 2) await this.report('problem', `"${did}" did nothing twice, and the game gave no reason. Place: ${$('#place b')?.textContent}.`, true); }
      if (this.step % 5 === 0) await this.write(); if (now.flags.finished && /victory|Stay a while/.test($('#card').textContent ?? '')) { end = 'It finished the adventure.'; break; }
    }
    if (this.stopped) end = 'It was stopped.'; await this.write(end); this.says.textContent = `${end} ${this.step} steps, ${this.noted.length} reports.`; return { end, steps: this.step, reports: this.noted };
  }
  /** Everything visible that a move could change, for telling whether anything happened. */
  private trace() { const { game: g, view } = this.now(); return [...['#place', '#party', '#turn', '#actions', '#card', '#talk', '#told'].map(q => shown($(q)) || q === '#party' ? $(q).textContent : ''), [...document.querySelectorAll('#actions .on')].length, g.party.map(b => `${b.x.toFixed(1)},${b.y.toFixed(1)}`), g.bodies.filter(b => view.seen(b)).map(b => `${b.id}${b.hp}`)].join('|'); }
}
