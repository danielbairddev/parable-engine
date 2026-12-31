/** Runs one conversation. The game decides facts, dice and money here. The model only suggests words and moves. */
import { rollCheck, type Roll, type Skill } from './check';
import type { Dm, Message, Say } from './dm';

/** What is true between the party and this person. `tried` keeps the result of each goal, so nobody can roll again until they win. */
export interface Story { job: 'open' | 'accepted'; pay: number; asked: string[]; tried: Record<string, boolean> }
type Text = string | ((s: Story) => string);
export interface Goal { dc: number; closed?(s: Story): boolean; apply?(s: Story): void; win: string; lose: string; told(ok: boolean): string }
export interface Option { id: string; text: string; needs?: string; when?(s: Story): boolean; keep?: boolean; effect?: Say['effect']; reply?: Text; check?: { goal: string; skill: Skill } }
export interface Npc {
  id: string; name: string; story: Story; prompt: string; facts(s: Story): string; greeting: Text; goals: Record<string, Goal>; options: Option[];
}
export type Line = { kind: 'npc' | 'player' | 'note'; name?: string; text: string } | { kind: 'roll'; name: string; roll: Roll };

export const skillName = (s: Skill) => s.split('_').map(w => w === 'of' ? w : w[0].toUpperCase() + w.slice(1)).join(' ');
const heroName = (h: string) => h[0].toUpperCase() + h.slice(1);
const MEMORY = 24;

export class Talk {
  lines: Line[] = []; thinking = false; over = false;
  /** What the model is reminded of. It lasts between conversations with the same person. */
  private memory: Message[] = [];
  private stop = new AbortController();

  constructor(readonly npc: Npc, private dm: Dm, private random: () => number = Math.random, private changed: () => void = () => {}) {}

  get story() { return this.npc.story; }
  open() {
    this.stop.abort(); this.stop = new AbortController();
    this.lines = []; this.thinking = false; this.over = false;
    this.speak(this.text(this.npc.greeting)); this.changed();
  }
  /** Walking away drops any answer still on its way, so nothing can change after the conversation ends. */
  close() { this.stop.abort(); this.thinking = false; this.over = true; }

  options(): Option[] {
    if (this.over) return [];
    const s = this.story;
    return this.npc.options.filter(o => (o.keep || !s.asked.includes(o.id)) && (!o.needs || s.asked.includes(o.needs))
      && (!o.when || o.when(s)) && (!o.check || !this.settled(o.check.goal)));
  }

  /** A ready-made line. The answer is instant and never needs the model. */
  choose(id: string, hero: string) {
    const o = this.options().find(o => o.id === id);
    if (!o || this.thinking) return;
    this.hear(hero, o.text);
    if (!o.keep) this.story.asked.push(o.id);
    if (o.check) {
      const g = this.npc.goals[o.check.goal], r = this.attempt(hero, o.check.goal, o.check.skill, g.dc);
      this.speak(r.success ? g.win : g.lose);
    } else this.speak(this.text(o.reply!));
    this.effect(o.effect ?? 'none'); this.changed();
  }

  /** Typed words. Returns false if the model could not answer, so the player can try again. */
  async say(typed: string, hero: string): Promise<boolean> {
    // Brackets mark messages from the game, so a player's own are swapped out.
    const words = typed.replace(/[[\]]/g, m => m === '[' ? '(' : ')').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!words || this.thinking || this.over) return false;
    const { signal } = this.stop, before = this.memory.length, shown = this.lines.length;
    this.hear(hero, words); this.thinking = true; this.changed();
    let rolled: { goal: string; ok: boolean } | null = null;
    try {
      let move = await this.dm(this.messages(), [...Object.keys(this.npc.goals), 'other'], signal);
      if (signal.aborted) return false;
      if (move.action === 'check') {
        const { goal, skill } = move, g = this.npc.goals[goal];
        if (g && this.settled(goal)) this.memory.push({ role: 'user', content: '[RESULT] No roll. This is already settled, and the facts above still stand. He says so.' });
        else {
          const r = this.attempt(hero, goal, skill, g?.dc ?? move.dc);
          rolled = { goal, ok: r.success }; this.changed();
        }
        move = await this.dm(this.messages(), null, signal);
        if (signal.aborted) return false;
      }
      if (move.action !== 'say') throw new Error('expected words');
      this.speak(move.say, move.narration); this.effect(move.effect);
      return true;
    } catch (e) {
      if (signal.aborted) return false;
      if (rolled) {
        // The dice have been rolled, so the result stands and he answers with a prepared line.
        const g = this.npc.goals[rolled.goal];
        this.speak(g ? (rolled.ok ? g.win : g.lose) : rolled.ok ? 'Hm. Well, when you put it like that…' : 'Ha! Nice try, friend.');
        return true;
      }
      this.memory.length = Math.min(this.memory.length, before); this.lines.length = shown;
      const slow = e instanceof Error && e.name === 'TimeoutError';
      this.lines.push({ kind: 'note', text: `The dungeon master ${slow ? 'took too long to answer' : 'isn\'t available right now'}. The ready-made lines still work.` });
      return false;
    } finally {
      if (!signal.aborted) { this.thinking = false; this.changed(); }
    }
  }

  private text(t: Text) { return typeof t === 'string' ? t : t(this.story); }
  private settled(goal: string) { return goal in this.story.tried || !!this.npc.goals[goal]?.closed?.(this.story); }
  private hear(hero: string, text: string) {
    this.lines.push({ kind: 'player', name: heroName(hero), text });
    this.memory.push({ role: 'user', content: `[PLAYER: ${heroName(hero)}] ${text}` });
  }
  private speak(text: string, narration = '') {
    if (narration) this.lines.push({ kind: 'note', text: narration });
    this.lines.push({ kind: 'npc', name: this.npc.name, text });
    this.memory.push({ role: 'assistant', content: JSON.stringify({ action: 'say', narration, say: text, effect: 'none' }) });
  }
  private attempt(hero: string, goal: string, skill: Skill, dc: number) {
    const roll = rollCheck(hero, skill, dc, this.random), g = this.npc.goals[goal];
    if (g) { this.story.tried[goal] = roll.success; if (roll.success) g.apply?.(this.story); }
    this.lines.push({ kind: 'roll', name: heroName(hero), roll });
    this.memory.push({ role: 'user', content: `[RESULT] ${skillName(roll.skill)} check: ${roll.success ? 'success' : 'failure'}. `
      + (g ? g.told(roll.success) : roll.success ? 'It works as well as it reasonably could. If it was sly, he doesn\'t notice, but the narration tells what the hero got or found. Pay, items and the job stay the same.' : 'It does not work.') + ' Now he responds.' });
    return roll;
  }
  private effect(e: Say['effect']) {
    if (e === 'accept_job' && this.story.job === 'open') {
      this.story.job = 'accepted';
      this.lines.push({ kind: 'note', text: `Job accepted: ${this.story.pay} gold each when it's done.` });
    }
    if (e === 'end') this.over = true;
  }
  private messages(): Message[] {
    const recent = this.memory.slice(-MEMORY);
    // Facts go last: they are what the model must not get wrong, and the long part above stays cached.
    const last = recent[recent.length - 1];
    return [{ role: 'system', content: this.npc.prompt }, ...recent.slice(0, -1), { ...last, content: `[FACTS] ${this.npc.facts(this.story)}\n${last.content}` }];
  }
}
