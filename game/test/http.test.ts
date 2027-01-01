import { afterEach, expect, test } from 'vitest'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import type { AddressInfo } from 'node:net'
import { serve } from '../host/http'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import type { Message, Instruction } from '../host/protocol'

const up:ReturnType<typeof serve>[]=[]
const tables:Table[]=[]
afterEach(async()=>{
  for(const s of up.splice(0))s.close()
  await Promise.all(tables.splice(0).map(t=>t.dispose()))
})

async function connect(){
  const table=new Table(taproom)
  tables.push(table)
  const http=serve(table,'sample')
  up.push(http)
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  const addr=http.server.address() as AddressInfo
  const url='http://127.0.0.1:'+addr.port
  const headers={authorization:'Bearer sample','Content-Type':'application/json'}
  async function post(commands:Instruction[],player=false){
    const response=await fetch(url+(player?'/play':'/dm')+'/commands',{method:'POST',
      headers:player?{'Content-Type':'application/json'}:headers,body:JSON.stringify({v:1,commands})})
    return response.json()
  }
  async function listen(cursor:number){
    const r=await fetch(url+'/dm/events?since='+cursor,{headers,signal:AbortSignal.timeout(4000)})
    const lines=createInterface({input:Readable.fromWeb(r.body! as import('node:stream/web').ReadableStream<Uint8Array>)})
    const iterator=lines[Symbol.asyncIterator]()
    return async ():Promise<Message>=>{
      while(true){
        const {value,done}=await iterator.next()
        if(done)throw Error('stream closed')
        if(value.startsWith('data: '))return JSON.parse(value.slice(6))
      }
    }
  }
  return {table,http,url,headers,post,listen}
}

test('a scripted subscriber sees an assault over SSE and reacts before the next step',async()=>{
  const {table,post,listen}=await connect()
  const next=await listen(table.seq)
  await post([{op:'attack',id:'host'}],true)
  const scene=table.game.scene!
  const start=performance.now()
  await post([{op:'choice',index:0,title:scene.title}],true)
  let e=await next()
  while(e.kind!=='assault')e=await next()
  expect(e.data).toMatchObject({victim:'host'})
  const response=await post([{op:'deed',action:{do:'say',who:'server',text:'Fetch the watch!'}},
    {op:'deed',action:{do:'door',to:'closed'}},{op:'order',id:'server',orders:[{do:'exit'}]}])
  expect(response.results).toEqual([{ok:true},{ok:true},{ok:true}])
  expect(performance.now()-start).toBeLessThan(2000)
  expect(table.game.state.board.edges?.['v:12,5']).toEqual({kind:'door',open:false})
  expect(table.game.town.busy('server')).toBe(true)
})

test('replays every event by sequence and keeps privileged commands out of the player channel',async()=>{
  const {table,post,url,headers,listen}=await connect()
  expect((await fetch(url+'/dm/state')).status).toBe(403)
  const snapshot=await (await fetch(url+'/dm/state',{headers})).json()
  expect(snapshot).toMatchObject({v:1,seq:table.seq,room:'bar'})
  expect((await post([{op:'flag',key:'private',value:1}],true)).results[0].ok).toBe(false)
  expect(table.game.flags.private).toBeUndefined()
  const batch=Array.from({length:20},(_,n)=>({op:'say' as const,text:'I look for '+n}))
  const reply=await post(batch,true)
  const read=await listen(snapshot.seq)
  const incoming:Message[]=[]
  for(let i=snapshot.seq+1;i<=reply.seq;i++){
    const e=await read()
    expect(e.seq).toBe(i)
    incoming.push(e)
  }
  expect(incoming.filter(e=>e.kind==='intent')).toHaveLength(batch.length)
  expect(incoming).toEqual(table.events.filter(e=>e.seq>snapshot.seq))
})


test('the observer can read public activity but cannot pose as the DM or fetch the DM state',async()=>{
  const {url,post,table}=await connect()
  const note={op:'report',activity:{phase:'note',text:'Close the shutters.'}} as const
  expect((await post([note],true)).results[0].ok).toBe(false)
  const cursor=table.seq
  expect((await post([note])).results).toEqual([{ok:true}])
  const response=await fetch(url+'/play/watch?since='+cursor,{signal:AbortSignal.timeout(2500)})
  const reader=response.body!.getReader()
  const frame=new TextDecoder().decode((await reader.read()).value)
  await reader.cancel()
  expect(frame).toContain('Close the shutters.')
  expect(frame).toContain('"kind":"agent"')
  expect(frame).not.toContain('Bearer')
  expect((await fetch(url+'/dm/state')).status).toBe(403)
})
