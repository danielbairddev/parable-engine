/**
 * Putting right what is broken, by hand: a hole in a wall is filled in, a smashed door hangs again. It takes ten minutes, so never in a fight.
 * A wall closed this way is part of the map from then on, for everybody, and can be knocked open again.
 */
import { apply } from '../../rules-engine/src/index';
import { beyond, between, type Dir } from './build';
import type { Game, Thing } from './game';
import type { Item } from './objects';
import { centre, dist, type Pt } from './world';

const SIDES: Dir[] = ['n', 'e', 's', 'w'], SPENT = 600, WALL = /\b(holes?|gaps?|openings?|breach(?:es)?|walls?)\b/i;
/** An opening between two rooms, or one that was filled in, and the squares on both sides of it. */
interface Breach { key: string; at: Pt; sides: Pt[]; /** What hangs there or is told about it, and goes when it is closed. */ prop?: Item; thing?: Thing }

export class Repairs {
  constructor(private game: Game) {}
  private room(p: Pt) { return this.game.roomAt(centre(p.x, p.y)); }
  private breach(p: Pt, side: Dir): Breach { const q = beyond(p, side), across = side === 'n' || side === 's'; return { key: between(p, side), at: { x: Math.max(p.x, q.x) + (across ? 0.5 : 0), y: Math.max(p.y, q.y) + (across ? 0 : 0.5) }, sides: [p, q] }; }
  /** The nearest opening in a wall of this room. One that is drawn or told about comes before a plain gap with wall on both sides. */
  private hole(): Breach | undefined {
    const g = this.game, edges = g.state.board.edges ?? {}, here = g.room, open = (p: Pt) => SIDES.map(s => this.breach(p, s)).find(b => !edges[b.key] && this.room(b.sides[0]) && this.room(b.sides[1]) && this.room(b.sides[0]) !== this.room(b.sides[1]));
    const near = <T extends { at: Pt }>(l: T[]) => l.filter(b => dist(b.at, g.leader) < 12).sort((a, b) => dist(a.at, g.leader) - dist(b.at, g.leader))[0];
    const drawn = near(g.objects.list().filter(o => /^hole\b/i.test(o.kind.name) && !o.broken).flatMap(o => { const b = o.squares.flatMap(s => open(s) ?? [])[0]; return b?.sides.some(p => this.room(p) === here) ? [{ ...b, prop: o }] : []; }));
    const told = drawn ?? near(g.told().filter(t => !t.leads && /\b(hole|gap|breach|opening)\b/i.test(`${t.label} ${t.also ?? ''}`)).flatMap(t => t.at.flatMap(s => open(s) ?? []).slice(0, 1)));
    const plain = told ?? near(this.squares(here).flatMap(p => SIDES.map(s => this.breach(p, s)).filter(b => !edges[b.key] && this.room(b.sides[1]) && this.room(b.sides[1]) !== here && this.flanks(b.key).every(k => edges[k]))));
    return plain && { ...plain, thing: g.story.things.find(t => !t.leads && /\b(hole|gap|breach|opening)\b/i.test(`${t.label} ${t.also ?? ''}`) && t.at.some(p => plain.sides.some(s => s.x === p.x && s.y === p.y))) };
  }
  private squares(room: string | null): Pt[] { const m = this.game.story.map; return m.rooms.flatMap((r, i) => r && r === room ? [{ x: i % m.w, y: Math.floor(i / m.w) }] : []); }
  private flanks(key: string) { const [d, at] = key.split(':'), [x, y] = at.split(',').map(Number); return d === 'h' ? [`h:${x - 1},${y}`, `h:${x + 1},${y}`] : [`v:${x},${y - 1}`, `v:${x},${y + 1}`]; }
  private no() { const g = this.game; return g.fighting ? 'That takes longer than a fight leaves you' : g.acting || g.scene || g.over ? 'Not now' : null; }
  /** Ten minutes of work have gone by. */
  private pass() { const g = this.game, r = apply(g.state, { type: 'wait', actor: g.leader.id, seconds: SPENT }); if (r.ok) g.state = r.state; g.sync(); g.heard('drag'); }

  /** Repairs what the words are about. Returns why not, null, or undefined when nothing like it here needs it. */
  repair(words: string, who?: string): string | null | undefined {
    const g = this.game, o = g.objects.find(words), hole = WALL.test(words) ? this.hole() : undefined, worn = o && !/^hole\b/i.test(o.kind.name) && (o.broken || o.hp < o.max || o.scorched) && !o.burning && !o.kind.grime ? o : undefined; if (!hole && !worn) return undefined;
    const no = this.no(); if (no) return no; if (who) { const i = g.party.findIndex(b => b.id === who); if (i < 0 || g.party[i].down) return `${g.name(who)} can't do that now`; if (g.party[i] !== g.leader) g.world.setLeader(i); }
    if (!hole) return g.hands.act(worn!, `sets to work on ${g.objects.the(worn!.id)}`, () => { const why = g.built.mend([worn!.id]); if (why) return g.say('info', `${why[0].toUpperCase()}${why.slice(1)}.`); this.pass(); g.say('good', `${g.objects.says(worn!.id, 'is', 'are')} as good as new, after ten minutes' work.`); g.checkpoint(); });
    return g.hands.act({ at: hole.at }, 'sets to work on the hole in the wall', by => this.fill(hole, by), { sides: this.stands(hole) });
  }
  private stands(b: Breach) { const g = this.game, all = b.sides.filter(p => g.world.open(p.x, p.y)), mine = all.filter(p => this.room(p) === g.room); return mine.length ? mine : all; }
  private fill(b: Breach, by: string) {
    const g = this.game, here = g.leader, mine = this.room(here), cut = g.party.filter(p => this.room(p) !== mine); if (g.state.board.edges?.[b.key]) return;
    // Nobody is walled in on the far side, unless they are somebody else's business.
    if (cut.length) { const at = { x: Math.floor(here.x), y: Math.floor(here.y) }; g.move([at, ...g.world.beside(at.x, at.y).filter(p => this.room(p) === mine)], here.dir); }
    g.built.seal(b.key, b.thing?.id, b.prop); this.pass(); g.say('good', 'Stone by stone the hole closes. After ten minutes there is a wall again.'); g.observe('object', { id: b.thing?.id ?? b.key, name: 'Hole in the wall', mended: true, by }); g.witness(2, `${g.name(by)} fills in the hole in the wall.`); g.checkpoint();
  }

  /** Knocks a wall open again that was filled in before. */
  reopen(): string | null | undefined {
    const g = this.game, b = g.built.sealed().flatMap(key => this.squares(g.room).flatMap(p => SIDES.map(s => this.breach(p, s)).filter(b => b.key === key))).sort((a, b) => dist(a.at, g.leader) - dist(b.at, g.leader))[0]; if (!b) return undefined;
    return this.no() ?? g.hands.act({ at: b.at }, 'pulls the stones out of the wall again', by => { if (!g.built.unseal(b.key)) return; this.pass(); g.say('info', 'After ten minutes the hole in the wall is open again.'); g.observe('object', { id: b.key, name: 'Hole in the wall', broken: true, by }); g.checkpoint(); }, { sides: this.stands(b) });
  }
  /** What could be repaired here, for whoever asked for something else. */
  offer() { const g = this.game, l = g.objects.list(g.room).filter(o => !o.kind.grime && (o.broken || o.hp < o.max)).map(o => o.id); return [...(this.hole() ? ['hole in the wall'] : []), ...l].join(', ') || 'nothing'; }
}

const VERB = '(?:repairs?|fix(?:es)?|mends?|patch(?:es)?(?: up)?|fills?(?: in| up)?|bricks? up|walls? up|boards? up|clos(?:e|es) up|plugs?|rebuilds?|seals?(?: up| off)?)';
const STUFF = /\b(stones?|bricks?|rubble|rocks?|mortar|tools?|hammers?|planks?|boards?|wood|debris|clay|mud|nails|whatever)\b/;
/** What somebody wants to repair or to knock open again, in the player's own words. Whatever goes beyond that is for the dungeon master. */
export function craft(text: string, party: { id: string; name: string }[]): { who?: string; what: string; open?: boolean } | undefined {
  const line = text.trim().toLowerCase().replace(/[\s.!?]+$/, '').replace(/^i'll /, 'i '), safe = (n: string) => n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), subject = `(i|we|let's|the party|everyone|everybody${party.map(b => `|(?:the )?(?:${safe(b.id)}|${safe(b.name)})`).join('')})`;
  const start = `^(?:(?:can|could|may|shall) )?(?:${subject},? )?(?:(?:all|can|will|want to|wants to|would like to|try to|tries to|now|then|carefully|just|please|go and|goes and) )*`, tools = '(?:(?:picks? up|takes?|grabs?|gets?|uses?) (?:[^,]*?\\b(?:tools?|hammers?|picks?|stones?|bricks?|rocks?|rubble)\\b[^,]*?)(?:,| and| to)+ (?:then )?)?';
  const who = (m: RegExpExecArray) => { const id = party.find(b => [b.id, b.name.toLowerCase()].includes(m[1]?.replace(/^the /, '')))?.id; return id ? { who: id } : {}; };
  const again = new RegExp(`${start}(?:re-?opens?|(?:breaks?|knocks?|digs?|smash(?:es)?|tears?|opens?|pulls?)(?: (?:open|down|through|out|up))?) (?:(?:the|a|an|our|that|this|new|filled|filled-in|bricked|bricked-up|repaired|patched|up|in) )*(?:holes?|gap|opening|walls?|stones)(?: (?:in|of|out of) the wall)?(?: (?:again|open|down))*$`).exec(line); if (again) return { ...who(again), what: 'hole', open: true };
  const m = new RegExp(`${start}${tools}${VERB} (.+)$`).exec(line); if (!m) return undefined; const [what, how = '', rest = ''] = m[2].split(/,? \b(filling|closing|using|with|by|so|until)\b/);
  return /\b(and|then)\b/.test(m[2]) || (how === 'with' || how === 'using') && !STUFF.test(rest) ? undefined : { ...who(m), what };
}
