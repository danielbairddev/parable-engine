import {expect,test} from 'vitest'
import {add,apply,condition} from '../src'
import {dummy,fight,play} from './helpers'
test('1. critical doubles dice only, resistance rounds down',()=>{
  const a=dummy('a'),b=dummy('b',1)
  a.scores.str=16
  a.features=['Dueling']
  a.attacks.sword={name:'Sword',dice:{n:1,sides:8},damage:'slashing'}
  const command={type:'attack',actor:'a',target:'b',attack:'sword'} as const
  const result=play(fight(a,b),command,[20,4,7])
  expect(result.state.creatures.b?.hp).toBe(14)
  expect(apply(result.state,command).ok).toBe(false)
  b.resist=['slashing']
  b.temp=1
  expect(play(fight(a,b),command,[12,2]).state.creatures.b?.hp).toBe(28)
})
test('15. surprise ends after first turn',()=>{
  const a=dummy('a'),b=dummy('b',1)
  const s=play(fight(a,b),{type:'end',actor:'a'}).state
  const r=play({...s,order:[]},{type:'start',actor:'a',surprised:['b']},[4,18]).state
  expect(r.creatures.b?.reaction).toBe(0)
  expect(apply(r,{type:'dash',actor:'b'}).ok).toBe(false)
  expect(play(r,{type:'end',actor:'b'}).state.creatures.b?.reaction).toBe(1)
})
test('grapple sets speed to zero, shove breaks it',()=>{
  const a=dummy('a',2),b=dummy('b',1)
  const r=play(fight(a,b),{type:'grapple',actor:'a',target:'b'},[2,18]).state
  expect(condition(r.creatures.b!,'grappled')).toBe(true)
  const s=play(r,{type:'end',actor:'a'}).state
  expect(apply(s,{type:'move',actor:'b',path:[{x:2,y:0}]}).ok).toBe(false)
  expect(condition(play(s,{type:'shove',push:true,actor:'b',target:'a'},[3,19]).state.creatures.b!,'grappled')).toBe(false)
})
