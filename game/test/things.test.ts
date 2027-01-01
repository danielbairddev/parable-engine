import {afterEach,expect,it} from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
let t:Table
afterEach(()=>t.dispose())
const make=()=>{t=new Table(taproom);t.game.options.instant=true;return t.snapshot().objects.find(o=>!o.fixed)!}
const until=(done:()=>boolean)=>{for(let i=0;i<4000&&!done();i++)t.step(.05)}

it('lists the objects in the room with what the rules need to know',()=>{
  const o=make()
  expect(o).toMatchObject({id:expect.any(String),name:expect.any(String),material:expect.any(String),hp:o.max})
  expect(o.squares.length).toBeGreaterThan(0)
  expect(new Set(t.snapshot().objects.map(o=>o.id)).size).toBe(t.snapshot().objects.length)
})
it('lets a player look at an object and smash it, and says why not',()=>{
  const o=make(),said=t.game.log.length
  expect(t.send({op:'look',id:o.id},'player')).toEqual({ok:true})
  until(()=>t.game.log.length>said)
  expect(t.game.log.length).toBeGreaterThan(said)
  expect(t.send({op:'smash',id:o.id},'player')).toEqual({ok:true})
  until(()=>!!t.snapshot().objects.find(x=>x.id===o.id)?.broken)
  expect(t.snapshot().objects.find(x=>x.id===o.id)).toMatchObject({broken:true,hp:0})
  expect(t.events.some(e=>e.kind==='object'&&(e.data as {broken?:boolean}).broken)).toBe(true)
  expect(t.send({op:'smash',id:o.id},'player')).toMatchObject({ok:false,error:{message:expect.stringMatching(/in pieces/)}})
  expect(t.send({op:'smash',id:'no such thing'},'player')).toMatchObject({ok:false})
})
it('understands plain words when no dungeon master is there',()=>{
  const o=make()
  t.send({op:'say',text:`I smash the ${o.name.toLowerCase()}`},'player')
  until(()=>t.snapshot().objects.some(x=>x.broken))
  expect(t.snapshot().objects.find(x=>x.broken)?.name.toLowerCase()).toContain(o.name.toLowerCase().split(' ').at(-1))
})
it('sends little when something breaks',()=>{
  const o=make(),before=new Map(Object.entries(t.frame().props).map(([k,v])=>[k,JSON.stringify(v)]))
  t.send({op:'deed',action:{do:'break',to:o.id}})
  const after=Object.entries(t.frame().props)
  expect(after.filter(([,v])=>!before.size||![...before.values()].includes(JSON.stringify(v))).length).toBeLessThan(4)
})
