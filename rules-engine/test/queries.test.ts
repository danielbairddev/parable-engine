import {test,expect} from 'vitest'
import {hero,monster,apply,legalActions,reachableTiles,describe,attackPreview,suggestCommand} from '../src'
import {fight} from './helpers'
test('queries are read-only, respect hiding and give runnable options',()=>{
  const f=hero('fighter',{x:0,y:0}),r=monster('rat','r',{x:1,y:0}),a=monster('rat','a',{x:2,y:2})
  a.hidden=15
  const s=fight(f,r,a)
  const before=JSON.stringify(s)
  expect(describe(s,f.id).creatures.map(t=>t.id)).toEqual(['fighter','r'])
  const attack=attackPreview(s,f.id,r.id,'longsword')
  expect(attack?.hitChance).toBe(.8)
  expect(attack?.averageDamage).toBe(9.5)
  expect(reachableTiles(s,f.id).some(t=>t.provokes.includes('r'))).toBe(true)
  const cmds=legalActions(s,f.id)
  expect(cmds.length).toBeGreaterThan(5)
  for(const cmd of cmds) expect(apply(s,cmd).ok).toBe(true)
  expect(apply(s,suggestCommand(s,f.id)).ok).toBe(true)
  expect(JSON.stringify(s)).toBe(before)
})
