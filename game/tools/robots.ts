/** `npm run robot -- 12 300` sends twelve of them out for three hundred moves each. `npm run robot -- 1 300 7` repeats number 7. */
import { outing, type Finding } from './robot'
import { taproom } from '../host/taproom'
import type { Maker } from '../host/protocol'

const found = import.meta.glob('../src/campaign/story.ts', { eager: true }) as Record<string, Record<string, Maker>>
const campaign = Object.values(Object.values(found)[0] ?? {}).find(x => typeof x === 'function'), make = process.env.PARABLE_SAMPLE === '1' || !campaign ? taproom : campaign
const [many, moves, first] = [12, 300, 1].map((n, i) => Number(process.argv.slice(2).filter(a => /^\d+$/.test(a))[i] ?? n))
const seen = new Map<string, Finding & { times: number }>(), rooms = new Set<string>(), fights = new Set<string>(), refused: Record<string, number> = {}, starts = [undefined, ...(process.env.ROBOT_START?.split(',') ?? [])]
let ends = 0
for (let i = 0; i < many; i++) {
  const o = await outing(make, first + i, moves, { start: starts[(first + i) % starts.length] })
  for (const f of o.findings) { const k = f.what.replace(/\d+/g, '#'), was = seen.get(k); if (was) was.times++; else seen.set(k, { ...f, times: 1 }) }
  o.rooms.forEach(r => rooms.add(r)); o.fights.forEach(f => fights.add(f)); ends += o.ends
  for (const [k, n] of Object.entries(o.refused)) refused[k] = (refused[k] ?? 0) + n
}
console.log(`${many} outings of ${moves} moves. Rooms: ${[...rooms].join(', ')}. Fights: ${[...fights].join(', ') || 'none'}. Defeats: ${ends}.`)
if (process.argv.includes('--refused')) console.log(Object.entries(refused).sort((a, b) => b[1] - a[1]).map(([k, n]) => `  ${n} × ${k}`).join('\n'))
console.log(seen.size ? [...seen.values()].sort((a, b) => b.times - a.times).map(f => `- ${f.what}\n    ${f.times} of ${many} outings. First: number ${f.seed}, move ${f.move}, in ${f.room}, after ${f.after}`).join('\n') : 'Nothing wrong.')
process.exit(seen.size ? 1 : 0)
