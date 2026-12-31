import {test,expect} from 'vitest'
import {hero,ac,spellDC,spellAttack,add,apply} from '../src'
import {fight,play,dummy,setup} from './helpers'
const p={x:0,y:0}
test('party derived statistics, level 2 and Mage Armor',()=>{
  for(const [role,hp,armor] of [['fighter',12,18],['wizard',7,13],['rogue',9,14],['cleric',11,18]] as const) {
    const c=hero(role,p)
    expect([c.hp,ac(c)]).toEqual([hp,armor])
    expect(hero(role,p,2).maxHp).toBeGreaterThan(hp)
    if(c.casting) expect([spellDC(c),spellAttack(c),c.slots]).toEqual([13,5,2])
  }
  const s=play(setup(hero('wizard',p)),{type:'cast',actor:'wizard',spell:'mageArmor',targets:['wizard']}).state
  expect(ac(s.creatures.wizard!)).toBe(16)
})
test('5. Life healing and cap',()=>{
  const c=hero('cleric',p),a=dummy('a',1)
  const cmd={type:'cast',actor:c.id,spell:'cureWounds',targets:['a']} as const
  for(const hp of [2,26]) {
    a.hp=hp
    const r=play(setup(c,a),{...cmd,targets:['a']},[5])
    expect(r.rolls[0]?.total).toBe(11)
    expect(r.state.creatures.a?.hp).toBe(Math.min(30,hp+11))
  }
})
test('6. Shield pauses an attack and blocks all darts',()=>{
  const c=hero('wizard',p),a=hero('wizard',{x:1,y:0},1,'enemy')
  a.team='foes'
  a.attacks.club={name:'Club',hit:4,dice:{n:1,sides:4},damage:'bludgeoning'}
  const s=fight(a,c)
  for(const state of [
    play(s,{type:'attack',actor:a.id,target:c.id,attack:'club'},[13]).state,
    play(s,{type:'cast',actor:a.id,spell:'magicMissile',targets:Array(3).fill(c.id)}).state
  ]) {
    expect(state.pending?.choices[1]?.kind).toBe('shield')
    const result=play(state,{type:'respond',actor:c.id,choice:1},[3]).state
    expect(result.creatures.wizard?.hp).toBe(7)
    expect(result.creatures.wizard?.slots).toBe(1)
    expect(result.pending).toBeUndefined()
  }
})
test('8. Lucky rerolls a one exactly once',()=>{
  const r=play(setup(hero('rogue',p)),{type:'check',actor:'rogue',stat:'dex',dc:10},[1,1])
  expect(r.rolls[0]?.dice.map(d=>d.kept)).toEqual([false,true])
})
test('9. Sneak Attack refreshes on a different turn',()=>{
  const c=hero('rogue',p),a=dummy('a',1),friend=dummy('friend',1,1)
  friend.team=c.team
  const cmd={type:'attack',actor:c.id,target:'a',attack:'shortsword'} as const
  const first=play(fight(c,a,friend),cmd,[15,2,3])
  expect(first.rolls.some(e=>e.label==='Sneak Attack')).toBe(true)
  const second=play(first.state,{...cmd,offhand:true},[15,2])
  expect(second.rolls.some(e=>e.label==='Sneak Attack')).toBe(false)
  const next=play(second.state,{type:'end',actor:c.id}).state
  const paused=play(next,{type:'move',actor:'a',path:[{x:2,y:0}]}).state
  expect(play(paused,{type:'respond',actor:c.id,choice:1},[15,2,3]).rolls.some(e=>e.label==='Sneak Attack')).toBe(true)
})
test('10 and 11. massive damage and concentration',()=>{
  for(const amount of [13,14,22]) {
    const a=dummy('a',1),b=hero('wizard',p),ally=hero('fighter',{x:2,y:0})
    if(amount===22) {
      b.hp=b.maxHp=30
      b.concentration='bless'
      add(b,'test','wizard')
    }
    a.attacks.hit={name:'Hit',hit:5,dice:{n:1,sides:30},damage:'force'}
    b.slots=0
    const r=play(fight(a,b,ally),{type:'attack',actor:'a',target:b.id,attack:'hit'},[12,amount,8])
    const t=r.state.creatures.wizard!
    if(amount===22) expect(r.rolls.at(-1)?.target).toBe(11)
    else {
      expect(t.dead).toBe(amount===14)
      expect(t.hp).toBe(0)
    }
  }
})
