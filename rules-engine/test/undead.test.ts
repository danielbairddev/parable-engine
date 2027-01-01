import {expect,test} from 'vitest'
import {condition,monster,ruling,type Damage,type State} from '../src'
import {dummy,fight,play} from './helpers'

const undead=(name:string)=>monster(name,'u',{x:1,y:0})
function harm(s:State,type:Damage,value:number,save?:number) {
  const dice=[...Array(s.position).fill(0),value]
  if(save!==undefined) dice.push(save)
  const result=ruling(s,{type:'harm',target:'u',damage:type,dice:{n:1,sides:20}},dice)
  if(!result.ok) throw Error(result.reason.message)
  return result.state
}

test('fortitude can work repeatedly and counts the whole hit even at one hit point',()=>{
  const z=undead('zombie')
  z.hp=4
  const s=harm(fight(dummy('a'),z),'fire',6,8)
  expect(s.creatures.u!.hp).toBe(1)
  expect(harm(s,'cold',7,9).creatures.u!.hp).toBe(1)
  expect(harm(s,'cold',7,8).creatures.u!.dead).toBe(true)
})

test('radiance and a critical hit bypass fortitude without spending another die',()=>{
  const z=undead('ogre_zombie')
  z.hp=4
  const a=dummy('a')
  a.attacks.club={name:'Club',hit:3,dice:{n:1,sides:4},damage:'bludgeoning'}
  const s=fight(a,z)
  expect(harm(s,'radiant',4).creatures.u!.dead).toBe(true)
  const club={type:'attack',actor:'a',target:'u',attack:'club'} as const
  expect(play(s,club,[20,2,2]).state.creatures.u!.dead).toBe(true)
  expect(play(s,club,[11,4,5]).state.creatures.u!.hp).toBe(1)
})

test('skeletons are vulnerable to blunt damage and resist both poison routes',()=>{
  const s=fight(dummy('a'),undead('skeletal_horse'))
  expect(harm(s,'bludgeoning',6).creatures.u!.hp).toBe(10)
  expect(harm(s,'poison',6).creatures.u!.hp).toBe(22)
  const result=ruling(s,{type:'afflict',target:'u',condition:'poisoned',turns:2})
  if(!result.ok) throw Error(result.reason.message)
  expect(result.state.creatures.u!.effects).toHaveLength(0)
  expect(condition(result.state.creatures.u!,'poisoned')).toBe(false)
})

test('an archer can shoot from the back rank, while a warrior uses its sword',()=>{
  for(const [name,attack,x] of [['skeleton_archer','shortbow',6],['skeleton_warrior','shortsword',2]] as const) {
    const s=fight(undead(name),dummy('t',x))
    const hit=play(s,{type:'attack',actor:'u',target:'t',attack},[13,4])
    expect(hit.state.creatures.t!.hp).toBe(24)
  }
})
