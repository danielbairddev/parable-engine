import { afterEach, expect, test, vi } from 'vitest';
import { colour, judge, wish } from '../src/master';

const signal = new AbortController().signal;
/** Stands in for the model and answers with this text. */
const answer = (content: unknown) => { const f = vi.fn(async (url: string) => ({ ok: true, json: async () => url.endsWith('/models') ? { data: [{ id: 'm' }] } : { choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] } })); vi.stubGlobal('fetch', f); return f; };
afterEach(() => vi.unstubAllGlobals());
const ask = (typed = 'I look around') => judge('A room.', 'Rogue', typed, { hatch: 'the hatch' }, signal);

test('only things that are really there can be used', async () => {
  answer({ kind: 'use', id: 'hatch' }); expect(await ask('I open the hatch')).toEqual({ kind: 'use', id: 'hatch', stir: 0 });
  answer({ kind: 'use', id: 'treasure' }); await expect(ask()).rejects.toThrow();
});
test('a doubtful match needs a second look', async () => {
  answer({ kind: 'use', id: 'hatch', same: true }); expect(await ask('I go down')).toMatchObject({ kind: 'use', id: 'hatch' });
  answer({ kind: 'use', id: 'hatch', same: false }); await expect(ask('I pour my drink on the floor')).rejects.toThrow();
});
test('a check needs a real skill, and its difficulty is kept in range', async () => {
  answer({ kind: 'check', stat: 'stealth', dc: 90, words: 'You creep.' }); expect(await ask()).toMatchObject({ stat: 'stealth', dc: 25 });
  answer({ kind: 'check', stat: 'constructor', dc: 10, words: 'x' }); await expect(ask()).rejects.toThrow();
});
test('nonsense from the model never gets through', async () => {
  for (const bad of ['', 'hello', '{"kind":"tell","words":""}', '{"kind":"give","gold":900}']) { answer(bad); await expect(ask(), bad).rejects.toThrow(); }
});
test('long or badly spaced text is tidied', async () => { answer({ words: `"The  blade\n sings. ${'x'.repeat(500)}"` }); const s = await colour('hit', signal); expect(s.length).toBeLessThanOrEqual(220); expect(s).toMatch(/^"?The blade sings\./); });
test('a wish becomes at most six commands', async () => { answer({ commands: ['heal all', 7, 'a', 'b', 'c', 'd', 'e', 'f'] }); const r = await wish('heal', 'state', 'heal us', signal); expect(r.length).toBeLessThanOrEqual(6); expect(r[0]).toBe('heal all'); expect(r.every(c => typeof c === 'string')).toBe(true); });
