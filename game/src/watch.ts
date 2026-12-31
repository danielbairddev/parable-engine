/** The dungeon master keeps an eye on the party. Big things get an answer at once. Small ones are looked at now and then, and usually nobody cares. */
import type { Director } from './director';
import { status } from './dm';
import type { Game } from './game';
import { react, type Answer } from './master';
import type { Order } from './town';
import { dist } from './world';

interface Seen { at: number; weight: number; text: string }
const SMALL = 28, TOLD: Partial<Record<Answer['acts'][number]['do'], string>> = { stare: 'stares', laugh: 'laughs', nod: 'nods', shrug: 'shrugs', wave: 'waves', startle: 'jumps' };
export class Watch {
  private seen: Seen[] = []; private last = -99; private thinking = false; private room: string | null = null; private hurt = false; private jobs = '';
  /** How often the model was asked, and what it said last. For problem reports. */
  readonly past: string[] = []; on = true;
  constructor(private game: Game, private director: Director, private rewrite: (who: string, wish: string) => void, private signal: AbortSignal) { game.witness = (w, t) => this.note(w, t); }
  note(weight: number, text: string) { this.seen.push({ at: this.game.time, weight, text }); if (this.seen.length > 8) this.seen.sort((a, b) => b.weight - a.weight).length = 8; }
  private here() { const g = this.game; return g.world.npcs.filter(n => !n.down && !g.town.busy(n.id) && g.roomAt(n) === g.room); }
  /** Things people notice without anybody typing them. */
  private look() {
    const g = this.game, room = g.room, bad = g.party.filter(b => b.down || b.hp < b.maxHp / 2);
    if (room && room !== this.room) { if (this.room && this.here().length) this.note(bad.length ? 3 : 1, `The heroes come back into the room.${bad.length ? ` ${bad.map(b => `${b.name} ${b.down ? 'is carried in, unconscious' : 'is bleeding badly'}`).join('. ')}.` : ''}`); this.room = room; }
    const down = g.party.some(b => b.down); if (down && !this.hurt && !g.fighting) this.note(3, 'One of the heroes collapses.'); this.hurt = down;
    const jobs = Object.values(g.story.people).map(p => p.voice.story.job).join(); if (this.jobs && jobs !== this.jobs) this.note(2, jobs.includes('done') ? 'The heroes finished their job, and were paid.' : 'The heroes just agreed to take on the job.'); this.jobs = jobs;
  }
  tick() {
    const g = this.game; if (g.fighting || g.over || g.held || g.scene || g.talking) return; this.look(); this.seen = this.seen.filter(s => g.time - s.at < (s.weight > 2 ? 40 : 75));
    const top = Math.max(0, ...this.seen.map(s => s.weight)); if (!top || !this.on || this.thinking || g.town.trouble || g.time - this.last < (top > 2 ? 2 : SMALL)) return;
    const people = this.here(); if (!people.length) { this.seen = []; return; } if (top < 3 && (status.online === false || status.busy())) return;
    const what = this.seen.splice(0).sort((a, b) => a.at - b.at), text = what.map(s => s.text).join('\n'); this.last = g.time; if (!status.online) { if (top > 2) this.simple(top); return; } this.thinking = true;
    const L = g.leader, list = people.map(n => { const p = g.story.people[n.id], mood = p?.voice.story.grudge; return `${n.id} = ${n.name}, ${p?.role ?? 'a visitor'}, ${p?.nerve ?? 'steady'}${mood ? `, ${mood} at the heroes` : ''}, ${Math.round(dist(n, L)) * 5} feet away`; }).join('\n');
    react(text, list, people.map(n => n.id), g.town.visitors().filter(id => !g.world.npcs.some(n => n.id === id)), top > 3 && this.director.rested, top < 3, this.signal).then(a => this.act(a, text), () => { if (top > 2) this.simple(top); }).finally(() => { this.thinking = false; });
  }
  private act(a: Answer, text: string) {
    const g = this.game; this.past.push(`${text} → ${JSON.stringify(a)}`); if (this.past.length > 12) this.past.shift(); if (g.fighting || g.over || g.talking) return; if (a.hold && this.director.rested) { void this.director.hold(`${text} ${a.hold}`); return; }
    a.acts.forEach((x, i) => { const n = g.world.npcs.find(n => n.id === x.who); if (!n || n.down || g.town.busy(n.id)) return; const say: Order[] = x.say ? [{ do: 'say', text: x.say, loud: true }, { do: 'wait', time: 2.5 }] : [], look: Order = { do: 'face', who: g.leader.id }, show = TOLD[x.do];
      g.town.order(n.id, { do: 'wait', time: 0.3 + i * 2.2 }, ...(x.do === 'approach' ? [{ do: 'go', to: g.leader.id, near: 1.8 } as Order] : x.do === 'step_back' ? [{ do: 'go', to: { ...n.home }, near: 1, run: true } as Order] : []), look, ...(show ? [{ do: 'show', text: show } as Order] : []), ...say, { do: 'wait', time: 1.5 }); });
    if (a.enter) g.town.visit(a.enter); if (a.change && !a.enter) this.rewrite(a.change.who, a.change.wish);
  }
  /** Without the model, the nearest people look up, each in their own way. */
  private simple(weight: number) {
    const g = this.game; for (const n of this.here().sort((a, b) => dist(a, g.leader) - dist(b, g.leader)).slice(0, weight > 3 ? 2 : 1)) { const nerve = g.story.people[n.id]?.nerve ?? 'steady'; g.town.order(n.id, { do: 'face', who: g.leader.id }, { do: 'show', text: nerve === 'bold' ? 'frowns' : nerve === 'timid' ? 'jumps' : 'stares' }, { do: 'wait', time: 2 }); }
  }
}
