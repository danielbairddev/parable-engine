import type { Table } from '../host/table'
import type { Player } from '../host/protocol'
import { gather } from './art'
import { Bags } from './bags'
import { Hiding } from './hiding'
import { Game } from './game'
import { Objects } from './objects'
import { World } from './world'
import { $, button, face, make, rich } from './dom'
import { skillName } from './talk'
import { merge, type Patch } from '../host/patch'
import { local, net } from './perf'
import { Smooth } from './smooth'

type Frame = ReturnType<Table['frame']>
let pending=Promise.resolve()
export function send(cmd:Player){
  const asked=performance.now()
  pending=pending.then(async()=>{
    const response=await fetch('/play/commands',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({v:1,commands:[cmd]})})
    const answer=await response.json()
    net.order=performance.now()-asked
    const why=answer.results?.[0]?.error?.message??answer.error?.message
    if(why)throw Error(why)
  }).catch(e=>{
    const toast=$('#toast')
    toast.textContent=e instanceof Error?e.message:String(e)
    toast.hidden=false
    setTimeout(()=>toast.hidden=true,2000)
  })
}

export function stream(){
  let first:(frame:Frame)=>void
  const ready=new Promise<Frame>(resolve=>{first=resolve})
  let latest:Frame,news=0
  const playing={sound:[] as string[],words:[] as string[],save:false}
  const connect=()=>{
    const connection=new EventSource('/play/events')
    connection.onmessage=e=>{
      const patch:Patch=JSON.parse(e.data),now=performance.now(),p=patch.pulse
      if(net.last)net.gap=Math.max(net.gap,now-net.last)
      net.last=news=now;net.bytes+=e.data.length;net.updates++;net.lost=false
      latest=merge(patch.full?undefined:latest,patch)
      if(p){
        playing.sound.push(...p.sounds)
        playing.words.push(...p.narration)
        playing.save ||= p.autosave
        net.host=p.host??net.host
      }
      gather(latest.art)
      first(latest)
    }
    connection.onerror=()=>{
      net.lost=true
      if(!latest)$('#title').textContent='Connecting to the table…'
      // The host restarts now and then. Wait for it here: refreshing the page is up to the player.
      if(connection.readyState===EventSource.CLOSED)setTimeout(connect,700)
    }
  }
  connect()
  return {ready,update(game:Game){
    if(current!==latest) project(game,latest,news)
    smooth.move(performance.now())
    for(const s of playing.sound.splice(0))game.heard(s)
    for(const t of playing.words.splice(0))game.spoke(t)
    if(playing.save){playing.save=false;game.saved('auto')}
  }}
}

let current:Frame
const smooth=new Smooth()
// Use the same read-only geometry, presentation and combat queries as the host.
// No story module, simulation loop, dice, QuickJS worker or encounter is started here.
export function mirror(f:Frame){
  const g=Object.create(Game.prototype) as Game
  const w=Object.create(World.prototype) as World
  g.world=w
  Object.assign(g,{
    options:{pace:1,linger:1,autoReact:true,autoEnd:'nothing',auto:new Set(f.auto)},saved:()=>{},spoke:()=>{},heard:()=>{},
    witness:()=>{},town:{look:(id:string)=>current.faces[id],assault:(id:string)=>send({op:'attack',id})},
    use:(t:{id:string})=>{send({op:'use',id:t.id});return true},objects:new Objects(g),
    look:(id:string)=>{send({op:'look',id});return null},smash:(id:string)=>{send({op:'smash',id});return null},
    hands:{burn:(id:string)=>send({op:'burn',id}),douse:(id:string)=>send({op:'douse',id}),
      push:(id:string,to?:{x:number;y:number})=>send({op:'push',id,to}),toss:(id:string,to:{x:number;y:number})=>send({op:'throw',id,to})},
    // Questions are answered here by the same code as on the host. Only the orders travel.
    bags:Object.assign(Object.create(Bags.prototype),{game:g,
      held:(who=g.mine??g.leader.id)=>current.held[who],
      open:(id:string)=>send({op:'open',id}),close:(id:string)=>send({op:'close',id}),
      take:(id:string,item?:string)=>send({op:'take',id,item}),put:(id:string,item:string)=>send({op:'put',id,item}),
      pour:(id:string)=>send({op:'pour',id}),lift:(id:string)=>send({op:'lift',id}),down:(to?:Spot)=>send({op:'down',to}),
      drop:(item:string,to?:Spot)=>send({op:'lay',item,to}),hurl:(item:string,to:Spot)=>send({op:'hurl',item,to})}),
    drinks:{drink:(what:string,who?:string)=>{send({op:'drink',what,who});return null}},
    hiding:Object.assign(Object.create(Hiding.prototype),{game:g,hide:(id:string,inside=false)=>send({op:'hide',id,inside})}),
    command:(command:GameCommand,then?:GameCommand[])=>{
      send({op:'play',command,then})
      return null
    },
    checkpoint:()=>g.saved('auto'),
    serialize:(place:string)=>({...current.save,place}),
    restore:(save:Frame['save'])=>send({op:'load',save}),
    rest:(long:boolean)=>{send({op:'rest',long});return null},
    tryAgain:()=>{send({op:'retry'});return true},
    heardBy:()=>1,goals:()=>current.goals,
    christen:(names:Record<string,string>)=>send({op:'new',names}),
    gentle:()=>send({op:'gentle'})
  })
  Object.assign(w,{
    board:()=>g.state.board,
    talkTo:(n:{id:string})=>{send({op:'talk',id:n.id});return true},
    go:(x:number,y:number)=>{send({op:'walk',x,y});return true},
    setLeader:(index:number)=>send({op:'lead',index}),
    halt:()=>send({op:'halt'})
  })
  project(g,f,performance.now())
  return g
}
type Spot={x:number;y:number}
type GameCommand=Parameters<Game['command']>[0]

export function project(g:Game,f:Frame,now:number){
  // These computed display values shadow getter-only properties on Game.
  for(const key of ['acting','mine','turn','focus','canRetry'])
    Object.defineProperty(g,key,{configurable:true,writable:true,value:undefined})
  current=f
  const {save:s}=f
  smooth.begin(now)
  
  // What a save leaves out is over. Without this a page would keep the last fight for good.
  Object.assign(g,{battle:null,...s,canRetry:f.canRetry,foes:smooth.people(f.foes),acting:f.acting,mine:f.mine,turn:f.turn,over:f.over,
    focus:f.focus,time:f.time,log:f.log,fx:smooth.fx(f.fx),shake:f.shake,built:{version:f.version},hazards:{zones:f.zones},
    scene:f.scene && {...f.scene,choices:f.scene.choices.map((o,index)=>({...o,run:()=>send({op:'choice',index,title:f.scene!.title})}))},
    story:{title:f.title,tagline:f.tagline,words:f.words,map:f.map,people:f.people,
      props:()=>f.props,marks:()=>f.marks,glows:()=>f.glows,danger:()=>f.danger,things:f.things}})
  Object.assign(g.world,{party:smooth.people(f.party),npcs:smooth.people(f.npcs),lead:s.lead,marker:f.marker,together:f.together})
  g.options.auto=new Set(f.auto)
}

/** What the owner, the dungeon master and the page have to tell each other. */
/** Without a table, as in the map browser, nobody is behind the screen. */
export const desk=():Frame['desk']=>(current as Frame|undefined)?.desk??{master:'off',dispute:undefined,held:undefined,lines:[],wishes:0}

const signed=(n:number)=>n<0?`− ${-n}`:`+ ${n}`
type Spoken=NonNullable<Frame['dialogue']>['lines'][number]
/** The fastest setting for words in a conversation shows them without any typing. */
export const AT_ONCE=4
/** How many letters appear in this many seconds. */
export const letters=(seconds:number,speed:number)=>speed>=AT_ONCE?Infinity:seconds*48*speed
/** The conversation box: what was said, ready-made lines, and a box for typing anything. */
export class Conversation {
  /** Called for each syllable as somebody's words appear. */
  murmur:(who:string,letter:string)=>void=()=>{}
  /** Something typed with a slash. */
  command:(line:string)=>void=()=>{}
  /** How fast words appear: 2 is twice as fast as usual. From `AT_ONCE` on they are simply there. */
  speed=1
  /** Lines shown in full, and how much of the next one is. */
  private told=0
  private letters=0
  private last=0
  private due=0
  private who=''
  private shown=''
  private readonly still=matchMedia('(prefers-reduced-motion: reduce)').matches
  private log=make('div',{className:'log'})
  private list=make('div',{className:'options'})
  private head=make('div',{className:'who'})
  private input=make('input',{maxLength:300,placeholder:'Or say anything… (T)',ariaLabel:'Say anything'})
  constructor(){
    this.log.setAttribute('aria-live','polite')
    this.log.onclick=()=>this.finish()
    const form=make('form',{},this.input,make('button',{type:'submit'},'Say'),button('Leave',()=>this.leave(),{title:'Leave (Esc)'}))
    form.onsubmit=e=>{
      e.preventDefault()
      const text=this.input.value.trim()
      this.input.value=''
      if(!text||local(text))return
      if(text.startsWith('/'))this.command(text)
      else{this.finish();send({op:'say',text})}
    }
    $('#talk').replaceChildren(this.head,make('div',{className:'words'},this.log,this.list,form))
  }
  get isOpen(){return !!current.dialogue}
  transcript(){return current.dialogue?{[current.dialogue.id]:current.dialogue.lines}:{}}
  open(id:string){send({op:'talk',id})}
  leave(){this.input.blur();send({op:'leave'})}
  forget(){this.who=this.shown='';$('#talk').hidden=true}
  private finish(){this.told=current.dialogue?.lines.length??0;this.letters=0}
  private pick(id:string){this.finish();send({op:'option',id})}
  key(e:KeyboardEvent){
    if(e.key==='Escape')return this.leave()
    if(e.target===this.input)return
    if(e.key===' '){e.preventDefault();return this.finish()}
    if(e.code==='KeyT'){e.preventDefault();return this.input.focus()}
    const o=current.dialogue?.options[Number(e.key)-1]
    if(o)this.pick(o.id)
  }
  private line(l:Spoken){
    if(l.kind==='roll'){
      const r=l.roll
      return make('p',{className:`roll${r.success?' won':''}`},`${skillName(r.skill)} check: rolled ${r.die} ${signed(r.bonus)} = ${r.total}, needed ${r.dc}. ${r.success?'Success!':'Failed.'}`)
    }
    return make('p',{className:l.kind},l.name?make('b',{},l.name+': '):'',...rich(l.text))
  }
  update(){
    const d=current.dialogue,now=performance.now(),passed=Math.min(.2,(now-this.last)/1000)
    this.last=now
    $('#talk').hidden=!d
    if(!d){this.who='';return}
    if(this.who!==d.id){
      this.who=d.id;this.shown='';this.input.value='';this.letters=0
      // Back in a conversation that was already going on, only the last words are spoken again.
      this.told=Math.max(0,d.lines.length-1)
      const look=current.people[d.id]?.face
      this.head.replaceChildren(look===undefined?'':face(look,'big'),make('b',{},d.name))
    }
    if(this.told>d.lines.length)this.told=0
    // Words appear at reading speed, with a voice. Picking an answer or clicking shows them all.
    while(this.told<d.lines.length&&d.lines[this.told].kind!=='npc')this.told++
    const next=d.lines[this.told],text=next&&'text' in next?next.text:''
    if(text){
      const before=Math.floor(this.letters)
      this.letters+=letters(passed,this.speed)
      if(this.speed<AT_ONCE)for(let i=before;i<Math.min(text.length,Math.floor(this.letters));i++)if(/[a-z]/i.test(text[i])&&++this.due%3===1)this.murmur(d.id,text[i])
      if(this.still||this.letters>=text.length){this.told++;this.letters=0}
    }
    const telling=text&&this.told<d.lines.length&&d.lines[this.told]===next
    const key=JSON.stringify([this.told,telling,d.thinking,d.lines.length,d.options])
    if(this.shown!==key){
      this.shown=key
      this.log.replaceChildren(...d.lines.slice(0,this.told).map(l=>this.line(l)),
        telling?make('p',{className:'npc telling'},make('b',{},d.name+': '),make('span'),make('span',{style:'opacity:0'})):'',
        d.thinking&&!telling?make('p',{className:'note'},d.name+' is thinking…'):'')
      this.list.replaceChildren(...d.options.map((o,i)=>make('button',{type:'button',onclick:()=>this.pick(o.id)},`${i+1}. `,
        o.check?make('span',{className:'check'},`[${skillName(o.check.skill)} ${signed(o.check.bonus).replace(' ','')}] `):'',o.text)))
      this.log.scrollTop=this.log.scrollHeight
    }
    const p=telling&&this.log.querySelector('.telling')
    if(p){const n=Math.floor(this.letters);p.children[1].textContent=text.slice(0,n);p.children[2].textContent=text.slice(n)}
  }
}
