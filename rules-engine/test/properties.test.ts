import {expect,test} from 'vitest'
import {apply,applyAdmin,legalActions,all,current,suggestCommand,hero,monster,encounter} from '../src'
import type {Command,State} from '../src'
import {cells,key} from '../src/grid'
import {scenario} from './maps'
function random(seed:number) {
  let value=seed
  return (limit:number)=>{
    value^=value<<13
    value^=value>>>17
    value^=value<<5
    return Math.floor((value>>>0)/4294967296*limit)
  }
}
function verify(s:State) {
  const occupied=new Set<string>()
  for(const c of all(s)) {
    if(!(c.hp>=0&&c.hp<=c.maxHp)||![c.action,c.bonus,c.reaction,c.interaction,c.hd,c.slots,c.temp,...Object.values(c.inventory)].every(n=>Number.isInteger(n)&&n>=0))
      throw Error('Resource bounds '+c.id)
    if(c.dead||c.type==='object') continue
    for(const p of cells(c)) {
      if(occupied.has(key(p))) throw Error('Overlapping creatures at '+key(p)+JSON.stringify([s.seed,s.round,s.pending?.jobs.map(j=>j.command),all(s).map(t=>[t.id,t.pos,t.dead])]))
      occupied.add(key(p))
    }
  }
}
test('seeded mixed input, immutability, bounds, round trip and deterministic replay',()=>{
  const next=random(413)
  let valid=0,invalid=0
  for(let batch=0;batch<80;batch++) {
    const {s,start}=scenario((['Cellar','Well room','Lab'] as const)[batch%3]!,batch+1)
    let state=s
    const log:unknown[]=[]
    for(let i=0;i<80&&!state.outcome;i++) {
      const actor=state.pending?.choices[0]?.actor??current(state)!
      const garbage:unknown[]=[undefined,null,[],false,'attack',42,NaN,{type:'end',actor:'unknown'},
        {type:'move',actor,path:[{x:next(10),y:-1}]},{type:'wait',actor,seconds:NaN},
        {type:'attack',actor,target:'__proto__',attack:'constructor'},
        {type:'respond',actor,choice:-1},{type:'end',actor,roll:20},{type:'cast',actor,targets:[42],spell:'sleep'},
        {type:'admin',actor,field:'encounter',value:{}},{type:'move',actor,path:[null]},{type:'end',actor,bonus:0}]
      const cmd=!i?start:next(2)?garbage[next(garbage.length)]:suggestCommand(state,actor)
      const before=JSON.stringify(state)
      const result=apply(state,cmd)
      if(before!==JSON.stringify(state)) throw Error('Input mutation')
      log.push(cmd)
      if(result.ok) {
        valid++
        verify(result.state)
        if(i%12===0) expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result)
        const json=JSON.stringify(result)
        if(JSON.stringify(JSON.parse(json))!==json||json.includes('null')&&result.events.some(e=>e.type==='roll'&&!Number.isFinite(e.total))) throw Error('Serialization')
        state=result.state
      } else {
        if(!result.reason.code||!result.reason.message) throw Error('Missing refusal details')
        invalid++
      }
    }
    const replay=log.reduce<State>((state,cmd)=>{
      const r=apply(state,cmd)
      return r.ok?r.state:state
    },s)
    expect(replay).toStrictEqual(state)
  }
  expect(valid+invalid).toBeGreaterThan(3000)
  expect(invalid).toBeGreaterThan(1000)
  expect(valid).toBeGreaterThan(1000)
},20000)
test('every listed command is accepted, including pending states and exploration',()=>{
  const next=random(812)
  const start=encounter([hero('wizard',{x:1,y:1}),hero('rogue',{x:2,y:2}),monster('giantRat','r',{x:3,y:1})],
    {width:5,height:4,light:'bright',tiles:{'1,0':{door:'closed'},'3,2':{difficult:true}}})
  let s=start,count=0
  for(let n=0;n<50;n++) {
    const actor=s.pending?.choices[0]?.actor??current(s)??'wizard'
    const options=legalActions(s,actor)
    expect(options.length).toBeGreaterThan(0)
    for(const cmd of options) {
      const r=apply(s,cmd)
      if(!r.ok) throw Error(JSON.stringify([cmd,r.reason]))
      verify(r.state)
      count++
    }
    const cmd=!s.order.length?{type:'start',actor,surprised:[]}:next(3)?suggestCommand(s,actor):options[next(options.length)]
    const r=apply(s,cmd)
    if(!r.ok) throw Error(JSON.stringify([cmd,r.reason]))
    s=r.state.outcome?start:r.state
  }
  expect(count).toBeGreaterThan(100)
},15000)
test('admin records both values, ordinary commands reject privileged data',()=>{
  const c=hero('fighter',{x:0,y:0})
  const s=encounter([c],{width:5,height:5,light:'bright',tiles:{}})
  const change={field:'creature',id:c.id,value:{...c,hp:1}} as const
  expect(apply(s,change).ok).toBe(false)
  const result=applyAdmin(s,change)
  expect(result.ok&&result.events[0]).toEqual({type:'admin',old:c,value:change.value})
  expect(c.hp).toBe(12)
})
