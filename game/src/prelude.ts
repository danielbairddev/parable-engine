import type { Game } from './game';
export function fingerprint(g: Game): string {
  const s = JSON.stringify([g.story.title, (g.story.places ?? []).map(p => [p.id, p.x, p.y]), Object.entries(g.story.people).map(([k, p]) => [k, p.role]).sort()]); let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(36);
}
