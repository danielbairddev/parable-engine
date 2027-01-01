/** Turns a few words from the dungeon master into somebody the party can talk to and, if it comes to that, fight. */
import type { MonsterData } from '../../rules-engine/src/index';
import type { Guest, Made } from './town';
const FACES: Record<string, number> = { warden: 16, farmer: 17, carter: 18, pedlar: 19, worker_a: 5, worker_b: 6, worker_c: 7, worker_d: 8, giant_rat: 9, giant_rat_small: 9, giant_centipede: 10, giant_centipede_small: 10, fire_spider: 11, rat: 12 };
export function stranger(id: string, m: Made): Guest {
  return { name: m.name, sprite: m.look, face: m.face ?? FACES[m.look] ?? m.look, role: m.role, nerve: 'steady', hello: m.hello, stats: m.stats, voice: {
    id, name: m.name, story: m.deal ?? { job: 'open', pay: 0, asked: [], tried: {} }, goals: {}, greeting: m.hello || 'Yes?', facts: () => `${m.name} is ${m.role}.`,
    prompt: '',
    options: [{ id: 'who', text: 'Who are you?', reply: `${m.name}. ${m.hello || 'What of it?'}` }, { id: 'bye', text: 'We\'ll leave you to it.', keep: true, effect: 'end', reply: 'Hm.' }] } };
}
