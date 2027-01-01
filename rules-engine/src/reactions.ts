import {stopConcentration} from './health'
import {cast,finishSpell} from './magic'
import {get,active,all,change,requireRule,copy,effect,add,condition,current} from './model'
import type {Choice,Command,State,Job,Creature,Context,Point} from './model'
import {speed,move,distance,sees,stepCost,budget,occupied} from './grid'
import {attack,attackInfo,resolveHit,ac} from './attack'
import {cleanup,spend,maneuvers} from './turns'
export function opportunities(s:State,c:Creature,from:Point,to:Point) {
  const choices:Choice[]=[]
  if(!s.order.length||(c.features.includes('Flyby')&&c.fly)||effect(c,'disengage')||!active(c)) return choices
  for(const t of all(s)) {
    if(!t.reaction||!active(t)||t.team===c.team||distance(c,t,from)>5||distance(c,t,to)<=5||!sees(s,t,c)) continue
    for(const [id,w] of Object.entries(t.attacks)) if(!w.range||w.thrown) {
      const cmd={type:'attack',actor:t.id,target:c.id,attack:id} as const
      try {
        attackInfo(s,t,c,cmd)
        choices.push({actor:t.id,kind:'opportunity',command:cmd,at:{...from}})
      } catch { /* Out of reach or total cover. */ }
    }
  }
  return choices
}
function validReady(s:State,cmd:Command) {
  const c=get(s,cmd.actor)
  try {
    if(cmd.type==='attack'&&!cmd.offhand) {
      attackInfo(s,c,get(s,cmd.target),cmd)
      return true
    }
    if(cmd.type==='cast') {
      if(c.spells[cmd.spell]?.time!=='action') return false
      const trial=copy(s)
      cast({s:trial,jobs:[],events:[]},get(trial,c.id),cmd,true)
      return true
    }
    if(cmd.type==='move') {
      if(cmd.toward!==undefined) return false
      let p=c.pos,left=budget(c)
      for(const [i,q] of cmd.path.entries()) {
        left-=stepCost(s,c,p,q,i===cmd.path.length-1)
        p=q
      }
      return left>=0
    }
    return ['dodge','dash','disengage','search'].includes(cmd.type)
  } catch {return false}
}
export function ready(ctx:Context,c:Creature,cmd:Extract<Command,{type:'ready'}>) {
  requireRule(c.reaction&&cmd.command.actor===c.id&&validReady(ctx.s,cmd.command),'READY','Choose an available attack, move or defensive action')
  if(cmd.command.type==='cast') {
    const spell=c.spells[cmd.command.spell]!
    requireRule(c.slots>=spell.level&&(!spell.level||!effect(c,'bonusSpell')),'SLOT','Cannot ready this spell')
    stopConcentration(ctx,c)
    c.concentration='ready'
    c.slots-=spell.level
    if(spell.level) add(c,'leveled',c.id)
    c.hidden=0
    remove(c,'invisibility')
  }
  spend(c)
  c.ready=copy(cmd)
  change(ctx,c,'readied',cmd.trigger)
}
function ask(ctx:Context,choices:Choice[],job:Job) {
  const actor=choices[0]?.actor
  if(!actor) return false
  job.responded=[...(job.responded??[]),actor]
  ctx.jobs.unshift(job)
  ctx.s.pending={choices:[{actor,kind:'decline'},...choices.filter(v=>v.actor===actor)],jobs:ctx.jobs}
  return true
}
export function trigger(ctx:Context,cmd:Command) {
  if(ctx.s.order.length) ctx.jobs.push({kind:'trigger',command:cmd})
}
export function resume(ctx:Context) {
  const s=ctx.s
  while(!s.pending&&ctx.jobs.length) {
    const job=ctx.jobs.shift()!,cmd=job.command,c=get(s,cmd.actor)
    if(cmd.type==='cast'&&job.kind!=='trigger') {
      finishSpell(ctx,job,cmd)
    } else if(job.kind==='hit'&&cmd.type==='attack') {
      const t=get(s,cmd.target)
      if(job.natural!==20&&effect(t,'shield')&&job.total!<ac(t)+(job.index??0)) change(ctx,t,'Shield blocked hit')
      else resolveHit(ctx,cmd,job.hit!,!!job.critical)
    } else if(job.kind==='trigger') {
      const options:Choice[]=[]
      for(const t of all(s)) {
        const r=t.ready
        if(t.team!==c.team&&active(t)&&t.reaction&&r?.type==='ready'&&r.trigger===cmd.type&&
          !job.responded?.includes(t.id)&&sees(s,t,c)&&validReady(s,r.command))
          options.push({actor:t.id,kind:'ready',command:r.command})
      }
      if(ask(ctx,options,job)) return
    } else if(job.kind==='step'&&cmd.type==='move') {
      const i=job.index!
      // Gather reactions before crossing an occupied space to the next legal stop.
      let j=i,left=job.remaining===undefined?budget(c):Math.min(job.remaining,speed(c)),from=c.pos
      const choices:Choice[]=[]
      while(j<cmd.path.length) {
        const to=cmd.path[j++]!
        left-=stepCost(s,c,from,to,j===cmd.path.length)
        if(left<0) break
        choices.push(...opportunities(s,{...c,pos:from},from,to))
        from=to
        if(!occupied(s,c,to).length) break
      }
      if(!active(c)||left<0||s.outcome) {
        change(ctx,c,'movement interrupted')
        continue
      }
      const options=choices.filter(v=>!job.responded?.includes(v.actor))
      if(ask(ctx,options,job)) return
      move(ctx,c,cmd.path.slice(i,j),true,job.remaining)
      if(j<cmd.path.length) ctx.jobs.unshift({kind:'step',command:cmd,index:j,
        ...(job.remaining===undefined?{}:{remaining:left})})
      ctx.jobs.unshift({kind:'trigger',command:cmd})
    }
    cleanup(ctx)
    if(s.outcome&&!s.order.length) ctx.jobs=[]
  }
}
export function walk(ctx:Context,c:Creature,cmd:Extract<Command,{type:'move'}>) {
  // Aggressive grants a separate bonus move, never bankable as normal movement.
  const target=cmd.toward===undefined?undefined:get(ctx.s,cmd.toward)
  if(target) {
    requireRule(ctx.s.order.length&&c.features.includes('Aggressive')&&target.team!==c.team&&
      !target.dead&&target.type!=='object'&&sees(ctx.s,c,target),'AGGRESSIVE','Choose a visible enemy')
    spend(c,'bonus')
  }
  if(!ctx.s.order.length) return move(ctx,c,cmd.path)
  // Validate the entire route before offering the first interrupt.
  let left=target?speed(c):budget(c),from=c.pos
  for(const [i,to] of cmd.path.entries()) {
    if(target) requireRule(distance(c,target,to)<distance(c,target,from),'DIRECTION','Move closer to the enemy')
    left-=stepCost(ctx.s,c,from,to,i===cmd.path.length-1)
    requireRule(left>=0,'MOVE','Illegal path or insufficient movement')
    from=to
  }
  ctx.jobs.unshift({kind:'step',command:copy(cmd),index:0,...(target?{remaining:speed(c)}:{})})
}
export function respond(ctx:Context,cmd:Extract<Command,{type:'respond'}>) {
  const s=ctx.s,p=s.pending,choice=p?.choices[cmd.choice],c=get(s,cmd.actor)
  requireRule(p&&choice&&choice.actor===c.id,'CHOICE','Invalid reaction choice')
  ctx.jobs=p.jobs
  delete s.pending
  change(ctx,c,'response',choice.kind)
  if(choice.kind==='decline') return
  c.reaction--
  if(choice.kind==='shield') {
    c.slots--
    add(c,'shield',c.id)
    c.hidden=0
    return
  }
  const action=choice.command!
  delete c.ready
  if(action.type==='cast') {
    stopConcentration(ctx,c)
    cast(ctx,c,action,true)
    ctx.jobs.splice(s.pending?1:0,0,{kind:'trigger',command:action})
  } else if(action.type==='attack') {
    // Resolve at the square that provoked the attack, even during a transit.
    const target=get(s,action.target),original=target.pos
    if(choice.at) target.pos=choice.at
    attack(ctx,action,true)
    target.pos=original
    ctx.jobs.splice(s.pending?1:0,0,{kind:'trigger',command:action})
  } else if(action.type==='move') walk(ctx,c,action)
  else {
    const before=c.action
    c.action=1
    maneuvers(ctx,c,action)
    c.action=before
  }
}
import {remove} from './model'
