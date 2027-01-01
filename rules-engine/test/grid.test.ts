import {test,expect} from 'vitest'
import {apply,visibleTo,add,cover,monsters} from '../src'
import {dummy,setup,play} from './helpers'
test('16. footprints and movement through allies',()=>{
  const a=dummy('a'),b=dummy('b',1)
  b.team='a'
  const s=setup(a,b)
  const cmd={type:'move',actor:'a',path:[b.pos]} as const
  expect(apply(s,cmd).ok).toBe(false)
  expect(play(s,{...cmd,path:[b.pos,{x:2,y:0}]}).state.creatures.a?.moved).toBe(15)
  a.size='large'
  b.pos.x=6
  s.board.tiles['2,1']={wall:true}
  expect(apply(s,{...cmd,path:[{x:1,y:0}]}).ok).toBe(false)
})
test('doors, cover, corners, blindness and light',()=>{
  const a=dummy('a'),b=dummy('b',2)
  const s=setup(a,b)
  s.board.tiles['1,0']={door:'closed'}
  expect(visibleTo(s,'a').creatures).toEqual(['a'])
  expect(apply(s,{type:'move',actor:'a',path:[{x:1,y:1}]}).ok).toBe(false)
  const open=play(s,{type:'door',actor:'a',at:{x:1,y:0}}).state
  open.board.tiles['1,0']!.cover=5
  expect(cover(open,a,b)).toBe(5)
  open.board.light='dark'
  expect(visibleTo(open,'a').tiles).toEqual([])
  add(open.creatures.a!,'torch','a')
  expect(visibleTo(open,'a').creatures).toContain('b')
})
test('a creature made of fire is seen in the dark, and lights up who stands beside it',()=>{
  const a=dummy('a'),b=dummy('b',3),c=dummy('c',4)
  const s=setup(a,b,c)
  s.board.light='dark'
  expect(visibleTo(s,'a').creatures).toEqual(['a'])
  s.creatures.b!.features.push('Illumination')
  expect(visibleTo(s,'a').creatures).toEqual(['a','b','c'])
  s.creatures.b!.dead=true
  expect(visibleTo(s,'a').creatures).toEqual(['a'])
  expect(monsters.spider!.features).toContain('Illumination')
})
