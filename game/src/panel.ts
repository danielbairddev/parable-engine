/** The conversation box: what was said, ready-made lines, and a box for typing anything. */
import { skills, type Skill as RuleSkill } from '../../rules-engine/src/index';
import type { Skill } from './check';
import { askQwen } from './dm';
import { $, button, face, make, rich } from './dom';
import type { Game } from './game';
import { skillName, Talk, type Line } from './talk';

const RULE: Partial<Record<Skill, RuleSkill>> = { sleight_of_hand: 'sleightOfHand' };
export const ruleSkill = (s: Skill): RuleSkill => { const k = RULE[s] ?? (s as RuleSkill); if (!(k in skills)) throw new Error(`no such skill: ${s}`); return k; };
const signed = (n: number) => n < 0 ? `− ${-n}` : `+ ${n}`;

export class TalkPanel {
  isOpen = false;
  private box = $('#talk'); private log = make('div', { className: 'log' }); private list = make('div', { className: 'options' }); private who = make('div', { className: 'who' });
  private input = make('input', { maxLength: 300, placeholder: 'Or say anything… (T)', ariaLabel: 'Say anything' }); private send = make('button', { type: 'submit' }, 'Say');
  private people = new Map<string, Talk>(); private talk: Talk | null = null;

  /** Called for each syllable as somebody's words appear. */
  murmur: (who: string, letter: string) => void = () => {};
  /** Lines shown in full, and how much of the next one is. */
  private told = 0; private letters = 0; private timer = 0; private id = '';
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Words appear at reading speed, with a voice. Picking an answer or clicking shows them all. */
  private speak() {
    if (this.timer) return; let last = performance.now(), due = 0;
    this.timer = window.setInterval(() => {
      const t = this.talk, l = t?.lines[this.told]; if (!t || !this.isOpen || !l) { this.hush(); return; } const now = performance.now(), before = Math.floor(this.letters); this.letters += Math.min(0.2, (now - last) / 1000) * 48; last = now;
      if (l.kind !== 'npc' || this.still || this.letters >= l.text.length) { this.told++; this.letters = 0; this.render(); return; }
      for (let i = before; i < Math.floor(this.letters); i++) if (/[a-z]/i.test(l.text[i]) && ++due % 3 === 1) this.murmur(this.id, l.text[i]);
      const p = this.log.querySelector('.telling'); if (p) { const cut = Math.floor(this.letters), plain = l.text; p.children[p.children.length - 2].textContent = plain.slice(0, cut); p.lastElementChild!.textContent = plain.slice(cut); }
    }, 30);
  }
  private hush() { clearInterval(this.timer); this.timer = 0; }
  private finish() { const n = this.talk?.lines.length ?? 0; if (this.told < n) { this.told = n; this.letters = 0; this.render(); } }

  /** Set by the page: something typed with a slash. */ command: (line: string) => void = () => {};
  constructor(private game: Game, private closed: () => void) {
    this.log.setAttribute('aria-live', 'polite'); this.log.onclick = () => this.finish();
    const form = make('form', {}, this.input, this.send, button('Leave', () => this.close(), { title: 'Leave (Esc)' }));
    form.onsubmit = async e => {
      e.preventDefault(); const talk = this.talk, text = this.input.value; if (text.trim().startsWith('/')) { this.input.value = ''; return this.command(text.trim()); } if (!talk || !text.trim() || talk.thinking) return;
      this.input.value = ''; const answered = await talk.say(text, this.game.leader.id);
      // Give the words back if nobody answered, so they don't have to be typed again.
      if (!answered && this.isOpen && talk === this.talk && !this.input.value) this.input.value = text;
    };
    this.box.replaceChildren(this.who, make('div', { className: 'words' }, this.log, this.list, form));
  }
  /** Every conversation so far, for problem reports. */
  transcript() { return Object.fromEntries([...this.people].map(([id, t]) => [id, t.lines.map(l => l.kind === 'roll' ? { kind: l.kind, name: l.name, roll: l.roll } : { kind: l.kind, name: 'name' in l ? l.name : undefined, text: l.text })])); }
  open(id: string) {
    const p = this.game.story.people[id]; if (!p) return;
    if (this.game.world.npcs.find(n => n.id === id)?.down) { this.closed(); this.game.ask({ title: p.voice.name, face: p.face, text: `${p.voice.name} is breathing, and out cold. There is nothing to do but wait.`, choices: [{ label: 'Step back', run() {} }] }); return; }
    let t = this.people.get(id);
    if (!t) { const mine: Talk = new Talk(p.voice, askQwen, Math.random, () => { if (this.talk === mine) this.render(); }, {
      name: hero => this.game.name(hero),
      roll: (hero, skill, dc) => { const r = this.game.check(hero, ruleSkill(skill), dc, { quiet: true }); this.game.heard(r.ok ? 'good' : 'fail'); return { skill, die: r.die, bonus: r.total - r.die, total: r.total, dc, success: r.ok, rerolled: false }; },
      paid: () => this.game.story.reward(), attacked: () => { setTimeout(() => { if (this.talk !== mine) return; this.close(); this.game.town.assault(id); }, 1400); } }); this.people.set(id, t = mine); }
    this.talk = t; this.isOpen = true; this.id = id; this.told = 0; this.letters = 0; this.game.talking = true; this.box.hidden = false; this.input.value = ''; this.who.replaceChildren(face(p.face, 'big'), make('b', {}, p.voice.name)); t.open(); this.game.heard('page');
  }
  close() { if (!this.isOpen) return; this.talk?.close(); this.hush(); this.isOpen = false; this.game.talking = false; this.box.hidden = true; this.input.blur(); this.closed(); }
  /** After loading a game, old conversations are forgotten. */
  forget() { this.close(); this.people.clear(); this.talk = null; }

  key(e: KeyboardEvent) {
    if (e.key === 'Escape') return this.close(); if (e.target === this.input || !this.talk) return;
    if (e.key === ' ') { e.preventDefault(); return this.finish(); }
    if (e.code === 'KeyT') { e.preventDefault(); this.input.focus(); }
    const o = this.talk.options()[Number(e.key) - 1]; if (o) this.pick(o.id); else if (this.talk.over && e.key === '1') this.close();
  }
  private pick(id: string) { this.told = this.talk?.lines.length ?? 0; this.letters = 0; this.game.heard('click'); this.talk?.choose(id, this.game.leader.id); }
  private line(l: Line) {
    if (l.kind === 'roll') { const r = l.roll; return make('p', { className: `roll${r.success ? ' won' : ''}` }, `${skillName(r.skill)} check: rolled ${r.die} ${signed(r.bonus)} = ${r.total}, needed ${r.dc}. ${r.success ? 'Success!' : 'Failed.'}`); }
    return make('p', { className: l.kind }, l.name ? make('b', {}, `${l.name}: `) : '', ...rich(l.text));
  }
  render() {
    const t = this.talk; if (!t) return;
    if (this.told > t.lines.length) this.told = 0; while (this.told < t.lines.length && t.lines[this.told].kind !== 'npc') this.told++;
    const next = t.lines[this.told], telling = next?.kind === 'npc' ? make('p', { className: 'npc telling' }, next.name ? make('b', {}, `${next.name}: `) : '', make('span', {}, next.text.slice(0, Math.floor(this.letters))), make('span', { style: 'opacity:0' }, next.text.slice(Math.floor(this.letters)))) : null; if (telling) this.speak();
    this.log.replaceChildren(...t.lines.slice(0, this.told).map(l => this.line(l)), telling ?? '', ...(t.thinking && !telling ? [make('p', { className: 'note' }, `${t.npc.name} is thinking…`)] : []));
    this.list.replaceChildren(...t.options().map((o, i) => { const n = o.check ? this.game.passive(this.game.leader.id, ruleSkill(o.check.skill)) - 10 : 0;
      return make('button', { type: 'button', disabled: t.thinking, onclick: () => this.pick(o.id) }, `${i + 1}. `, o.check ? make('span', { className: 'check' }, `[${skillName(o.check.skill)} ${signed(n).replace(' ', '')}] `) : '', o.text); }));
    if (t.over) this.list.append(button('1. Leave', () => this.close()));
    this.input.disabled = t.over; this.send.disabled = t.over || t.thinking; this.log.scrollTop = this.log.scrollHeight;
  }
}
