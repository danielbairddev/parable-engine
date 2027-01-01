import { afterEach, expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { AT_ONCE, letters, mirror, project } from '../src/client'

const tables:Table[]=[]
afterEach(async()=>{await Promise.all(tables.splice(0).map(t=>t.dispose()))})

test('a page forgets a fight once it is over, so a report does not say it still goes on',()=>{
  const t=new Table(taproom);tables.push(t)
  t.game.battle={id:'x',name:'The storeroom',surprised:[]}
  const page=mirror(structuredClone(JSON.parse(JSON.stringify(t.frame()))))
  expect(page.battle?.name).toBe('The storeroom')
  t.game.battle=null
  project(page,JSON.parse(JSON.stringify(t.frame())),1)
  expect(page.battle).toBeNull()
})

test('the speed of words in a conversation follows the slider, up to all at once',()=>{
  expect(letters(1,2)).toBe(letters(1,1)*2)
  expect(letters(.01,AT_ONCE)).toBe(Infinity)
})
