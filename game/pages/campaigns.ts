/** Finds every adventure in this folder, and opens it without a table, a save or a dungeon master. */
import { taproom } from '../host/taproom'
import { Game, type Story } from '../src/game'
import { plain, type Guide } from './guide'

type Module = Record<string, unknown>
const stories = import.meta.glob<Module>(['../src/campaign/story.ts', '../src/campaigns/*/story.ts']), guides = import.meta.glob<{ guide: Guide }>(['../src/campaign/guide.ts', '../src/campaigns/*/guide.ts'])
const added = import.meta.glob<string>(['../src/campaign/ADDED.md', '../src/campaigns/*/ADDED.md'], { query: '?raw', import: 'default' })

export interface Opened { id: string; game: Game; guide: Guide; /** What the adventure has that its book doesn't, as Markdown. */ added: string }
const folders = Object.fromEntries(Object.keys(stories).map(p => [/campaigns\/([^/]+)/.exec(p)?.[1] ?? 'campaign', p.replace(/story\.ts$/, '')]));
/** Those with a guide come first. */
export const campaigns = [...Object.keys(folders).sort((a, b) => Number(`${folders[b]}guide.ts` in guides) - Number(`${folders[a]}guide.ts` in guides) || a.localeCompare(b)), 'sample'];

export async function open(id: string): Promise<Opened> {
  const at = folders[id]; if (!at && id !== 'sample') throw new Error(`There is no campaign called "${id}".`);
  const story = at ? Object.values(await stories[`${at}story.ts`]()).find(x => typeof x === 'function') as (g: Game) => Story : taproom, game = new Game(story, 1);
  game.flags.everything = true; game.scene = null;
  return { id, game, guide: (await guides[`${at}guide.ts`]?.())?.guide ?? plain(game), added: await added[`${at}ADDED.md`]?.() ?? '' };
}
