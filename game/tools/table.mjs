import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

/** Where the host leaves its port and token. */
export const local=process.env.PARABLE_LOCAL?pathToFileURL(process.env.PARABLE_LOCAL+'/'):new URL('../local/',import.meta.url)
export async function request(route,commands,signal){
  const {port,token}=JSON.parse(readFileSync(new URL('table.json',local),'utf8'))
  const response=await fetch('http://127.0.0.1:'+port+'/dm/'+route,{
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(commands?{method:'POST',body:JSON.stringify({v:1,commands})}:{}),signal})
  if(!response.ok)throw Error(await response.text())
  return route.startsWith('events')?response.body:response.json()
}

// Module edits may restart the host. Resume from the last complete event.
export async function* stream(since,signal){
  let waiting=false
  while(!signal?.aborted){
    try {
      const body=await request('events?since='+since,undefined,signal)
      let buffer=''
      for await(const chunk of body.pipeThrough(new TextDecoderStream())){
        buffer+=chunk
        const lines=buffer.split('\n')
        buffer=lines.pop()
        for(const line of lines){
          if(!line.startsWith('data: '))continue
          const event=JSON.parse(line.slice(6))
          waiting=false
          since=event.seq
          yield event
        }
      }
    } catch(e){
      if(signal?.aborted)return
      if(!waiting)console.error('Waiting for host:',e.message)
      waiting=true
    }
    await delay(300)
  }
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [, ,op,...args]=process.argv
  if(op==='state'){
    const state=await request('state')
    console.log(JSON.stringify(args.length?Object.fromEntries(args.map(key=>[key,state[key]])):state))
  }
  else if(op==='events'){
    const cursor=args[0]??(await request('state')).seq
    for await(const e of stream(cursor))console.log(JSON.stringify(e))
  }else{
    const raw=op==='send'?args.join(' '):[op,...args].join(' ')
    const input=JSON.parse(raw||readFileSync(0,'utf8'))
    const result=await request('commands',Array.isArray(input)?input:input.commands??[input])
    console.log(JSON.stringify(result))
    if(result.results.some(r=>!r.ok))process.exitCode=1
  }
}
