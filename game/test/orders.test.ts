import { expect, test } from 'vitest'
import { encounter, hero, monster, type State } from '../../rules-engine/src/index'
import { order } from '../host/orders'

const names: Record<string, string> = { fighter: 'Fighter', wizard: 'Wizard', rogue: 'Rogue', cleric: 'Cleric', spider: 'Giant Inferno Spider', rat1: 'Giant Rat', rat2: 'Giant Rat' }
const spot = (x: number, y: number) => ({ x, y })
function battle(turn: string): State {
  const s = encounter([...(['fighter', 'wizard', 'rogue', 'cleric'] as const).map((r, i) => ({ ...hero(r, spot(2, 2 + i)), team: 'party' })),
    { ...monster('spider', 'spider', spot(6, 3)), team: 'foes' }, { ...monster('giantRat', 'rat1', spot(9, 3)), team: 'foes' }, { ...monster('giantRat', 'rat2', spot(7, 6)), team: 'foes' }],
  { width: 12, height: 10, light: 'bright', tiles: {} })
  s.order = [turn, ...Object.keys(s.creatures).filter(k => k !== turn)]; s.serial = s.round = 1
  for (const c of Object.values(s.creatures)) c.action = c.bonus = c.interaction = 1
  return s
}
const hear = (who: string, text: string, s = battle(who)) => { const o = order(text, s, who, id => names[id]); return o && [o.text, o.to].filter(Boolean).join(' > ') }

test('plain orders in a fight need nobody to judge them', () => {
  const says: [string, string, string][] = [
    ['fighter', 'I attack the spider', 'attack > spider'], ['fighter', 'Attack the spider with my longsword!', 'longsword > spider'], ['fighter', "I'll hit the spider with the sword", 'longsword > spider'],
    ['fighter', 'attack the rat', 'attack > rat2'], ['fighter', 'The fighter attacks the nearest rat', 'attack > rat2'], ['fighter', 'attack it', 'attack > spider'], ['fighter', 'End my turn.', 'end'], ['fighter', "I'm done", 'end'],
    ['fighter', 'dodge', 'dodge'], ['fighter', 'I dash', 'dash'], ['fighter', 'move to the spider', 'move > spider'], ['fighter', 'shove the spider', 'shove > spider'],
    ['wizard', 'I attack the spider with ray of frost', 'rayOfFrost > spider'], ['wizard', 'cast fire bolt at the spider', 'fireBolt > spider'], ['wizard', 'Fire bolt the spider', 'fireBolt > spider'], ['wizard', 'I cast magic missile', 'magicMissile > spider'],
    ['rogue', 'I shoot the spider', 'shortbow > spider'], ['rogue', 'shoot the spider with my bow', 'shortbow > spider'], ['cleric', 'I cast cure wounds on the rogue', 'cureWounds > rogue'], ['cleric', 'cast bless', 'bless'],
  ]
  for (const [who, text, want] of says) expect(hear(who, text), text).toBe(want)
})

test('anything more than that is for the dungeon master', () => {
  for (const text of ['I stab the spider in the eye', 'I attack the spider with a chair', 'attack the spider and then run away', 'I pull the bookcase down on the spider', 'move to the door', 'attack the dragon', 'I shout at the spider', 'hide behind the shelf',
    'I threaten the rat', 'I attack the darkness', 'cast wish', 'attack the rogue', 'go for its legs', 'run', 'help', 'I hit my head', 'what can I do?']) expect(hear('fighter', text), text).toBeUndefined()
  for (const text of ['cast cure wounds', 'I cast cure wounds on the spider', 'cast light on the barrel', 'light the torch on fire']) expect(hear('cleric', text), text).toBeUndefined()
})

test('without a fight only spells and things from the bag are that plain', () => {
  const s = battle('cleric'); s.order = []
  expect(hear('cleric', 'I cast cure wounds on the rogue', s)).toBe('cureWounds > rogue')
  for (const text of ['attack the spider', 'end my turn', 'light', 'help the rogue', 'go to the spider']) expect(hear('cleric', text, s), text).toBeUndefined()
})
