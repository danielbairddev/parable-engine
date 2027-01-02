import {test,expect} from 'vitest'
import {apply,clung,legalActions,monster,passive,prey,suggestCommand} from '../src'
import {dummy,fight,play,setup} from './helpers'

const at=(x:number,y=1)=>({x,y})
const drain={type:'attack',actor:'a',target:'t',attack:'blood_drain'} as const

test('a stirge hangs on, drains at the start of its turns and lets go when it is full',()=>{
  const s=fight(monster('stirge','a',at(1)),dummy('t',2,1))
  let now=play(s,drain,[15,2]).state
  expect(now.creatures.t!.hp).toBe(25)
  expect(prey(now,now.creatures.a!)?.id).toBe('t')
  expect(apply(now,drain).ok).toBe(false)
  now=play(now,{type:'end',actor:'a'}).state
  expect(now.creatures.t!.hp).toBe(25)
  now=play(now,{type:'end',actor:'t'},[4]).state
  expect(now.creatures.t!.hp).toBe(18)
  expect(suggestCommand(now,'a')).toEqual({type:'end',actor:'a'})
  now=play(now,{type:'end',actor:'a'}).state
  now=play(now,{type:'end',actor:'t'},[4]).state
  expect(now.creatures.t!.hp).toBe(11)
  expect(prey(now,now.creatures.a!)).toBeUndefined()
})

test('it goes where its victim goes, and an action pulls it off',()=>{
  const s=play(fight(monster('stirge','a',at(1)),dummy('t',2,1)),drain,[15,2]).state
  const turn=play(s,{type:'end',actor:'a'}).state
  expect(suggestCommand(turn,'t')).toEqual({type:'detach',actor:'t',target:'t'})
  const walked=play(turn,{type:'move',actor:'t',path:[at(3),at(4),at(5)]}).state
  expect(Math.abs(walked.creatures.a!.pos.x-walked.creatures.t!.pos.x)).toBeLessThanOrEqual(1)
  const free=play(walked,{type:'detach',actor:'t'}).state
  expect(free.creatures.t!.effects).toEqual([])
  expect(free.creatures.t!.action).toBe(0)
  expect(apply(free,{type:'detach',actor:'t'}).ok).toBe(false)
})

test('a dead stirge lets go',()=>{
  const s=play(fight(monster('stirge','a',at(1)),dummy('t',2,1),monster('stirge','b',at(7))),drain,[15,2]).state
  s.creatures.b!.team='monsters'
  s.creatures.a!.hp=0
  s.creatures.a!.dead=true
  expect(play(s,{type:'end',actor:'a'}).state.creatures.t!.effects).toEqual([])
})

test('what burrows under the skin needs a flame, and goes on hurting outside a fight',()=>{
  const t=dummy('t',2,1)
  t.effects=[{name:'grubs:a',source:'a',ongoing:{dice:{n:1,sides:6},damage:'piercing',ends:'fire'}}]
  const s=setup(t)
  expect(apply(s,{type:'detach',actor:'t'}).ok).toBe(false)
  expect(legalActions(s,'t').some(c=>c.type==='detach')).toBe(false)
  const later=play(s,{type:'wait',actor:'t',seconds:12},[3,4]).state
  expect(later.creatures.t!.hp).toBe(23)
  later.creatures.t!.inventory.torch=1
  expect(clung(later,later.creatures.t!).map(c=>c.id)).toEqual(['t'])
  const burnt=play(later,{type:'detach',actor:'t'}).state.creatures.t!
  expect([burnt.hp,burnt.effects.length]).toEqual([22,0])
})

test('a swarm bites with half its dice once it is at half its hit points',()=>{
  const bites={type:'attack',actor:'a',target:'t',attack:'bites'} as const
  const s=fight(monster('swarm_of_insects','a',at(1)),dummy('t',2,1))
  expect(play(s,bites,[15,1,1,1,1]).state.creatures.t!.hp).toBe(26)
  s.creatures.a!.hp=11
  expect(play(s,bites,[15,1,1]).state.creatures.t!.hp).toBe(28)
})

test('a spy strikes twice and adds two dice of Sneak Attack once',()=>{
  const s=fight(monster('spy','a',at(1)),dummy('t',2,1),monster('bandit','b',at(3)))
  const stab={type:'attack',actor:'a',target:'t',attack:'shortsword'} as const
  const once=play(s,stab,[15,6,5,1]).state
  expect(once.creatures.t!.hp).toBe(16)
  expect(play(once,stab,[15,1]).state.creatures.t!.hp).toBe(13)
})

test('a giant poisonous snake poisons for half on a good save',()=>{
  const bite={type:'attack',actor:'a',target:'t',attack:'bite'} as const
  const s=fight(monster('giant_poisonous_snake','a',at(1)),dummy('t',2,1))
  expect(play(s,bite,[10,1,20,3,3,3]).state.creatures.t!.hp).toBe(21)
  expect(play(s,bite,[10,1,1,3,3,3]).state.creatures.t!.hp).toBe(16)
})

test('a hardened shell halves the first blow in close combat only, and hides the weakness',()=>{
  const c=dummy('a',1,1),t=dummy('t',2,1)
  c.attacks.club={name:'Club',hit:5,dice:{n:0,sides:4,bonus:6},damage:'bludgeoning'}
  c.action=2
  t.features=['Hardened']
  t.vulnerable=['bludgeoning']
  const club={type:'attack',actor:'a',target:'t',attack:'club'} as const
  const first=play(fight(c,t),club,[15]).state
  expect(first.creatures.t!.hp).toBe(27)
  expect(play(first,club,[15]).state.creatures.t!.hp).toBe(15)
})

test('Magic Resistance gives advantage on a save against a spell',()=>{
  const c=dummy('a',1,1),t=dummy('t',4,1)
  c.casting='wis'
  c.spells.sacredFlame={level:0,time:'action',range:60,targets:1,effect:'save',dice:{n:1,sides:8},damage:'radiant'}
  t.features=['Magic Resistance']
  expect(play(fight(c,t),{type:'cast',actor:'a',spell:'sacredFlame',targets:['t']},[2,18]).state.creatures.t!.hp).toBe(30)
})

test('dread spoils checks but not saves',()=>{
  const roll=(type:'check'|'save',stat:string,dread:boolean)=>{ const c=dummy('a',1,1); if(dread) c.effects.push({id:'dread',name:'Dread',source:'a',checks:'disadvantage'} as never); return JSON.stringify(play(setup(c),{type,actor:'a',stat,dc:12} as never,[18,3]).events) }
  expect(roll('check','athletics',true)).toContain('Dread')
  expect(roll('check','athletics',false)).not.toContain('Dread')
  expect(roll('save','str',true)).toBe(roll('save','str',false))
  const calm=dummy('a',1,1),uneasy=structuredClone(calm)
  uneasy.effects.push({id:'dread',name:'Dread',source:'a',checks:'disadvantage'} as never)
  expect(passive(uneasy,'perception')).toBe(passive(calm,'perception')-5)
})
