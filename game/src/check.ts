/** Ability checks for conversations. The rules engine takes this over once it is connected. */
export const SKILLS = {
  persuasion: 'cha', deception: 'cha', intimidation: 'cha', performance: 'cha', insight: 'wis', perception: 'wis',
  sleight_of_hand: 'dex', stealth: 'dex', arcana: 'int', history: 'int', athletics: 'str',
} as const;
export type Skill = keyof typeof SKILLS;
type Ability = (typeof SKILLS)[Skill];
interface Hero { scores: Record<Ability, number>; trained: Partial<Record<Skill, 1 | 2>>; lucky?: boolean }

/** Scores match rules-engine/TASK.md. 1 = proficient, 2 = expertise, at the level 1 bonus of +2. */
export const HEROES: Record<string, Hero> = {
  fighter: { scores: { str: 16, dex: 13, int: 9, wis: 14, cha: 11 }, trained: { intimidation: 1, athletics: 1 } },
  wizard: { scores: { str: 8, dex: 16, int: 16, wis: 12, cha: 10 }, trained: { arcana: 1, history: 1, perception: 1 } },
  rogue: { scores: { str: 8, dex: 17, int: 12, wis: 10, cha: 15 }, trained: { stealth: 2, perception: 2, deception: 1, sleight_of_hand: 1 }, lucky: true },
  cleric: { scores: { str: 14, dex: 8, int: 10, wis: 16, cha: 12 }, trained: { insight: 1, persuasion: 1 } },
};

export interface Roll { skill: Skill; die: number; bonus: number; total: number; dc: number; success: boolean; rerolled: boolean }

export const bonus = (hero: string, skill: Skill) => {
  const h = HEROES[hero];
  return Math.floor((h.scores[SKILLS[skill]] - 10) / 2) + 2 * (h.trained[skill] ?? 0);
};
export function rollCheck(hero: string, skill: Skill, dc: number, random: () => number): Roll {
  const d20 = () => 1 + Math.floor(random() * 20);
  let die = d20();
  const rerolled = die === 1 && !!HEROES[hero].lucky; // Halfling luck: reroll a 1 once and keep the new roll.
  if (rerolled) die = d20();
  const total = die + bonus(hero, skill);
  return { skill, die, bonus: bonus(hero, skill), total, dc, success: total >= dc, rerolled };
}
