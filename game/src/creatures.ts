/** Which creatures the rules know, by whatever name somebody calls them, and where there is room for one. */
import { monsters, type MonsterData, type Point } from '../../rules-engine/src/index';
import type { Game } from './game';

/** Creatures whose picture goes by a plainer name. */
const PICTURES: Record<string, string> = { mastiff: 'dog', riding_horse: 'horse', poisonous_snake: 'snake', giant_poisonous_snake: 'giant_snake', giant_weasel: 'weasel', swarm_of_insects: 'insect_swarm', scout: 'ranger', warhorse_skeleton: 'skeletal_horse' };
export const pictureOf = (own: string) => PICTURES[own] ?? own;
const flat = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const names = new Map<string, string>(); for (const [k, m] of Object.entries(monsters)) { names.set(flat(k), k); if (!names.has(flat(m.name))) names.set(flat(m.name), k); }
/** The rules' own key for a creature: "Dire wolves", "dire_wolf" and "direwolf" are all the same one. */
export function creature(said: string): string | undefined { const s = flat(said); return [s, s.replace(/ves$/, 'f'), s.replace(/ies$/, 'y'), s.replace(/es$/, ''), s.replace(/s$/, '')].map(n => names.get(n)).find(k => k); }
/** What somebody with this look fights like, when nobody said. */
export const statsFor = (look: string): MonsterData | undefined => { const k = creature(look.replace(/_small$/, '')); return k ? monsters[k] : undefined; };
/** Every creature once, by the name to call it. */
export const CREATURES = [...new Map(Object.entries(monsters).map(([k, m]) => [m, k.replace(/([A-Z])/g, '_$1').toLowerCase()] as const)).values()].sort();
const body = (big: boolean) => big ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
export const squaresOf = (p: Point, big: boolean) => body(big).map(([x, y]) => `${p.x + x},${p.y + y}`);
/** Whether it can stand here. A large creature takes two squares by two, with no wall between them. */
export const fits = (g: Game, p: Point, big: boolean, taken: Set<string>) => body(big).every(([x, y]) => g.world.open(p.x + x, p.y + y) && !taken.has(`${p.x + x},${p.y + y}`))
  && (!big || g.world.crosses(p.x, p.y, p.x + 1, p.y) && g.world.crosses(p.x, p.y, p.x, p.y + 1) && g.world.crosses(p.x + 1, p.y, p.x + 1, p.y + 1) && g.world.crosses(p.x, p.y + 1, p.x + 1, p.y + 1));
