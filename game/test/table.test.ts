import { expect, test } from 'vitest'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

test('a dropped connection is tried again for reading, but commands are never sent twice',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'parable-')),seen:string[]=[]
  const server=createServer((req,res)=>{
    seen.push(req.method!)
    if(seen.filter(m=>m===req.method).length===1)req.socket.destroy()
    else res.end('{"room":"inn"}')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  writeFileSync(join(dir,'table.json'),JSON.stringify({port:(server.address() as AddressInfo).port,token:'sample'}))
  const run=(call:string)=>promisify(execFile)(process.execPath,['--input-type=module','-e',`import {request} from './tools/table.mjs';console.log(JSON.stringify(await request(${call})))`],{env:{...process.env,PARABLE_LOCAL:dir}})
  try{
    expect((await run("'state'")).stdout).toContain('inn')
    expect(seen).toEqual(['GET','GET'])
    await expect(run("'commands',[]")).rejects.toThrow()
    expect(seen).toEqual(['GET','GET','POST'])
  } finally {
    server.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
