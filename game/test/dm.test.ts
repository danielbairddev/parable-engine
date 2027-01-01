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
  if(news.includes('ORDER FROM THE OWNER'))await send([{op:'deed',action:{do:'command',text:'gold 7'}},{op:'scene',title:'Frogs',text:'Ribbit.',choices:[{label:'Ugh',actions:[]}]}])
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
