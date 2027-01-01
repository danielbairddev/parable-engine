import { expect, test } from 'vitest'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { serve } from '../host/http'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'

/** Stands in for OpenCode: writes down what it was told, acts on orders, and answers in the same format. */
const AGENT=`#!/usr/bin/env node
const fs=require('fs'),dir=process.env.PARABLE_LOCAL,news=fs.readFileSync(0,'utf8')
fs.appendFileSync(dir+'/turns.jsonl',JSON.stringify(news)+'\\n')
const {port,token}=JSON.parse(fs.readFileSync(dir+'/table.json')),send=commands=>fetch('http://127.0.0.1:'+port+'/dm/commands',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({v:1,commands})})
;(async()=>{
  const order=news.split('ORDER FROM THE OWNER')[1]??'',lazy=order.includes('lazytoads')&&!news.includes('changed nothing yet')||order.includes('nonewts')
  if(news.includes('hangs forever')){fs.writeFileSync(dir+'/pid',String(process.pid));await new Promise(r=>setTimeout(r,60000))}
  if(order.includes('patientnewts'))await new Promise(r=>setTimeout(r,1500))
  if(order.includes('fussytoads')){await send([{op:'deed',action:{do:'command',text:'gold 5'}},{op:'done',id:JSON.parse(order.slice(order.lastIndexOf('{"id"'))).id,text:'Toads.'}]);console.log(JSON.stringify({type:'tool_use',sessionID:'s1',part:{tool:'bash',state:{status:'completed',input:{command:'node game/tools/table.mjs send [{"op":"done"}]'}}}}));await new Promise(r=>setTimeout(r,60000))}
  if(order.includes('slowfrogs'))await new Promise(r=>setTimeout(r,700))
  if(news.includes('ORDER FROM THE OWNER')&&!lazy){await send([...(order.includes('slowfrogs')?[{op:'done',id:4,text:'Done on the side.'}]:[]),{op:'deed',action:{do:'command',text:'gold 7'}},{op:'scene',title:'Frogs',text:'Ribbit.',choices:[{label:'Ugh',actions:[]}]}]);console.log(JSON.stringify({type:'tool_use',sessionID:'s1',part:{tool:'bash',state:{status:'completed',input:{command:'node game/tools/table.mjs send'}}}}))}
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
