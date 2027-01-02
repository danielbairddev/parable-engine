import { taproom } from './taproom'
import type { Maker } from './protocol'

/** An adventure, and the file in local/ its game is kept in. Every adventure has a save of its own, so switching loses nothing. */
export interface Campaign { name: string; make: Maker; save: string }
type Modules = Record<string, Record<string, unknown>>
// Private folders that Git ignores: one adventure in src/campaign, and any number of others in src/campaigns/<name>.
const found = import.meta.glob(['../src/campaign/story.ts', '../src/campaigns/*/story.ts'], { eager: true }) as Modules
const maker = (m: Record<string, unknown> | undefined) => Object.values(m ?? {}).find(x => typeof x === 'function') as Maker | undefined

/** Picks by name. Without one it is the adventure in src/campaign, or the sample inn if there is none. */
export function choose(name = process.env.PARABLE_CAMPAIGN ?? '', sample = process.env.PARABLE_SAMPLE === '1', modules: Modules = found): Campaign {
  const inn = { name: 'sample', make: taproom, save: 'sample.json' }
  if (sample || name === 'sample') return inn
  const main = maker(Object.entries(modules).find(([path]) => path.endsWith('/campaign/story.ts'))?.[1])
  if (!name || name === 'campaign') return main ? { name: 'campaign', make: main, save: 'campaign.json' } : inn
  const others = Object.entries(modules).flatMap(([path, m]) => { const n = path.match(/\/campaigns\/([^/]+)\/story\.ts$/)?.[1]; return n ? [[n, m] as const] : [] })
  const make = maker(others.find(([n]) => n === name)?.[1])
  if (!make) throw new Error(`There is no campaign "${name}" in src/campaigns. ${others.length ? `There is: ${others.map(([n]) => n).join(', ')}` : 'The folder is empty.'}`)
  return { name, make, save: `campaign-${name}.json` }
}
