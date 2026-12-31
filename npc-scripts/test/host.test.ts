import {test,expect,vi} from 'vitest'
import {ScriptRunner} from '../src'
import type {Port,Reply} from '../src/protocol'
import {input} from './scene'
test('worker exit, stale messages and disposal leave no outstanding timers',async()=>{
  vi.useFakeTimers()
  const workers:{deliver:(reply:Reply)=>void,fail:()=>void,stopped:boolean}[]=[]
  const create=():Port=>({
    send(){},
    listen(deliver,fail) {
      workers.push({deliver,fail,stopped:false})
      deliver({type:'ready'})
    },
    async stop(){workers.at(-1)!.stopped=true}
  })
  const runner=new ScriptRunner({},create)
  try {
    const failed=runner.run('bad',input()),retry=runner.run('good',input())
    await vi.advanceTimersByTimeAsync(0)
    workers[0]!.fail()
    expect(await failed).toMatchObject({ok:false,code:'crashed'})
    await vi.advanceTimersByTimeAsync(0)
    const result={ok:true,actions:[],memory:{}} as const
    workers[0]!.fail()
    workers[1]!.deliver({type:'result',result:{...result,actions:[]},retire:false})
    expect(await retry).toEqual(result)
    const waiting=runner.run('later',input())
    await runner.dispose()
    expect((await waiting).ok).toBe(false)
    expect(workers.length).toBe(2)
    expect(workers.every(w=>w.stopped)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  } finally {await runner.dispose();vi.useRealTimers()}
})
test('game input is copied through data descriptors without running hooks',async()=>{
  const runner=new ScriptRunner({},()=>{throw Error('unexpected start')})
  let hits=0
  const view=input()
  Object.defineProperty(view.memory,'note',{get(){hits++;return 2},enumerable:true})
  expect((await runner.run('function next(){return []}',view)).ok).toBe(false)
  expect(hits).toBe(0)
  await runner.dispose()
})
test('startup failure and a startup deadline settle all tickets',async()=>{
  const rejected=new ScriptRunner({},()=>Promise.reject(Error('failed boot')))
  for(const answer of await Promise.all([rejected.run('a',input()),rejected.run('b',input())]))
    expect(answer).toMatchObject({ok:false,code:'crashed'})
  await rejected.dispose()
  vi.useFakeTimers()
  let stopped=0
  const stalled=new ScriptRunner({startupMs:100},()=>({
    send(){},listen(){},async stop(){stopped++}
  }))
  try {
    const answer=stalled.run('function next(){return []}',input())
    await vi.advanceTimersByTimeAsync(101)
    expect(await answer).toMatchObject({ok:false,code:'crashed'})
    expect(stopped).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  } finally {await stalled.dispose();vi.useRealTimers()}
})
