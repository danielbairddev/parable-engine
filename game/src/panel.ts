/** The conversation box: what was said, ready-made lines, and a box for typing anything. */
import { bonus } from './check';
import { askQwen } from './dm';
import { glowkindle } from './glowkindle';
import { skillName, Talk, type Line } from './talk';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
};
const signed = (n: number) => n < 0 ? `− ${-n}` : `+ ${n}`;

export class TalkPanel {
  isOpen = false;
  private box = document.querySelector<HTMLElement>('#talk')!; private job = document.querySelector<HTMLElement>('#job')!;
  private log = make('div', 'log'); private list = make('div', 'options'); private form = make('form');
  private input = make('input'); private send = make('button', '', 'Say'); private leave = make('button', '', 'Leave');
  private people: Record<string, Talk>; private talk: Talk;

  constructor(private speaker: () => string, private closed: () => void) {
    this.talk = new Talk(glowkindle, askQwen, Math.random, () => this.render());
    this.people = { glowkindle: this.talk };
    this.log.setAttribute('aria-live', 'polite');
    this.input.maxLength = 300; this.input.placeholder = 'Or say anything… (T to type)'; this.input.setAttribute('aria-label', 'Say anything');
    this.send.type = 'submit'; this.leave.type = 'button'; this.leave.title = 'Leave (Esc)'; this.leave.onclick = () => this.close();
    this.form.append(this.input, this.send, this.leave);
    this.form.onsubmit = async e => {
      e.preventDefault();
      const text = this.input.value; if (!text.trim() || this.busy) return;
      this.input.value = '';
      const talk = this.talk, answered = await talk.say(text, this.speaker());
      // Give the words back if nobody answered, so they don't have to be typed again.
      if (!answered && this.isOpen && talk === this.talk && !this.input.value) this.input.value = text;
    };
    this.box.append(this.log, this.list, this.form);
  }
  /** True while waiting for an answer. The speaker can't change until it arrives. */
  get busy() { return this.isOpen && this.talk.thinking; }

  open(who: string) { this.isOpen = true; this.box.hidden = false; this.talk = this.people[who]; this.input.value = ''; this.talk.open(); }
  close() { this.talk.close(); this.isOpen = false; this.box.hidden = true; this.input.blur(); this.closed(); }

  key(e: KeyboardEvent) {
    if (e.key === 'Escape') return this.close();
    if (e.target === this.input) return;
    if (e.code === 'KeyT') { e.preventDefault(); this.input.focus(); }
    const o = this.talk.options()[Number(e.key) - 1]; if (o) this.talk.choose(o.id, this.speaker());
    else if (this.talk.over && e.key === '1') this.close();
  }

  private line(l: Line) {
    if (l.kind === 'roll') {
      const r = l.roll, p = make('p', `roll${r.success ? ' won' : ''}`);
      p.textContent = `${skillName(r.skill)} check: rolled ${r.die} ${signed(r.bonus)} = ${r.total}, needed ${r.dc}. ${r.success ? 'Success!' : 'Failed.'}${r.rerolled ? ' (Halfling luck rerolled a 1.)' : ''}`;
      return p;
    }
    const p = make('p', l.kind); if (l.name) p.append(make('b', '', `${l.name}: `)); p.append(l.text); return p;
  }
  render() {
    const t = this.talk;
    this.log.replaceChildren(...t.lines.map(l => this.line(l)));
    if (t.thinking) this.log.append(make('p', 'note', `${t.npc.name} is thinking…`));
    this.list.replaceChildren(...t.options().map((o, i) => {
      const b = make('button', '', `${i + 1}. `); b.disabled = t.thinking;
      if (o.check) b.append(make('span', 'check', `[${skillName(o.check.skill)} ${signed(bonus(this.speaker(), o.check.skill)).replace(' ', '')}] `));
      b.append(o.text); b.onclick = () => t.choose(o.id, this.speaker()); return b;
    }));
    if (t.over) { const b = make('button', '', '1. Leave'); b.onclick = () => this.close(); this.list.append(b); }
    this.input.disabled = t.over; this.send.disabled = t.over || t.thinking;
    this.log.scrollTop = this.log.scrollHeight;
    this.job.hidden = t.story.job !== 'accepted'; this.job.textContent = `Job: clear the cellar for Glowkindle. ${t.story.pay} gold each.`;
  }
}
