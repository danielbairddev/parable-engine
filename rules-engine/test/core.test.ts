import {test,expect} from 'vitest'
import {apply,passive,mod,proficiency,add} from '../src'
import {dummy,setup,play} from './helpers'
test('ability modifiers, expertise, checks, contests and replay',()=>{
  const a=dummy('a')
  a.training.perception=2
  expect([mod(9),proficiency(2),passive(a,'perception')]).toEqual([-1,2,14])
  const s=setup(a,dummy('b',1))
  const cmd={type:'contest',actor:'a',target:'b',stat:'athletics',opposed:'acrobatics'} as const
  expect(apply(s,cmd)).toEqual(apply(s,cmd))
  expect(play(s,cmd,[12,12]).rolls[1]?.outcome).toBe('failure')
  expect(s.position).toBe(0)
  for(const dc of [NaN,-1,'1',null,{},undefined]) expect(apply(s,{type:'save',actor:'a',stat:'dex',dc}).ok).toBe(false)
})
test('2. advantage cancels all disadvantage',()=>{
  const a=dummy('a')
  add(a,'help','a')
  add(a,'toxin','a','poisoned')
  const r=play(setup(a),{type:'check',actor:'a',stat:'athletics',dc:10,advantage:true},[10])
  expect(r.rolls[0]?.advantages).toHaveLength(2)
  expect(r.rolls[0]?.dice).toHaveLength(1)
})
