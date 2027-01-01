import type { Table } from '../host/table'
import type { Activity, Message } from '../host/protocol'
import { merge, type Patch } from '../host/patch'
import { face, make } from './dom'

const el=(id:string)=>document.getElementById(id)!
const world=el('events'),historyPane=el('activity')
const clock=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
const events=new Map<number,Message>()

const moves=el('moves') as HTMLInputElement
let lastBeat=0,turning=false,problem=false
let resultKey='',partyKey=''
const api=new EventSource('/play/watch')
const frames=new EventSource('/play/events')
function line(root:HTMLElement,e:Message,label:string,text:string,raw:unknown=e,failed=false){
  const stamp=make('time',{dateTime:new Date(e.at).toISOString()},clock.format(e.at))
  const card=make('details',{className:failed?'negative':''},
    make('summary',{},stamp,make('b',{},label),make('span',{},text)))
  card.ontoggle=()=>{
    if(card.open&&!card.querySelector('pre'))card.append(make('pre',{},JSON.stringify(raw,null,2)))
  }
  const y=root.scrollTop, h=root.scrollHeight
  root.prepend(card)
  if(y>1)root.scrollTop=y+root.scrollHeight-h
  if(root.childElementCount>350)root.lastElementChild!.remove()
}
const label:Record<string,string>={
  turn:'Reading events',note:'DM note',tool:'Tool',watching:'Watching',error:'Error',offline:'DM disconnected'
}

function status(){
  const live=Date.now()-lastBeat<22000 && !!lastBeat
  const agent=el('agent')
  agent.textContent=live&&problem?'OpenCode retrying':live?(turning?'OpenCode working':'OpenCode watching'):'DM offline'
  agent.className=live?(turning?'working':'live'):''
  el('offline').hidden=live
}
function progress(e:Message,a:Activity){
  lastBeat=a.phase==='offline'?0:e.at
  if(a.phase!=='heartbeat')problem=a.phase==='error'
  if(a.phase==='turn')turning=true
  if(['offline','watching','error'].includes(a.phase))turning=false
  status()
  if(a.phase==='heartbeat')return
  const batch=(a.observed??[]).map(n=>events.get(n)??{seq:n})

  const title=a.tool?[a.tool,a.outcome].filter(Boolean).join(' · '):label[a.phase]??a.phase
  line(historyPane,e,title,a.text??'',{...a,...(batch.length?{events:batch}:{})},a.phase==='error')
}
function summarize(e:Message){
  const d=e.data as Record<string,any>
  switch(e.kind){
    case 'assault':return ['Assault',d.victim+' · '+d.witnesses.join(', ')+' witnessed the attack']
    case 'move':case 'arrive':return [e.kind,d.id+' · '+(d.room??'outside')+' ('+Math.floor(d.x)+', '+Math.floor(d.y)+')']
    case 'depart':return ['Left',d.id]
    case 'room':return ['Room',d.to??'Outside']
    case 'log':return [d.who??d.kind,d.text]
    case 'speech':return [d.id,d.text]
    case 'dialogue':return ['Dialogue',d?.name??'Conversation ended']
    case 'intent':return ['Player',d.text]
    case 'owner':return ['Owner',d.text]
    case 'released':return ['Pause ended',d.by==='player'?'By the player':'Time was up']
    case 'scene':return ['Choice',d?.title??'Choice resolved']
    case 'rules':if(d.ruling)return ['Ruling',[d.ruling.target,d.ruling.type,d.ruling.condition??d.ruling.damage??d.ruling.stat].filter(Boolean).join(' · ')]
      return ['Rules',[d.cmd.actor,d.cmd.type,d.cmd.target].filter(Boolean).join(' · ')]
    case 'input':return [d.author,d.cmd?.op??'Invalid request']
    case 'door':return ['Door',d.key+' · '+(d.open?'open':'closed')]
    case 'state':return ['World',d.turn?'Turn · '+d.turn:'World state updated']
    case 'notice':return ['Notice',d.text]
    case 'result':return [d.op,d.error?.message??'Resolved']
    default:return [e.kind,d?.message??d?.title??d?.text??'']
  }
}

function observe(e:Message){
  if(e.kind==='agent')return progress(e,e.data as Activity)
  const d=e.data as Record<string,any>
  if(e.kind==='input' && d.author!=='player'){
    const cmd=d.cmd??{}
    const action=cmd.action??cmd.command
    const title=cmd.op==='deed'?action?.do:cmd.op
    line(historyPane,e,d.author==='dm'?'DM command':d.author,[title,cmd.id??cmd.name??action?.who??cmd.path,action?.text??cmd.message].filter(Boolean).join(' · '))
  }
  if(e.kind==='result' && !d.ok && d.author!=='player')line(historyPane,e,'Refused',d.error?.message,e,true)
  if(!moves.checked && (e.kind==='move'||e.kind==='input'&&['keys','settings'].includes(d.cmd?.op)))return
  if(e.kind==='result'&&d.ok)return
  if(e.kind==='state'&&!moves.checked)return
  const [type,text]=summarize(e)
  if(e.kind==='input'&&d.author==='player'&&d.cmd?.op==='say')return
  line(world,e,String(type??e.kind),String(text??''),e,e.kind==='script-error')
}
api.onopen=()=>{el('link').className='live';el('link').textContent='Table live'}
api.onerror=()=>{el('link').className='';el('link').textContent='Reconnecting…'}
api.onmessage=e=>{
  const entry:Message=JSON.parse(e.data)
  if(events.has(entry.seq))return
  events.set(entry.seq,entry)
  if(events.size>1500)events.delete(events.keys().next().value!)
  observe(entry)
}
moves.onchange=()=>{
  world.replaceChildren()
  for(const e of events.values())if(!['agent','result'].includes(e.kind) &&
    !(e.kind==='input' && (e.data as {author:string}).author!=='player'))observe(e)
}

type Frame=ReturnType<Table['frame']>
let f:Frame
frames.onmessage=e=>{
  const patch:Patch=JSON.parse(e.data)
  f=merge(patch.full?undefined:f,patch)
  const l=f.party[f.save.lead],map=f.map
  const key=map.rooms[Math.floor(l.y)*map.w+Math.floor(l.x)]
  const title=key?map.names[key]:'On the road'
  const goal=f.goals.find(t=>!t.startsWith('✓'))
  const turns=f.turn?'Turn · '+f.turn:f.dialogue?'Conversation':f.scene?'Decision':'Exploring'
  const id=JSON.stringify([title,f.title,goal,turns])
  if(resultKey!==id){
    el('room').textContent=title
    el('campaign').textContent=f.title
    el('turn').textContent=turns
    el('goal').hidden=!goal
    el('goal').textContent=goal??''
    resultKey=id
  }
  if(!world.childElementCount){
    for(const note of f.log.slice(-4)){
      const event={v:1,seq:f.seq,at:note.at??Date.now(),kind:'log',data:note} as Message
      line(world,event,note.who??note.kind,note.text)
    }
    if(!f.log.length)line(world,{v:1,seq:f.seq,at:Date.now(),kind:'room',data:{key,title}} as Message,'Party',title)
  }
  const hp=JSON.stringify(f.party.map(b=>[b.name,b.hp,b.maxHp]))
  if(partyKey!==hp){
    el('party').replaceChildren(...f.party.map(b=>make('div',{className:'member'},
      face(b.face),make('div',{},make('strong',{},b.name),make('div',{className:'health'},
        make('div',{style:'width:'+Math.max(0,b.hp/b.maxHp*100)+'%'})),make('small',{},b.hp+' / '+b.maxHp+' HP')))))
    partyKey=hp
  }
}
status()
setInterval(status,2500)

