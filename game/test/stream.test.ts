import { afterEach, expect, test } from 'vitest'
import { encode, merge, split, type Parts } from '../host/patch'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { Smooth } from '../src/smooth'

const tables:Table[]=[]
afterEach(async()=>{await Promise.all(tables.splice(0).map(t=>t.dispose()))})
const open=()=>{const t=new Table(taproom);tables.push(t);return t}
const plain=(x:unknown)=>JSON.parse(JSON.stringify(x))

test('a page that only gets the changes ends up with the same table as the host',()=>{
  const t=open()
  let sent:Parts|undefined, page:object|undefined, sizes:number[]=[]
  const update=()=>{
    const frame=plain(t.frame()),now=split(frame),line=encode(now,sent)
    sent=now; page=merge(sent&&page,JSON.parse(line)); sizes.push(line.length)
    expect(page).toEqual(frame)
  }
  update()
  for(let i=0;i<60;i++){t.send({op:'keys',x:i%3-1,y:1},'player');t.step(.05);update()}
  t.send({op:'attack',id:'host'},'player');update()
  t.send({op:'choice',index:0,title:t.game.scene!.title},'player')
  for(let i=0;i<60;i++){t.step(.05);update()}
  const [first,...rest]=sizes, usual=rest.sort((a,b)=>a-b)[rest.length>>1]
  expect(usual).toBeLessThan(first/5)
})

test('merging keeps what did not change, leaves the old frame alone and drops what is gone',()=>{
  const old=merge<any>(undefined,{v:1,full:true,set:{map:{w:1},'save/gold':1,'save/state/time':4,'save/battle':{id:'x'}}})
  const next=merge<any>(old,{v:1,set:{'save/state/time':5},gone:['save/battle']})
  expect(next).toEqual({map:{w:1},save:{gold:1,state:{time:5}}})
  expect(next.map).toBe(old.map)
  expect(old.save).toEqual({gold:1,state:{time:4},battle:{id:'x'}})
})

test('quiet time is not reported as a change of the world',()=>{
  const t=open()
  for(let i=0;i<20;i++)t.step(.05)
  const before=t.events.filter(e=>e.kind==='state').length
  for(let i=0;i<200;i++)t.step(.05)
  expect(t.events.filter(e=>e.kind==='state').length-before).toBeLessThan(5)
  t.send({op:'flag',key:'bell',value:true});t.step(.05)
  expect(t.events.filter(e=>e.kind==='state').at(-1)!.data).toMatchObject({flags:{bell:true}})
})

test('people glide between updates, and jump only when the distance is no walk',()=>{
  const s=new Smooth(), at=(x:number)=>[{id:'a',x,y:0,walked:x} as any]
  s.begin(0);s.people(at(0))
  s.begin(50);const [u]=s.people(at(1))
  s.move(50);expect(u.x).toBe(0)
  s.move(75);expect(u.x).toBeCloseTo(.5)
  s.move(500);expect(u.x).toBe(1)
  s.begin(550);expect(s.people(at(9))[0].x).toBe(9)
})
