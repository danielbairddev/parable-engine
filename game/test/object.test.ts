import { afterEach, expect, it, vi } from 'vitest';
import { judge, ROUNDS, type Dispute } from '../src/master';

afterEach(() => vi.unstubAllGlobals());
const answer = (o: unknown) => { const sent: any[] = []; vi.stubGlobal('fetch', async (url: string, q?: RequestInit) => { if (q?.body) sent.push(JSON.parse(String(q.body))); return new Response(JSON.stringify(String(url).endsWith('/models') ? { data: [{ id: 'm' }] } : { choices: [{ message: { content: JSON.stringify(o) }, finish_reason: 'stop' }] })); }); return sent; };
const no = { kind: 'object', firm: 'no', words: 'You have no wings.' }, ask = (about: Dispute | null = null) => judge('F', 'Fighter', 'I flap harder', {}, new AbortController().signal, about);

it('lets the dungeon master push back, and hears the whole argument', async () => {
  const sent = answer(no); expect(await ask()).toMatchObject(no); const about: Dispute = { typed: 'I fly up', firm: 'no', said: [{ who: 'DM', text: 'You have no wings.' }] }; await ask(about);
  const text = JSON.stringify(sent.at(-1).messages); expect(text).toContain('PLAN I fly up'); expect(text).toContain('YOU SAID You have no wings.');
});
it('makes it decide in the end', async () => {
  const sent = answer(no), about: Dispute = { typed: 'I fly up', firm: 'no', said: Array.from({ length: ROUNDS }, () => ({ who: 'DM' as const, text: 'No.' })) }; await expect(ask(about)).rejects.toThrow(); expect(JSON.stringify(sent.at(-1).response_format)).not.toContain('"object"},"firm"');
});
