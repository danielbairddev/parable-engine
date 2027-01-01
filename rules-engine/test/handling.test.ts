import {describe,expect,it} from 'vitest'
import {apply,screened} from '../src'
import {dummy,fight,play} from './helpers'

describe('handling an object',()=>{
  it('is free once a turn, then takes the action, then is over',()=>{
    let s=fight(dummy('a',1,1),dummy('b',8,8))
    s=play(s,{type:'handle',actor:'a',what:'opens a barrel'}).state
    expect(s.creatures.a).toMatchObject({interaction:0,action:1})
    s=play(s,{type:'handle',actor:'a',what:'takes a rope'}).state
    expect(s.creatures.a!.action).toBe(0)
    expect(apply(s,{type:'handle',actor:'a',what:'takes a mug'})).toMatchObject({ok:false,reason:{code:'ACTION'}})
  })
  it('needs words and an encounter',()=>{
    const s=fight(dummy('a',1,1),dummy('b',8,8))
    expect(apply(s,{type:'handle',actor:'a',what:' '})).toMatchObject({ok:false,reason:{code:'WHAT'}})
    expect(apply({...s,order:[]},{type:'handle',actor:'a',what:'opens a barrel'})).toMatchObject({ok:false,reason:{code:'ENCOUNTER'}})
  })
})
describe('hiding behind furniture',()=>{
  const barrel=(x:number,y:number)=>{const s=fight({...dummy('a',2,2),training:{stealth:1}},dummy('b',7,2));s.board.tiles[`${x},${y}`]={solid:true,cover:2};return s}
  it('works when it stands between you and whoever is looking',()=>{
    const s=barrel(3,2)
    expect(screened(s,s.creatures.b!,s.creatures.a!)).toBe(true)
    expect(play(s,{type:'hide',actor:'a'},[20]).state.creatures.a!.hidden).toBeGreaterThan(0)
    expect(play(s,{type:'hide',actor:'a'},[1]).state.creatures.a!.hidden).toBe(0)
  })
  it('fails when it is behind you, out of reach, or not there',()=>{
    for(const [x,y] of [[1,2],[5,2],[9,9]] as const) expect(apply(barrel(x,y),{type:'hide',actor:'a'})).toMatchObject({ok:false,reason:{code:'SEEN'}})
  })
  it('ends when somebody walks around it',()=>{
    let s=play(barrel(3,2),{type:'hide',actor:'a'},[20]).state
    s=play(s,{type:'end',actor:'a'}).state
    s=play(s,{type:'move',actor:'b',path:[{x:6,y:3},{x:5,y:3},{x:4,y:3},{x:3,y:3}]}).state
    expect(s.creatures.a!.hidden).toBe(0)
  })
})
