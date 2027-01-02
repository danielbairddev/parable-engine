import {tile} from './grid'
import {useItem} from './monsters'
import {cast} from './magic'
import {heal,stopConcentration} from './health'
import {roll} from './dice'
import {spend} from './turns'
import {has,effect,add} from './model'
import {ready,respond,resume,trigger,walk} from './reactions'
import {attack} from './attack'
import {rest,advance} from './health'
import {start,end,cleanup,maneuvers} from './turns'
import {move,door,handle,point} from './grid'
import {get,copy,requireRule,change,active,all,current} from './model'
import type {Command,State,Context,Result,Creature,Board} from './model'
import {check,contest,isCheck,isAbility} from './dice'

export function integer(n:unknown,min=0,max=1000000):n is number {
  return typeof n==='number' && Number.isSafeInteger(n) && n>=min && n<=max
}
function validate(input:unknown):asserts input is Command {
  requireRule(input && typeof input==='object' && !Array.isArray(input),'MALFORMED','Expected a command object')
  const cmd=input as Command
  requireRule((Object.getPrototypeOf(cmd)===Object.prototype||Object.getPrototypeOf(cmd)===null)&&
    Object.hasOwn(cmd,'actor')&&Object.hasOwn(cmd,'type'),'MALFORMED','Use plain command data')
  const fields=(keys:string[])=>{
    const allowed=['type','actor',...keys]
    requireRule(Object.keys(cmd).every(k=>allowed.includes(k)),'FIELD','Unexpected command field')
  }
  requireRule(typeof cmd.actor==='string' && typeof cmd.type==='string','MALFORMED','Expected type and actor')
  for(const [key,value] of Object.entries(cmd)) {
    if(['smell','advantage','disadvantage','guidance','offhand','twoHands','throw','sneak','long','recover','push'].includes(key))
      requireRule(typeof value==='boolean','BOOLEAN','Expected boolean for '+key)
    if(['target','attack','spell','item'].includes(key)) requireRule(typeof value==='string','STRING','Expected string for '+key)
  }
  switch(cmd.type) {
    case 'check': case 'save':
      fields(['stat','dc','advantage','disadvantage','smell','sense','guidance','against'])
      requireRule(!('sense' in cmd)||cmd.type==='check'&&cmd.stat==='perception'&&!cmd.smell&&
        ['hearing','sight','smell'].includes(cmd.sense!),'SENSE','Choose one sense for Perception')
      requireRule(!('against' in cmd)||cmd.type==='save'&&['charm','fear','poison'].includes(cmd.against!),'SAVE','Unknown saving throw cause')
      requireRule(integer(cmd.dc) && (cmd.type==='save'?isAbility(cmd.stat):isCheck(cmd.stat)),'CHECK','Invalid DC or statistic')
      break
    case 'contest':
      fields(['stat','target','opposed'])
      requireRule(isCheck(cmd.stat)&&isCheck(cmd.opposed),'STAT','Invalid contest statistic')
      break
    case 'move':
      fields(['path','toward'])
      requireRule(!('toward' in cmd)||typeof cmd.toward==='string','TARGET','Expected a creature id')
      requireRule(Array.isArray(cmd.path)&&cmd.path.length>0&&cmd.path.length<=1000&&Array.from(cmd.path).every(point),'PATH','Expected a nonempty path of grid coordinates')
      break
    case 'turnUndead':fields([]);break
    case 'preserve':
      fields(['healing'])
      requireRule(cmd.healing&&typeof cmd.healing==='object'&&!Array.isArray(cmd.healing)&&
        Object.values(cmd.healing).every(n=>integer(n,1,10)),'HEAL','Allocate whole hit points')
      break
    case 'door':
      fields(['at','side'])
      requireRule(point(cmd.at)&&(!('side' in cmd)||cmd.side==='top'||cmd.side==='left'),'POINT','Invalid door position')
      break
    case 'item':
      fields(['item','target'])
      requireRule(typeof cmd.item==='string','ITEM','Expected item id')
      break
    case 'breakWeb':fields([]);break
    case 'detach':
      fields(['target'])
      requireRule(!('target' in cmd)||typeof cmd.target==='string','TARGET','Expected a creature id')
      break
    case 'cast':
      fields(['spell','targets','at'])
      requireRule(typeof cmd.spell==='string'&&Array.isArray(cmd.targets)&&cmd.targets.length<=3&&Array.from(cmd.targets).every(id=>typeof id==='string')&&
        (!('at' in cmd)||point(cmd.at)),'SPELL','Invalid spell or target list')
      break
    case 'wind':case 'surge':case 'drop':fields([]);break
    case 'respond':fields(['choice']);requireRule(integer(cmd.choice),'CHOICE','Expected choice index');break
    case 'ready':
      fields(['trigger','command'])
      requireRule(['attack','move','cast'].includes(cmd.trigger)&&cmd.command&&typeof cmd.command==='object'&&
        ['cast','attack','move','dash','disengage','dodge','search'].includes(cmd.command.type),'READY','Invalid trigger or action')
      validate(cmd.command)
      break
    case 'start':
      fields(['surprised','teams'])
      if ('teams' in cmd) {
        const teams = cmd.teams
        requireRule(teams && typeof teams==='object' && !Array.isArray(teams) &&
          Object.values(teams).every(team=>typeof team==='string' && team.trim()),'TEAM','Expected creature ids mapped to factions')
      }
      requireRule(Array.isArray(cmd.surprised)&&Array.from(cmd.surprised).every(id=>typeof id==='string'),'SURPRISE','Invalid surprise list')
      break
    case 'improvise':
      fields(['what','stat','dc','advantage'])
      requireRule(typeof cmd.what==='string'&&cmd.what.trim(),'WHAT','Say what is being done')
      requireRule('stat' in cmd?isCheck(cmd.stat)&&integer(cmd.dc):!('dc' in cmd),'CHECK','Invalid DC or statistic')
      break
    case 'handle':fields(['what']);requireRule(typeof cmd.what==='string'&&cmd.what.trim(),'WHAT','Say what is being done');break
    case 'attack': fields(['target','attack','offhand','twoHands','throw','sneak']); break
    case 'shove':case 'grapple':case 'stabilize':case 'help':case 'wake': fields(cmd.type==='shove'?['target','push']:['target']); break
    case 'rest':
      fields(['long','dice','recover'])
      requireRule(typeof cmd.long==='boolean'&&(!('dice' in cmd)||integer(cmd.dice)),'REST','Invalid rest')
      break
    case 'wait': fields(['seconds']); requireRule(integer(cmd.seconds,1,86400),'TIME','Invalid duration'); break
    case 'prone':case 'stand':case 'release':case 'escape':case 'dash':case 'disengage':case 'hide':case 'search':case 'dodge':case 'end':fields([]);break
    default: requireRule(false,'COMMAND','Unknown command type')
  }
}
function execute(ctx:Context,cmd:Command) {
  const s=ctx.s,c=get(s,cmd.actor)
  if(cmd.type==='respond') {respond(ctx,cmd);return}
  requireRule(!s.pending,'PENDING','Respond to the pending reaction first')
  if(cmd.type==='start') {
    requireRule(active(c)&&c.type!=='object','START','Choose an active participant')
    for(const [id,team] of Object.entries(cmd.teams ?? {})) get(s,id).team=team
    start(ctx,cmd.surprised);return}
  if(s.order.length) {
    requireRule(c.id===current(s),'TURN','Wrong turn')
    requireRule(!['rest','wait','check','save','contest'].includes(cmd.type),'COMBAT','Use combat actions during an encounter')
    if(cmd.type==='end') {end(ctx,c);return}
    requireRule(!c.surprised,'SURPRISE','Surprised on first turn')
  } else {
    // Breaking furniture needs no encounter. Breaking people does.
    const idle=cmd.type==='attack'&&Object.hasOwn(s.creatures,cmd.target)&&s.creatures[cmd.target]!.type==='object'
    requireRule(idle||!['ready','attack','end','dash','disengage','dodge','grapple','shove','help','improvise','handle'].includes(cmd.type),'ENCOUNTER','Start an encounter first')
    requireRule(c.type!=='object','OBJECT','Objects cannot act')
    for(const name of ['dual','thrownFirst','bonusSpell','leveled']) remove(c,name)
    delete c.followUp
    delete c.runUp
    c.action=c.bonus=c.interaction=1
    c.dash=c.moved=0
  }
  if(effect(c,'turned')) {
    requireRule(['move','dash','dodge','escape','breakWeb','detach','door','stand'].includes(cmd.type),'TURNED','A turned undead must try to flee')
  }
  requireRule(active(c)||cmd.type==='save'&&!c.dead,'INACTIVE','Creature cannot act')
  switch(cmd.type) {
    case 'turnUndead':case 'preserve':channel(ctx,c,cmd);break
    case 'item':useItem(ctx,c,cmd);break
    case 'cast':cast(ctx,c,cmd);trigger(ctx,cmd);break
    case 'wind':
      requireRule(c.wind,'WIND','Second Wind unavailable')
      spend(c,'bonus')
      c.wind=false
      heal(ctx,c,roll(ctx,c,'Second Wind',{n:1,sides:10,bonus:c.level}).total)
      break
    case 'surge':
      requireRule(s.order.length&&has(c,'Action Surge')&&!effect(c,'surge'),'SURGE','Action Surge unavailable')
      add(c,'surge',c.id)
      c.action++
      break
    case 'drop':
      requireRule(c.concentration,'CONCENTRATION','No active concentration')
      stopConcentration(ctx,c)
      break
    case 'ready':ready(ctx,c,cmd);break
    case 'attack':attack(ctx,cmd);trigger(ctx,cmd);break
    case 'improvise':
      spend(c)
      change(ctx,c,'improvise',cmd.what)
      if(cmd.stat) check(ctx,c,cmd.stat,cmd.dc!,false,{adv:cmd.advantage?['Circumstance']:[],dis:[]})
      break
    case 'handle':handle(c);change(ctx,c,'handle',cmd.what);break
    case 'rest':rest(ctx,c,cmd.long,cmd.dice,cmd.recover);break
    case 'wait':advance(ctx,cmd.seconds);change(ctx,c,'wait',cmd.seconds);break
    case 'move': walk(ctx,c,cmd); break
    case 'door': door(ctx,c,cmd.at,cmd.side); break
    case 'check': case 'save':
      requireRule(cmd.type==='check'||!cmd.guidance&&!cmd.smell,'SAVE','Guidance and smell apply only to checks')
      {
        const adv=cmd.advantage?['Circumstance']:[]
        if(cmd.stat==='stealth'&&has(c,'Lair Stealth')&&tile(s.board,c.pos).lair) adv.push('Lair')
        const feature=cmd.against==='fear'?'Brave':cmd.against==='charm'?'Fey Ancestry':'Dwarven Resilience'
        if(cmd.against&&has(c,feature)) adv.push(feature)
        if((cmd.against==='charm'||cmd.against==='fear')&&has(c,'Dark Devotion')) adv.push('Dark Devotion')
        const sense=cmd.sense??cmd.smell
        check(ctx,c,cmd.stat,cmd.dc,cmd.type==='save',{adv,dis:cmd.disadvantage?['Circumstance']:[]},sense,cmd.guidance)
      }
      break
    case 'contest':
      requireRule(active(get(s,cmd.target)),'INACTIVE','The opponent must be able to act')
      requireRule(c.id!==cmd.target,'SELF','Choose another creature')
      contest(ctx,c,cmd.stat,get(s,cmd.target),cmd.opposed)
      break
    default:maneuvers(ctx,c,cmd)
  }
}
export function run(state:State,input:unknown,script?:readonly number[]):Result {
  try {
    validate(input)
    const ctx:Context={s:copy(state),events:[],jobs:[],...(script?{script}:{})}
    const command=copy(input)
    // Revalidate the exact JSON that will be executed or persisted in a reaction.
    validate(command)
    execute(ctx,command)
    if(command.type!=='respond') change(ctx,get(state,command.actor),'command',command.type)
    resume(ctx)
    if(!ctx.s.pending) cleanup(ctx)
    return {ok:true,state:ctx.s,events:ctx.events}
  } catch(error) {
    const e=error as {code?:string,message?:string}
    if(typeof e?.code==='string' && typeof e.message==='string')
      return {ok:false,reason:{code:e.code,message:e.message}}
    return {ok:false,reason:{code:'MALFORMED',message:'Invalid command data'}}
  }
}
export const apply=(state:State,command:unknown)=>run(state,command)
export type Admin = {field:'creature',id:string,value:Creature|null}|{field:'board',value:Board}|
  {field:'encounter',value:Partial<State>}
export function applyAdmin(state:State,change:Admin):Result {
  try {
    const s=copy(state)
    let old:unknown
    if(change.field==='creature') {
      old=Object.hasOwn(s.creatures,change.id)?s.creatures[change.id]:null
      if(change.value===null) delete s.creatures[change.id]
      else {
        requireRule(change.value.id===change.id,'ID','Mismatched creature id')
        s.creatures={...s.creatures,[change.id]:copy(change.value)}
      }
    } else if(change.field==='board') {
      old=s.board
      s.board=copy(change.value)
    } else if(change.field==='encounter') {
      old=state
      return {ok:true,state:{...s,...copy(change.value)},events:[{type:'admin',old,value:copy(change.value)}]}
    } else requireRule(false,'ADMIN','Unknown admin change')
    return {ok:true,state:s,events:[{type:'admin',old,value:copy(change.value)}]}
  } catch {return {ok:false,reason:{code:'ADMIN',message:'Invalid admin data'}}}
}
import {channel} from './magic'
import {remove} from './model'
