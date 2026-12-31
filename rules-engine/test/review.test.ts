/** Faults found while reviewing the engine, kept as tests. */
import {expect,test} from 'vitest'
import {condition,hero,monster,suggestCommand,apply} from '../src'
import type {Creature} from '../src'
import {fight,play} from './helpers'
import {run} from '../src/engine'

const webbed=()=>{
  const f=hero('fighter',{x:4,y:1}),w=hero('wizard',{x:1,y:1}),sp=monster('spider','sp',{x:7,y:1})
  const s=play(fight(sp,w,f),{type:'attack',actor:'sp',target:'fighter',attack:'web'},[18]).state
  s.order=['wizard','sp','fighter']
  return s
}
test('venom that drops someone to 0 never kills outright, however strong',()=>{
  const f=Object.assign(hero('fighter',{x:1,y:1}),{hp:7,maxHp:7})
  // Of 7 hit points, the bite leaves 1 or 2, and 15 poison is more than enough for instant death by damage alone.
  const s=play(fight(monster('centipede','bug',{x:2,y:1}),f),{type:'attack',actor:'bug',target:'fighter',attack:'bite'},[19,3,2,5,5,5]).state
  expect(s.creatures.fighter).toMatchObject({hp:0,dead:false,stable:true})
})
test('poison only stabilizes someone it knocked out itself',()=>{
  const bitten=(hp:number,dice:number[])=>{
    const f=hero('fighter',{x:1,y:1})
    f.hp=hp
    return play(fight(monster('centipede','bug',{x:2,y:1}),f),{type:'attack',actor:'bug',target:'fighter',attack:'bite'},dice).state.creatures.fighter!
  }
  // The bite takes the last 3 hit points, then the poison counts as damage at 0.
  expect(bitten(3,[19,4,2,3,3,3])).toMatchObject({hp:0,stable:false,failures:1})
  // The bite leaves 2, and the poison does the rest.
  expect(bitten(8,[19,4,2,3,3,3])).toMatchObject({hp:0,stable:true,failures:0})
})
test('waking up leaves you prone until you stand',()=>{
  const f=hero('fighter',{x:1,y:1})
  f.hp=1
  let s=play(fight(monster('giantRat','rat',{x:2,y:1}),hero('cleric',{x:1,y:2}),f),{type:'attack',actor:'rat',target:'fighter',attack:'bite'},[19,4]).state
  s.order=['cleric','rat','fighter']
  s=play(s,{type:'cast',actor:'cleric',spell:'healingWord',targets:['fighter']},[3]).state
  const up=s.creatures.fighter as Creature
  expect(up.hp).toBeGreaterThan(0)
  expect(condition(up,'unconscious')).toBe(false)
  expect(condition(up,'prone')).toBe(true)
  s.order=['fighter','cleric','rat']
  s=play(s,{type:'stand',actor:'fighter'}).state
  expect(condition(s.creatures.fighter!,'prone')).toBe(false)
  expect(s.creatures.fighter!.moved).toBe(15)
})
test('Magic Missile refuses a web cleanly, and Fire Bolt can burn at it',()=>{
  const s=webbed(),web='web:fighter'
  const r=run(s,{type:'cast',actor:'wizard',spell:'magicMissile',targets:[web,web,web]})
  expect(r).toMatchObject({ok:false,reason:{code:'TARGET'}})
  expect(run(s,{type:'cast',actor:'wizard',spell:'fireBolt',targets:[web]}).ok).toBe(true)
})
test('a human in the dark lights a torch, once for the party',()=>{
  const s=fight(hero('fighter',{x:1,y:1}),hero('rogue',{x:1,y:2}),monster('giantRat','rat',{x:4,y:1}))
  s.board.light='dark'
  const first=suggestCommand(s,'fighter')
  expect(first).toEqual({type:'item',actor:'fighter',item:'torch'})
  const lit=apply(s,first)
  if(!lit.ok) throw Error(lit.reason.message)
  lit.state.order=['rogue','fighter','rat']
  expect(suggestCommand(lit.state,'rogue')).not.toMatchObject({type:'item'})
})
