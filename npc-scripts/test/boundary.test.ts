import {test,expect} from 'vitest'
import {NodeScriptRunner} from '../src/node'
import {input} from './scene'
test('limits measured in UTF-8 and dirty queue admission cannot damage following calls',async()=>{
  const r=new NodeScriptRunner({timeoutMs:1000,queueLimit:1})
  const normal='function next(){return wait(3)}'
  try {
    const start=r.run(normal,input())
    expect(await r.run(normal,input())).toMatchObject({ok:false,code:'too_big'})
    expect((await start).ok).toBe(true)
    for(const [bytes,ok] of [[8192,true],[8193,false]] as const) {
      const source=normal+'//'+' '.repeat(bytes-2-normal.length)
      expect((await r.run(source,input())).ok).toBe(ok)
    }
    const bytes=await r.run('function next(me){me.memory.x="a".repeat(2040);return []}',input())
    expect(bytes.ok).toBe(true)
    const valid=await r.run('function next(me){me.memory.x="😀".repeat(510);return []}',input())
    expect(valid.ok).toBe(true)
    expect(await r.run('function next(me){me.memory.x="😀".repeat(511);return []}',input())).toMatchObject({ok:false,code:'bad_memory'})
  } finally {await r.dispose()}
})
test('exception inspection never invokes scripted getters and imported host capabilities are absent',async()=>{
  const r=new NodeScriptRunner({timeoutMs:1000})
  try {
    const environment=await r.run(`function next(me){
      const names=['process','require','fetch','window','self','global','performance','crypto',
        'Date','Proxy','SharedArrayBuffer','Atomics','XMLHttpRequest','WebAssembly','WebSocket','postMessage',
        'console','setTimeout','eval','Function']
      return names.some(x=>x in globalThis) ? say("unexpected") : wait(2)
    }`,input())
    expect(environment).toEqual({ok:true,memory:{},actions:[{type:'wait',seconds:2}]})
    for(const body of [
      'throw {get message(){for(;;){}},get stack(){for(;;){}}}',
      'throw {toString(){for(;;){}},valueOf(){for(;;){}}}',
      'throw {stack:{toString(){for(;;){}}},message:{toString(){for(;;){}}}}',
      'throw new Error("a".repeat(100000))',
      'return Object.setPrototypeOf(wait(2),null)',
      'return Object.assign(Object.create(null),wait(3))',
      'me.memory.secret={get item(){for(;;){}}};return []',
      'me.memory=Object.create(null);return []',
      'return {type:"say",text:"hello",hidden:undefined}',
      'let v={};for(let i=0;i<250;i++)v={v};me.memory=v;return []'
    ]) {
      const result=await r.run('function next(me){'+body+'}',input())
      expect(result,body).toMatchObject({ok:false})
      if(!result.ok) expect(['threw','bad_memory','bad_action']).toContain(result.code)
    }
    expect(r.stats.restarts).toBe(0)
  } finally {await r.dispose()}
})
test('memory rollback after failure is transactional with the real runner',async()=>{
  const r=new NodeScriptRunner()
  const me=input()
  const initial={n:5}
  me.memory=initial
  try {
    const bad=await r.run('function next(me){me.memory.n++;throw "oops"}',me)
    expect(bad).toMatchObject({ok:false,code:'threw'})
    expect(me.memory).toEqual({n:5})
    const accepted=await r.run('function next(me){me.memory.n++;return walk("bar")}',me)
    expect(accepted).toMatchObject({ok:true,memory:{n:6}})
    expect(me.memory).toBe(initial)
    expect(initial.n).toBe(5)
  } finally {await r.dispose()}
})
