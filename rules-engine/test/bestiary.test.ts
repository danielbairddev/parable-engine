import {expect,test} from 'vitest'
import {apply,bestiary,condition,current,encounter,hero,monster,passive,speed,suggestCommand} from '../src'
import {fight,dummy,play,setup} from './helpers'
import {opportunities} from '../src/reactions'
import {stepCost} from '../src/grid'

const at=(x:number,y=0)=>({x,y})
const beast=(kind:string)=>monster(kind,'a',at(0))
const strike=(attack:string)=>({type:'attack',actor:'a',target:'t',attack} as const)

test('a pack bite rolls twice but still allows a Strength save against falling',()=>{
  const wolf=beast('wolf'),friend=monster('dog','b',at(2))
  const r=play(fight(wolf,dummy('t',1),friend),strike('bite'),[2,15,2,3,10])
  expect(r.rolls[0]?.advantages).toContain('Pack Tactics')
  expect(condition(r.state.creatures.t!,'prone')).toBe(true)
  friend.dead=true
  const alone=play(fight(wolf,dummy('t',1),friend),strike('bite'),[15,2,3,11])
  expect(condition(alone.state.creatures.t!,'prone')).toBe(false)
})

test('a bear gets one of each attack, even on a miss, and cannot spend the second on a dodge',()=>{
  const s=fight(beast('black_bear'),dummy('t',1))
  const next=play(s,strike('bite'),[1]).state
  expect(apply(next,strike('bite')).ok).toBe(false)
  expect(apply(next,{type:'dodge',actor:'a'}).ok).toBe(false)
  const last=play(next,strike('claws'),[14,2,3]).state
  expect(last.creatures.t!.hp).toBe(23)
  expect(apply(last,strike('claws')).ok).toBe(false)
  expect(s.creatures.a!.action).toBe(1)
})

test('only a straight charge adds damage, and Sure-Footed can prevent a fall',()=>{
  const s=fight(beast('boar'),monster('goat','t',at(5),'party'))
  const charge=play(s,{type:'move',actor:'a',path:[at(1),at(2),at(3),at(4)]}).state
  const r=play(charge,strike('tusk'),[14,1,1,2,16])
  expect(r.state.creatures.t!.hp).toBe(1)
  expect(r.rolls.at(-1)?.advantages).toContain('Sure-Footed')
  expect(condition(r.state.creatures.t!,'prone')).toBe(false)
  const bend=play(s,{type:'move',actor:'a',path:[at(1,1),at(2),at(3),at(4)]}).state
  expect(play(bend,strike('tusk'),[14,1]).state.creatures.t!.hp).toBe(2)
})

test('Relentless only saves the boar once against a small fatal hit',()=>{
  const bear=beast('black_bear'),boar=monster('boar','t',at(1),'party')
  boar.hp=4
  const first=play(fight(bear,boar),strike('bite'),[16,3]).state
  expect(first.creatures.t!.hp).toBe(1)
  expect(play(first,strike('claws'),[16,1,1]).state.creatures.t!.dead).toBe(true)
  expect(play(fight(bear,boar),strike('bite'),[16,6]).state.creatures.t!.dead).toBe(true)
})

test('sense-specific checks, passive scores and blindsight',()=>{
  for(const [kind,sense] of [['dog','hearing'],['cat','smell'],['owl','sight']] as const) {
    const c=beast(kind)
    expect(passive(c,'perception')).toBe(13)
    const r=play(setup(c),{type:'check',actor:'a',stat:'perception',dc:15,sense},[1,12])
    expect(r.rolls[0]?.total).toBe(15)
  }
  const s=fight(beast('bat'),dummy('t',1))
  s.board.light='dark'
  expect(play(s,strike('bite'),[18,17]).rolls[0]?.disadvantages).toEqual([])
})

test('an owl flies past a guard, a swimmer crosses water, and a walker pays extra',()=>{
  const owl=beast('owl'),g=dummy('g',1)
  g.attacks=hero('fighter',at(1)).attacks
  const s=fight(owl,g)
  expect(speed(owl)).toBe(60)
  expect(opportunities(s,owl,at(0),at(0,2))).toHaveLength(0)
  expect(opportunities(s,beast('dog'),at(0),at(0,2)).length).toBeGreaterThan(0)
  s.board.tiles['0,1']={water:true}
  expect(stepCost(s,beast('snake'),at(0),at(0,1),true)).toBe(5)
  expect(stepCost(s,beast('dog'),at(0),at(0,1),true)).toBe(10)
})

test('snake venom does half damage after a successful save',()=>{
  expect(play(fight(beast('snake'),dummy('t',1)),strike('bite'),[14,12,3,4]).state.creatures.t!.hp).toBe(26)
})

test('each bestiary entry plays twenty seeded encounters against the party',()=>{
  for(const kind of Object.keys(bestiary)) for(let seed=1;seed<=20;seed++) {
    const party=(['fighter','rogue','cleric','wizard'] as const).map((role,i)=>hero(role,at(1,2+i)))
    const foe=monster(kind,'foe',at(6,2))
    const s=encounter([...party,foe],{width:10,height:8,light:'bright',tiles:{}},seed)
    let state=play(s,{type:'start',actor:'fighter',surprised:[]}).state
    for(let i=0;!state.outcome;i++) {
      const actor=state.pending?.choices[0]?.actor??current(state)!
      const cmd=suggestCommand(state,actor)
      if(!cmd||state.round>100||i>2000) throw Error(JSON.stringify({kind,seed,actor,cmd,round:state.round}))
      const result=apply(state,cmd)
      if(!result.ok) throw Error(JSON.stringify({kind,seed,cmd,reason:result.reason}))
      state=result.state
    }
  }
},55000)
