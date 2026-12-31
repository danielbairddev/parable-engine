import {test,expect} from 'vitest'
import type {Result,Input,Runner,Action} from '../src'
import {Routines} from '../src'
import {input} from './scene'
function manual() {
  const calls:{source:string,me:Input,finish:(result:Result)=>void}[]=[]
  const runner:Runner={run(source,me){return new Promise(resolve=>calls.push({source,me,finish:resolve}))}}
  const me=input()
  const game=new Routines(runner)
  game.install(me.id,'one','first')
  return {game,calls,me,id:me.id}
}
const notice={kind:'party',x:1,y:2} as const
const plan:Action[]=[{type:'walk',to:'bar',pace:'walk'},{type:'wait',seconds:15}]
test('latency, coalescing, decline a notice and handle an interruption',async()=>{
  const {game,calls,me,id}=manual()
  game.start(id)
  game.tick(0,me)
  game.tick(1,me)
  expect(calls).toHaveLength(1)
  expect(game.current(id).type).toBe('wait')
  calls[0]!.finish({ok:true,actions:plan,memory:{x:1}})
  await game.settled()
  game.notice(id,notice)
  game.tick(.49,me)
  expect(calls).toHaveLength(1)
  game.tick(.5,me)
  expect(game.current(id)).toEqual(plan[0])
  calls[1]!.finish({ok:true,actions:null,memory:{x:2}})
  await game.settled(id)
  expect(game.current(id)).toEqual(plan[0])
  game.notice(id,notice)
  game.tick(1,me)
  calls[2]!.finish({ok:true,actions:[{type:'emote',name:'wave'}],memory:{}})
  await game.settled()
  expect(game.current(id).type).toBe('emote')
})
test('stale response is discarded, installation waits for next decision',async()=>{
  const {game,calls,me,id}=manual()
  game.tick(0,me)
  game.notice(id,notice)
  game.tick(1,me)
  expect(calls.length).toBe(1)
  calls[0]!.finish({ok:true,actions:plan,memory:{stale:true}})
  await game.settled()
  expect(game.state(id).memory).toEqual({})
  game.tick(1.1,me)
  expect(calls[1]?.me.reason).toBe('noticed')
  calls[1]!.finish({ok:true,actions:plan,memory:{x:3}})
  await game.settled()
  game.install(id,'two','second')
  game.tick(2,me)
  expect(calls.length).toBe(2)
  game.actionDone(id)
  expect(game.current(id)).toEqual(plan[1])
  game.actionFailed(id,'busy')
  game.tick(3,me)
  expect(calls[2]).toMatchObject({source:'second',me:{reason:'failed',failure:{action:plan[1],code:'busy'},memory:{}}})
  calls[2]!.finish({ok:true,actions:[],memory:{}})
  await game.settled()
})
test('three consecutive faults, no more sandbox, repair',async()=>{
  const {game,calls,me,id}=manual()
  for(let i=0;i<3;i++) {
    game.tick(i,me)
    calls[i]!.finish({ok:false,code:'threw',message:'broken'})
    await game.settled()
  }
  expect(game.state(id)).toMatchObject({disabled:true,strikes:3})
  expect(game.state(id).errors).toHaveLength(3)
  expect(game.current(id).type).toBe('walk')
  game.actionFailed(id,'blocked')
  game.tick(3,{...me,hour:23})
  expect(game.current(id)).toMatchObject({type:'walk',to:'home'})
  expect(calls.length).toBe(3)
  game.install(id,'new','repaired')
  expect(game.state(id)).toMatchObject({disabled:false,errors:[],strikes:0})
  game.actionFailed(id,'blocked')
  game.tick(4,me)
  expect(calls[3]?.source).toBe('repaired')
  calls[3]!.finish({ok:true,actions:plan,memory:{}})
  await game.settled()
})
test('save during an action and restore with identical future',async()=>{
  const runner:Runner={async run(source,me){return {ok:true,actions:plan,memory:{seed:me.seed!,last:me.reason}}}}
  const me=input(),a=new Routines(runner)
  a.install(me.id,'x','x')
  a.tick(0,me)
  await a.settled()
  const b=new Routines(runner,JSON.parse(JSON.stringify(a.save())))
  for(let step=1;step<=12;step++) {
    for(const r of [a,b]) {
      r.actionDone(me.id)
      r.tick(step,me)
      await r.settled()
    }
    expect(a.save()).toStrictEqual(b.save())
  }
})
test('changes to the live view during a worker trip do not rewrite the submitted question',async()=>{
  const {game,calls,me,id}=manual()
  game.tick(0,me)
  me.places.length=0
  calls[0]!.finish({ok:true,actions:plan,memory:{}})
  await game.settled()
  expect(game.current(id)).toEqual(plan[0])
})
test('revision updates do not replace another resident’s source',async()=>{
  const {game,calls,me,id}=manual()
  game.install('friend','one','first')
  game.install(id,'one','replacement')
  const snapshot=JSON.parse(JSON.stringify(game.save()))
  expect(snapshot.scripts[game.state('friend').scriptId]).toBe('first')
  game.tick(0,me)
  game.tick(0,{...me,id:'friend'})
  expect(calls.map(c=>c.source)).toEqual(['replacement','first'])
  calls.forEach(c=>c.finish({ok:true,actions:[],memory:{}}))
  await game.settled()
})
