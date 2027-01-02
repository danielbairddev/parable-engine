import {has,all,active,add,get,mod,current,remove,change,condition,requireRule,effect} from './model'
import type {Context,Creature,Command} from './model'
import {roll,d20,check,contest,passive,sources} from './dice'
import {inSun,speed,distance,screened,sear,sees,sizeRank,stepCost,thrust,touches} from './grid'
import {advance,deathSave,stabilize,stopConcentration} from './health'
export function cleanup(ctx:Context) {
  const s=ctx.s
  for(const t of all(s)) {
    if(!active(t)) {
      stopConcentration(ctx,t)
      delete t.ready
      remove(t,'dodge')
    }
    if(t.hidden&&all(s).some(o=>o.team!==t.team&&active(o)&&sees(s,o,{...t,hidden:0})&&
      !effect(t,'invisibility')&&distance(o,t)<=5&&!t.features.includes('Naturally Stealthy'))) {
      t.hidden=0
      change(ctx,t,'revealed')
    }
    const grapple=effect(t,'grapple')
    if(grapple) {
      const holder=get(s,grapple.source)
      if(!active(holder)||distance(holder,t)>5) {
        remove(t,'grapple')
        remove(holder,'holding')
      }
    }
  }
  holdOn(ctx)
  if(!s.order.length) return
  if(s.flee && all(s).filter(t=>t.team===s.flee!.team&&t.dead).length>=s.flee.deaths) {
    for(const t of all(s)) if(!t.dead&&t.team===s.flee.team) {
      change(ctx,t,'fled')
      for(const a of all(s)) {
        if(effect(a,'holding')?.source===t.id) remove(a,'holding')
        a.effects=a.effects.filter(e=>e.source!==t.id||!['grapple','assisted','frightened'].includes(e.name))
      }
      delete s.creatures[t.id]
    }
  }
  const standing=all(s).filter(c=>c.type!=='object'&&!c.dead&&c.hp>0)
  const winner=standing[0]?.team
  if(standing.every(t=>t.team===winner)) {
    s.outcome=winner??'draw'
    const heroes=all(s).filter(t=>t.team===winner&&t.type==='hero'&&!t.dead)
    const defeated=all(s).filter(t=>t.dead&&!t.awarded&&t.type!=='hero'&&t.type!=='object'&&t.team!==winner)
    const xp=defeated.reduce((v,t)=>v+t.xp,0)
    for(const t of defeated) t.awarded=true
    for(const h of heroes) {
      h.xp+=Math.floor(xp/heroes.length)
      change(ctx,h,'xp',Math.floor(xp/heroes.length))
    }
    s.order=[]
    change(ctx,standing[0]??all(s)[0]!,'victory',s.outcome)
  }
}
export function start(ctx:Context,surprised:string[]) {
  const s=ctx.s
  const list=all(s).filter(c=>!c.dead&&c.type!=='object')
  requireRule(!s.order.length && new Set(list.map(c=>c.team)).size>=2,'START','Need two opposing teams outside combat')
  requireRule(new Set(surprised).size===surprised.length&&surprised.every(id=>list.some(c=>c.id===id)),
    'SURPRISE','Choose distinct participants for surprise')
  const scores=list.map(c=>{
    c.surprised=surprised.includes(c.id)
    c.ambushed=c.surprised
    delete c.ambushUsed
    delete c.martialTurn
    c.sneak=-1
    delete c.ready
    delete c.followUp
    delete c.runUp
    c.moved=c.dash=0
    c.reaction=Number(!c.surprised)
    return {id:c.id,total:check(ctx,c,'dex',null,false,{adv:[],dis:has(c,'Slow to Wake')?['Slow to Wake']:[]}).total}
  })
  scores.sort((a,b)=>b.total-a.total)
  s.order=scores.map(v=>v.id)
  s.turn=0
  s.round=1
  delete s.outcome
  begin(ctx)
}
function begin(ctx:Context) {
  const s=ctx.s,c=get(s,current(s)!)
  s.serial++
  c.action=c.bonus=c.interaction=c.reaction=Number(!c.surprised)
  for(const t of all(s)) {
    const frost=effect(t,'frost')
    if(frost?.source===c.id) remove(t,'frost')
    if(effect(t,'guided')?.source===c.id) remove(t,'guided')
  }
  if(effect(c,'turned')) c.reaction=0
  c.moved=c.dash=0
  if(c.concentration==='ready') stopConcentration(ctx,c)
  delete c.ready
  for(const k of ['leveled','bonusSpell','shield','dodge','dual','thrownFirst','disengage','help','seared']) remove(c,k)
  for(const t of all(s)) if(effect(t,'assisted')?.source===c.id) remove(t,'assisted')
  change(ctx,c,'turn',s.round)
  // A successful save protects against the stench of this individual for a day.
  for(const e of c.effects) if(e.name.startsWith('stench:')) remove(c,e.name)
  if(c.hp&&!has(c,'Poisoned Immunity')) for(const t of all(s)) {
    if(c===t||t.dead||!has(t,'Stench')||distance(c,t)>5||effect(c,'nose:'+t.id)) continue
    if(check(ctx,c,'con',10,true).success) add(c,'nose:'+t.id,t.id,undefined,s.time+86400)
    else add(c,'stench:'+t.id,t.id,'poisoned',s.time+6)
  }
  webTurn(ctx,c)
  ongoingTurn(ctx,c)
  if(!c.hp&&!c.stable&&!c.dead) deathSave(ctx,c)
  cleanup(ctx)
}
export function end(ctx:Context,c:Creature) {
  const s=ctx.s
  delete c.followUp
  delete c.runUp
  if(c.surprised) {
    c.surprised=false
    c.reaction=1
  }
  for(const t of all(s)) if(effect(t,'guided')?.source===c.id) remove(t,'guided')
  c.effects=c.effects.filter(e=>e.turns===undefined||--e.turns>0)
  for(const e of c.effects) if(e.repeatConDC!==undefined&&!c.dead&&check(ctx,c,'con',e.repeatConDC,true).success) {
    remove(c,e.name)
    change(ctx,c,'recovered',e.name)
  }
  sear(ctx,c)
  cleanup(ctx)
  if(!s.order.length) return
  do {
    s.turn=(s.turn+1)%s.order.length
    if(!s.turn) {s.round++;advance(ctx,6)}
  } while(!s.creatures[current(s)!] || get(s,current(s)!).dead)
  begin(ctx)
}
export function spend(c:Creature,slot:'bonus'|'action'='action') {
  requireRule(c[slot]>0,'SPENT','No '+slot+' available')
  c[slot]--
}
export function maneuvers(ctx:Context,c:Creature,cmd:Command) {
  const s=ctx.s
  switch(cmd.type) {
    case 'breakWeb':breakWeb(ctx,c);break
    case 'detach':detach(ctx,c,get(s,cmd.target??c.id));break
    case 'stand':
      requireRule(condition(c,'prone')&&speed(c)>0&&speed(c)*(1+c.dash)-c.moved>=speed(c)/2,'STAND','Cannot stand')
      c.moved+=speed(c)/2
      c.effects=c.effects.filter(e=>e.condition!=='prone')
      break
    case 'prone':
      requireRule(!condition(c,'prone'),'PRONE','Already prone')
      add(c,'prone',c.id,'prone')
      break
    case 'dash': case 'disengage': case 'dodge':
      spend(c,c.bonus&&(cmd.type!=='dodge'&&has(c,'Cunning Action')||
        cmd.type==='disengage'&&has(c,'Nimble Escape'))?'bonus':'action')
      if(cmd.type==='dash') c.dash++
      else add(c,cmd.type,c.id)
      break
    case 'hide': {
      const foes=all(s).filter(t=>active(t)&&t.team!==c.team)
      requireRule(!foes.some(t=>sees(s,t,c) && !screened(s,t,c) && !(c.features.includes('Naturally Stealthy')&&all(s).some(a=>
        a!==c&&a.team===c.team&&sizeRank(a)>sizeRank(c)&&distance(a,c)<=5&&distance(t,a)<distance(t,c)))),'SEEN','In plain sight')
      spend(c,c.bonus&&(has(c,'Cunning Action')||has(c,'Nimble Escape'))?'bonus':'action')
      const value=check(ctx,c,'stealth',null,false,{adv:c.features.includes('Lair Stealth')&&tile(s.board,c.pos).lair?['Lair']:[],dis:[]}).total
      c.hidden=foes.every(t=>passive(t,'perception',{adv:[],dis:inSun(s,t)?['Sunlight Sensitivity']:[]})<value)?Math.max(1,value):0
      break
    }
    case 'search': {
      spend(c)
      const score=check(ctx,c,'perception',null).total
      for(const t of all(s)) if(t.hidden && score>=t.hidden && sees(s,c,{...t,hidden:0})) {
        t.hidden=0
        change(ctx,t,'found')
      }
      break
    }
    case 'escape': {
      spend(c)
      const grapple=effect(c,'grapple')
      requireRule(grapple,'GRAPPLE','Not grappled')
      const holder=get(s,grapple.source)
      if(contest(ctx,c,defense(c),holder,'athletics')) {
        remove(c,'grapple')
        remove(holder,'holding')
      }
      break
    }
    case 'release': {
      const held=effect(c,'holding')
      requireRule(held,'GRAPPLE','Not holding anyone')
      remove(get(s,held.source),'grapple')
      remove(c,'holding')
      break
    }
    case 'grapple':case 'shove':case 'help':case 'stabilize':case 'wake': {
      const t=get(s,cmd.target)
      requireRule(t!==c&&!t.dead&&!t.hidden&&touches(s,c,t),'TARGET','Need an adjacent creature')
      spend(c)
      if(cmd.type==='help') {
        if(t.team===c.team) add(t,'help',c.id)
        else add(t,'assisted',c.id)
      } else if(cmd.type==='wake') {
        requireRule(effect(t,'sleep'),'AWAKE','Target is awake')
        remove(t,'sleep')
      } else if(cmd.type==='stabilize') {
        requireRule(!t.hp&&!t.stable,'STABLE','Target must be dying')
        if(check(ctx,c,'medicine',10).success) stabilize(ctx,t)
      } else {
        requireRule(sizeRank(t)<=sizeRank(c)+1 && !c.effects.some(e=>e.condition==='charmed'&&e.source===t.id),'SIZE','Cannot grapple or shove this target')
        if(cmd.type==='grapple') requireRule(!effect(c,'holding')&&!condition(t,'grappled'),'HELD','Already grappling')
        const to={x:t.pos.x+Math.sign(t.pos.x-c.pos.x),y:t.pos.y+Math.sign(t.pos.y-c.pos.y)}
        if(cmd.type==='shove'&&cmd.push) requireRule(isFinite(stepCost(s,t,t.pos,to,true)),'BLOCKED','Cannot push there')
        if(!active(t)||contest(ctx,c,'athletics',t,defense(t))) {
          if(cmd.type==='grapple') {
            add(t,'grapple',c.id,'grappled')
            add(c,'holding',t.id)
          } else if(cmd.push) thrust(ctx,t,to)
          else add(t,'prone',c.id,'prone')
        }
      }
      break
    }
    default: requireRule(false,'COMMAND','Unsupported maneuver')
  }
  change(ctx,c,cmd.type,'target' in cmd?cmd.target!:true)
}
const defense=(t:Creature)=>t.scores.dex>t.scores.str?'acrobatics':'athletics'
import {breakWeb,webTurn} from './monsters'
import {detach,holdOn,ongoingTurn} from './ongoing'
import {tile} from './grid'
