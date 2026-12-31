/** Residents talking to each other. The party overhears what it is close enough to hear, and only sees that people are talking from further off. */
import type { Game } from './game';
import { centre, dist, square, type Npc } from './world';

export interface Dialogue { id: string; lines: [who: string, says: string][] }
interface Now { d: Dialogue; who: Npc[]; i: number; left: number; gather: boolean }

const luck = (text: string, i: number) => { let h = 2166136261 ^ i * 7919; for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
/** Which words get through. The same words always come through first, so walking closer fills in the gaps. A null is a word nobody could make out. */
export function audible(text: string, clear: number): (string | null)[] {
  const all = text.split(/\s+/).filter(Boolean); if (clear >= 1) return all;
  // From far away not even the length of the sentence shows.
  const some = all.slice(0, Math.max(3, Math.min(6, Math.ceil(all.length / 2)), Math.ceil(all.length * clear * 1.4))); return some.map((w, i) => luck(text, i) < (clear - 0.12) * 0.95 ? w : null);
}

export class Chatter {
  private now: Now | null = null; private wait = 7; private told: string[] = []; private fresh: Dialogue | null = null; private asking = false;
  /** Set by the page: asks the dungeon master for something new to talk about. */
  write: ((a: Npc, b: Npc) => Promise<Dialogue | null>) | null = null;
  constructor(private game: Game) {}

  get talking() { return this.now?.who.map(n => n.id) ?? []; }
  private free(n: Npc) { const W = this.game.world; return !n.down && W.partner !== n && !this.game.town.busy(n.id) && W.npcs.includes(n) && this.game.roomAt(n) === this.game.room; }
  private stop(pause = 9 + this.game.random() * 14) { this.now = null; this.wait = pause; }
  tick(dt: number) {
    const g = this.game, c = this.now;
    if (!g.life?.chatty) { if (c) this.stop(); return; }
    if (!c) { if ((this.wait -= dt) <= 0) this.begin(); return; }
    if (!c.who.every(n => this.free(n))) return this.stop();
    c.left -= dt;
    if (c.gather) { if (c.who.every(n => dist(n, c.who[1]) < 2.3) && !c.who[0].path.length) { c.gather = false; c.left = 0.5; } else if (c.left <= 0) this.stop(3); return; }
    if (c.left > 0) return; const line = c.d.lines[c.i++]; if (!line) return this.stop();
    const who = c.who.find(n => n.id === line[0])!, other = c.who.find(n => n !== who)!;
    for (const n of c.who) { const to = n === who ? other : who; g.world.face(n, to.x - n.x, to.y - n.y); }
    g.bubble(who.id, line[1]); c.left = 1.5 + line[1].length * 0.055;
  }
  /** Keeps the people in a conversation together. True means their own routine waits. */
  holds(n: Npc, dt: number): boolean {
    const c = this.now; if (!c || !c.who.includes(n)) return false; const W = this.game.world;
    if (!c.gather || n === c.who[1]) { const at = square(n); if (W.keepClear(at.x, at.y)) return false; n.path = []; return true; }
    if (!n.path.length && dist(n, c.who[1]) >= 2.3) {
      const to = square(c.who[1]), spots = W.beside(to.x, to.y).filter(p => !W.keepClear(p.x, p.y) && ![...W.party, ...W.npcs].some(o => o !== n && dist(o, centre(p.x, p.y)) < 0.8));
      const ways = spots.map(p => W.route(n, centre(p.x, p.y))).filter(r => r !== null).sort((a, b) => a.length - b.length); if (!ways.length) { this.stop(4); return false; } n.path = ways[0];
    }
    W.walk(n, 1.6, dt); return true;
  }
  /** Starts one now, for example for a test. Returns false when nobody is free. */
  begin(): boolean {
    const g = this.game, here = g.world.npcs.filter(n => this.free(n)), ids = new Set(here.map(n => n.id)), fits = (d: Dialogue) => d.lines.every(([w]) => ids.has(w)); this.wait = 6;
    if (here.length < 2) return false;
    const ready = (g.story.chats?.() ?? []).filter(d => fits(d) && !this.told.includes(d.id)), own = this.fresh && fits(this.fresh) ? this.fresh : null; this.fresh = null;
    const d = own ?? ready[Math.floor(g.random() * ready.length)]; this.ask(here); if (!d) { this.told.splice(0, 3); return false; }
    const who = [...new Set(d.lines.map(([w]) => w))].map(id => here.find(n => n.id === id)!); if (who.length !== 2) return false;
    this.told.push(d.id); if (this.told.length > 9) this.told.shift(); this.now = { d, who, i: 0, left: 14, gather: true }; return true;
  }
  private ask(here: Npc[]) {
    if (!this.write || this.asking) return; const a = here[Math.floor(this.game.random() * here.length)], b = here.filter(n => n !== a).sort((p, q) => dist(a, p) - dist(a, q))[0]; if (!a || !b) return;
    this.asking = true; this.write(a, b).then(d => { this.fresh = d; }, () => {}).finally(() => { this.asking = false; });
  }
}
