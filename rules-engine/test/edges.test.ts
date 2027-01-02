/** Thin walls, rails and doors on the lines between squares. */
import {expect,test} from 'vitest'
import {apply,attackPreview,cover,current,encounter,hero,light,monster,reachableTiles,sees,suggestCommand} from '../src'
import type {Board,Command,Creature,Edge,Point} from '../src'
import {stepCost} from '../src/grid'

const at=(x:number,y:number):Point=>({x,y})
const room=(edges:Record<string,Edge>,...who:Creature[])=>encounter(who,{width:8,height:8,light:'bright',tiles:{},edges})
const wall:Edge={kind:'wall'}

test('a wall on a line stops steps, sight and attacks both ways',()=>{
  const s=room({'v:3,2':wall},hero('fighter',at(2,2)),monster('giantRat','rat',at(3,2)))
  const f=s.creatures.fighter!,r=s.creatures.rat!
  expect(stepCost(s,f,at(2,2),at(3,2),false)).toBe(Infinity)
  expect(stepCost(s,f,at(3,2),at(2,2),false)).toBe(Infinity)
  expect(sees(s,f,r)).toBe(false)
  expect(cover(s,f,r)).toBe(Infinity)
  s.order=['fighter','rat']
  expect(attackPreview(s,'fighter','rat','longsword')).toBeNull()
})
test('nobody cuts the corner of a wall',()=>{
  const f=hero('fighter',at(2,2))
  for(const e of ['v:3,2','h:3,3','h:2,3','v:3,3']) expect(stepCost(room({[e]:wall},f),f,at(2,2),at(3,3),false),e).toBe(Infinity)
  expect(stepCost(room({'v:4,2':wall},f),f,at(2,2),at(3,3),false)).toBe(5)
})
test('sight past the end of a wall gives half cover, and a closed corner gives none',()=>{
  const f=hero('fighter',at(2,2)),r=monster('giantRat','rat',at(3,3))
  expect(cover(room({'v:3,2':wall},f,r),f,r)).toBe(2)
  expect(cover(room({'v:3,2':wall,'h:2,3':wall},f,r),f,r)).toBe(Infinity)
})
test('a rail stops feet but not eyes',()=>{
  const f=hero('fighter',at(2,2)),r=monster('giantRat','rat',at(3,2)),s=room({'v:3,2':{kind:'rail'}},f,r)
  expect(stepCost(s,f,at(2,2),at(3,2),false)).toBe(Infinity)
  expect(sees(s,f,r)).toBe(true)
})
test('furniture cannot be stood on but can be seen over',()=>{
  const f=hero('fighter',at(2,2)),r=monster('giantRat','rat',at(5,2)),s=room({},f,r)
  s.board.tiles['3,2']={solid:true,cover:2}
  expect(reachableTiles(s,'fighter').some(t=>t.at.x===3&&t.at.y===2)).toBe(false)
  expect(cover(s,f,r)).toBe(2)
  expect(sees(s,f,r)).toBe(true)
})
test('doors on lines open from either side and block until then',()=>{
  const door=():Record<string,Edge>=>({'h:2,3':{kind:'door',open:false}})
  for(const from of [at(2,2),at(2,3)]) {
    const s=room(door(),hero('fighter',from)),cmd={type:'door',actor:'fighter',at:at(2,3),side:'top'}
    const f=s.creatures.fighter!
    expect(stepCost(s,f,at(2,2),at(2,3),false)).toBe(Infinity)
    const r=apply(s,cmd)
    if(!r.ok) throw r.reason
    expect(stepCost(r.state,f,at(2,2),at(2,3),false)).toBe(5)
  }
  const far=apply(room(door(),hero('fighter',at(3,2))),{type:'door',actor:'fighter',at:at(2,3),side:'top'})
  expect(far.ok).toBe(false)
})
test('a large creature needs a gap as wide as itself',()=>{
  const sp=monster('spider','sp',at(2,2)),walls:Record<string,Edge>={}
  for(let y=0;y<8;y++) if(y!==2) walls[`v:4,${y}`]=wall
  const s=room(walls,sp)
  expect(stepCost(s,sp,at(2,2),at(3,2),false)).toBe(Infinity)
  delete walls['v:4,3']
  expect(stepCost(s,sp,at(2,2),at(3,2),false)).toBe(5)
})
test('light stops at a wall',()=>{
  const s=room({'v:3,2':wall,'v:3,1':wall,'v:3,3':wall})
  s.board.light='dark'
  s.board.tiles['2,2']={source:10}
  expect(light(s,at(1,2))).toBe('bright')
  expect(light(s,at(3,2))).toBe('dark')
})
test('help and healing do not reach through a wall',()=>{
  const s=room({'v:3,2':wall},hero('cleric',at(2,2)),hero('fighter',at(3,2)),monster('giantRat','rat',at(7,7)))
  s.order=['cleric','fighter','rat']
  expect(apply(s,{type:'help',actor:'cleric',target:'fighter'}).ok).toBe(false)
  expect(apply(s,{type:'cast',actor:'cleric',spell:'cureWounds',targets:['fighter']}).ok).toBe(false)
})

test('tactics walk around a wall instead of getting stuck behind it',()=>{
  const edges:Record<string,{kind:'wall'}>={}
  for(let y=0;y<6;y++) edges['v:4,'+y]={kind:'wall'}
  const board:Board={width:9,height:8,light:'bright',tiles:{},edges}
  let s=encounter([hero('fighter',{x:3,y:1}),monster('giantRat','rat',{x:5,y:1})],board,4),turns=0
  const run=(cmd:Command)=>{const r=apply(s,cmd);if(r.ok) s=r.state;return r.ok}
  expect(run({type:'start',actor:'fighter',surprised:[]})).toBe(true)
  while(s.order.length&&turns++<200) {
    const id=s.pending?s.pending.choices[0]!.actor:current(s)!,cmd=suggestCommand(s,id)
    if(!cmd||!run(cmd)) run({type:'end',actor:id})
  }
  expect(s.outcome).toBeDefined()
})

test('somebody right behind a wall is walked around to, not waited for',()=>{
  const s=room({'v:3,1':wall,'v:3,2':wall,'v:3,3':wall},hero('fighter',at(2,2)),monster('giantRat','rat',at(3,2)))
  for(const [id,foe] of [['fighter','rat'],['rat','fighter']] as const) {
    s.order=[id,foe]; s.turn=0
    const c=s.creatures[id]!; c.action=1
    const cmd=suggestCommand(s,id)
    expect(cmd?.type).toBe('move')
    expect(apply(s,cmd!).ok).toBe(true)
  }
})
