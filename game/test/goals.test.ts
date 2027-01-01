import { expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'

test('a goal shows what there is to do, also when its fields were mixed up', () => {
  const t = new Table(taproom), goal = (to: string, text: string) => t.dispatch({ v: 1, commands: [{ op: 'deed', action: { do: 'goal', to, text } }] } as never)[0]
  goal('Clear the rats out of the cellar', 'active')
  goal('key', 'Find the key')
  expect(t.game.goals()).toEqual(['Clear the rats out of the cellar', 'Find the key'])
  expect(goal('barrels', 'active').ok).toBe(false)
  goal('key', 'done'); goal('Clear the rats out of the cellar', 'completed')
  expect(t.game.goals()).toEqual(['✓ Clear the rats out of the cellar', '✓ Find the key'])
  goal('key', 'active')
  expect(t.game.goals()[1]).toBe('Find the key')
})
