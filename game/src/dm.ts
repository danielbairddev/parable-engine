/** Asks the local model for one move in a conversation. Whatever comes back is checked before the game uses it. */
import { SKILLS, type Skill } from './check';

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
export type Say = { action: 'say'; narration?: string; say: string; effect: 'none' | 'accept_job' | 'end' };
export type Ask = { action: 'check'; skill: Skill; dc: number; goal: string };
export type Move = Say | Ask;
export type Dm = (messages: Message[], goals: string[] | null, signal: AbortSignal) => Promise<Move>;

const EFFECTS = ['none', 'accept_job', 'end'];
const LIMIT = 25_000;
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const SAY = object({ action: { const: 'say' }, narration: { type: 'string' }, say: { type: 'string' }, effect: { enum: EFFECTS } });

/** Returns null for anything that is not a legal move. No goals means a check is not allowed now. */
export function readMove(text: unknown, goals: string[] | null): Move | null {
  let m: Record<string, unknown>;
  try { m = JSON.parse(String(text)); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  if (m.action === 'say' && typeof m.say === 'string' && EFFECTS.includes(m.effect as string)) {
    const tidy = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^"(.*)"$/, '$1');
    const say = tidy(m.say).slice(0, 600), narration = typeof m.narration === 'string' ? tidy(m.narration).slice(0, 300) : '';
    return say ? { action: 'say', narration, say, effect: m.effect as Say['effect'] } : null;
  }
  if (m.action === 'check' && goals?.includes(m.goal as string) && Object.hasOwn(SKILLS, String(m.skill)) && Number.isInteger(m.dc))
    return { action: 'check', skill: m.skill as Skill, goal: m.goal as string, dc: Math.max(5, Math.min(30, m.dc as number)) };
  return null;
}

let model: string | undefined;
async function call(path: string, signal: AbortSignal, body?: unknown) {
  const res = await fetch(`/dm${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal });
  if (!res.ok) throw new Error(`the model answered with error ${res.status}`);
  return res.json();
}

export const askQwen: Dm = async (messages, goals, signal) => {
  const stop = AbortSignal.any([signal, AbortSignal.timeout(LIMIT)]);
  model ??= (await call('/models', stop)).data[0].id as string;
  const schema = goals ? { oneOf: [object({ action: { const: 'check' }, goal: { enum: goals }, skill: { enum: Object.keys(SKILLS) }, dc: { type: 'integer' } }), SAY] } : SAY;
  for (let i = 0; i < 2; i++) {
    const r = await call('/chat/completions', stop, {
      model, messages, stream: false, temperature: 0.3 + i * 0.3, max_tokens: 220, chat_template_kwargs: { enable_thinking: false },
      response_format: { type: 'json_schema', json_schema: { name: 'move', strict: true, schema } },
    });
    const move = readMove(r.choices?.[0]?.message?.content, goals);
    // Small models sometimes copy an earlier answer. Ask again, a little more freely.
    const copied = move?.action === 'say' && messages.some(m => m.role === 'assistant' && m.content.includes(JSON.stringify(move.say)));
    if (move && (!copied || i)) return move;
  }
  throw new Error('the model gave no usable answer');
};
