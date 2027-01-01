import {describe,expect,it} from 'vitest'
import {apply,cover,distance,encounter,hero,monster,thing,attackPreview,type State} from '../src'

const yard=(tiles:State['board']['tiles']={}) => {
  const s=encounter([hero('fighter',{x:1,y:1}),hero('wizard',{x:1,y:3})],{width:8,height:8,light:'bright',tiles},7)
  s.creatures.barrel=thing('barrel','Barrel',{x:2,y:1},15,18)
  return s
}
const hit=(s:State,target='barrel') => apply(s,{type:'attack',actor:'fighter',target,attack:'longsword'})

describe('things that can be broken',()=>{
  it('can be attacked without starting a fight, over and over',()=>{
    let s=yard()
    for(let i=0;i<60&&!s.creatures.barrel!.dead;i++) {
      const r=hit(s)
      expect(r.ok).toBe(true)
      if(r.ok) s=r.state
    }
    expect(s.creatures.barrel!.dead).toBe(true)
    expect(s.order).toEqual([])
  })
  it('does not let people be attacked without a fight',()=>{
    const s=yard()
    s.creatures.rat=monster('giantRat','rat',{x:2,y:2})
    expect(hit(s,'rat')).toMatchObject({ok:false,reason:{code:'ENCOUNTER'}})
    expect(hit(s,'nobody').ok).toBe(false)
  })
  it('is never hidden behind itself',()=>{
    const s=yard({'2,1':{solid:true,cover:2}})
    expect(cover(s,s.creatures.fighter!,s.creatures.barrel!)).toBe(0)
    expect(distance(s.creatures.fighter!,s.creatures.barrel!)).toBe(5)
    s.board.tiles['2,1']={wall:true}
    expect(cover(s,s.creatures.fighter!,s.creatures.barrel!)).toBe(0)
    expect(hit(s).ok).toBe(true)
    s.board.tiles['2,1']={solid:true,cover:2}
    s.creatures.far=thing('far','Crate',{x:4,y:1},15,4)
    expect(cover(s,s.creatures.fighter!,s.creatures.far)).toBe(2)
  })
  it('cannot be surprised, sneaked up on, poisoned, or hit by spells that need a creature',()=>{
    const s=yard()
    s.board.light='dark'
    s.creatures.fighter!.effects.push({name:'light',source:'fighter'})
    s.order=['fighter','wizard'];s.turn=0
    const look=attackPreview(s,'fighter','barrel','longsword')
    expect(look?.advantages??[]).toEqual([])
    s.order=['wizard']
    expect(apply(s,{type:'cast',actor:'wizard',spell:'magicMissile',targets:['barrel','barrel','barrel']}).ok).toBe(false)
  })
})
