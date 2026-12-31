import {test,expect} from 'vitest'
import {add,hero,monster,apply,condition,legalActions,attackPreview,suggestCommand,copy} from '../src'
import {dummy,fight,play,setup} from './helpers'
test('starter longsword critical, including Dueling, and a critical miss',()=>{
  const f=hero('fighter',{x:0,y:0}),t=dummy('target',1)
  const cmd={type:'attack',actor:f.id,target:t.id,attack:'longsword'} as const
  const s=fight(f,t)
  expect(play(s,cmd,[20,4,7]).rolls.at(-1)?.total).toBe(16)
  expect(play(s,cmd,[1]).state.creatures.target?.hp).toBe(30)
  expect(attackPreview(s,f.id,t.id,'longsword')?.averageDamage).toBe(9.5)
})
test('racial saving throw sources',()=>{
  for(const [role,against] of [['rogue','fear'],['wizard','charm'],['cleric','poison']] as const) {
    const c=hero(role,{x:1,y:1})
    const result=play(setup(c),{type:'save',actor:role,stat:'wis',dc:12,against},[4,16])
    expect(result.rolls[0]?.advantages.length).toBe(1)
    expect(result.rolls[0]?.dice.length).toBe(2)
  }
})
test('nested opportunity and Shield pause across JSON and decline preserves the reaction',()=>{
  const w=hero('wizard',{x:1,y:0}),e=dummy('e')
  e.attacks.spear={name:'Spear',dice:{n:1,sides:6},damage:'piercing',hit:5}
  const initial=fight(w,e)
  const move={type:'move',actor:w.id,path:[{x:2,y:0},{x:3,y:0}]} as const
  const first=play(initial,{...move,path:[...move.path]}).state
  const declined=play(first,{type:'respond',actor:e.id,choice:0}).state
  expect(declined.creatures.e?.reaction).toBe(1)
  const nested=play(copy(first),{type:'respond',actor:e.id,choice:1},[12]).state
  expect(nested.pending?.choices[1]?.kind).toBe('shield')
  expect(nested.creatures.wizard?.pos.x).toBe(1)
  const final=play(copy(nested),{type:'respond',actor:w.id,choice:1}).state
  expect(final.creatures.wizard?.hp).toBe(7)
  expect(final.creatures.wizard?.pos.x).toBe(3)
  expect(final.pending).toBeUndefined()
})
test('death save natural 20 and natural 1 operate on an actual turn',()=>{
  const a=dummy('a'),t=hero('fighter',{x:1,y:1}),b=hero('rogue',{x:2,y:2})
  t.hp=0
  add(t,'dying',t.id,'unconscious')
  const s=fight(a,t,b)
  const next={type:'end',actor:a.id} as const
  const healed=play(s,next,[20]).state.creatures.fighter!
  expect(healed.hp).toBe(1)
  expect(condition(healed,'unconscious')).toBe(false)
  expect(play(s,next,[1]).state.creatures.fighter?.failures).toBe(2)
})
test('DCs, die scripts, prototypes and nested command injection',()=>{
  const a=dummy('a'),s=setup(a)
  const cmd={type:'check',actor:'a',stat:'str',dc:11}
  const before=copy(s)
  for(const x of [{...cmd,script:[20]},{...cmd,seed:4},{...cmd,dc:Infinity},{...cmd,dc:1.5},
    {...cmd,actor:'toString'},Object.create(cmd),{...cmd,guidance:null},{...cmd,advantage:3},
    {type:'ready',actor:a.id,trigger:'move',command:{type:'admin',field:'creature',id:'a',value:null}}]) {
    expect(apply(s,x).ok).toBe(false)
    expect(s).toStrictEqual(before)
  }
})
test('DM checks cannot be used to supply rolls or reset combat resources',()=>{
  const a=hero('fighter',{x:0,y:0}),b=dummy('b',1)
  const s=fight(a,b)
  for(const type of ['check','save','contest','wait','start','rest','respond']) {
    const cmd={type,actor:a.id,stat:'dex',dc:10,target:b.id,opposed:'str',surprised:[],long:true}
    expect(apply(s,cmd).ok).toBe(false)
  }
  const attack={type:'attack',actor:a.id,target:'b',attack:'longsword'} as const
  const hit=play(s,attack,[16,3]).state
  expect(apply(hit,attack).ok).toBe(false)
  expect(apply(hit,{type:'check',actor:a.id,stat:'dex',dc:10}).ok).toBe(false)
  expect(hit.creatures.fighter?.action).toBe(0)
  expect(s.creatures.fighter?.action).toBe(1)
})
test('damage can spoil a readied cantrip before the trigger',()=>{
  const c=hero('wizard',{x:0,y:0}),b=dummy('b',1)
  b.attacks.club={name:'Club',hit:4,dice:{n:1,sides:4},damage:'bludgeoning'}
  const s=play(fight(c,b),{type:'ready',actor:c.id,trigger:'move',command:{type:'cast',actor:c.id,spell:'fireBolt',targets:['b']}}).state
  const turn=play(s,{type:'end',actor:c.id}).state
  const r=play(turn,{type:'attack',actor:'b',target:c.id,attack:'club'},[14])
  const declined=play(r.state,{type:'respond',actor:c.id,choice:0},[1,3]).state
  expect(declined.creatures.wizard?.concentration).toBeUndefined()
  expect(declined.creatures.wizard?.ready).toBeUndefined()
})
