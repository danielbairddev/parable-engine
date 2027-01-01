import {expect,test} from 'vitest'
import {apply,condition,effect,hero,monster,ruling,type Creature} from '../src'
import {dummy,fight,play} from './helpers'

const undead=(kind:string,x=0)=>monster(kind,kind,{x,y:0})
const end=(actor:string)=>({type:'end',actor} as const)
const slash=(attacker:Creature,target:Creature,dice:number[])=>play(fight(attacker,target),
  {type:'attack',actor:attacker.id,target:target.id,attack:'claws'},dice)

test('claws cost the victim its turn, then allow a repeat save against paralysis',()=>{
  let s=slash(undead('ghoul'),dummy('victim',1),[15,2,3,9]).state
  expect(s.creatures.victim!.hp).toBe(23)
  expect(condition(s.creatures.victim!,'paralyzed')).toBe(true)
  s=play(s,end('ghoul')).state
  expect(apply(s,{type:'dodge',actor:'victim'}).ok).toBe(false)
  s=play(s,end('victim'),[9]).state
  expect(condition(s.creatures.victim!,'paralyzed')).toBe(true)
  s=play(s,end('ghoul')).state
  s=play(s,end('victim'),[10]).state
  expect(condition(s.creatures.victim!,'paralyzed')).toBe(false)
})

test('ghoul claws spare elves, ghast claws can paralyze them and neither affects undead with paralysis',()=>{
  const elf=hero('wizard',{x:1,y:0})
  // Isolate the claw save from the wizard's Shield reaction.
  elf.reaction=0
  const normal=slash(undead('ghoul'),elf,[16,1,1])
  expect(normal.rolls).toHaveLength(2)
  const strong=slash(undead('ghast'),elf,[16,1,1,1])
  expect(condition(strong.state.creatures.wizard!,'paralyzed')).toBe(true)
  const bone=undead('skeleton',1)
  bone.team='enemy'
  for(const kind of ['ghoul','ghast']) expect(slash(undead(kind),bone,[17,1,1]).rolls).toHaveLength(2)
})

test('stench fades on the next turn and a successful save protects only against that source',()=>{
  const other=undead('ghast',6)
  other.id='second'
  let s=fight(undead('ghast'),dummy('victim',1),other)
  s=play(s,end('ghast'),[9]).state
  expect(condition(s.creatures.victim!,'poisoned')).toBe(true)
  s=play(play(s,end('victim')).state,end('second')).state
  s=play(s,end('ghast'),[10]).state
  expect(condition(s.creatures.victim!,'poisoned')).toBe(false)
  s.creatures.second!.pos={x:2,y:0}
  s=play(play(s,end('victim')).state,end('second')).state
  const r=play(s,end('ghast'),[2])
  expect(r.rolls).toHaveLength(1)
  expect(effect(r.state.creatures.victim!,'stench:second')).toBeDefined()
})

test('Turn Defiance helps the ghast and ghouls near it but not every undead',()=>{
  const c=hero('cleric',{x:0,y:0},2)
  const s=fight(c,undead('ghast',1),undead('ghoul',2),undead('skeleton',3))
  const r=play(s,{type:'turnUndead',actor:c.id},[2,19,2,19,2])
  expect(effect(r.state.creatures.ghast!,'turned')).toBeUndefined()
  expect(effect(r.state.creatures.ghoul!,'turned')).toBeUndefined()
  expect(effect(r.state.creatures.skeleton!,'turned')).toBeDefined()
  const charm=ruling(s,{type:'afflict',target:'ghoul',condition:'charmed',turns:1})
  if(!charm.ok) throw Error(charm.reason.message)
  expect(condition(charm.state.creatures.ghoul!,'charmed')).toBe(false)
})
