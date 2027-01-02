import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

/** Where the host leaves its port and token. */
export const local=process.env.PARABLE_LOCAL?pathToFileURL(process.env.PARABLE_LOCAL+'/'):new URL('../local/',import.meta.url)
export async function request(route,commands,signal){
  const {port,token}=JSON.parse(readFileSync(new URL('table.json',local),'utf8'))
  const ask=()=>fetch('http://127.0.0.1:'+port+'/dm/'+route,{
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(commands?{method:'POST',body:JSON.stringify({v:1,commands})}:{}),signal})
  // A kept connection can close just as it is used again. Reading twice is harmless, but commands might count twice.
  const response=await ask().catch(async e=>{
    if(signal?.aborted||commands&&e.cause?.code!=='ECONNREFUSED')throw e
    await delay(300)
    return ask()
  })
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

const told=e=>e.type==='roll'?[e.actor,e.label,e.total,...(e.target==null?[]:['against',e.target]),e.outcome].join(' '):[e.actor,e.label,typeof e.value==='object'?JSON.stringify(e.value):e.value].filter(v=>v!=null&&v!=='').join(' ')
/** The corners of a way: what lies on a straight line between two others, give or take `slack` squares, is left out. */
function corners(way,slack){
  if(way.length<3)return way
  const [a,b]=[way[0],way.at(-1)],long=Math.hypot(b.x-a.x,b.y-a.y)
  let far=0,at=0
  way.forEach((p,i)=>{const d=long?Math.abs((b.x-a.x)*(a.y-p.y)-(a.x-p.x)*(b.y-a.y))/long:Math.hypot(p.x-a.x,p.y-a.y);if(d>far){far=d;at=i}})
  return far>slack?[...corners(way.slice(0,at+1),slack).slice(0,-1),...corners(way.slice(at),slack)]:[a,b]
}
const square=p=>Math.floor(p.x)+','+Math.floor(p.y)
/** A walk in one line: each room on the way, and the squares where it turned. */
function route(steps){
  let rooms=[]
  for(const p of steps){if(rooms.at(-1)?.room!==p.room)rooms.push({room:p.room,way:[]});rooms.at(-1).way.push(p)}
  // Shuffling about in a doorway is no visit.
  const brief=way=>way.every(p=>Math.hypot(p.x-way[0].x,p.y-way[0].y)<2)
  rooms=rooms.reduce((l,r,i)=>{
    if(l.at(-1)?.room===r.room)l.at(-1).way.push(...r.way)
    else if(!(i&&i<rooms.length-1&&brief(r.way)&&rooms.slice(i+1).find(n=>!brief(n.way)||n===rooms.at(-1))?.room===l.at(-1).room))l.push(r)
    return l
  },[])
  const parts=rooms.map(({room,way})=>(room??'outside')+' '+corners(way,1.5).map(square).filter((s,i,l)=>s!==l[i-1]).join(' > '))
  // Somebody who ran around for an hour: how it began and how it ended says enough.
  return (parts.length>16?[...parts.slice(0,5),(parts.length-15)+' more rooms',...parts.slice(-10)]:parts).join('; ')
}
/** Footsteps as walks, one for everybody who stayed together. A new one begins whenever a player says something, so that it is clear where they stood. */
function walks(events){
  const out=[]
  let steps=new Map()
  const end=()=>{
    const all=[...steps].map(([id,l])=>({id,steps:l.map(e=>e.data),last:l.at(-1)})).sort((a,b)=>b.steps.length-a.steps.length)
    while(all.length){
      const first=all.shift(),goal=first.last.data,near=w=>w.last.data.room===goal.room&&Math.hypot(w.last.data.x-goal.x,w.last.data.y-goal.y)<=6
      const company=all.filter(near)
      for(const w of company)all.splice(all.indexOf(w),1)
      out.push({...[first,...company].map(w=>w.last).sort((a,b)=>b.seq-a.seq)[0],kind:'walk',data:{id:first.id,way:route(first.steps),...(company.length?{with:company.map(w=>w.id+' '+square(w.last.data))}:{})}})
    }
    steps=new Map()
  }
  for(const e of events){
    if(e.kind==='move')steps.set(e.data.id,[...steps.get(e.data.id)??[],e])
    else {if(e.kind==='intent')end();out.push(e)}
  }
  end()
  return out.sort((a,b)=>a.seq-b.seq)
}
/** What happened, short enough to read at once: footsteps as walks from corner to corner, dice as words, and no more than `room` characters. What players said always stays. The feed itself still has everything. */
export function digest(events,room=12_000){
  const kept=walks(events).map(e=>e.kind==='rules'?{...e,data:{did:[e.data.cmd?.type,e.data.cmd?.actor].filter(Boolean).join(' '),events:(e.data.events??[]).filter(x=>x.label!=='command').map(told)}}:brief(e)).map(({seq,kind,data})=>({seq,kind,data}))
  let left=room,full=false
  const list=kept.reverse().filter(e=>{
    if(e.kind==='intent')return true
    const long=JSON.stringify(e).length
    full||=long>left
    if(!full)left-=long
    return !full
  }).reverse()
  const gone=kept.length-list.length
  return gone?[{kind:'earlier',data:gone+' older events are left out. Only if you need them: node game/tools/table.mjs events '+events[0].seq},...list]:list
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
    ...(deals.length&&{deals:Object.fromEntries(deals)}),goals:rest.goals,...(rest.houses&&{houses:rest.houses}),...(rest.unwritten?.length&&{unwritten:rest.unwritten}),dialogue:rest.dialogue,scene:rest.scene,...(rest.owner?.length&&{owner:rest.owner}),...(rest.dispute&&{dispute:rest.dispute}),...(rest.held&&{held:rest.held})}
  if(brisk)return {...now,objects:objects.filter(o=>o.burning||o.broken||o.open||o.hp<o.max).map(thing)}
  return {...now,objects:objects.map(thing),things:things.map(o=>o.id+' '+o.label+' '+spot(o.at[0])),places:places?.map(p=>p.id),rooms:rest.rooms,facts:rest.facts,notes:rest.notes,laws:laws.map(l=>l.id),
    log:log.slice(-15).map(l=>(l.who?l.who+': ':'')+l.text),more:'table.mjs state objects npcs prints those parts in full, and state all everything'}
}

/** A whole new room, ready to send. An order for one brings it along, so that nobody looks it up in the code first. */
export const recipe=[
  {op:'deed',action:{do:'build',form:{make:'room',id:'smithy',name:'The smithy',about:'Hot, low and black with soot.',from:'bar',side:'',way:'door',w:6,h:5,floor:'stone',light:'bright',furniture:[{item:'fireplace',label:'Forge',x:2,y:0,lit:true},{item:'table',label:'Work bench',x:4,y:2}]}}},
  {op:'deed',action:{do:'build',form:{make:'person',id:'mara',name:'Mara',look:'worker_b',role:'a broad smith with burnt sleeves',hello:'Mind the sparks.',room:'smithy',x:3,y:3}}},
  {op:'deed',action:{do:'go',who:'party',to:'smithy'}},
]
/** A place under the open sky, ready to send. Every house is a real room with furniture and a door. */
export const outdoors=(road='front',to='The mill village')=>[
  {op:'deed',action:{do:'build',form:{make:'land',id:'mill_village',name:to,kind:'village',about:'What the party sees, hears and smells as they arrive.',from:road,roads:[{side:'e',to:'The river road',kind:'road',about:'Where it leads.'}],houses:[{name:'The Blue Heron Inn',about:'What they notice inside.'},{name:'The smithy',about:'Hot and loud.'},{name:'A boarded-up house',about:'Dust, and fresh footprints in it.',lock:14}]}}},
  {op:'deed',action:{do:'build',form:{make:'person',id:'mara',name:'Mara',look:'worker_b',role:'the innkeeper, who counts everything twice',hello:'Four of you? I only count three beds.',room:'mill_village_the_blue_heron_inn',x:3,y:3}}},
  {op:'deed',action:{do:'build',form:{make:'thing',id:'old_well',label:'Old well',room:'mill_village',x:12,y:9,item:'well',about:'A rope goes down further than it should.',options:[{label:'Climb down the rope',stat:'athletics',dc:12,win:'What they find.',lose:'What goes wrong.'}]}}},
]
/** What a turn about the end of a road asks for. */
export const draft=({road,to,kind,about,from,wish,waiting},library=[])=>{
  const fits=library.filter(l=>l.kind===kind)
  return 'WRITE THE NEXT PLACE. '+(waiting?'The party stands in front of the mist on the road to it, and waits. ':'Nobody is there yet, so no scene and no words to the players. ')
    +'The road '+road+' goes from '+from+' to '+to+(about?' ('+about+')':'')+'. It should be a '+kind+'.'
    +(wish?'\nThe player hopes to find this there: '+JSON.stringify(wish)+'. Put it in, as it would really be in this world. If it makes no sense there, put in something that leads to it.':'')
    +'\nSend one batch like this, with your own ids, names, houses, two to five people and one or two things to find out. "from" has to be "'+road+'". Streets, trees and furniture are there by themselves. Then you are done.\n'+JSON.stringify(outdoors(road,to))
    +(fits.length?'\nQuicker: the library has places that are ready, people and all. One form drops one in, and "change" swaps any words in it: {"make":"place","use":"'+fits[0].id+'","id":"…","name":'+JSON.stringify(to)+',"from":"'+road+'","about":"…","change":{"old name":"new name"}}. They are '+fits.map(l=>l.id+' ('+l.about+')').join('; ')+'. Use one if it fits'+(waiting?', because somebody is waiting':'')+', and add what belongs to this story.':'')
}
/** Words that ask for a new place. */
export const wantsRoom=text=>/\b(build|make|add|create|dig|open|put|give|want|need|new|another|extra)\b.*\b(room|kitchen|cellar|chamber|hall|shop|smithy|stable|attic|yard|garden|cave|tunnel|library|house|hut|shed|closet|pantry|lounge|dungeon|crypt|temple|chapel|tower|floor|corridor|passage|place|bath|bathroom|bedroom|office|workshop|storeroom|vault|town|city|village|street|market|road|forest|wood|field|hill|hamlet|harbou?r|camp|farm|outside|outdoors)s?\b/i.test(text)
/** Reads JSON, and puts right a miscounted bracket. In a long message a model drops or adds one now and then, and writing it all again takes half a minute. */
export function read(text){
  try{return JSON.parse(text)}catch(e){
    const open=[]
    let out='',quoted=false
    for(let i=0;i<text.length;i++){
      const c=text[i]
      if(quoted){out+=c;if(c==='\\')out+=text[++i]??'';else if(c==='"')quoted=false;continue}
      if(c==='"')quoted=true
      else if(c==='{'||c==='[')open.push(c)
      else if(c==='}'){if(open.at(-1)!=='{')continue;open.pop()}
      else if(c===']'){
        if(!open.includes('['))continue
        while(open.at(-1)==='{'){out+='}';open.pop()}
        open.pop()
      // Inside an object a comma leads to a key. Another object there means this one should have ended.
      }else if(c===','&&open.at(-1)==='{'&&open.includes('[')&&/^\s*\{/.test(text.slice(i+1)))while(open.at(-1)==='{'){out+='}';open.pop()}
      out+=c
    }
    while(open.length)out+=open.pop()==='{'?'}':']'
    try{return JSON.parse(out)}catch{throw e}
  }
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
    const input=read(raw||readFileSync(0,'utf8'))
    const result=await request('commands',Array.isArray(input)?input:input.commands??[input])
    console.log(JSON.stringify(result))
    if(result.results.some(r=>!r.ok))process.exitCode=1
  }
}
