import {test,expect} from 'vitest'
import {apply} from '../src'
import {fight,dummy,play} from './helpers'
test('7. pause before leaving reach, disengage avoids it',()=>{
  const a=dummy('a',1),b=dummy('b')
  b.attacks.club={name:'Club',dice:{n:1,sides:4},damage:'bludgeoning'}
  const s=fight(a,b)
  const cmd={type:'move',actor:'a',path:[{x:2,y:0},{x:3,y:0}]} as const
  const r=play(s,{...cmd,path:[...cmd.path]},[]).state
  expect(r.pending?.choices[1]?.kind).toBe('opportunity')
  expect(r.creatures.a?.pos.x).toBe(1)
  expect(apply(r,{type:'end',actor:'a'}).ok).toBe(false)
  expect(apply(r,{type:'respond',actor:'a',choice:1}).ok).toBe(false)
  const done=play(r,{type:'respond',actor:'b',choice:1},[12,3]).state
  expect(done.creatures.a?.pos.x).toBe(3)
  expect(done.creatures.b?.reaction).toBe(0)
  expect(done.creatures.a?.hp).toBe(27)
  expect(done.pending).toBeUndefined()
  const safe=play(s,{type:'disengage',actor:'a'}).state
  expect(play(safe,{...cmd,path:[...cmd.path]}).state.pending).toBeUndefined()
})
test('Ready fires after triggering step and resumes the move',()=>{
  const a=dummy('a',1),b=dummy('b')
  a.attacks.club={name:'Club',dice:{n:1,sides:4},damage:'bludgeoning'}
  const r=play(fight(a,b),{type:'ready',actor:'a',trigger:'move',command:{type:'attack',actor:'a',target:'b',attack:'club'}}).state
  const next=play(r,{type:'end',actor:'a'}).state
  const paused=play(next,{type:'move',actor:'b',path:[{x:0,y:1}]}).state
  expect(paused.pending?.choices[1]?.kind).toBe('ready')
  expect(play(paused,{type:'respond',actor:'a',choice:1},[15,2]).state.creatures.b?.hp).toBe(28)
})
