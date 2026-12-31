import {expect,test} from 'vitest'
import {hero,monster,apply,add,condition,visibleTo} from '../src'
import {fight,play,setup,dummy} from './helpers'
const p={x:0,y:0}
test('3. Pack Tactics needs an active ally',()=>{
  const a=monster('giantRat','a',p),b=monster('rat','b',{x:2,y:0}),t=dummy('t',1)
  const cmd={type:'attack',actor:'a',target:'t',attack:'bite'} as const
  expect(play(fight(a,b,t),cmd,[1,2]).rolls[0]?.advantages).toContain('Pack Tactics')
  add(b,'stun','t','stunned')
  expect(play(fight(a,b,t),cmd,[2]).rolls[0]?.dice.length).toBe(1)
})
test('4. fire resistance',()=>{
  const a=hero('wizard',p),t=monster('spider','s',{x:3,y:0})
  const r=play(fight(a,t),{type:'cast',actor:a.id,spell:'fireBolt',targets:['s']},[16,7])
  expect(r.state.creatures.s?.hp).toBe(29)
})
test('12. centipede venom leaves victim stable and paralyzed',()=>{
  const a=monster('centipede','a',p),t=hero('wizard',{x:1,y:0})
  t.slots=0
  const r=play(fight(a,t),{type:'attack',actor:'a',target:t.id,attack:'bite'},[14,1,3,2,2,2])
  const c=r.state.creatures.wizard!
  expect([c.hp,c.stable,condition(c,'poisoned'),condition(c,'paralyzed')]).toEqual([0,true,true,true])
})
test('13. restrained targets burn, attack at disadvantage, grant advantage and can be cut loose',()=>{
  const a=monster('spider','a',p),t=hero('fighter',{x:2,y:0}),ally=hero('rogue',{x:3,y:0})
  const r=play(fight(a,t,ally),{type:'attack',actor:'a',target:t.id,attack:'web'},[15,16]).state
  const next=play(r,{type:'end',actor:'a'},[3]).state
  expect(next.creatures.fighter?.hp).toBe(9)
  expect(play(next,{type:'attack',actor:t.id,target:'a',attack:'longsword'},[2,3]).rolls[0]?.disadvantages).toContain('restrained')
  const turn=play(next,{type:'end',actor:t.id}).state
  expect(play(turn,{type:'attack',actor:ally.id,target:t.id,attack:'shortsword'},[2,3]).rolls[0]?.advantages).toContain('restrained target')
  const cut=play(turn,{type:'attack',actor:ally.id,target:'web:fighter',attack:'shortsword'},[15,5]).state
  expect(condition(cut.creatures.fighter!,'restrained')).toBe(false)
})
test('14. repeating Dexterity trap halves and rounds down',()=>{
  const a=dummy('a'),b=dummy('b',1,1)
  const s=setup(a,b)
  s.board.tiles['1,0']={trap:{ability:'dex',dc:12,dice:{n:1,sides:10},damage:'piercing',repeat:true,half:true}}
  const r=play(s,{type:'move',actor:'a',path:[{x:1,y:0},{x:2,y:0}]},[2,5]).state
  expect(r.creatures.a?.hp).toBe(25)
  expect(play(r,{type:'move',actor:'b',path:[{x:1,y:0}]},[14,5]).state.creatures.b?.hp).toBe(28)
})
test('17. torch reveals a dark tile',()=>{
  const s=setup(hero('fighter',p))
  s.board.light='dark'
  const lit=play(s,{type:'item',actor:'fighter',item:'torch'}).state
  expect(visibleTo(s,'fighter').tiles).toHaveLength(0)
  expect(visibleTo(lit,'fighter').tiles).toContainEqual({x:3,y:0})
})
