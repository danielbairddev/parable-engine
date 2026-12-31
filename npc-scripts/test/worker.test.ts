import {test,expect,afterEach} from 'vitest'
import {NodeScriptRunner} from '../src/node'
import {input} from './scene'
const instances:NodeScriptRunner[]=[]
function create() {
  const r=new NodeScriptRunner()
  instances.push(r)
  return r
}
afterEach(async()=>{await Promise.all(instances.splice(0).map(r=>r.dispose()))})
const normal='function next(me){return []}'
const freeze='let a=[];a[4294967290]=1;a.indexOf(5)'
test('hostile table, including uninterruptible work, followed by healthy decisions',async()=>{
  const r=create()
  expect(await r.run(normal,input())).toMatchObject({ok:true})
  for(const [body,codes] of [
    ['while(true){}',['too_long']],
    ['try{for(;;){}}catch(e){return []}',['too_long']],
    ['return /^(a+)+$/.test("a".repeat(500)+"!")',['too_long','frozen']],
    ['function f(){return f()+1}return f()',['stack']],
    ['let a=[];for(;;)a.push({i:a.length})',['out_of_memory','too_long','frozen']],
    ['return new Array(3e7).join("ab")',['out_of_memory','frozen']],
    [freeze,['frozen']]
  ] as const) {
    const start=performance.now()
    const result=await r.run('function next(me){'+body+'}',input())
    expect(performance.now()-start).toBeLessThan(1000)
    expect(result.ok?[]:codes as readonly string[]).toContain(result.ok?'unexpected success':result.code)
    expect(await r.run(normal,input())).toMatchObject({ok:true})
  }
},15000)
test('a frozen decision fails alone with twenty tickets queued',async()=>{
  const r=create()
  const first=r.run('function next(){'+freeze+'}',input())
  const waiting=Array.from({length:20},(_,i)=>r.run('function next(me){me.memory.n='+i+';return []}',input()))
  expect(await first).toMatchObject({ok:false,code:'frozen'})
  const start=performance.now()
  const results=await Promise.all(waiting)
  console.log('Replacement and first 20 decisions (ms)',performance.now()-start)
  expect(results.map(v=>v.ok&&v.memory.n)).toEqual(Array.from({length:20},(_,i)=>i))
  expect(r.stats.restarts).toBe(1)
},10000)
test('bounded requests, refused input and disposal settle every ticket',async()=>{
  const r=new NodeScriptRunner({queueLimit:2})
  expect(await r.run('😺'.repeat(3000),input())).toMatchObject({ok:false,code:'too_big'})
  const waiting=Array.from({length:15},()=>r.run(normal,input()))
  await r.dispose()
  expect((await Promise.all(waiting)).every(v=>!v.ok)).toBe(true)
  expect(r.busy||r.queued).toBeFalsy()
  expect((await r.run(normal,input())).ok).toBe(false)
})
