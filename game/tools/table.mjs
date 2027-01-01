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

// The whole state is a command away. The news is enough here.
export function brief(e){
  if(e.kind!=='state')return e
  const {goals,gold,turn,over,creatures}=e.data
  return {...e,data:{goals,gold,turn,over,hp:Object.fromEntries(Object.values(creatures).map(c=>[c.id,c.hp+'/'+c.maxHp]))}}
}

const spot=p=>'@'+p.x.toFixed(1)+','+p.y.toFixed(1)
/** What matters at a glance. The map, the rules' own numbers and the whole log are large, and seldom needed. `brisk` leaves out what the reader saw before. */
export function glance({map,state,log,laws,places,npcs,party,things,objects,people,flags,v,keys,...rest},brisk=false){
  const body=({id,name,hp,maxHp,down,dead,conds,...b})=>[id,name===id?'':name,spot(b),maxHp?hp+'/'+maxHp:'',dead?'dead':down?'down':'',...(conds??[])].filter(Boolean).join(' ')
  const thing=o=>[o.id,o.name,spot(o.squares[0]),o.hp+'/'+o.max,o.holds?'holds '+o.holds:'',o.burning?'BURNING':'',o.broken?'broken':'',o.open?'open':'',o.open&&o.inside?.length?'inside: '+o.inside.join(', '):''].filter(Boolean).join(' ')
  const foes=Object.values(state.creatures).filter(c=>c.type!=='hero').map(c=>[c.id,c.name,spot(c.pos),c.hp+'/'+c.maxHp,c.dead?'dead':''].filter(Boolean).join(' '))
  const floor=Object.entries((flags.zones??[]).reduce((all,z)=>({...all,[z.kind]:[...(all[z.kind]??[]),z.x+','+z.y]}),{})).map(([kind,at])=>kind+' at '+at.join(' '))
  // Whoever has something to settle with the heroes: what is agreed so far, and the lines that change it.
  const deals=npcs.filter(n=>(!n.room||n.room===rest.room)&&Object.keys(people[n.id]?.lines??{}).length).map(n=>[n.id,{facts:people[n.id].facts,lines:people[n.id].lines}])
  const now={seq:rest.seq,room:rest.room,party:party.map(body),people:npcs.filter(n=>!n.room||n.room===rest.room).map(body),fighting:state.order.length>0,...(rest.turn&&{turn:rest.turn}),...(foes.length&&{foes}),...(floor.length&&{floor}),...(rest.hidden&&{hidden:(rest.hidden.inside?'inside ':'behind ')+rest.hidden.at}),...(rest.carrying&&{carrying:Object.entries(rest.carrying).map(([who,l])=>who+': '+l.name)}),
    ...(rest.manners&&{manners:{anger:Math.round(rest.manners.anger*10)/10,...(rest.manners.warned&&{warned:true}),...(rest.manners.quiet&&{quiet:true}),saw:rest.manners.seen.map(s=>s.act+' '+s.id+(s.names?' ('+s.names.join(', ')+')':''))}}),
    ...(deals.length&&{deals:Object.fromEntries(deals)}),goals:rest.goals,dialogue:rest.dialogue,scene:rest.scene,...(rest.owner?.length&&{owner:rest.owner}),...(rest.dispute&&{dispute:rest.dispute}),...(rest.held&&{held:rest.held})}
  if(brisk)return {...now,objects:objects.filter(o=>o.burning||o.broken||o.open||o.hp<o.max).map(thing)}
  return {...now,objects:objects.map(thing),things:things.map(o=>o.id+' '+o.label+' '+spot(o.at[0])),places:places?.map(p=>p.id),rooms:rest.rooms,facts:rest.facts,notes:rest.notes,laws:laws.map(l=>l.id),
    log:log.slice(-15).map(l=>(l.who?l.who+': ':'')+l.text),more:'table.mjs state objects npcs prints those parts in full, and state all everything'}
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [, ,op,...args]=process.argv
  if(op==='state'){
    const state=await request('state')
    const short=glance(state)
    console.log(JSON.stringify(args[0]==='all'?state:args.length?Object.fromEntries(args.map(key=>[key,state[key]??short[key]])):short))
  }
  else if(op==='events'){
    // Everything up to now, and then it ends. An agent that waits for its own command would never get its turn done.
    const {seq}=await request('state'),from=Math.max(0,Number(args[0]??seq-60)||0)
    if(from<seq)for await(const e of stream(from)){
      if(e.kind!=='agent'||e.data.phase!=='heartbeat')console.log(JSON.stringify(brief(e)))
      if(e.seq>=seq)break
    }
  }else if(op==='follow'){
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
