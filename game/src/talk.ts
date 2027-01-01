import { skills, type Skill as RuleSkill } from '../../rules-engine/src/index';
import { rollCheck, type Roll, type Skill } from './check';
type Effect = 'none' | 'end' | 'accept_job' | 'finish' | 'attack';

/** What is true between the party and this person. `tried` keeps the result of each goal, so nobody can roll again until they win. */
export interface Story { job: 'open' | 'accepted' | 'done'; pay: number; asked: string[]; tried: Record<string, boolean>; /** What the party has to report, once the job is done. */ news?: string; /** The party hurt them, or somebody next to them. */ grudge?: 'afraid' | 'angry' }
type Text = string | ((s: Story) => string);
export interface Goal { dc: number; closed?(s: Story): boolean; apply?(s: Story): void; win: string; lose: string; told(ok: boolean): string }
export interface Option { id: string; text: string; needs?: string; when?(s: Story): boolean; keep?: boolean; effect?: Effect; reply?: Text; check?: { goal: string; skill: Skill } }
export interface Npc {
  id: string; name: string; story: Story; prompt: string; facts(s: Story): string; greeting: Text; goals: Record<string, Goal>; options: Option[];
}
export type Line = { kind: 'npc' | 'player' | 'note'; name?: string; text: string } | { kind: 'roll'; name: string; roll: Roll };

export const skillName = (s: Skill) => s.split('_').map(w => w === 'of' ? w : w[0].toUpperCase() + w.slice(1)).join(' ');

const RULE: Partial<Record<Skill, RuleSkill>> = { sleight_of_hand: 'sleightOfHand' };
export const ruleSkill = (s: Skill): RuleSkill => { const k = RULE[s] ?? (s as RuleSkill); if (!(k in skills)) throw new Error(`no such skill: ${s}`); return k; };

/** After the party has attacked somebody, everybody who saw it has to be won back. */
const SORRY: Option = { id: 'apologise', text: 'About what happened. We\'re sorry.', check: { goal: 'apologise', skill: 'persuasion' } };
const FORGIVE: Goal = { dc: 13, closed: s => !s.grudge, apply: s => { delete s.grudge; }, win: 'All right. All right. Just… keep your hands where I can see them.', lose: 'Sorry? You\'re *sorry*? Keep away from me and get on with it.', told: ok => ok ? 'They accept the apology, warily.' : 'They do not forgive the heroes.' };

export class Talk {
  lines: Line[] = []; thinking = false; over = false;

  constructor(readonly npc: Npc, private random: () => number = Math.random, private changed: () => void = () => {},
    /** The game's own dice and the reward, when there is a game around this conversation. */
    private game: { name?(hero: string): string; roll?(hero: string, skill: Skill, dc: number): Roll; paid?(): void; attacked?(): void } = {}) {}
  private called(h: string) { return this.game.name?.(h) ?? h[0].toUpperCase() + h.slice(1); }

  get story() { return this.npc.story; }
  open() {

    this.lines = []; this.thinking = false; this.over = false;
    const { grudge } = this.story; this.speak(grudge === 'angry' ? 'You. What do you want *now*?' : grudge === 'afraid' ? 'Please don\'t hurt me. What do you want?' : this.text(this.npc.greeting)); this.changed();
  }
  /** Walking away drops any answer still on its way, so nothing can change after the conversation ends. */
  close() { this.thinking = false; this.over = true; }

  /** What can be said now. With `any`, also what the talk hasn't led up to yet. */
  options(any = false): Option[] {
    if (this.over) return [];
    const s = this.story;
    return [...(s.grudge ? [SORRY] : []), ...this.npc.options].filter(o => !(s.grudge && o.check && o !== SORRY)).filter(o => (o.keep || !s.asked.includes(o.id)) && (any || !o.needs || s.asked.includes(o.needs))
      && (!o.when || o.when(s)) && (!o.check || !this.settled(o.check.goal)));
  }

  /** The lines that settle something: a job, a payment, a roll. Small talk is not among them. */
  binding(): Option[] { return this.options(true).filter(o => o.check || o.effect && !['none', 'end'].includes(o.effect)); }

  choose(id: string, hero: string, any = false) {
    const o = this.options(any).find(o => o.id === id);
    if (!o) return; this.thinking = false;
    this.hear(hero, o.text);
    if (!o.keep) this.story.asked.push(o.id);
    if (o.check) {
      const g = this.goal(o.check.goal)!, r = this.attempt(hero, o.check.goal, o.check.skill, g.dc);
      this.speak(r.success ? g.win : g.lose);
    } else this.speak(this.text(o.reply!));
    this.effect(o.effect ?? 'none'); this.changed();
  }

  private text(t: Text) { return typeof t === 'string' ? t : t(this.story); }
  private goal(id: string): Goal | undefined { return id === 'apologise' ? FORGIVE : this.npc.goals[id]; }
  private settled(goal: string) { return goal in this.story.tried || !!this.goal(goal)?.closed?.(this.story); }
  private hear(hero: string, text: string) {
    this.lines.push({ kind: 'player', name: this.called(hero), text });
  }
  /** Typed words. Somebody else answers them, if anyone is there. */
  ask(words: string, hero: string, waiting: boolean) { this.hear(hero, words); this.thinking = waiting; if (!waiting) this.lines.push({ kind: 'note', text: 'The Dungeon Master isn\'t here. The ready-made lines still work.' }); this.changed(); }
  reply(words: string) { this.thinking = false; this.speak(words); this.changed(); }
  giveUp() { this.thinking = false; this.lines.push({ kind: 'note', text: 'The Dungeon Master took too long to answer. The ready-made lines still work.' }); this.changed(); }
  private speak(text: string, narration = '') {
    if (narration) this.lines.push({ kind: 'note', text: narration });
    this.lines.push({ kind: 'npc', name: this.npc.name, text });
  }
  private attempt(hero: string, goal: string, skill: Skill, dc: number) {
    const roll = this.game.roll?.(hero, skill, dc) ?? rollCheck(hero, skill, dc, this.random), g = this.goal(goal);
    if (g) { this.story.tried[goal] = roll.success; if (roll.success) g.apply?.(this.story); }
    this.lines.push({ kind: 'roll', name: this.called(hero), roll });
    return roll;
  }
  private effect(e: Effect) {
    if (e === 'accept_job' && this.story.job === 'open') {
      this.story.job = 'accepted';
      this.lines.push({ kind: 'note', text: `Job accepted: ${this.story.pay} gold each when it's done.` });
    }
    if (e === 'finish' && this.story.job === 'accepted' && this.story.news) { this.lines.push({ kind: 'note', text: `The job is done. ${this.story.pay} gold each.` }); this.game.paid?.(); }
    if (e === 'end') this.over = true;
    if (e === 'attack' && this.game.attacked) { this.over = true; this.game.attacked(); }
  }
}
