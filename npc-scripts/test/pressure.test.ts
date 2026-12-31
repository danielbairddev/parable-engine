/// <reference types="node" />
import {expect,test} from 'vitest'
import {NodeScriptRunner} from '../src/node'
import {Routines} from '../src'
import type {Action,Input,Result} from '../src'
import {input} from './scene'
import {decode} from '../src/validate'

function random(seed:number) {
  let n=seed
  return (size:number)=>{
    n^=n<<13
    n^=n>>>17
    n^=n<<5
    return Math.floor((n>>>0)/4294967296*size)
  }
}
const records:Action[]=[
  {type:'walk',to:'bar',pace:'stroll'},{type:'wait',seconds:99},{type:'face',target:'north'},
  {type:'use',place:'home',seconds:21},{type:'follow',person:'t',seconds:13},
  {type:'emote',name:'wave'},{type:'say',text:'Good morning!'}
]
// Independent predicates deliberately do not call the production action validator.
function verify(a:Action) {
  const duration=(v:unknown,max=600)=>typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<=max
  const position=(p:unknown)=>!!p&&typeof p==='object'&&Object.keys(p).length===2&&
    ['x','y'].every(k=>Number.isSafeInteger(Reflect.get(p,k))&&Math.abs(Reflect.get(p,k))<=1000000)
  const validPlace=(id:unknown)=>id==='home'||id==='bar'
  const fields=(...names:string[])=>Object.keys(a).sort().join()===['type',...names].sort().join()
  switch(a.type) {
    case 'walk':return fields('to','pace')&&(validPlace(a.to)||position(a.to))&&['stroll','walk','run'].includes(a.pace)
    case 'face':return fields('target')&&(position(a.target)||validPlace(a.target)||['north','east','west','south','t'].includes(String(a.target)))
    case 'wait':return fields('seconds')&&duration(a.seconds)
    case 'use':return fields('place','seconds')&&validPlace(a.place)&&duration(a.seconds)
    case 'emote':return fields('name')&&['wave','nod','point','sigh','laugh','startle','yawn','shrug'].includes(a.name)
    case 'follow':return fields('person','seconds')&&a.person==='t'&&duration(a.seconds,120)
    case 'say':return fields('text')&&typeof a.text==='string'&&a.text.length>0&&Array.from(a.text).length<=80&&
      !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(a.text)
    default:return false
  }
}
test('seed 98317: 12000 mixed values through the worker boundary and 1200 guest evaluations',async()=>{
  const rand=random(98317)
  const r=new NodeScriptRunner({timeoutMs:1500})
  const me=input()
  me.people=[{id:'t',kind:'guest',name:'T',x:2,y:1,distance:1}]
  let accepted=0,refused=0
  const odd=[false,null,true,[],{},-10,-1,0,1,120,121,600,601,1e100,1.5,'','bar','nobody','t','run','x'.repeat(81),'\nAb\u202e',
    {x:1,y:0},{x:0.1,y:2},JSON.parse('{"__proto__":{}}')]
  function value(depth:number):unknown {
    if(depth>3||!rand(3)) return odd[rand(odd.length)]
    const row:Record<string,unknown>={...records[rand(records.length)]!}
    const field=Object.keys(row)[rand(Object.keys(row).length)]!
    switch(rand(7)) {
      case 0:return Array.from({length:rand(11)},()=>value(depth+1))
      case 1:delete row[field];break
      case 2:row.cost=value(depth+1);break
      case 3:case 4:row[field]=value(depth+1);break
      case 5:return {type:'say',text:'\n\u202ehello'+rand(10)}
    }
    return row
  }
  function inspect(result:Result) {
    if(!result.ok) {refused++;return}
    accepted++
    if(!result.actions||result.actions.length>8||!result.actions.every(verify)) throw Error(JSON.stringify(result))
    if(JSON.stringify(JSON.parse(JSON.stringify(result)))!==JSON.stringify(result)) throw Error('Not JSON')
  }
  try {
    for(let i=0;i<12000;i++) {
      const actions=value(0)
      inspect(decode(JSON.stringify({actions,memory:{}}),me))
      if(i%10===0) inspect(await r.run('function next(me){return '+JSON.stringify(actions)+'}',me))
    }
    expect(accepted).toBeGreaterThan(1000)
    expect(refused).toBeGreaterThan(5000)
    console.log('Seeded fuzz',{accepted,refused})
  } finally {await r.dispose()}
},30000)
test('50 residents over 24 simulated hours through the real worker',async()=>{
  const r=new NodeScriptRunner({queueLimit:128,timeoutMs:1000})
  const routines=new Routines(r)
  const randomInt=random(493)
  const views=Array.from({length:50},(_,i)=>({...input(),id:'npc'+i}))
  const totals:number[]=[]
  const sources=[
    'function next(){return [walk("bar"),wait(600),wait(600),wait(600),walk("home"),wait(600),wait(600),wait(600)]}',
    'function next(){return []}','function next(){return walk("bar")}',
    'function next(){return use("nowhere",2)}','function next(){throw Error("broken")}'
  ]
  const due=views.map(()=>0)
  views.forEach((v,i)=>routines.install(v.id,'s'+i%5,sources[i%5]!))
  try {
    for(let h=0;h<24;h++) {
      const before=r.stats.runs
      // A dense burst of 20 frames at each hour boundary, followed by one minute samples.
      const frames=[...Array.from({length:20},(_,i)=>i/20),...Array.from({length:59},(_,i)=>(i+1)*60)]
      for(const offset of frames) {
        const now=h*3600+offset
        const jobs:Promise<void>[]=[]
        for(const [i,view] of views.entries()) {
          view.hour=h
          view.minute=Math.floor(offset/60)
          if(now>=due[i]!) {
            const action=routines.current(view.id)
            if(i%5===2&&action.type==='walk') routines.actionFailed(view.id,'no_path')
            else routines.actionDone(view.id)
            due[i]=now+1
          }
          if(randomInt(350)===0) routines.notice(view.id,{kind:'noise',x:1,y:2})
          routines.tick(now,view)
          if(!routines.state(view.id).disabled) jobs.push(routines.settled(view.id))
        }
        await Promise.all(jobs)
        for(const [i,v] of views.entries()) {
          const action=routines.current(v.id)
          if(action.type==='wait'&&action.seconds>1&&due[i]!<=now+1) due[i]=now+action.seconds
        }
      }
      totals.push(r.stats.runs-before)
    }
    expect(views.filter(v=>routines.state(v.id).disabled)).toHaveLength(20)
    expect(r.stats.peakQueue).toBeLessThanOrEqual(50)
    expect(r.stats.restarts).toBe(0)
    expect(Math.max(...totals)).toBeLessThanOrEqual(50*62)
    console.log('Storm',JSON.stringify({runs:r.stats.runs,hourly:totals,perHour:r.stats.runs/24,peak:r.stats.peakQueue}))
  } finally {await r.dispose()}
},40000)
test('warm round trip, hard replacement, handle lifetime and disposal over 2000 calls',async()=>{
  const r=new NodeScriptRunner({timeoutMs:500})
  const normal='function next(me){me.memory.counter=(me.memory.counter??0)+1;return [walk("bar"),use("bar",15)]}'
  const me=input(),times:number[]=[],rss:number[]=[],wasm:number[]=[]
  try {
    expect((await r.run(normal,me)).ok).toBe(true)
    for(let i=1;i<=2000;i++) {
      const start=performance.now()
      const result=await r.run(normal,me)
      times.push(performance.now()-start)
      if(!result.ok||result.memory.counter!==1) throw Error('Invalid decision at '+i)
      if(i%250===0) {
        rss.push(process.memoryUsage.rss())
        wasm.push(r.stats.wasmBytes)
      }
    }
    expect(r.stats.readyWorkers).toBe(1)
    expect(wasm).toHaveLength(8)
    expect(wasm[0]).toBeGreaterThan(0)
    expect(new Set(wasm).size).toBe(1)
    const baseline=Math.max(...rss.slice(0,4))
    expect(Math.max(...rss.slice(4))-baseline).toBeLessThan(32*1024*1024)
    const freeze='function next(){let a=[];a[4294967290]=1;a.indexOf(5);return []}'
    const failed=await r.run(freeze,me)
    const start=performance.now()
    expect(failed).toMatchObject({ok:false,code:'frozen'})
    expect((await r.run(normal,me)).ok).toBe(true)
    const replace=performance.now()-start
    times.sort((a,b)=>a-b)
    console.log('Worker measures',JSON.stringify({medianMs:times[1000],p95Ms:times[1899],
      replacementAndRunMs:replace,wasmBytes:wasm,rssMiB:rss.map(n=>Math.round(n/104857.6)/10)}))
  } finally {await r.dispose()}
  expect(r.busy).toBe(false)
  expect(r.queued).toBe(0)
  await r.dispose()
},25000)
