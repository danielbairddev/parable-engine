import {describe,expect,it} from 'vitest'
import {apply,applyAdmin,encounter,hero,light,monster,reachableTiles,suggestCommand,type SaveEffect,type State} from '../src'

const fire:SaveEffect={ability:'dex',dc:30,dice:{n:1,sides:1},damage:'fire',half:true}
const yard=(tiles:State['board']['tiles']={},seed=7)=>encounter([hero('fighter',{x:1,y:1}),monster('giantRat','rat',{x:6,y:6})],{width:8,height:8,light:'bright',tiles},seed)
const fight=(s:State,first='fighter')=>{
  const r=applyAdmin(s,{field:'encounter',value:{order:[first,first==='fighter'?'rat':'fighter'],turn:0,round:1,active:true}} as never)
  if(!r.ok)throw new Error(JSON.stringify(r)); return r.state
}
const go=(s:State,...path:{x:number;y:number}[])=>{const r=apply(s,{type:'move',actor:'fighter',path});if(!r.ok)throw new Error(JSON.stringify(r.reason));return r}

describe('burning and slippery ground',()=>{
  it('hurts whoever walks in, once a turn, and again when they stay',()=>{
    let s=fight(yard({'2,1':{hazard:fire},'3,1':{hazard:fire}})),full=s.creatures.fighter!.hp
    s=go(s,{x:2,y:1},{x:3,y:1}).state
    expect(s.creatures.fighter!.hp).toBe(full-1)
    const end=apply(s,{type:'end',actor:'fighter'})
    expect(end.ok&&end.state.creatures.fighter!.hp).toBe(full-1)
  })
  it('burns somebody who starts and ends a turn in the flames',()=>{
    let s=fight(yard({'1,1':{hazard:fire}})),full=s.creatures.fighter!.hp
    const r=apply(s,{type:'end',actor:'fighter'})
    expect(r.ok&&r.state.creatures.fighter!.hp).toBe(full-1)
  })
  it('makes oil slow going, and counts the flames on the way',()=>{
    const s=fight(yard({'2,1':{slick:true},'1,2':{hazard:fire}})),l=reachableTiles(s,'fighter')
    expect(l.find(r=>r.at.x===2&&r.at.y===1)).toMatchObject({cost:10,perils:0})
    expect(l.find(r=>r.at.x===1&&r.at.y===2)).toMatchObject({cost:5,perils:1})
  })
  it('lights up the dark',()=>{
    const s=yard({'7,7':{hazard:fire}}); s.board.light='dark'
    expect(light(s,{x:7,y:6})).not.toBe('dark')
    expect(light(s,{x:0,y:0})).toBe('dark')
  })
  it('keeps monsters from walking through fire when there is a way around',()=>{
    const wall=Object.fromEntries([1,2,3,4,5,6].map(y=>[`4,${y}`,{hazard:fire}]))
    let s=fight(yard(wall),'rat')
    for(let i=0;i<8&&s.order[s.turn]==='rat';i++){
      const r=apply(s,suggestCommand(s,'rat'));if(!r.ok)throw new Error(JSON.stringify(r.reason)); s=r.state
    }
    expect(s.creatures.rat!.hp).toBe(s.creatures.rat!.maxHp)
  })
})
describe('doing something the rules have no name for',()=>{
  it('costs an action and can ask for a check',()=>{
    const s=fight(yard()),r=apply(s,{type:'improvise',actor:'fighter',what:'pushes a barrel',stat:'athletics',dc:10})
    if(!r.ok)throw new Error('refused')
    expect(r.state.creatures.fighter!.action).toBe(0)
    expect(r.events.some(e=>e.type==='roll')).toBe(true)
    expect(apply(r.state,{type:'improvise',actor:'fighter',what:'pushes it again'})).toMatchObject({ok:false})
  })
})
