import { actionsFor,movement } from '../src/combat'
import type { Pictures } from './pictures'
import type { Wanted } from '../src/pictures'
import type { Library } from './library'
import type { Form } from '../src/library'
import { applyAdmin, skills, type Check, type Creature } from '../../rules-engine/src/index'
import { NodeScriptRunner } from '../../npc-scripts/src/node'
import { Admin, helpText, short } from '../src/admin'
import { Game, type Save, type Thing } from '../src/game'
import type { GameMap } from '../src/place'
import { Life } from '../src/life'
import { named } from '../src/goods'
import { thirst } from '../src/drinks'
import { craft } from '../src/repairs'
import { readDeeds } from '../src/powers'
import { ruleSkill, Talk } from '../src/talk'
import { centre, dist, square } from '../src/world'
import { Desk, exact } from './desk'
import { order } from './orders'
import { doing } from './doings'
import { actions } from './extensions'
import type { Behavior, Instruction, Maker, Message, Player, Request, Result, Seen, Snapshot, Source } from './protocol'
import type { Pulse } from './patch'
import { VERSION } from './version'
import { GAMES } from '../src/build'
import { amid } from '../src/land'

export const error = (message:string, code='INVALID'):Result => ({ok:false,error:{code,message}})
const copy = <T>(x:T):T => JSON.parse(JSON.stringify(x))
const requireSuccess = (why:string|null) => { if(why) throw new Error(why) }
/** Countdowns run on every tick. They are no news by themselves, and reporting each one would bury the rest. */
function still(flags:Game['flags']){
  const signs=(o:Record<string,number>={})=>Object.fromEntries(Object.entries(o).map(([k,n])=>[k,Math.sign(n)]))
  const town=flags.town as {guests?:Record<string,number>;away?:Record<string,number>}|undefined, zones=flags.zones as object[]|undefined
  return {...flags,...(town&&{town:{...town,next:0,guests:signs(town.guests),away:signs(town.away)}}),
    ...(zones&&{zones:zones.map(z=>({...z,left:0}))})}
}
/** These change nothing that undo could take back. */
const QUIET=new Set(['report','snapshot','read','write','commit','revert','reload','object','hold','carry','done'])
type Law = Behavior & { due:number; cursor:number }
type Question = Extract<Instruction,{op:'scene'}>
export type Checkpoint = ReturnType<Table['save']>

/** A skill or ability however it was written: "Strength", "str" or "Sleight of Hand". */
const ability=(s:unknown):Check=>{
  const w=String(s??'').toLowerCase().replace(/[^a-z]/g,'').replace(/(check|save|savingthrow)$/,'')
  return (/^(strength|dexterity|constitution|intelligence|wisdom|charisma)$/.test(w)?w.slice(0,3):Object.keys(skills).find(k=>k.toLowerCase()===w)??w) as Check
}

export class Table {
  game!:Game
  seq=0
  readonly events:Message[]=[]
  // Older complete segments can be archived outside the hot save. Sequence ids are never recycled.
  archive?:(after:number)=>Iterable<Message>

  *since(cursor:number) {
    const base=this.seq-this.events.length
    if(cursor<base && this.archive)yield* this.archive(cursor)
    for(let i=Math.max(0,cursor-base);i<this.events.length;i++)yield this.events[i]
  }
  readonly listeners=new Set<(event:Message)=>void>()
  readonly laws=new Map<string,Law>()
  readonly busy=new Set<Law>()
  private runner=new NodeScriptRunner({memoryBytes:16*1024*1024,interruptLimit:2000})
  readonly desk=new Desk()
  /** Makes what the dungeon master does for the owner's orders into one step for undo. */
  private seal?:()=>void
  private plan=''
  private talkSince=0
  private talk?:Talk
  private question?:Question
  private keys={x:0,y:0}
  private until=0
  private locations=new Map<string,string>()
  private lastRoom:string|null=null
  private lastScene=''
  private lastWorld=''
  private sounds:string[]=[]
  private narration:string[]=[]
  private autosave=false
  source?:(cmd:Source)=>unknown
  /** Pictures the story asked for, kept on disk by the host. */
  pictures?:Pictures
  library?:Library

  constructor(private make:Maker, restore?:Checkpoint) {
    this.start(restore?.save)
    if(restore){
      const g=this.game
      this.events.length=0
      this.seq=restore.seq
      for(const event of restore.events)this.events.push(event)
      g.time=restore.time
      g.world.npcs.splice(0,g.world.npcs.length,...restore.npcs)
      g.town.restoreOrders(restore.orders)
      g.over=restore.over
      g.log=restore.log
      this.prefer(restore.settings)
      this.desk.restore(restore.desk)
      for(const law of restore.laws) this.laws.set(law.id,law)
      if(restore.question) this.ask(restore.question)
      if(restore.partner) {
        this.open(restore.partner,false)
        if(this.talk) this.talk.lines=restore.lines
      }
      this.emit('resumed',{time:g.time})
    }
    this.watch()
  }

  /** How the player likes to play. It belongs to them and not to the adventure, so a new game or a loaded one keeps it. */
  private settings(){const {pace,linger,autoReact,autoEnd}=this.game.options;return {pace,linger,autoReact,autoEnd,barks:this.game.life?.chatty??true}}
  private prefer(s?:Partial<ReturnType<Table['settings']>>){
    if(!s)return
    const {barks,...options}=s
    Object.assign(this.game.options,options)
    if(barks!==undefined)this.game.life!.chatty=barks
  }

  private start(save?:Save) {
    const liked=this.game&&this.settings()
    const g=this.game=new Game(this.make,undefined,save)
    this.games++
    new Life(g,this.runner,save?.life)
    this.prefer(liked)
    g.observe=(kind,data)=>{
      if(kind==='wanted')this.pictures?.want(data as Wanted)
      if(kind==='redraw'){const {better,...w}=data as Wanted&{better:string};this.pictures?.again(w,better)}
      if(kind==='final')this.pictures?.settle(data as Wanted)
      if(kind==='kept'){
        const {place,forms,start,copy}=data as {place:string;forms:Form[];start:boolean;copy?:boolean}
        this.library?.keep(place,forms,start,copy)
        return
      }
      this.emit(kind,data)
    }
    g.witness=(weight,text)=>this.emit('notice',{weight,text})
    g.heard=s=>this.sounds.push(s)
    g.spoke=t=>this.narration.push(t)
    g.saved=()=>{this.autosave=true}
    g.built.force=true
    g.gallery=()=>this.pictures?.summary()??''
    g.built.helped=()=>this.desk.master!=='off'&&this.desk.master!=='error'
    g.built.shelf=()=>this.library?.list??[]
    this.library?.close()
    g.powers.admin=new Admin(g)
    g.powers.routine=(id,source)=>g.life!.install(id,source)
    g.built.write=text=>this.emit('request',{text})
    g.powers.extend=d=>{
      const r=this.send({op:'action',name:d.do,data:d})
      return r.ok?null:r.error.message
    }
    this.talk=undefined
    this.question=undefined
    this.seal=undefined
    this.desk.drop()
    this.desk.held=undefined
    this.laws.clear()
    this.busy.clear()
    this.locations.clear()
    this.keys={x:0,y:0}
    this.lastWorld=''
    this.lastRoom=null
    this.emit('world',{title:g.story.title,loaded:!!save})
  }

  save(){
    const g=this.game
    return copy({save:g.serialize('Table'),time:g.time,npcs:g.world.npcs,orders:g.town.saveOrders(),
      over:g.over,log:g.log,laws:[...this.laws.values()],seq:this.seq,events:this.events,
      settings:this.settings(),question:g.scene?this.question:undefined,partner:this.talk?.npc.id,lines:this.talk?.lines??[],desk:this.desk.save()})
  }

  emit(kind:string,data:unknown) {
    const event=copy({v:VERSION,seq:this.seq+1,at:Date.now(),kind,data})
    this.seq=event.seq
    this.events.push(event)
    for(const listener of this.listeners) listener(event)
  }

  private watch(){
    const g=this.game
    if(g.room!==this.lastRoom) {
      this.emit('room',{from:this.lastRoom,to:g.room})
      this.lastRoom=g.room
    }
    const live=new Set<string>()
    for(const u of [...g.bodies,...g.world.npcs]){
      live.add(u.id)
      const location={x:u.x,y:u.y,dir:u.dir,room:g.roomAt(u)}
      const key=JSON.stringify(location)
      if(this.locations.get(u.id)!==key) this.emit(this.locations.has(u.id)?'move':'arrive',{id:u.id,...location})
      this.locations.set(u.id,key)
    }
    for(const id of this.locations.keys()) if(!live.has(id)) {
      this.locations.delete(id)
      this.emit('depart',{id})
    }
    const scene=JSON.stringify(g.scene)
    if(scene!==this.lastScene) {this.lastScene=scene; this.emit('scene',g.scene)}
    const world={goals:g.goals(),things:g.story.things.filter(t=>t.show?.()??true).map(t=>t.id),
      npcs:g.world.npcs.map(({id,down})=>({id,down})),notes:g.notes,flags:g.flags,gold:g.gold,stash:g.stash,
      doors:g.state.board.edges,turn:g.turn,over:g.over,creatures:g.state.creatures}
    const status=JSON.stringify({...world,flags:still(g.flags)})
    if(status!==this.lastWorld){
      this.lastWorld=status
      this.emit('state',world)
    }
  }

  snapshot():Snapshot {
    const g=this.game
    return copy({v:VERSION,seq:this.seq,time:g.time,room:g.room,rooms:g.story.map.names,
      state:g.state,party:g.party,npcs:g.world.npcs,orders:g.town.saveOrders(),
      ...this.turn(),goals:g.goals(),things:g.story.things.filter(t=>t.show?.()??true),objects:this.objects(),scene:g.scene,
      ...(g.hiding.now&&{hidden:g.hiding.now}),...(Object.keys(g.bags.carried).length&&{carrying:g.bags.carried}),
      ...(g.manners.state&&{manners:g.manners.state}),
      ...(g.built.unwritten.length&&{unwritten:g.built.unwritten}),...(g.built.open_ends.length&&{roads:g.built.open_ends}),...(g.built.houses(g.room)&&{houses:g.built.houses(g.room)}),
      library:g.built.shelf().map(l=>({id:l.id,name:l.name,kind:l.kind,about:l.about})),
      owner:this.desk.wishes,dispute:this.desk.dispute,held:this.desk.held?.text,
      keys:this.keys,flags:g.flags,laws:[...this.laws.values()],map:g.story.map,places:g.story.places,
      facts:g.story.facts(),gold:g.gold,notes:g.notes,stash:g.stash,log:g.log,battle:g.battle,
      dialogue:this.dialogue(),people:Object.fromEntries(Object.entries(g.story.people).map(([id,p])=>
        [id,{role:p.role,nerve:p.nerve,story:p.voice.story,facts:p.voice.facts(p.voice.story),
          lines:Object.fromEntries(new Talk(p.voice).binding().map(o=>[o.id,o.text+(o.check?' (needs a roll)':'')]))}]))})
  }

  private objects():Seen[]{
    const g=this.game
    return g.objects.list(g.room).filter(o=>!o.kind.grime).map(o=>{
      const why=o.broken?null:g.objects.spared(o),stuck=o.broken||why?null:g.objects.moored(o,true)
      return {id:o.id,name:o.name,material:o.kind.of,ac:o.ac,hp:o.hp,max:o.max,squares:o.squares,weight:o.weight,
        ...(o.burning&&{burning:true as const}),...(!o.broken&&g.objects.pool(o)&&{holds:o.kind.holds}),...(stuck&&{stuck}),
        ...(o.open&&{open:true as const}),...(!o.broken&&o.kind.opens&&{inside:g.objects.inside(o)}),
        ...(o.broken&&{broken:true as const}),...(why&&{fixed:why})}
    })
  }

  private dialogue(){
    const t=this.talk
    if(!t)return null
    const g=this.game
    return {id:t.npc.id,name:t.npc.name,lines:t.lines,thinking:t.thinking,options:t.options().map(({id,text,check})=>({id,text,
      ...(check&&{check:{skill:check.skill,bonus:g.passive(g.leader.id,ruleSkill(check.skill))-10}})}))}
  }

  /** Rooms and floors only change when something is built. The same copy until then, so nobody has to compare it. */
  /** How many games this table has opened. Every game counts its own changes from 0, and a page must never take one map for another. */
  private games=0
  private squares?:{of:Game;version:number;rooms:GameMap['rooms'];floors:GameMap['floors']}
  private ground(){
    const g=this.game,m=g.story.map
    if(this.squares?.of!==g||this.squares.version!==g.built.version)this.squares={of:g,version:g.built.version,rooms:[...m.rooms],floors:[...m.floors]}
    return {rooms:this.squares.rooms,floors:this.squares.floors}
  }
  frame(){
    const g=this.game, s=g.story
    return {canRetry:g.canRetry,v:VERSION,seq:this.seq,save:g.sheet(g.room??s.title),party:g.party,foes:g.foes,
      npcs:g.world.npcs,marker:g.world.marker,together:g.world.together,over:g.over,focus:g.focus,
      turn:g.turn,mine:g.mine,acting:g.acting,held:Object.fromEntries(Object.keys(g.bags.carried).map(id=>[id,g.bags.held(id)])),time:g.time,scene:g.scene,dialogue:this.dialogue(),
      title:s.title,tagline:s.tagline,words:s.words,map:{...s.map,...this.ground(),board:{...s.map.board,tiles:{}},walls:Object.fromEntries(Object.keys(s.map.names).map(r=>[r,s.map.wall?.(r,0)??'wall']))},version:this.games*GAMES+g.built.version,
      faces:Object.fromEntries(g.bodies.map(b=>[b.id,g.town.look(b.id)])),props:s.props(),marks:s.marks(),
      glows:s.glows(),people:Object.fromEntries(Object.entries(s.people).map(([id,p])=>[id,{face:p.face,murmur:p.murmur}])),
      things:s.things.filter(t=>(t.show?.()??true)||t.told?.()),goals:s.goals(),danger:s.danger(),
      desk:{...this.desk.view(),...g.built.mist},zones:g.hazards.zones,art:this.pictures?.ready??{},fx:g.fx,shake:g.shake,auto:[...g.options.auto],log:g.log}
  }

  /** What happened once since the last call, such as sounds. */
  pulse():Pulse{
    const pulse={sounds:this.sounds.splice(0),narration:this.narration.splice(0),autosave:this.autosave}
    this.autosave=false
    return pulse
  }

  private open(id:string,greet=true){
    const g=this.game,w=g.world, voice=g.story.people[id]?.voice
    if(!voice) throw new Error('No speaker '+id)
    const npc=g.world.npcs.find(n=>n.id===id)
    if(!npc) throw new Error('Absent speaker '+id)
    if(npc.down){
      w.endTalk()
      g.ask({title:npc.name,text:npc.name+' is breathing, and out cold. There is nothing to do but wait.',choices:[{label:'Step back',run(){}}]})
      return
    }
    g.world.partner=npc
    g.talking=true
    this.talk=new Talk(voice,g.random,()=>this.emit('dialogue',this.dialogue()),{
      name:h=>g.name(h),
      // The hero's own numbers count, and so do effects such as guidance.
      roll:(hero,skill,dc)=>{
        const r=g.check(hero,ruleSkill(skill),dc,{quiet:true})
        g.heard(r.ok?'good':'fail')
        return {skill,die:r.die,bonus:r.total-r.die,total:r.total,dc,success:r.ok,rerolled:false}
      },
      paid:()=>g.story.reward(),attacked:()=>{this.leave();g.town.assault(id)}
    })
    if(greet)this.talk.open()
  }

  private leave(){
    this.talk?.close()
    this.talk=undefined
    this.game.world.endTalk()
    if(this.game.talking){this.game.talking=false;this.game.checkpoint()}
  }

  private ask(cmd:Question){
    this.question=cmd
    this.game.ask({...cmd,choices:cmd.choices.map(({label,actions})=>({label,run:()=>{
      this.question=undefined
      for(const action of actions)this.send(action)
    }}))})
  }

  dispatch(input:Request,player=false):Result[]{
    if(input?.v!==VERSION || !Array.isArray(input.commands))return [error('Expected v1 commands','VERSION')]
    if(!player&&!input.commands.some(c=>c?.op==='report'))this.desk.hear()
    // Words that describe what just failed would tell the players something that isn't so.
    let failed=''
    return input.commands.map(cmd=>{
      const words=cmd?.op==='done'||cmd?.op==='deed'&&cmd.action?.do==='tell'
      if(!player&&failed&&words)return error('Not told, because something before it failed: '+failed+'. Do that in another way first, or tell what is really so','HELD')
      const r=!player&&this.unasked(cmd)?error('Not done: nobody at the table asked for that, and the heroes belong to the player. Wait until they say what they do. If the story itself carries them off, or this is an effect of your own, send it again with "force":true','UNASKED'):this.send(cmd,player?'player':'dm')
      if(!r.ok)failed||=r.error.message
      return r
    })
  }

  /** When a player last said or chose something that the dungeon master has to carry out. */
  private asked=-Infinity
  /** The dungeon master is about to walk, speak or fight for the heroes, and no player or owner said a word. */
  private unasked(c:Instruction){
    if(this.desk.wishes.length||Date.now()-this.asked<180000)return false
    if(c?.op==='option')return !c.force
    if(c?.op!=='deed'||!c.action||c.force||c.action.force)return false
    const {do:what,who='',text=''}=c.action,name=String(who).toLowerCase(),hero=name==='party'||this.game.party.some(b=>b.id===name||b.name.toLowerCase()===name)
    return what==='go'||what==='move'||what==='act'||what==='drink'?hero||what==='go'&&!name:what==='command'&&/^\/?go\b/i.test(String(text).trim())
  }

  send(cmd:Instruction,author='dm'):Result {
    if(author==='player'&&(cmd?.op==='choice'||cmd?.op==='option'||cmd?.op==='answer'))this.asked=Date.now()
    if(cmd?.op==='report' && author!=='player'){
      if(!cmd.activity||typeof cmd.activity.phase!=='string')return error('Expected agent activity')
      this.desk.hear(cmd.activity.phase,cmd.activity)
      this.emit('agent',cmd.activity)
      return {ok:true}
    }
    let result:Result
    try {
      // Replay the edit and commit metadata, never the contents of a repository file.
      this.emit('input',{author,cmd:cmd?.op==='write'?{op:cmd.op,path:cmd.path}:cmd})
      if(author==='dm'&&this.desk.wishes.length&&!this.seal&&!QUIET.has(cmd.op)){
        const laws=new Map(this.laws)
        this.seal=this.game.powers.admin!.begin(this.desk.wishes[0].text.slice(0,80),()=>{this.laws.clear();for(const [id,law] of laws)this.laws.set(id,law)})
      }
      result=this.execute(cmd,author)
      this.watch()
    } catch(e){result=error(e instanceof Error&&e.name==='Error'?e.message:String(e))}
    this.emit('result',{op:cmd?.op,author,...(result.ok?{ok:true}:result)})
    return result
  }

  private execute(c:Instruction,author:string):Result{
    const g=this.game
    if(author==='player')return this.play(c as Player)
    switch(c.op){
      case 'report':return {ok:true}
      case 'snapshot':return {ok:true,value:this.snapshot()}
      case 'read':case 'write':case 'commit':case 'revert':case 'reload':
        if(!this.source)throw new Error('No source workspace')
        return {ok:true,value:this.source(c)}
      case 'rule':{
        const result=g.resolve(c.command)
        if(!result.ok)return {ok:false,error:result.reason}
        return {ok:true,value:result.events}
      }
      case 'patch':{
        const current=g.state.creatures[c.id]
        if(!current)throw new Error('Unknown creature '+c.id)
        return this.execute({op:'admin',change:{field:'creature',id:c.id,value:{...current,...c.value}}},author)
      }
      case 'admin':{
        const result=applyAdmin(g.state,c.change)
        if(!result.ok)return {ok:false,error:result.reason}
        const next=result.state
        if(!g.party.every(p=>next.creatures[p.id]))throw new Error('The encounter requires the existing party')
        if(next.order.some(id=>!next.creatures[id]))throw new Error('Turn order contains an unknown participant')
        for(const b of Object.values(next.creatures)){
          if(!Array.isArray(b.effects)||!Array.isArray(b.features)||!b.pos||!b.scores||!b.inventory||!b.attacks)throw new Error('Incomplete creature '+b.id)
        }
        g.state=next
        g.story.map.board=g.state.board
        g.sync()
        this.emit('admin',result.events)
        break
      }
      case 'flag':g.flags={...g.flags,[c.key]:c.value};break
      case 'spawn':
        if(!c.id || Object.hasOwn(Object.prototype,c.id) || Object.hasOwn(g.state.creatures,c.id) || g.world.npcs.some(n=>n.id===c.id))throw new Error('Duplicate or missing id')
        if(!c.person.name || !c.person.look)throw new Error('Expected name and look')
        requireSuccess(g.town.create(c.id,copy(c.person)))
        break
      case 'join':
        if(!c.team?.trim())throw new Error('Supply a team')
        if(g.state.creatures[c.id])g.edit(c.id,b=>{b.team=c.team})
        else g.town.enlist(c.id,c.team)
        break
      case 'fight':
        for(const id of Object.keys(c.teams)){
          if(!g.state.creatures[id]&&!g.world.npcs.some(n=>n.id===id))throw new Error('Unknown participant '+id)
          if(!c.teams[id]?.trim())throw new Error('Supply a team')
        }
        for(const [id,team] of Object.entries(c.teams)){
          if(g.state.creatures[id])g.edit(id,b=>{b.team=team})
          else g.town.enlist(id,team)
        }
        if(!g.fighting)g.fight(c.battle)
        break
      case 'order':
        if(!Array.isArray(c.orders)||c.orders.some(o=>o?.do==='go' && typeof o.to!=='string' &&
          !(Number.isFinite(o.to?.x)&&Number.isFinite(o.to?.y))))throw new Error('Expected orders with valid destinations')
        if(!g.world.npcs.some(n=>n.id===c.id))throw new Error('Unknown resident '+c.id)
        g.town.order(c.id,...c.orders);break
      case 'react':g.town.react(c.reactions);break
      case 'routine':g.life!.install(c.id,c.source);break
      case 'law':{
        const law=c.law
        if(!law.id || typeof law.source!=='string' || (law.every!==undefined&&!Number.isFinite(law.every)))throw new Error('Supply a law id, JavaScript source and optional numeric period')
        this.laws.set(law.id,{every:1,memory:{},...law,due:g.time,cursor:this.seq})
        break
      }
      case 'drop':this.laws.delete(c.id);break
      case 'action':{
        const handler=actions.get(c.name)
        if(!handler)return error('No handler for '+c.name,'UNKNOWN')
        return {ok:true,value:handler(g,c.data,cmd=>this.send(cmd,author))}
      }
      case 'deed':{
        const [d]=readDeeds(c.action)
        if(!d)throw new Error('Expected a deed')
        if(d.do==='say' && this.talk?.npc.id===d.who){
          this.talk.reply(d.text)
          g.say('say',d.text,this.talk.npc.name)
        }else{
          const told=author==='dm'?doing(g,d):undefined,last=g.log.at(-1)
          requireSuccess(g.powers.run(d))
          if(told){
            g.say('did',told)
            // It comes before whatever it led to.
            const line=g.log.pop()!
            g.log.splice(last?g.log.lastIndexOf(last)+1:0,0,line)
          }
          if(d.do==='build'&&g.built.said)return {ok:true,value:g.built.said}
        }
        break
      }
      case 'scene':
        if(g.fighting&&author==='dm'&&!c.force)throw new Error('A fight is on, and a scene stops it for everybody. When the player said what a hero does, answer with an act deed. If the story really turns here, such as an enemy who gives up, send the scene again with "force":true')
        this.desk.held=undefined
        this.ask(c)
        break
      case 'check':{
        const who=c.who??(g.fighting&&g.mine||g.leader.id)
        if(!g.party.some(b=>b.id===who))throw new Error('Unknown hero '+who)
        if(!Number.isFinite(c.dc))throw new Error('Supply a number for dc')
        const r=g.fighting?this.trick(who,c):g.check(who,ability(c.stat),c.dc,{advantage:c.advantage,save:c.save})
        if(!r.die)throw new Error('Expected a skill (athletics, perception) or an ability (str, dex, con, int, wis, cha)')
        const failed:string[]=[]
        for(const next of (r.ok?c.win:c.lose)??[]){
          // The dice are still rolling on the screen. What came of it is told after them.
          if(g.acting&&next.op==='deed'&&next.action?.do==='tell'){g.later(0,()=>void this.send(next,author));continue}
          const then=this.send(next,author)
          if(!then.ok)failed.push(then.error.message)
        }
        return {ok:true,value:{...r,...(failed.length&&{failed})}}
      }
      case 'object':
        if(!c.text||!['warn','no'].includes(c.firm))throw new Error('Supply text, and firm as warn or no')
        this.desk.object(c.firm,c.text,c.plan??this.plan)
        g.say('dm',c.text,'Dungeon Master')
        g.spoke(c.text)
        g.heard('note')
        break
      case 'hold':
        if(!c.text)throw new Error('Say what is being worked out')
        if(!this.desk.held){g.world.halt();g.heard('note')}
        this.desk.hold(c.text,c.seconds)
        break
      case 'carry':this.desk.held=undefined;break
      case 'done':{
        const wish=this.desk.fulfil(c.id)
        this.report(c.text||'Done: '+wish.text)
        if(!this.desk.wishes.length){this.seal?.();this.seal=undefined}
        break
      }
      default:return this.play(c,true)
    }
    return {ok:true}
  }

  /** What a player can do. `dm` is set when the DM does it for them. */
  private play(c:Player,dm=false):Result {
    const g=this.game,w=g.world
    if(this.desk.held&&!['owner','release','settings','keys','halt','say','leave','load','new'].includes(c.op))throw new Error('The Dungeon Master is holding the world. Esc carries on')
    switch(c.op){
      case 'gentle':g.gentle();break
      case 'give':{
        const {from,to,item}=c
        if(g.fighting || !g.party.some(p=>p.id===from) || !g.party.some(p=>p.id===to) ||
          !(g.state.creatures[from].inventory[item]>0))throw new Error('Cannot transfer item')
        g.edit(from,b=>b.inventory[item]--)
        g.edit(to,b=>b.inventory[item]=(b.inventory[item]??0)+1)
        break
      }
      case 'keys':
        if(!Number.isFinite(c.x)||!Number.isFinite(c.y))throw new Error('Invalid direction')
        this.keys={x:Math.sign(c.x),y:Math.sign(c.y)}
        this.until=g.time+0.4
        break
      case 'walk':if(!Number.isFinite(c.x)||!Number.isFinite(c.y)||!w.go(c.x,c.y))throw new Error('No route');break
      case 'halt':w.halt();break
      case 'lead':if(!g.party[c.index])throw new Error('Unknown leader');w.setLeader(c.index);break
      case 'use':{
        const t=g.story.things.find(t=>t.id===c.id && (t.show?.()??true))
        if(!t || !g.use(t))throw new Error('Out of reach')
        break
      }
      case 'drink':{
        const why=g.drinks.drink(c.what,c.who)
        requireSuccess(why===undefined?'There is nothing like that to drink here':why)
        break
      }
      case 'look':case 'smash':{
        const why=c.op==='look'?g.look(c.id):g.smash(c.id)
        if(why)throw new Error(why)
        break
      }
      case 'burn':case 'douse':case 'push':case 'throw':{
        const to='to' in c&&c.to
        if((to||c.op==='throw')&&!(to&&Number.isFinite(to.x)&&Number.isFinite(to.y)))throw new Error('Give a square as x and y')
        const at=to?{x:Math.floor(to.x),y:Math.floor(to.y)}:undefined
        const why=c.op==='burn'?g.hands.burn(c.id):c.op==='douse'?g.hands.douse(c.id):c.op==='push'?g.hands.push(c.id,at):g.hands.toss(c.id,at!)
        if(why)throw new Error(why)
        break
      }
      case 'open':case 'close':case 'take':case 'put':case 'pour':case 'lift':case 'down':case 'lay':case 'hurl':case 'hide':{
        const to='to' in c&&c.to, b=g.bags
        if((to||c.op==='hurl')&&!(to&&Number.isFinite(to.x)&&Number.isFinite(to.y)))throw new Error('Give a square as x and y')
        const at=to?{x:Math.floor(to.x),y:Math.floor(to.y)}:undefined
        requireSuccess(c.op==='open'?b.open(c.id):c.op==='close'?b.close(c.id):c.op==='take'?b.take(c.id,c.item):c.op==='put'?b.put(c.id,c.item)
          :c.op==='pour'?b.pour(c.id):c.op==='lift'?b.lift(c.id):c.op==='down'?b.down(at):c.op==='lay'?b.drop(c.item,at)
          :c.op==='hurl'?b.hurl(c.item,at!):g.hiding.hide(c.id,'inside' in c&&!!c.inside))
        break
      }
      case 'talk':{
        if(g.scene||g.fighting)throw new Error('Finish the current encounter first')
        const n=w.npcs.find(n=>n.id===c.id)
        // They may have gone by the time the leader gets there.
        if(!n||!w.talkTo(n,()=>{if(w.npcs.includes(n))this.open(c.id);else {w.endTalk();g.say('info',n.name+' has gone.')}}))throw new Error('Out of reach')
        break
      }
      case 'option':{
        // "who" is whoever they talk to. A hero there is the one who speaks, and the line itself tells to whom.
        const open=this.talk,hero=g.party.findIndex(b=>b.id===c.who),[id,owner]=c.id.split(':').reverse()
        const has=(who:string)=>new Talk(g.story.people[who].voice).binding().some(o=>o.id===id)
        const who=c.who&&hero<0?c.who:owner??(open?.options(dm).some(o=>o.id===id)?open.npc.id:!dm?undefined:w.npcs.find(n=>!n.down&&g.roomAt(n)===g.room&&g.story.people[n.id]&&has(n.id))?.id)
        const say=()=>{this.talk?.choose(id,g.leader.id,dm);if(this.talk?.over)this.leave()}
        if(who&&open?.npc.id===who){
          if(!open.options(dm).some(o=>o.id===id))throw new Error('No such line')
          say()
          break
        }
        if(!who||!dm)throw new Error('No such line')
        const n=w.npcs.find(n=>n.id===who)
        if(g.scene||g.fighting)throw new Error('Finish the current encounter first')
        if(!n||n.down||!g.story.people[who])throw new Error('Nobody called "'+who+'" is here to talk to')
        if(!has(who))throw new Error('No such line. '+n.name+' has: '+(new Talk(g.story.people[who].voice).binding().map(o=>o.id).join(', ')||'none'))
        if(hero>=0&&!g.party[hero].down)w.setLeader(hero)
        if(open)this.leave()
        if(!w.talkTo(n,()=>{if(!w.npcs.includes(n))return w.endTalk();this.open(n.id,false);say()}))throw new Error('Out of reach')
        break
      }
      case 'leave':this.leave();break
      case 'attack':this.leave();g.town.assault(c.id);if(!g.scene)throw new Error('No target');break
      case 'choice':{
        const choice=g.scene?.choices[c.index]
        if(!choice || g.scene?.title!==c.title)throw new Error('Choice expired')
        choice.run()
        break
      }
      case 'say':
        if(typeof c.text!=='string')throw new Error('Expected words')
        // What a player types. From the DM it is a line for a resident, and never one for a hero.
        if(dm){
          const who=(c as {who?:string}).who??''
          if(!who)throw new Error('Say who speaks: {"op":"deed","action":{"do":"say","who":"…","text":"…"}}, or use tell')
          const why=g.powers.run({do:'say',who,to:'',text:c.text,n:0})
          if(why)throw new Error(why)
          break
        }
        // Said aloud by mistake, an order would only confuse the barmaid.
        if(/^\s*\/(admin|undo)\b/i.test(c.text))return {ok:true,value:this.owner(c.text)}
        this.speak(c.text,'argue')
        break
      case 'owner':
        if(typeof c.text!=='string')throw new Error('Expected words')
        return {ok:true,value:this.owner(c.text)}
      case 'answer':
        if(!this.desk.dispute)throw new Error('There is nothing to answer')
        if(c.what==='do')this.speak('I know. I do it anyway.','do')
        else this.emit('intent',{actor:g.leader.id,text:'Never mind.',about:{...this.desk.answer('Never mind.'),answer:'drop'}})
        break
      case 'release':
        if(this.desk.held){this.desk.held=undefined;this.emit('released',{by:'player'})}
        break
      case 'play':requireSuccess(g.command(c.command,c.then));break
      case 'settings':
        if(typeof c.pace==='number' && c.pace>0)g.options.pace=c.pace
        if(typeof c.linger==='number' && c.linger>0)g.options.linger=Math.min(10,c.linger)
        if(c.autoReact!==undefined)g.options.autoReact=c.autoReact
        if(c.autoEnd&&['never','nothing','steps'].includes(c.autoEnd))g.options.autoEnd=c.autoEnd
        if(c.auto)g.options.auto=new Set(c.auto)
        if(c.together!==undefined)w.together=c.together
        if(c.sneaking!==undefined)g.flags.sneaking=c.sneaking
        if(c.barks!==undefined)g.life!.chatty=c.barks
        break
      case 'load':this.start(c.save);break
      case 'new':this.start();this.game.christen(c.names??{});if(c.gentle)this.game.gentle();break
      case 'retry':if(!g.tryAgain())throw new Error('No previous checkpoint');break
      case 'rest':requireSuccess(g.rest(c.long));break
      default:return error('Unknown player operation','UNKNOWN')
    }
    return {ok:true}
  }

  /** The owner's word is law. Returns what happened, or that the dungeon master has it now. */
  private owner(text:string):string{
    const g=this.game,d=this.desk,words=text.trim().replace(/^\/?admin\b\s*/i,'').replace(/^\//,'')
    if(!words)throw new Error('Say what you want, or type help')
    d.print('> '+words)
    if(/^help$/i.test(words)){d.print(helpText);return helpText}
    let tried:string|undefined
    const order=exact(words)?words:short(words)
    if(order){
      const admin=g.powers.admin!,undo=/^undo$/i.test(order),n=admin.done
      if(undo)this.leave()
      const said=admin.run(order)
      // Words that only look like a short command go to the dungeon master, if it is there.
      if(admin.done!==n||undo||g.acting||d.master==='off'){if(undo&&admin.done!==n)d.drop();return this.report(said)}
      tried=said
    }
    const sip=this.sip(words)??this.mend(words)
    if(sip?.done)return this.report(sip.done)
    const wish=d.wish(words,tried)
    g.say('info','Admin: “'+words+'”')
    this.emit('owner',wish)
    const said=d.master==='off'?'The Dungeon Master isn\'t running, so this waits until it is. The short commands work now. Type help to see them.':'The Dungeon Master has your order.'
    d.print(said)
    if(d.master==='off')g.say('info',said)
    return said
  }
  /** Whose turn it is in a fight, and what a hero can still do with it. */
  private turn(){
    const g=this.game,{order,turn,creatures}=g.state,who=order[turn]
    if(!g.fighting||!who)return {}
    const c=creatures[who]
    return {turn:c?.type!=='hero'?{who}:{who,feet:movement(c),can:actionsFor(g.state,who).filter(a=>a.ok).map(a=>a.key)}}
  }
  private report(said:string){
    this.desk.print(said)
    this.game.say('info','Admin: '+said.split('\n')[0])
    return said
  }

  /** A check in the middle of a fight. Trying something is the hero's action for this turn. A save, or a hand from somebody else, is not. */
  private trick(who:string,c:Extract<Instruction,{op:'check'}>){
    const g=this.game,stat=ability(c.stat)
    if(who===g.mine&&!c.save){
      const why=g.command({type:'improvise',actor:who,what:(c.text||'tries something').replace(/\.$/,''),stat,dc:c.dc,...(c.advantage&&{advantage:true})})
      if(why)throw new Error(why+'. What they can still do is in "turn" in the state')
    }else{
      const r=g.rule({type:'check',target:who,stat,dc:c.dc,...(c.save&&{save:true}),...(c.advantage&&{advantage:true})})
      if(typeof r==='string')throw new Error(r)
    }
    const roll=g.happened.find(e=>e.type==='roll'&&e.label===(c.save?'save ':'check ')+stat)
    if(roll?.type!=='roll')return {ok:false,total:0,die:0}
    return {ok:roll.outcome==='success',total:roll.total,die:roll.dice.find(d=>d.kept&&d.sides===20)?.value??0}
  }

  /** Something a hero says or tries, typed by the player. */
  private speak(text:string,answer:'argue'|'do'){
    const g=this.game,about=this.desk.answer(text),off=this.desk.master==='off'
    // In a fight the words belong to whoever's turn it is.
    const hero=g.fighting&&g.party.find(b=>b.id===g.mine)||g.leader
    if(!about)this.plan=text
    g.say('say',text,hero.name)
    const hoped=!about&&!this.talk&&!g.scene&&!g.fighting?g.built.hope(text):null
    if(hoped){g.say('info','The Dungeon Master will see what '+amid(hoped)+' can offer.');return}
    if(this.talk){this.talk.ask(text,g.leader.id,!off);this.talkSince=Date.now()}
    // What the adventure has written for this answers by itself, at once and in its own words.
    const near=about||this.talk||g.fighting||g.scene?[]:this.written(text)
    const free=!about&&!this.talk&&!g.scene,ruled=free?this.ruled(text):undefined,done=(off?undefined:this.plain(text,near))??ruled?.done
    const sip=free&&!done?this.sip(text)??this.mend(text):undefined,thing=done??sip?.done,why=sip?.why??ruled?.why
    if(!thing){this.asked=Date.now();this.desk.heard()}
    const told=free&&!g.fighting?this.written(text,true):[]
    this.emit('intent',{actor:hero.id,to:this.talk?.npc.id,text,...(about&&{about:{...about,answer}}),...(told.length&&{near:told.map(t=>t.id+' ('+t.label+')')}),...(thing&&{handled:thing}),...(why&&{why})})
    if(off&&!thing&&!why&&!this.talk&&!g.fighting&&!g.scene)this.alone(text)
  }
  /** Drinks it, if that is all the words are about. Which of several they mean is a question for the player, not for the dungeon master. */
  private sip(text:string):{done?:string;why?:string}|undefined{
    const g=this.game,wish=thirst(text,g.party)
    if(!wish||g.scene||g.over)return undefined
    const why=g.drinks.drink(wish.what,wish.who)
    if(why===undefined)return undefined
    if(why===null)return {done:'drink '+wish.what}
    const asks=why.startsWith('Which one?')
    if(asks||this.desk.master==='off')g.say('info',why+'.')
    return asks?{done:why}:{why}
  }
  /** Repairs it, or knocks a repaired wall open again, if that is all the words are about. */
  private mend(text:string):{done?:string;why?:string}|undefined{
    const g=this.game,wish=craft(text,g.party)
    if(!wish||g.scene||g.over)return undefined
    const why=wish.open?g.repairs.reopen():g.repairs.repair(wish.what,wish.who)
    if(why===undefined)return undefined
    if(why===null)return {done:(wish.open?'open ':'repair ')+wish.what}
    if(this.desk.master==='off')g.say('info',why+'.')
    return {why}
  }
  /** Carries out what the rules have a name for, at once and as a click would. If it can't be done, why not. */
  private ruled(text:string){
    const g=this.game,me=g.fighting?g.mine:g.leader.id
    if(!me||g.over||g.acting)return undefined
    const o=order(text,g.fighting?g.state:g.together(),me,id=>g.name(id))
    if(!o)return undefined
    const why=g.powers.run({do:'act',who:me,text:o.text,to:o.to,n:0})
    if(!why)return {done:o.text+(o.to&&' on '+o.to)}
    if(this.desk.master==='off')g.say('info',why.split('. ')[0]+'.')
    return {why}
  }
  /** The things of the adventure in this room that the words are about, the best match first. With `all` also those that fit less well, and those that
   * only what is known about them gives away: "the potion on the ground" is a broken bottle with dregs of it, more than a shelf that held others. */
  private written(text:string,all=false){
    const g=this.game,words=(s:string)=>s.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2&&!/^(the|and|for|old|new|you|his|her|its|our|who|how|all|out|off|with|from|they|their|what|this|that|into|onto|over|heap|table|floor|wall|empty|broken)$/.test(w)).map(w=>w.replace(/e?s$/,'')),said=new Set(words(text))
    const hits=(s:string)=>new Set(words(s).filter(w=>said.has(w))).size
    const found=g.told().map(t=>{const n=hits(t.label+' '+(t.also??'')),more=all?hits(t.about??''):0;return {t,n:n+(n||more>1?more*.6:0)}}).filter(f=>f.n).sort((a,b)=>b.n-a.n)
    return (all?found.slice(0,4):found.filter(f=>f.n===found[0].n)).map(f=>f.t)
  }
  /** Uses it, if looking at it, reading it or going there is all the player asked for. Anything more is for the dungeon master. */
  private plain(text:string,near:Thing[]){
    const g=this.game,verb='(?:look(?:s|ing)? (?:closely |carefully |down |up |back )?(?:at|over|into|in|inside|down|through)|(?:takes? a (?:closer |good |careful )?look at)|examines?|stud(?:y|ies)|reads?|inspects?|search(?:es)?|investigates?|checks?(?: out)?|goe?s? (?:over )?to|walks? (?:over |up )?to|heads? (?:over )?to|climbs?(?: up| down)?|uses?|steps? (?:on|onto|up to)|approach(?:es)?|opens?|enters?|(?:goe?s?|walks?|heads?|returns?|steps?) (?:back )?(?:up |down |over )?(?:in|into|through|inside|to)|leaves? (?:through|by))'
    const m=new RegExp('^(?:(i|we|let\'?s|the party|everyone|everybody|(?:the )?(?:'+g.party.map(b=>b.name.toLowerCase()).join('|')+')) )?(?:(?:carefully|closely|all|both|want to|try to|will|would like to|\'ll) )*'+verb+' (.+)$').exec(text.trim().toLowerCase().replace(/[.!]+$/,''))
    if(!m||near.length>1||g.acting||g.over||g.leader.down)return
    const names=g.story.map.names,said=m[2].replace(/^the /,''),into=' (?:back )?(?:on |up |down )?(?:in|inside|through|on)(?: it)?$'
    // A room by its name is as plain as it gets.
    const room=near[0]?.leads??(!near.length&&/^(?:goe?s?|walk|head|return|enter|step)/.test(text.trim().toLowerCase().slice(m[1]?m[1].length+1:0))?Object.keys(names).find(r=>r!==g.room&&names[r].toLowerCase().replace(/^the /,'')===said||r===said&&r!==g.room):undefined)
    if(!near.length&&!room)return
    // "and read it out loud" is still the same thing. "and set fire to it" is not.
    if(m[2].split(/,|;|\b(?:and|then|while|but|with|using|until|so)\b/).slice(1).some(s=>s.trim()&&!new RegExp('^(?:(?:i|we) )?(?:'+verb+' (?:it|them|what)\\b|(?:go|goes|walk|walks|step|steps|head|heads)'+into+')').test(s.trim())))return
    // Somebody or something else was meant.
    if(g.world.npcs.some(n=>!n.down&&g.roomAt(n)===g.room&&m[2].includes(n.name.toLowerCase())))return
    const hero=g.party.findIndex(b=>!b.down&&m[1]?.endsWith(b.name.toLowerCase()))
    if(hero>=0&&g.party[hero]!==g.leader)g.world.setLeader(hero)
    // Through a door means into the room behind it. Only opening it leaves them in front of it.
    const inside=room&&(!near.length||new RegExp('(?:enter|through|inside|into|\\b(?:go|walk|step|head)s?'+into+')').test(text.trim().toLowerCase().replace(/[.!]+$/,'')))
    if(inside)return g.powers.run({do:'go',who:'party',to:room,text:'',n:0})===null?near[0]?.id??room:undefined
    return near[0]&&g.use(near[0])?near[0].id:undefined
  }
  /** Without a dungeon master, look for something nearby that was mentioned by name. */
  private alone(text:string){
    const g=this.game,L=g.leader,low=text.toLowerCase(),called=(s:string)=>s.toLowerCase().split(/\W+/).some(w=>w.length>3&&low.includes(w))
    const near=(p:{x:number;y:number})=>g.roomAt(p)===g.room&&dist(p,L)<9
    const who=g.world.npcs.find(n=>!n.down&&near(n)&&called(n.name))
    if(who&&/\b(attack|hit|punch|stab|kill|slap|shoot|strike|slash)\b/.test(low))return void g.town.assault(who.id)
    const tell=(why:string|null)=>{if(why)g.say('info',why.replace(/\.?$/,'.'))}
    const thrown=/\b(?:throw|toss|hurl|fling|chuck)\b(.*?)(?:\b(?:at|to|towards?|into|onto|on)\b(.*))?$/.exec(low)
    if(thrown&&g.objects.find(thrown[1])){
      const goal=thrown[2]??'',mark=goal?g.objects.find(goal):undefined,ahead={up:[0,-3],down:[0,3],left:[-3,0],right:[3,0]}[L.dir]
      return tell(g.hands.toss(g.objects.find(thrown[1])!.id,who?square(who):mark?mark.squares[0]:square({x:L.x+ahead[0],y:L.y+ahead[1]})))
    }
    if(thrown&&named(g.stash,thrown[1])){
      const mark=thrown[2]?g.objects.find(thrown[2]):undefined,ahead={up:[0,-3],down:[0,3],left:[-3,0],right:[3,0]}[L.dir]
      return tell(g.bags.hurl(named(g.stash,thrown[1])!,who?square(who):mark?mark.squares[0]:square({x:L.x+ahead[0],y:L.y+ahead[1]})))
    }
    const object=who?undefined:g.objects.find(text)
    if(!who&&this.handle(low))return
    if(object&&/\b(push|shove|move|slide|roll|drag|pull)\b/.test(low))return tell(g.hands.push(object.id))
    if(object&&/\b(douse|extinguish|put out|stamp out|quench)\b/.test(low))return tell(g.hands.douse(object.id))
    if(object&&/\b(burn|light|ignite|torch|kindle|set (?:\w+ )*(?:on )?fire)\b/.test(low)&&!object.kind.light)return tell(g.hands.burn(object.id))
    if(object&&/\b(smash|break|destroy|wreck|shatter|attack|hit|kick|chop|bash|hack|strike)\b/.test(low)){
      const why=g.smash(object.id)
      if(why)g.say('info',why.replace(/\.?$/,'.'))
      return
    }
    const thing=who?undefined:g.story.things.find(t=>(t.show?.()??true)&&t.at.some(p=>near(centre(p.x,p.y)))&&called(t.label))
    if(thing?g.use(thing):who&&g.world.talkTo(who,()=>this.open(who.id)))return
    if(object&&/\b(look|examine|inspect|study|search|check|read)\b/.test(low))return void g.look(object.id)
    g.say('info','The Dungeon Master isn\'t here. Click on things to use them.')
  }

  /** Opening, taking, putting away, carrying and hiding, in the player's own words. Returns whether that is what they meant. */
  private handle(low:string):boolean{
    const g=this.game,b=g.bags,does=(why:string|null)=>{if(why)g.say('info',why.replace(/\.?$/,'.'));return true}
    const stow=/\b(?:put|place|stow|stash|drop|store)\b(.*?)\b(?:in|into|inside)\b(.*)/.exec(low),into=stow&&g.objects.find(stow[2]),what=stow&&named(g.stash,stow[1])
    if(what&&into?.kind.opens)return does(b.put(into.id,what))
    if(/\b(hide|duck|crouch|take cover)\b/.test(low)){
      const inside=/\b(in|into|inside)\b/.test(low),o=g.objects.find(low)
      if(o)return does(g.hiding.hide(o.id,inside))
      // Any place will do, so the nearest one that works is taken.
      const near=g.objects.list(g.room).filter(o=>dist(o.at,g.leader)<8&&!g.hiding.poor(o,inside)).sort((a,b)=>dist(a.at,g.leader)-dist(b.at,g.leader))
      let why:string|null='There is nothing here to hide '+(inside?'in':'behind')
      for(const o of near)if(!(why=g.hiding.hide(o.id,inside)))break
      return does(why)
    }
    if(/\b(put down|set down|drop|lay down|let go)\b/.test(low)){const n=named(g.stash,low);return n?does(b.drop(n)):b.held()?does(b.down()):false}
    const take=/\b(?:take|grab|get|pick up|collect|loot|lift|carry)\b(.*?)(?:\b(?:from|out of|off)\b(.*))?$/.exec(low)
    if(take){
      const from=take[2]?g.objects.find(take[2]):undefined,o=g.objects.find(take[1])
      if(from?.kind.opens&&!b.shut(from)){
        const inside=from.open?g.objects.inside(from):[],n=named(inside,take[1])
        return does(n||!from.open||/\b(all|everything)\b/.test(take[1])?b.take(from.id,n):'That isn\'t in there')
      }
      if(o&&!g.objects.claimed(o))return does(o.loose?b.take(o.id):/\b(loot|take everything)\b/.test(low)&&o.kind.opens?b.take(o.id):b.lift(o.id))
      const open=g.objects.list(g.room).find(o=>o.open&&dist(o.at,g.leader)<9&&named(g.objects.inside(o),take[1]))
      if(open)return does(b.take(open.id,named(g.objects.inside(open),take[1])))
    }
    const o=g.objects.find(low)
    if(!o||g.objects.claimed(o))return false
    if(/\b(pour|empty|drain|tip out)\b/.test(low)&&g.objects.pool(o))return does(b.pour(o.id))
    if(!o.kind.opens)return false
    if(/\b(close|shut)\b/.test(low))return does(b.close(o.id))
    return /\b(open|search|rummage|loot|look (?:in|into|inside|through)|go through)\b/.test(low)&&does(b.open(o.id))
  }

  step(dt:number){
    const g=this.game
    if(this.desk.tick())this.emit('released',{by:'time'})
    if(this.talk?.thinking&&(this.desk.master==='off'||Date.now()-this.talkSince>90_000))this.talk.giveUp()
    if(this.desk.held)return
    if(g.time>this.until)this.keys={x:0,y:0}
    g.world.speed=g.flags.sneaking?0.55:1
    g.step(dt,this.keys)
    this.watch()
    for(const law of this.laws.values()) if(!this.busy.has(law)&&g.time>=law.due)void this.tick(law)
  }

  private async tick(law:Law){
    this.busy.add(law)
    const cursor=this.seq
    try {
      const result=await this.runner.world(law.source,{...this.snapshot(),id:law.id,who:law.who,memory:law.memory,
        events:[...this.since(law.cursor)]}) as {commands?:Instruction|Instruction[];memory:unknown}
      if(this.laws.get(law.id)!==law)return
      law.memory=result.memory
      law.cursor=cursor
      for(const cmd of result.commands ? [result.commands].flat() : [])this.send(cmd,'law:'+law.id)
    } catch(e){
      this.emit('script-error',{id:law.id,message:String(e)})
      if(this.laws.get(law.id)===law)this.laws.delete(law.id)
    } finally {
      law.due=this.game.time+(law.every??1)
      this.busy.delete(law)
    }
  }

  async dispose(){await this.runner.dispose()}
}
