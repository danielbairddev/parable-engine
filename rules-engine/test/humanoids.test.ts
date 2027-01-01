import {test,expect} from 'vitest'
import {apply,attackPreview,monster} from '../src'
import {fight,setup,play,dummy} from './helpers'

const at=(x:number,y=1)=>({x,y})
const foe=(key:string,x=0)=>monster(key,'a',at(x))
const strike=(attack:string)=>({type:'attack',actor:'a',target:'t',attack} as const)

test('Nimble Escape permits a bonus disengage or hide but not a bonus dash',()=>{
  const s=fight(foe('goblin'),dummy('t',2,1))
  const out=play(s,{type:'disengage',actor:'a'}).state
  expect([out.creatures.a!.action,out.creatures.a!.bonus]).toEqual([1,0])
  expect(play(s,{type:'dash',actor:'a'}).state.creatures.a!.action).toBe(0)
  s.board.light='dark'
  const hidden=play(s,{type:'hide',actor:'a'},[14]).state.creatures.a!
  expect([hidden.hidden,hidden.action,hidden.bonus]).toEqual([20,1,0])
})

test('Martial Advantage needs a nearby ally and is consumed once per turn',()=>{
  const h=foe('hobgoblin')
  h.action=2
  const t=dummy('t',1,1)
  const solo=fight(h,t)
  expect(attackPreview(solo,'a','t','longsword')!.averageDamage).toBe(5.5)
  const s=fight(h,t,monster('goblin','ally',at(2)))
  expect(attackPreview(s,'a','t','longsword')!.averageDamage).toBeCloseTo(12.5)
  const hit=play(s,strike('longsword'),[15,4,4,4]).state
  expect(hit.creatures.t!.hp).toBe(17)
  expect(play(hit,strike('longsword'),[15,1]).state.creatures.t!.hp).toBe(15)
})

test('Brute adds one melee die and Surprise Attack works once, including after initiative passes the victim',()=>{
  const b=foe('bugbear'),t=dummy('t',1,1)
  const hit=play(fight(b,t),strike('morningstar'),[15,3,5])
  expect(hit.state.creatures.t!.hp).toBe(20)
  const thrown=play(fight(b,dummy('t',3,1)),{...strike('javelin'),throw:true},[13,4])
  expect(thrown.state.creatures.t!.hp).toBe(24)
  b.multiattack=['morningstar','morningstar']
  let s=play(setup(b,t),{type:'start',actor:'a',surprised:['t']},[1,19]).state
  s=play(s,{type:'end',actor:'t'}).state
  s=play(s,strike('morningstar'),[16,3,3,2,2]).state
  expect(s.creatures.t!.hp).toBe(18)
  expect(play(s,strike('morningstar'),[16,1,1]).state.creatures.t!.hp).toBe(14)
})

test('direct sunlight hinders a kobold, ordinary bright light does not',()=>{
  const k=foe('kobold'),t=dummy('t',1,1)
  const s=fight(k,t)
  expect(play(s,strike('dagger'),[15,1]).state.creatures.t!.hp).toBe(27)
  s.board.tiles['0,1']={sunlight:true}
  expect(play(s,strike('dagger'),[15,1]).state.creatures.t!.hp).toBe(30)
  const yard=setup(k)
  yard.board.tiles['0,1']={sunlight:true}
  const look={type:'check',stat:'perception',dc:10,actor:'a'} as const
  expect(play(yard,{...look,sense:'sight'},[17,3]).rolls[0]?.total).toBe(1)
  expect(play(yard,{...look,sense:'hearing'},[17]).rolls[0]?.total).toBe(15)
})

test('Aggressive spends a bonus on a charge toward a visible foe without spending ordinary movement',()=>{
  const s=fight(foe('orc'),dummy('t',8,1))
  const rush={type:'move' as const,actor:'a',toward:'t',path:[at(1),at(2)]}
  expect(apply(s,{...rush,path:[at(1),at(0)]}).ok).toBe(false)
  expect(apply(s,{...rush,path:[1,2,3,4,5,6,7].map(x=>at(x))}).ok).toBe(false)
  const after=play(s,rush).state
  expect(apply(after,{...rush,path:[at(3)]}).ok).toBe(false)
  const close=play(after,{type:'move',actor:'a',path:[3,4,5,6,7].map(x=>at(x))}).state
  expect(play(close,strike('greataxe'),[14,2]).state.creatures.t!.hp).toBe(25)
  s.creatures.t!.hidden=19
  expect(apply(s,rush).ok).toBe(false)
})

test('Dark Devotion helps resist charm and fear only',()=>{
  const s=setup(foe('cultist'))
  const save={type:'save',actor:'a',stat:'wis',dc:12} as const
  for(const against of ['fear','charm'] as const)
    expect(play(s,{...save,against},[1,17]).rolls[0]?.total).toBe(17)
  expect(play(s,{...save,against:'poison'},[1]).rolls[0]?.total).toBe(1)
})

test('scouts shoot twice or stab twice while thugs only double up their mace',()=>{
  for(const [kind,attack,x] of [['scout','longbow',4],['scout','shortsword',1],['thug','mace',1]] as const) {
    const state=play(fight(foe(kind),dummy('t',x,1)),strike(attack),[1]).state
    expect(play(state,strike(attack),[13,3]).state.creatures.t!.hp).toBe(25)
    if(kind==='scout') expect(apply(state,strike(attack==='longbow'?'shortsword':'longbow')).ok).toBe(false)
  }
  const ranged=play(fight(foe('thug'),dummy('t',4,1)),strike('heavy_crossbow'),[1]).state
  expect(apply(ranged,strike('heavy_crossbow')).ok).toBe(false)
})
