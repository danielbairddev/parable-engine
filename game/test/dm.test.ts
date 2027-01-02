import { expect, test } from 'vitest'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { serve } from '../host/http'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
// @ts-expect-error A plain program without types.
import { digest as shorten } from '../tools/table.mjs'

const digest=shorten as (events:unknown[],room?:number)=>{seq?:number;kind:string;data:unknown}[]

/** Stands in for OpenCode: writes down what it was told, acts on orders, and answers in the same format. */
const AGENT=`#!/usr/bin/env node
const fs=require('fs'),dir=process.env.PARABLE_LOCAL,news=fs.readFileSync(0,'utf8')
fs.appendFileSync(dir+'/turns.jsonl',JSON.stringify(news)+'\\n')
const {port,token}=JSON.parse(fs.readFileSync(dir+'/table.json')),send=commands=>fetch('http://127.0.0.1:'+port+'/dm/commands',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({v:1,commands})})
;(async()=>{
  const order=news.split('ORDER FROM THE OWNER')[1]??'',lazy=order.includes('lazytoads')&&!news.includes('changed nothing yet')||order.includes('nonewts')
  if(news.includes('into the storm')&&!fs.existsSync(dir+'/back')){for(let i=0;i<3;i++)fs.appendFileSync(process.env.XDG_DATA_HOME+'/opencode/log/opencode.log','timestamp=2027-01-01T11:00:00.000Z level=ERROR run=1 message="stream error" modelID=m error.error="AI_APICallError: Bad Gateway"\\n');await new Promise(r=>setTimeout(r,60000))}
  if(news.includes('endless squeezing')&&process.argv.includes('--session')){fs.appendFileSync(process.env.XDG_DATA_HOME+'/opencode/log/opencode.log','timestamp=2027-01-01T11:00:00.000Z level=ERROR run=1 message="stream error" modelID=m error.error="AI_APICallError: request (181498 tokens) exceeds the available context size (131072 tokens), try increasing it"\\n');for(;;){console.log(JSON.stringify({type:'text',sessionID:'s1',part:{text:'A summary.'}}));await new Promise(r=>setTimeout(r,500))}}
  if(news.includes('hangs forever')){fs.writeFileSync(dir+'/pid',String(process.pid));await new Promise(r=>setTimeout(r,60000))}
  if(order.includes('patientnewts'))await new Promise(r=>setTimeout(r,1500))
  if(order.includes('fussytoads')){await send([{op:'deed',action:{do:'command',text:'gold 5'}},{op:'done',id:JSON.parse(order.slice(order.lastIndexOf('{"id"'))).id,text:'Toads.'}]);console.log(JSON.stringify({type:'tool_use',sessionID:'s1',part:{tool:'bash',state:{status:'completed',input:{command:'node game/tools/table.mjs send [{"op":"done"}]'}}}}));await new Promise(r=>setTimeout(r,60000))}
  if(order.includes('slowfrogs'))await new Promise(r=>setTimeout(r,700))
  if(news.includes('ORDER FROM THE OWNER')&&!lazy){await send([...(order.includes('slowfrogs')?[{op:'done',id:4,text:'Done on the side.'}]:[]),{op:'deed',action:{do:'command',text:'gold 7'}},{op:'scene',title:'Frogs',text:'Ribbit.',choices:[{label:'Ugh',actions:[]}]}]);console.log(JSON.stringify({type:'tool_use',sessionID:'s1',part:{tool:'bash',state:{status:'completed',input:{command:'node game/tools/table.mjs send'}}}}))}
  if((news.split('PLAYER IS WAITING')[1]??'').includes('long winded')){console.log(JSON.stringify({type:'tool_use',sessionID:'s1',part:{tool:'bash',state:{status:'completed',input:{command:'node game/tools/table.mjs send [{"op":"deed","action":{"do":"tell"}}]'}}}}));await new Promise(r=>setTimeout(r,60000))}
  if(news.includes('sing for hours'))console.log(JSON.stringify({type:'step_finish',sessionID:'s1',part:{tokens:{input:400,cache:{read:90000}}}}))
  if(news.includes('too many words')&&process.argv.includes('--session')){console.log(JSON.stringify({type:'error',sessionID:'s1',error:{name:'ContextOverflowError'}}));return}
  if(news.includes('HANDOVER'))return console.log(JSON.stringify({type:'text',sessionID:'s1',part:{text:'The duke owes them a pig.'}}))
  console.log(JSON.stringify({type:'text',sessionID:'s1',part:{text:'Frogs everywhere.'}}))
})()`

test('the DM program puts the owner first, closes the order, and never wakes up for its own work',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  table.dispatch({v:1,commands:[{op:'owner',text:'make it rain frogs'}]},true)
  const gold=table.game.gold,dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string)
  try{
    await expect.poll(()=>turns().length,{timeout:8000}).toBe(2)
    expect(turns()[0]).toContain('make it rain frogs')
    await expect.poll(()=>table.desk.wishes.length).toBe(0)
    expect(table.game.gold).toBe(gold+7)
    expect(table.desk.lines.at(-1)).toBe('Frogs everywhere.')
    expect(table.desk.master).not.toBe('off')
    await new Promise(r=>setTimeout(r,500))
    expect(turns()).toHaveLength(2)
    table.dispatch({v:1,commands:[{op:'say',text:'I catch a frog'}]},true)
    await expect.poll(()=>turns().length,{timeout:5000}).toBe(3)
    expect(turns()[2]).toContain('I catch a frog')
    expect(turns()[2]).toContain('PLAYER IS WAITING')
    expect(turns()[0]).toContain('--- game/TABLE.md')
    expect(turns()[2]).not.toContain('--- game/TABLE.md')
    table.dispatch({v:1,commands:[{op:'owner',text:'undo'}]},true)
    expect(table.game.gold).toBe(gold)
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)

test('an order is carried out even when another one comes in, and one that changed nothing is never called done',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  table.dispatch({v:1,commands:[{op:'owner',text:'slowfrogs'}]},true)
  const gold=table.game.gold,dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string)
  try{
    await expect.poll(()=>turns().length,{timeout:8000}).toBe(1)
    table.dispatch({v:1,commands:[{op:'owner',text:'lazytoads'}]},true)
    table.dispatch({v:1,commands:[{op:'owner',text:'nonewts'}]},true)
    table.dispatch({v:1,commands:[{op:'owner',text:'settledsnails'}]},true)
    await expect.poll(()=>table.desk.wishes.length,{timeout:12000}).toBe(0)
    expect(table.game.gold).toBe(gold+14)
    expect(turns().filter(t=>t.includes('changed nothing yet'))).toHaveLength(2)
    expect(table.desk.lines.filter(l=>l==='Frogs everywhere.')).toHaveLength(2)
    expect(table.desk.lines.at(-1)).toContain('did nothing about “nonewts”')
    // The first turn closed this one on the side, so nobody is asked to do it again.
    expect(table.desk.lines).toContain('Done on the side.')
    expect(turns().some(t=>t.split('ORDER FROM THE OWNER')[1]?.includes('settledsnails'))).toBe(false)
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)

test('stopping the DM program stops its model call too',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  table.dispatch({v:1,commands:[{op:'owner',text:'hangs forever'}]},true)
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const pid=()=>Number(readFileSync(join(dir,'pid'),'utf8')),runs=()=>{try{process.kill(pid(),0);return true}catch{return false}}
  try{
    await expect.poll(runs,{timeout:8000}).toBe(true)
    dm.kill()
    await expect.poll(runs,{timeout:4000}).toBe(false)
  } finally {
    if(dm.exitCode===null&&!dm.signalCode)await once(dm,'exit')
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)

test('whoever speaks goes before an order that is still being thought about, and a settled order ends the turn',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  table.dispatch({v:1,commands:[{op:'owner',text:'fussytoads'}]},true)
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const gold=table.game.gold,turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string)
  try{
    // The stand-in would go on for a minute after it reported this done.
    await expect.poll(()=>table.desk.lines.at(-1),{timeout:8000}).toBe('Toads.')
    table.dispatch({v:1,commands:[{op:'owner',text:'patientnewts'}]},true)
    const asked=()=>turns().filter(t=>t.split('ORDER FROM THE OWNER')[1]?.includes('patientnewts')).length
    await expect.poll(asked,{timeout:5000}).toBe(1)
    table.dispatch({v:1,commands:[{op:'say',text:'I wave at the newts'}]},true)
    await expect.poll(asked,{timeout:5000}).toBe(2)
    const heard=turns().findIndex(t=>t.includes('PLAYER IS WAITING')&&t.includes('I wave at the newts'))
    expect(heard).toBeGreaterThan(-1)
    expect(heard).toBeLessThan(turns().length-1)
    table.dispatch({v:1,commands:[{op:'say',text:'I wave again'}]},true)
    await expect.poll(()=>table.desk.wishes.length,{timeout:5000}).toBe(0)
    expect(asked()).toBe(2)
    expect(table.game.gold).toBe(gold+12)
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)

test('the DM program writes the place at the end of a road, and stops for somebody who speaks, once',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  // It takes a second over each place, and answers at once.
  const agent=`#!/usr/bin/env node
const fs=require('fs'),dir=process.env.PARABLE_LOCAL,news=fs.readFileSync(0,'utf8')
fs.appendFileSync(dir+'/turns.jsonl',JSON.stringify(news)+'\\n')
const {port,token}=JSON.parse(fs.readFileSync(dir+'/table.json'))
;(async()=>{
  const road=/The road (road:\\S+) goes/.exec(news)?.[1]
  if(road){
    await new Promise(r=>setTimeout(r,1000))
    await fetch('http://127.0.0.1:'+port+'/dm/commands',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({v:1,commands:[{op:'deed',action:{do:'build',form:{make:'land',id:'wood',name:'The wood',kind:'forest',from:road,roads:[]}}}]})})
  }
  console.log(JSON.stringify({type:'text',sessionID:'s1',part:{text:'Ready.'}}))
})()`
  writeFileSync(join(dir,'agent.cjs'),agent,{mode:0o755})
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string),job=()=>table.desk.view().job
  try{
    await expect.poll(()=>turns().length,{timeout:8000}).toBe(1)
    await expect.poll(()=>table.desk.master).toBe('on')
    const g=table.game
    table.dispatch({v:1,commands:[{op:'deed',action:{do:'build',form:{make:'land',id:'hamlet',name:'The hamlet',kind:'village',from:'6,8',roads:[{side:'e',to:'The wood',kind:'forest'}]}}} as never]})
    g.built.visit('hamlet')
    table.step(0.1)
    await expect.poll(()=>job()?.task,{timeout:5000}).toBe('place')
    expect(job()).toMatchObject({about:'The wood',road:'road:hamlet:e'})
    table.dispatch({v:1,commands:[{op:'say',text:'I whistle a tune'}]},true)
    expect(job()?.task).toBe('hear')
    await expect.poll(()=>g.built.beyond('road:hamlet:e')?.id,{timeout:10000}).toBe('wood')
    const whistled=turns().filter(t=>t.includes('PLAYER IS WAITING')&&t.includes('I whistle a tune'))
    expect(whistled).toHaveLength(1)
    await expect.poll(()=>job()).toBeUndefined()
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},30_000)

test('a long conversation is handed over in a quiet moment, and one that is too long starts afresh',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs'),PARABLE_CALM:'300'},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string),say=(text:string)=>table.dispatch({v:1,commands:[{op:'say',text}]},true)
  try{
    await expect.poll(()=>turns().length,{timeout:8000}).toBe(1)
    await new Promise(r=>setTimeout(r,500))
    expect(turns()).toHaveLength(1)
    say('I sing for hours')
    await expect.poll(()=>turns().length,{timeout:8000}).toBe(4)
    expect(turns()[2]).toContain('HANDOVER')
    expect(turns()[3]).toContain('--- game/TABLE.md')
    expect(turns()[3]).toContain('The duke owes them a pig.')
    say('I use too many words')
    await expect.poll(()=>turns().length,{timeout:9000}).toBe(6)
    expect(turns()[4]).not.toContain('--- game/TABLE.md')
    expect(turns()[5]).toContain('--- game/TABLE.md')
    expect(turns()[5]).toContain('too many words')
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},25_000)

test('the DM goes on where it was, but reads a manual that has changed in a new conversation',async()=>{
  for(const changed of [false,true]){
    const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
    http.server.listen(0,'127.0.0.1')
    await once(http.server,'listening')
    writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
    writeFileSync(join(dir,'turns.jsonl'),'')
    writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
    const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string),memory=()=>JSON.parse(readFileSync(join(dir,'agent.json'),'utf8')) as {session:string;manual:string;seq:number}
    const start=()=>spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'}),stop=async(p:ReturnType<typeof start>)=>{const gone=once(p,'exit');p.kill();await gone}
    let dm=start()
    try{
      await expect.poll(()=>turns().length,{timeout:8000}).toBe(1)
      await expect.poll(()=>{try{return memory().session}catch{return ''}},{timeout:4000}).toBe('s1')
      await stop(dm)
      if(changed)writeFileSync(join(dir,'agent.json'),JSON.stringify({...memory(),manual:'older'}))
      dm=start()
      await new Promise(r=>setTimeout(r,600))
      table.dispatch({v:1,commands:[{op:'say',text:'Anybody there?'}]},true)
      await expect.poll(()=>turns().some(t=>t.includes('Anybody there?')),{timeout:8000}).toBe(true)
      expect(turns().slice(1).some(t=>t.includes('--- game/TABLE.md'))).toBe(changed)
    } finally {
      await stop(dm)
      http.close()
      await table.dispose()
      rmSync(dir,{recursive:true,force:true})
    }
  }
},25_000)

test('a message the model refuses as too long starts a new conversation instead of an endless summary',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  mkdirSync(join(dir,'opencode/log'),{recursive:true})
  writeFileSync(join(dir,'opencode/log/opencode.log'),'')
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,XDG_DATA_HOME:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string),asked=()=>turns().filter(t=>t.includes('endless squeezing'))
  try{
    await expect.poll(()=>{try{return JSON.parse(readFileSync(join(dir,'agent.json'),'utf8')).session}catch{return ''}},{timeout:8000}).toBe('s1')
    table.dispatch({v:1,commands:[{op:'say',text:'This is endless squeezing'}]},true)
    await expect.poll(()=>asked().length,{timeout:8000}).toBe(2)
    expect(asked()[0]).not.toContain('--- game/TABLE.md')
    expect(asked()[1]).toContain('--- game/TABLE.md')
    await expect.poll(()=>table.desk.master,{timeout:4000}).toBe('on')
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)

test('a long stretch of play fits into one short message, and what players said is always in it',()=>{
  const at=(seq:number,kind:string,data:unknown)=>({v:1,seq,at:0,kind,data}),list=[at(1,'intent',{text:'Can I jump over the hole?'})]
  for(let i=0;i<800;i++)list.push(at(2+i,'move',{id:i%2?'rogue':'fighter',x:i,y:3,dir:'left',room:'hall'}))
  for(let i=0;i<200;i++)list.push(at(900+i,'rules',{cmd:{type:'attack',actor:'rogue'},events:[{type:'roll',actor:'rogue',label:'Shortsword',dice:[{sides:20,value:12,kept:true}],modifiers:[],advantages:[],disadvantages:[],total:17,target:12,outcome:'hit'}]}))
  const short=digest(list,6000),text=JSON.stringify(short)
  expect(text.length).toBeLessThan(6500)
  expect(text).toContain('Can I jump over the hole?')
  expect(text).toContain('rogue Shortsword 17 against 12 hit')
  expect(short.at(-1)?.seq).toBe(1099)
  expect(short[0].data).toContain('events 1')
  expect(digest(list,200_000).filter(e=>e.kind==='walk').map(e=>e.data)).toEqual([{id:'fighter',way:'hall 0,3 > 798,3',with:['rogue 799,3']}])
})

test('footsteps become routes: rooms and corners, who came along, and where everybody stood when a player spoke',()=>{
  let seq=0
  const list:{v:number;seq:number;at:number;kind:string;data:unknown}[]=[],add=(kind:string,data:unknown)=>list.push({v:1,seq:++seq,at:0,kind,data})
  const walk=(id:string,room:string,from:number[],to:number[])=>{for(let i=0;i<=10;i++)add('move',{id,room,dir:'up',x:from[0]+(to[0]-from[0])*i/10+.5,y:from[1]+(to[1]-from[1])*i/10+.9})}
  walk('fighter','hall',[2,2],[12,2]);walk('fighter','hall',[12,2],[12,9]);walk('rogue','hall',[2,3],[12,8])
  walk('cleric','hall',[1,1],[2,1])
  add('intent',{actor:'fighter',text:'I listen at the door'})
  walk('fighter','hall',[12,9],[12,10]);walk('fighter','cellar',[12,11],[12,20])
  // A foot over the threshold and back is not a visit.
  add('move',{id:'fighter',room:'pantry',x:13.2,y:20.5});walk('fighter','cellar',[12,20],[5,20])
  expect(digest(list).map(e=>e.data)).toEqual([
    {id:'fighter',way:'hall 2,2 > 12,2 > 12,9',with:['rogue 12,8']},
    {id:'cleric',way:'hall 1,1 > 2,1'},
    {actor:'fighter',text:'I listen at the door'},
    {id:'fighter',way:'hall 12,9 > 12,10; cellar 12,11 > 12,20 > 5,20'}
  ])
})

test('a question gets an answer: the DM is asked once more when it only did something',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string),about=(what:string)=>turns().filter(t=>t.split('PLAYER IS WAITING')[1]?.includes(what))
  try{
    await expect.poll(()=>turns().length,{timeout:8000}).toBe(1)
    table.dispatch({v:1,commands:[{op:'say',text:'What are they gossiping about in there?'}]},true)
    await expect.poll(()=>about('gossiping').length,{timeout:5000}).toBe(2)
    expect(about('gossiping')[0]).toContain('yours to invent')
    expect(about('gossiping')[1]).toContain('heard nothing from you yet')
    table.dispatch({v:1,commands:[{op:'say',text:'I hum along'}]},true)
    await expect.poll(()=>about('hum along').length,{timeout:5000}).toBe(1)
    table.dispatch({v:1,commands:[{op:'say',text:'I hum louder'}]},true)
    await expect.poll(()=>about('hum louder').length,{timeout:5000}).toBe(1)
    expect([about('gossiping').length,about('hum along').length]).toEqual([2,1])
    // Whoever speaks next does not wait for what the DM still thinks about after its answer.
    table.dispatch({v:1,commands:[{op:'say',text:'Tell me a long winded tale'}]},true)
    await expect.poll(()=>about('long winded').length,{timeout:5000}).toBe(1)
    await new Promise(r=>setTimeout(r,300))
    table.dispatch({v:1,commands:[{op:'say',text:'I doze off'}]},true)
    await expect.poll(()=>about('doze off').length,{timeout:5000}).toBe(1)
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)

test('a model that is switched off is noticed within seconds, and the DM is back by itself once it is on again',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(taproom),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  mkdirSync(join(dir,'opencode/log'),{recursive:true})
  writeFileSync(join(dir,'opencode/log/opencode.log'),'level=ERROR message="stream error" error.error="AI_APICallError: Old trouble"\n'.repeat(5))
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,XDG_DATA_HOME:dir,PARABLE_RETRY:'500',PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string)
  try{
    await expect.poll(()=>table.desk.master,{timeout:8000}).toBe('on')
    table.dispatch({v:1,commands:[{op:'say',text:'I walk into the storm'}]},true)
    await expect.poll(()=>table.desk.master,{timeout:6000}).toBe('error')
    writeFileSync(join(dir,'back'),'')
    await expect.poll(()=>table.desk.master,{timeout:6000}).toBe('on')
    expect(turns().at(-1)).toContain('into the storm')
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},30_000)

test('the DM program passes on what shares words with a wish as a hint, and asks for the deed that does it',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),table=new Table(g=>{
    const s=taproom(g)
    s.things.push({id:'tools',label:'Spare tools',at:[{x:8,y:7}],about:'Picks and hammers.',use:()=>{}})
    return s
  }),http=serve(table,'sample')
  http.server.listen(0,'127.0.0.1')
  await once(http.server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(http.server.address() as AddressInfo).port,token:'sample'}))
  writeFileSync(join(dir,'turns.jsonl'),'')
  writeFileSync(join(dir,'agent.cjs'),AGENT,{mode:0o755})
  const dm=spawn(process.execPath,['tools/dm.mjs'],{env:{...process.env,PARABLE_LOCAL:dir,PARABLE_OPENCODE:join(dir,'agent.cjs')},stdio:'ignore'})
  const turns=()=>readFileSync(join(dir,'turns.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l) as string)
  try{
    await expect.poll(()=>table.desk.master,{timeout:8000}).not.toBe('off')
    table.dispatch({v:1,commands:[{op:'say',text:'We juggle the tools for the crowd'}]},true)
    await expect.poll(()=>turns().some(t=>t.includes('juggle')),{timeout:8000}).toBe(true)
    const told=turns().find(t=>t.includes('juggle'))!
    expect(told).toContain('tools (Spare tools)')
    expect(told).toContain('walking there is no answer: send the deed that does it')
    // It used to be handed the finished order to walk to the first match.
    expect(told).not.toContain('"to":"tools"')
  } finally {
    const gone=once(dm,'exit')
    dm.kill()
    await gone
    http.close()
    await table.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
},20_000)
