/**
 * The prelude is part of building a campaign, not of playing it: the dungeon master works out what sort of day it is, writes and rehearses a
 * routine for everyone, and writes what they talk about. `npm run prelude` does that once and saves it with the campaign. The game only loads it.
 */
import type { Dialogue } from './chatter';
import type { Game } from './game';
import { script, stage } from './master';

export interface Prelude { /** What it was made for. If this no longer matches, the campaign changed since. */ of: string; made: string; day: string; chats: Dialogue[]; routines: Record<string, { wish: string; source: string }> }
/** A short fingerprint of the people and places a prelude is written for. */
export function fingerprint(g: Game): string {
  const s = JSON.stringify([g.story.title, (g.story.places ?? []).map(p => [p.id, p.x, p.y]), Object.entries(g.story.people).map(([k, p]) => [k, p.role]).sort()]); let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(36);
}
export async function buildPrelude(g: Game, say: (what: string) => void, signal: AbortSignal): Promise<Prelude> {
  const people = g.world.npcs.filter(n => !n.guest), life = g.life!; say('Deciding what sort of day it is');
  const s = await stage(g.story.facts(), people.map(n => `${n.id} = ${n.name}, ${g.story.people[n.id]?.role ?? 'a resident'}`).join('\n'), people.map(n => n.id), signal); say(s.day);
  const out: Prelude = { of: fingerprint(g), made: new Date().toISOString().slice(0, 10), day: s.day, chats: s.chats.map((c, i) => ({ id: `prelude${i}`, lines: c.lines.map((l, k) => [k % 2 ? c.b : c.a, l]) })), routines: {} };
  for (const p of s.plans) { say(`${p.who}: ${p.wish}`); let source = ''; const r = await life.rewrite(p.who, p.wish, async (m, sig) => source = await script(m, sig, false), signal).catch(e => ({ ok: false, said: String(e) })); say(`  ${r.said}`); if (r.ok) out.routines[p.who] = { wish: p.wish, source: life.source(p.who) ?? source }; }
  return out;
}
