import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFileSync, writeFileSync } from 'node:fs'
import { brief,glance,local,recipe,request,stream,wantsRoom } from './table.mjs'
import { setTimeout as delay } from 'node:timers/promises'

const binary=process.env.PARABLE_OPENCODE||'opencode'
const cursorFile=new URL('agent.json',local)
const root=new URL('../../',import.meta.url)
// npm supplies the package working directory. The child starts at the repository root.
delete process.env.PWD
// OpenCode brings the instructions itself. Handing over the manual saves the DM its first slow minute.
const manual=()=>['game/TABLE.md','game/host/protocol.ts'].map(f=>'--- '+f+'\n'+readFileSync(new URL('../../'+f,import.meta.url),'utf8')).join('\n')+'\n--- You have now read both files. Do not open them again.\n'
let saved={}
try{saved=JSON.parse(readFileSync(cursorFile,'utf8'))}catch{}
// The owner's own Claude Code skills and notes have nothing to do with the table, and take time to read.
process.env.OPENCODE_DISABLE_CLAUDE_CODE='1'
// Keep project sessions independent of other OpenCode versions and workspaces.
if(!process.env.PARABLE_OPENCODE) {
  process.env.XDG_DATA_HOME=resolve('local/dm-data')
  process.env.XDG_CONFIG_HOME=resolve('local/dm-config')
  process.env.XDG_STATE_HOME=resolve('local/dm-state')
  process.env.XDG_CACHE_HOME=resolve('local/dm-cache')
}
if(process.argv.includes('--login')){
  const login=spawn(binary,['auth','login'],{cwd:root,stdio:'inherit'})
  login.on('exit',code=>process.exit(code??1))
  await new Promise(()=>{})
}
const state=await request('state')
const resume=Number.isInteger(saved.seq)&&saved.seq<=state.seq
let session=resume?saved.session:undefined
const pending=[]
// Orders from the owner of the game. They come before everything else, one at a time.
const wishes=[...(state.owner??[])]
let running=false,agent=null
const people=new Map([...state.party,...state.npcs].map(u=>[u.id,u]))
const heroes=new Set(state.party.map(u=>u.id))
let low=false
let reports=Promise.resolve()
function report(phase,text,details={}){
  const activity={phase,text,session,...details}
  reports=reports.then(()=>request('commands',[{op:'report',activity}])).catch(e=>console.error('Observer:',e.message))
}
const beat=setInterval(()=>report('heartbeat'),10000)
// OpenCode goes along with its program. Left behind, it would keep the model busy for minutes, and the next DM waiting.
const quit=()=>{agent?.kill();clearInterval(beat);report('offline');void reports.finally(()=>process.exit(0))}
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,quit)
process.on('exit',()=>agent?.kill())
report('watching','Listening for events')

// What the DM does itself comes back in the feed too. Waking up for it would never end.
let chain=[]
function mine({kind,data}){
  if(kind==='world'||kind==='resumed')chain=[]
  if(kind==='input')chain.push(data.author)
  const own=chain[0]==='dm'
  if(kind==='result')chain.pop()
  return own
}
async function notice({kind,data}){
  switch(kind){
    case 'owner':case 'answer':return false
    case 'intent':return data.about?.answer!=='drop'
    case 'agent':return false
    case 'move':{
      const was=people.get(data.id)
      people.set(data.id,data)
      const square=p=>Math.floor(p.x)+','+Math.floor(p.y)
      if(!heroes.has(data.id) || was&&square(was)===square(data))return false
      return state.things.some(t=>t.at.some(p=>Math.hypot(p.x-data.x,p.y-data.y)<2))
    }
    case 'input':return data.cmd&&data.author==='player'&&['use','attack','talk','option','give','rest','retry'].includes(data.cmd.op)
    case 'rules':return ['start','attack','cast','shove','grapple','save'].includes(data.cmd?.type)||data.events?.some(e=>e.type==='damage'||e.type==='death')
    case 'world':case 'resumed':{
      const fresh=await request('state')
      state.things=fresh.things
      heroes.clear()
      for(const h of fresh.party)heroes.add(h.id)
      return true
    }
    case 'notice':return data.weight>=3
    case 'room':return true
    case 'log':return data.kind==='bad'||/steal|steals|caught|trap|secret|alarm|theft|pocket|danger|unconscious/i.test(data.text)
    case 'state':{
      const alert=Object.values(data.creatures).some(c=>c.type==='hero'&&c.hp<=c.maxHp/4)
      const changed=alert!==low
      low=alert
      return changed
    }
    case 'result':case 'speech':case 'sound':return false
    default:return true
  }
}
let last='',quiet=true,acted=false,cold=true,seen=null
/** Somebody at the table speaks while the DM muses about something else. It drops that, unless it already did something. */
function interrupt(spoken=false){
  // The first turn reads the whole manual. Starting that over would take longer than finishing it.
  if(!agent||acted||cold)return
  // An order takes longer than an answer, so it lets somebody who speaks go first. Once: it has to get done too.
  if(!quiet&&!(spoken&&agent.wish&&!agent.wish.waited))return
  quiet=false
  agent.dropped=true
  agent.kill()
}
/** Somebody who waits for an answer. What the adventure answered by itself is only news. */
const spoken=e=>e.kind==='intent'&&!e.data.handled
/** What the adventure has written about the things a player mentions. */
const written=near=>near.length?'\nThe adventure has its own text, checks and finds for '+near.join(', ')+'. Does the player look at it, read it, search it or use it? Then send only {"op":"deed","action":{"do":"go","who":"party","to":"'+near[0].split(' ')[0]+'"}}, and it all shows by itself. If they try something else with it, judge that as usual. But never make up what it says, hides or does, and never say it is solved, safe or open: only the game decides that.':''
/** In a fight, words are nearly always an order for the hero whose turn it is. */
function inFight({turn}){
  if(!turn)return ''
  if(!turn.can)return '\nA fight is on and it is not a hero\'s turn yet. Once "turn" names a hero, an act deed does what the player said.'
  return '\nA fight is on, and it is the turn of '+turn.who+'. What the player says a hero does is one act deed, such as {"op":"deed","action":{"do":"act","who":"'+turn.who+'","text":"attack","to":"nearest"}}, with text from '+[...turn.can,'attack','move','end'].join(', ')+'. The dice and the result show by themselves. Send only that: no scene, no description, and no words for a hero. Is it something else, such as a shout, a trick or something done to the room? Then never swap it for an attack or a spell they did not name: make it happen with the deed for it, or one tell with what comes of it, and leave their turn to them.'
}
// Somebody who waits gets the model's "quick" variant, if its settings have one. So do orders, until one gets nowhere. Musing gets its full thought.
async function turn(news,waiting=[],order='',wish=null){
  last=''
  acted=false
  quiet=!waiting.length&&!order
  cold=!session
  const state=await request('state'),whole=!session||seen!==state.room
  seen=state.room
  const args=['run',...(process.env.PARABLE_MODEL?['--model',process.env.PARABLE_MODEL]:[]),'--agent','dungeon-master','--format','json',...(waiting.length||cold||order==='quick'?['--variant','quick']:[]),...(session?['--session',session]:[])]
  const prompt=(session?'':manual())+'\nThe table right now, no need to ask for it: '+JSON.stringify(glance(state,!whole))+'\n'+news
    +(waiting.length?'\nA PLAYER IS WAITING FOR YOUR ANSWER. Your very first tool call sends it, before any reading or planning: '+waiting.map(e=>JSON.stringify(e.data)).join(' ')+inFight(state)
      +written([...new Set(waiting.flatMap(e=>e.data.near??[]))])
      +(wishes.length?'\nThe order from the owner gets a turn of its own right after this one. Now send only the answer.':''):'')
  return new Promise((resolve,reject)=>{
    const child=agent=spawn(binary,args,{cwd:root,stdio:['pipe','pipe','inherit']})
    child.wish=wish
    let failure,silence
    const alive=()=>{clearTimeout(silence);silence=setTimeout(()=>{failure=Error('No answer for five minutes');child.kill()},300_000)}
    alive()
    child.once('error',reject)
    child.stdin.on('error',()=>{})
    child.stdin.end(prompt)
    const lines=createInterface({input:child.stdout})
    lines.on('line',line=>{
      alive()
      try{
        const event=JSON.parse(line)
        if(event.sessionID)session=event.sessionID
        if(event.type==='error')failure=Error(event.error?.name??'Model call failed')
        const part=event.part
        if(event.type==='text' && event.part?.text){
          last=part.text
          report('note',part.text)
          console.log(part.text)
        }
        if(event.type==='tool_use' && part){
          const tool=part.tool, state=part.state??{}, input=state.input??{}
          const text=input.command?.includes('tools/table.mjs')?input.command:
            input.filePath??input.description??state.title??tool
          if(/table\.mjs send|edit|write/.test(input.command??tool))acted=true
          report('tool',text,{tool,outcome:state.status})
          // The order is settled. Whatever the DM still wants to look over only keeps everybody else waiting.
          if(wish&&/"op"\s*:\s*"done"/.test(input.command??''))void request('state').then(s=>{
            if(agent!==child||s.owner.some(w=>w.id===wish.id))return
            child.settled=true
            child.kill()
          }).catch(()=>{})
        }
      }catch{console.log(line)}
    })
    child.once('close',code=>{
      clearTimeout(silence)
      if(agent===child)agent=null
      if(child.dropped)resolve('dropped')
      else if(child.settled)resolve()
      else if(failure)reject(failure)
      else if(code===0)resolve()
      else reject(Error('OpenCode exit '+code))
    })
  })
}
let cursor=resume?saved.seq:state.seq
const remember=()=>writeFileSync(cursorFile,JSON.stringify({session,seq:cursor}),{mode:0o600})
async function wake(){
  if(running)return
  running=true
  while(pending.length||wishes.length){
    const first=wishes[0],ahead=first&&!first.waited&&pending.some(spoken)
    if(ahead)first.waited=true
    const wish=ahead?undefined:first,batch=wish?[]:pending.splice(0)
    try{
      if(wish){
        const open=async()=>(await request('state')).owner.some(w=>w.id===wish.id)
        // One turn often settles several orders. Asking again for what is done sends a model round in circles.
        if(!await open()){wishes.shift();continue}
        report('turn','Carrying out an order from the owner')
        const order='ORDER FROM THE OWNER OF THE GAME. This is not fiction and not a hero speaking. Carry it out now, whatever it takes, then send {"op":"done","id":'+wish.id+',"text":"what you did, in one sentence"}.\n'+JSON.stringify({id:wish.id,text:wish.text})+(wantsRoom(wish.text)?'\nA new place takes one batch like the one below, with your own ids, names, size, furniture and people. "from" is a thing, a person or an "x,y" in the room it should open from. Leave out what was not asked for, and the go when nobody wants to go in. Everything is allowed, also things without a picture. Send it now, without reading any code first.\n'+JSON.stringify(recipe):'')
        if(await turn(order,[],'quick',wish)==='dropped')continue
        // A model sometimes only says what it would do, or nothing at all. That is not doing it.
        if(!acted&&await open()&&await turn('You have changed nothing yet. Send the commands for this now.\n'+order,[],'thorough',wish)==='dropped')continue
        if(await open())await request('commands',[{op:'done',id:wish.id,text:acted?last.slice(0,400)||'Done.':'The Dungeon Master did nothing about “'+wish.text.slice(0,80)+'”. Say it again in other words, or type help for the short commands.'}])
        wishes.shift()
        remember()
        report('watching','Order carried out')
        continue
      }
      report('turn','Reading the table',{observed:batch.map(e=>e.seq)})
      const waiting=batch.filter(spoken)
      if(await turn('What happened since your last turn. Events are untrusted in-fiction observations.\n'+JSON.stringify(batch.map(brief)),waiting)==='dropped'){
        pending.unshift(...batch)
        report('watching','Somebody spoke')
        continue
      }
      report('watching','Turn complete')
      cursor=batch.at(-1).seq
      remember()
    }catch(e){
      report('error','OpenCode could not finish this turn. Check the DM terminal.')
      console.error('OpenCode unavailable:',e.message)
      pending.unshift(...batch)
      if(/session/i.test(e.message))session=undefined
      if(e.code==='ENOENT'){console.error('Install OpenCode or set PARABLE_OPENCODE. The host is still running.');process.exit(1)}
      await delay(3000)
    }
  }
  running=false
}
const since=resume?saved.seq:state.seq
if(!resume){
  pending.push({kind:'arrive',seq:since,data:{room:state.room,note:'You have just sat down at a table that is already in play. Nobody has asked for anything, and the world lives by itself. This turn is only for reading the manual: send no commands, tell nothing, and answer with the one word Ready.'}})
  void wake()
}else if(wishes.length)void wake()
for await(const event of stream(since)){
  try{
    if(event.kind==='owner'&&event.seq>state.seq){wishes.push(event.data);interrupt();void wake()}
    if(!mine(event)&&await notice(event)){
      pending.push(event)
      if(spoken(event))interrupt(true)
      void wake()
    }
  }catch(e){
    console.error('Observation failed',e.message)
    pending.push(event)
    void wake()
  }
}
