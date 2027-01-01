import {test,expect} from 'vitest'
import {hero,monster,condition,effect,apply,ac,add,current,legalActions,copy,cells,attackPreview} from '../src'
import {sizeRank} from '../src/grid'
import {play,fight,dummy,setup} from './helpers'
const p={x:0,y:0}
test('reaction resumes a readied spell after a step and spends exactly one slot',()=>{
  const w=hero('wizard',p),t=dummy('t',3)
  const r=play(fight(w,t),{type:'ready',actor:w.id,trigger:'move',command:{type:'cast',actor:w.id,spell:'magicMissile',targets:['t','t','t']}}).state
  expect(r.creatures.wizard?.slots).toBe(1)
  expect(r.creatures.wizard?.concentration).toBe('ready')
  const next=play(r,{type:'end',actor:w.id}).state
  const paused=play(next,{type:'move',actor:t.id,path:[{x:4,y:0},{x:5,y:0}]}).state
  expect(paused.pending?.choices[1]?.kind).toBe('ready')
  const res=play(copy(paused),{type:'respond',actor:w.id,choice:1},[3]).state
  expect(res.creatures.t?.hp).toBe(18)
  expect(res.creatures.t?.pos.x).toBe(5)
  expect(res.creatures.wizard?.slots).toBe(1)
  expect(res.creatures.wizard?.concentration).toBeUndefined()
})
test('concentration replaces existing buffs, taking damage can end it',()=>{
  const c=hero('cleric',p),f=hero('fighter',{x:1,y:0}),a=dummy('a',2)
  a.attacks.club={name:'Club',hit:6,dice:{n:1,sides:4},damage:'bludgeoning'}
  const bless=play(setup(c,f),{type:'cast',actor:c.id,spell:'bless',targets:[c.id,f.id]}).state
  const faith=play(bless,{type:'cast',actor:c.id,spell:'faith',targets:[f.id]}).state
  expect(ac(faith.creatures.fighter!)).toBe(20)
  expect(effect(faith.creatures.fighter!,'bless')).toBeUndefined()
  const b=fight(a,faith.creatures.cleric!,faith.creatures.fighter!)
  a.pos={x:0,y:1}
  const hit=play(b,{type:'attack',actor:'a',attack:'club',target:c.id},[17,3,4])
  expect(hit.rolls.at(-1)?.target).toBe(10)
  expect(ac(hit.state.creatures.fighter!)).toBe(18)
})
test('level 2 resources and rests',()=>{
  const c=hero('cleric',p,2),a=hero('fighter',{x:1,y:0},2)
  a.hp=1
  const cmd={type:'preserve',actor:c.id,healing:{fighter:8}} as const
  const r=play(setup(c,a),cmd).state
  expect(r.creatures.fighter?.hp).toBe(9)
  expect(apply(r,cmd).ok).toBe(false)
  const short=play(r,{type:'rest',actor:c.id,long:false}).state
  expect(apply(short,{...cmd,healing:{fighter:1}}).ok).toBe(true)
  const w=hero('wizard',p,2)
  w.slots=1
  w.hp=1
  const rest=play(setup(w),{type:'rest',actor:w.id,dice:1,long:false,recover:true},[4]).state
  expect(rest.creatures.wizard?.hp).toBe(6)
  expect(rest.creatures.wizard?.slots).toBe(2)
  const full=play(rest,{type:'rest',actor:w.id,long:true}).state
  expect(full.creatures.wizard?.slots).toBe(3)
  expect(full.creatures.wizard?.hp).toBe(w.maxHp)
  expect(apply(full,{type:'rest',actor:w.id,long:true}).ok).toBe(false)
})
test('two handaxes, thrown offhand omits positive ability damage',()=>{
  const a=hero('fighter',p),t=dummy('t',2)
  a.shield=false
  const cmd={type:'attack',actor:a.id,target:'t',attack:'handaxe',throw:true} as const
  const r=play(fight(a,t),cmd,[16,4])
  const next=play(r.state,{...cmd,offhand:true},[14,3])
  expect(next.rolls.at(-1)?.total).toBe(3)
  expect(next.state.creatures.fighter?.inventory.handaxe).toBe(0)
  expect(apply(next.state,cmd).ok).toBe(false)
})
test('Guidance, Sleep, elf immunity, timed invisibility and potions',()=>{
  const w=hero('wizard',p),a=dummy('a',1),c=hero('cleric',{x:0,y:1})
  a.hp=4
  const sleep=play(setup(w,a),{type:'cast',actor:w.id,spell:'sleep',targets:[],at:p},[4,4,4,4,4]).state
  expect(condition(sleep.creatures.a!,'unconscious')).toBe(true)
  expect(condition(sleep.creatures.wizard!,'unconscious')).toBe(false)
  const guidance=play(setup(c),{type:'cast',actor:c.id,spell:'guidance',targets:[c.id]}).state
  const check=play(guidance,{type:'check',actor:c.id,stat:'wis',dc:10,guidance:true},[2,5])
  expect(check.rolls.at(-1)?.total).toBe(10)
  expect(check.state.creatures.cleric?.concentration).toBeUndefined()
  a.inventory={healing:1,invisibility:1,vitality:1}
  a.exhaustion=1
  a.diseased=true
  add(a,'poison','a','poisoned')
  const healed=play(setup(a),{type:'item',actor:'a',item:'healing'},[2,4]).state
  expect(healed.creatures.a?.hp).toBe(12)
  const clean=play(healed,{type:'item',actor:'a',item:'vitality'}).state
  expect(clean.creatures.a?.diseased).toBe(false)
  expect(condition(clean.creatures.a!,'poisoned')).toBe(false)
  const clear=play(clean,{type:'item',actor:'a',item:'invisibility'}).state
  expect(condition(clear.creatures.a!,'invisible')).toBe(true)
  expect(condition(play(clear,{type:'wait',actor:'a',seconds:3600}).state.creatures.a!,'invisible')).toBe(false)
})
test('a potion of enlargement makes somebody bigger and stronger for hours, on the same square',()=>{
  const a=dummy('a'),t=dummy('t',1)
  a.inventory={enlargement:1}
  a.attacks={fist:{name:'Fist',dice:{n:1,sides:6},damage:'bludgeoning'}}
  const big=play(setup(a,t),{type:'item',actor:'a',item:'enlargement'},[2]).state,c=big.creatures.a!
  expect([c.inventory.enlargement,c.size,cells(c).length,sizeRank(c),sizeRank(t)]).toEqual([0,'medium',1,3,2])
  for(const [stat,type] of [['str','check'],['athletics','check'],['str','save']] as const)
    expect(play(big,{type,actor:'a',stat,dc:10}).rolls[0]?.advantages).toContain('Enlarged')
  expect(play(big,{type:'check',actor:'a',stat:'dex',dc:10}).rolls[0]?.advantages).toEqual([])
  c.action=1
  big.order=['a','t']
  big.serial=big.round=1
  // To hit, a d4 for the size and the weapon's own d6.
  const hit=play(big,{type:'attack',actor:'a',target:'t',attack:'fist'},[15,3,5])
  expect(hit.state.creatures.t!.hp).toBe(22)
  expect(attackPreview(big,'a','t','fist')!.averageDamage).toBe(6)
  const later=(seconds:number)=>play(play(setup(a,t),{type:'item',actor:'a',item:'enlargement'},[2]).state,{type:'wait',actor:'a',seconds}).state.creatures.a!
  expect([effect(later(7100),'enlarge')?.name,effect(later(7200),'enlarge')]).toEqual(['enlarge',undefined])
})
