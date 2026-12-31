/** Asks the local model for one move in a conversation. Whatever comes back is checked before the game uses it. */
import { SKILLS, type Skill } from './check';

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
export type Say = { action: 'say'; narration?: string; say: string; effect: 'none' | 'accept_job' | 'finish' | 'end' | 'attack' };
export type Ask = { action: 'check'; skill: Skill; dc: number; goal: string };
export type Move = Say | Ask;
export type Dm = (messages: Message[], goals: string[] | null, signal: AbortSignal) => Promise<Move>;

const EFFECTS = ['none', 'accept_job', 'finish', 'end', 'attack'];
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

/** The last few questions and answers, so a problem report can show what the model was asked. */
export const exchanges: { at: number; ms: number; asked: Message[]; answer: string }[] = [];
let name: string | undefined, line: Promise<unknown> = Promise.resolve(), waiting = 0, background: AbortController | null = null;
/** What the page shows about the model: null until the first answer. */
export const status = { online: null as boolean | null, busy: () => waiting > 0, changed: () => {} };
const mark = (online: boolean) => { if (status.online !== online) { status.online = online; } status.changed(); };
async function call(path: string, signal: AbortSignal, body?: unknown) {
  const res = await fetch(`/dm${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal });
  if (!res.ok) throw new Error(`the model answered with error ${res.status}`);
  return res.json();
}
/** Is anyone there? */
export async function ping() { try { name = (await call('/models', AbortSignal.timeout(6000))).data[0].id as string; mark(true); } catch { mark(false); } return !!status.online; }

/** One question to the model. Questions wait their turn, because the desktop answers one at a time. Idle ones give up instead. */
export async function model(messages: Message[], schema: unknown, o: { signal: AbortSignal; tokens: number; heat?: number; idle?: boolean; /** Waits its turn without sending background work away, and stays out of problem reports. For the AI player. */ patient?: boolean; limit?: number }): Promise<unknown> {
  if (o.idle && (waiting || status.online === false)) throw new Error('busy');
  // The player never waits for small talk or homework: a real question sends background work away.
  if (!o.idle && !o.patient) background?.abort(); const mine = o.idle ? background = new AbortController() : null, signal = mine ? AbortSignal.any([o.signal, mine.signal]) : o.signal;
  waiting++; status.changed(); const before = line; let free = () => {}; line = new Promise<void>(r => { free = r; });
  try {
    await before; signal.throwIfAborted();
    const began = Date.now(), keep = (answer: string) => { if (o.patient) return; exchanges.push({ at: began, ms: Date.now() - began, asked: messages, answer }); if (exchanges.length > 12) exchanges.shift(); };
    const stop = AbortSignal.any([signal, AbortSignal.timeout(o.limit ?? LIMIT)]);
    try {
      name ??= (await call('/models', stop)).data[0].id as string;
      const r = await call('/chat/completions', stop, { model: name, messages, stream: false, temperature: o.heat ?? 0.6, max_tokens: o.tokens, chat_template_kwargs: { enable_thinking: false }, response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } } });
      mark(true); const said = String(r.choices?.[0]?.message?.content); keep(said); return JSON.parse(said);
    } catch (e) { if (!(e instanceof SyntaxError)) keep(`(no answer: ${e})`); if (!signal.aborted && !(e instanceof SyntaxError)) mark(false); throw e; }
  } finally { if (background === mine && mine) background = null; waiting--; free(); status.changed(); }
}

export const askQwen: Dm = async (messages, goals, signal) => {
  const schema = goals ? { oneOf: [object({ action: { const: 'check' }, goal: { enum: goals }, skill: { enum: Object.keys(SKILLS) }, dc: { type: 'integer' } }), SAY] } : SAY;
  for (let i = 0; i < 2; i++) {
    let answer: unknown; try { answer = await model(messages, schema, { signal, tokens: 220, heat: 0.3 + i * 0.3 }); } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
    const move = readMove(JSON.stringify(answer), goals);
    // Small models sometimes copy an earlier answer. Ask again, a little more freely.
    const copied = move?.action === 'say' && messages.some(m => m.role === 'assistant' && m.content.includes(JSON.stringify(move.say)));
    if (move && (!copied || i)) return move;
  }
  throw new Error('the model gave no usable answer');
};
