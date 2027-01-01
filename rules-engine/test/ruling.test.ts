import {expect,test} from 'vitest'
import {condition,ruling,type Ruling,type State} from '../src'
import {dummy,fight,play} from './helpers'
const rule=(s:State,r:Ruling,dice:number[]=[])=>{
  const result=ruling(s,r,[...Array(s.position).fill(0),...dice])
  if(!result.ok) throw Error(JSON.stringify(result.reason))
  return result.state
}
test('harm rolls its dice, and resistance and immunity count',()=>{
  const a=dummy('a'),b=dummy('b',1)
  const crush={type:'harm',target:'b',dice:{n:2,sides:6},damage:'bludgeoning'} as const
  const s=rule(fight(a,b),crush,[3,5])
  expect(s.creatures.b!.hp).toBe(22)
  expect(s.creatures.a!.action).toBe(1)
  b.resist=['bludgeoning']
  expect(rule(fight(a,b),crush,[3,4]).creatures.b!.hp).toBe(27)
  b.immune=['bludgeoning']
  expect(rule(fight(a,b),crush,[3,4]).creatures.b!.hp).toBe(30)
})
test('a save avoids harm, or halves it',()=>{
  const s=fight(dummy('a'),dummy('b',1)),harm={type:'harm',target:'b',dice:{n:1,sides:8},damage:'fire'} as const
  expect(rule(s,{...harm,save:{ability:'dex',dc:12}},[15]).creatures.b!.hp).toBe(30)
  expect(rule(s,{...harm,save:{ability:'dex',dc:12,half:true}},[15,7]).creatures.b!.hp).toBe(27)
  expect(rule(s,{...harm,save:{ability:'dex',dc:12}},[4,7]).creatures.b!.hp).toBe(23)
})
test('harm that fells the last enemy ends the fight, and a hero only falls',()=>{
  const a=dummy('a'),b=dummy('b',1)
  b.type='beast'
  b.hp=3
  const harm={type:'harm',target:'b',dice:{n:1,sides:6},damage:'cold'} as const,s=rule(fight(a,b),harm,[5])
  expect(s.creatures.b!.dead).toBe(true)
  expect(s.outcome).toBe('a')
  b.type='hero'
  const t=rule(fight(a,b),harm,[5])
  expect(t.creatures.b!.dead).toBe(false)
  expect(condition(t.creatures.b!,'unconscious')).toBe(true)
})
test('a condition lasts until the end of their own turns',()=>{
  const a=dummy('a'),b=dummy('b',1)
  let s=rule(fight(a,b),{type:'afflict',target:'b',condition:'restrained',turns:1})
  expect(condition(s.creatures.b!,'restrained')).toBe(true)
  s=play(s,{type:'end',actor:'a'}).state
  expect(condition(s.creatures.b!,'restrained')).toBe(true)
  s=play(s,{type:'end',actor:'b'}).state
  expect(condition(s.creatures.b!,'restrained')).toBe(false)
  s=rule(rule(s,{type:'afflict',target:'a',condition:'blinded',turns:3}),{type:'afflict',target:'a',condition:'blinded',turns:0})
  expect(condition(s.creatures.a!,'blinded')).toBe(false)
  s=rule(s,{type:'afflict',target:'b',condition:'prone',turns:1})
  s=play(play(s,{type:'end',actor:'a'}).state,{type:'stand',actor:'b'}).state
  expect(condition(s.creatures.b!,'prone')).toBe(false)
})
test('a check in a fight costs nobody anything, and nonsense is refused',()=>{
  const s=fight(dummy('a'),dummy('b',1)),r=ruling(s,{type:'check',target:'b',stat:'wis',dc:10,save:true},[12])
  expect(r.ok&&r.events.some(e=>e.type==='roll'&&e.outcome==='success')).toBe(true)
  expect(r.ok&&r.state.creatures.b!.action).toBe(1)
  for(const bad of [{type:'harm',target:'b',dice:{n:1,sides:6},damage:'sharp'},{type:'harm',target:'x',dice:{n:1,sides:6},damage:'fire'},
    {type:'afflict',target:'b',condition:'sad',turns:1},{type:'check',target:'b',stat:'luck',dc:10}])
    expect(ruling(s,bad as never).ok).toBe(false)
})
