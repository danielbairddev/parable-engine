import {all,condition,change,remove,add,active,has,effect,requireRule,mod} from './model'
import type {Creature,Context,Damage,State,SaveEffect} from './model'
import {check,roll,d20} from './dice'
import {ongoingTime} from './ongoing'

export function stopConcentration(ctx:Context,c:Creature) {
  if(!c.concentration) return
  for(const t of all(ctx.s)) t.effects=t.effects.filter(e=>e.source!==c.id||e.name!==c.concentration)
  change(ctx,c,'concentration ended',c.concentration)
  if(c.concentration==='ready') delete c.ready
  delete c.concentration
}
export function heal(ctx:Context,c:Creature,amount:number) {
  if(c.dead) return
  const restored=Math.max(0,Math.min(c.maxHp-c.hp,amount))
  c.hp+=restored
  if(c.hp) {
    remove(c,'dying')
    c.stable=false
    c.successes=c.failures=0
  }
  change(ctx,c,'healed',restored)
}
function die(ctx:Context,c:Creature) {
  c.dead=true
  c.stable=false
  c.hp=0
  stopConcentration(ctx,c)
  change(ctx,c,'died')
}
export function stabilize(ctx:Context,c:Creature) {
  c.stable=true
  c.successes=c.failures=0
  change(ctx,c,'stabilized')
}
export function adjusted(c:Creature,amount:number,type:Damage) {
  if(c.immune.includes(type)) return 0
  let value=Math.max(0,amount)
  if(c.resist.includes(type)) value=Math.floor(value/2)
  if(c.vulnerable.includes(type)) value*=2
  return value
}
export function damage(ctx:Context,c:Creature,amount:number,type:Damage,critical=false,venom=false) {
  if(c.dead) return
  const value=adjusted(c,amount,type)
  change(ctx,c,type+' damage',value)
  if(!value) return
  if(type==='fire') c.effects=c.effects.filter(e=>e.ongoing?.ends!=='fire')
  remove(c,'turned')
  remove(c,'sleep')
  const loss=Math.max(0,value-c.temp)
  c.temp=Math.max(0,c.temp-value)
  const before=c.hp
  c.hp=Math.max(0,c.hp-loss)
  if(c.webTarget && !c.hp) {
    for(const t of all(ctx.s)) if(t.id===c.webTarget) remove(t,'web')
    delete ctx.s.creatures[c.id]
    change(ctx,c,'web destroyed')
    return
  }
  if(!c.hp&&before&&!critical&&type!=='radiant'&&has(c,'Undead Fortitude')) {
    if(check(ctx,c,'con',5+value,true).success) {
      c.hp=1
      change(ctx,c,'Undead Fortitude',1)
    }
  }
  if(!c.hp&&before&&c.relentless&&value<=c.relentless&&!effect(c,'relentless')) {
    add(c,'relentless',c.id,undefined,ctx.s.time+3600)
    c.hp=1
    change(ctx,c,'Relentless',1)
  }
  if(!c.hp) {
    // A venom that leaves its victim stable does so however much damage it did.
    if(c.type!=='hero'||(loss-before>=c.maxHp&&!(venom&&before))) die(ctx,c)
    else {
      add(c,'dying',c.id,'unconscious')
      // Falling unconscious also knocks you down, and waking up does not stand you back up.
      add(c,'prone',c.id,'prone')
      if(!before && loss>0) {
        c.stable=false
        c.failures+=critical?2:1
        if(c.failures>=3) die(ctx,c)
      }
      // Only poison that causes the drop to 0 leaves the target stable.
      if(venom && before && !c.dead) {
        stabilize(ctx,c)
        add(c,'venom',c.id,'poisoned',ctx.s.time+3600)
        add(c,'venom paralysis',c.id,'paralyzed',ctx.s.time+3600)
      }
    }
  }
  if(!active(c)) stopConcentration(ctx,c)
  if(c.concentration && !check(ctx,c,'con',Math.max(10,Math.floor(value/2)),true).success) stopConcentration(ctx,c)
}
export function saveEffect(ctx:Context,c:Creature,e:SaveEffect) {
  const adv=e.damage==='poison'&&has(c,'Dwarven Resilience')?['Dwarven Resilience']:[]
  const passed=check(ctx,c,e.ability,e.dc,true,{adv,dis:[]}).success
  if(!passed||e.half) {
    const amount=roll(ctx,c,e.damage,e.dice).total
    damage(ctx,c,passed?Math.floor(amount/2):amount,e.damage,false,e.stabilize)
  }
}
export function deathSave(ctx:Context,c:Creature) {
  const bonus=effect(c,'bless')?[{source:'Bless',value:roll(ctx,c,'Bless',{n:1,sides:4}).total}]:[]
  const r=roll(ctx,c,'death save',d20,bonus,10,{adv:[],dis:c.exhaustion>=3?['Exhaustion']:[]},'check')
  if(r.natural===20) heal(ctx,c,1)
  else if(r.natural===1 || !r.success) {
    c.failures+=r.natural===1?2:1
    r.event.outcome='failure'
    if(c.failures>=3) die(ctx,c)
  } else if(++c.successes>=3) stabilize(ctx,c)
}
export function advance(ctx:Context,seconds:number) {
  ctx.s.time+=seconds
  for(const c of all(ctx.s)) {
    if(!ctx.s.order.length&&seconds>=6) {
      for(const name of ['shield','frost','bonusSpell','leveled','dodge','dual','disengage','seared']) remove(c,name)
      c.reaction=1
      if(!c.hp&&!c.dead&&!c.stable&&c.type==='hero') {
        for(let n=0;n<Math.floor(seconds/6)&&!c.hp&&!c.dead&&!c.stable;n++) deathSave(ctx,c)
      }
    }
    if(!ctx.s.order.length) ongoingTime(ctx,c,seconds)
    c.effects=c.effects.filter(e=>e.until===undefined||e.until>ctx.s.time)
    if(!ctx.s.order.length&&seconds>=6&&c.concentration==='ready') stopConcentration(ctx,c)
    if(c.concentration && c.concentration!=='ready' && !all(ctx.s).some(t=>t.effects.some(e=>e.source===c.id&&e.name===c.concentration)))
      stopConcentration(ctx,c)
  }
}
export function rest(ctx:Context,c:Creature,long:boolean,dice=0,recover=false) {
  requireRule(c.type==='hero' && c.hp>0,'REST','Rest requires a conscious adventurer')
  requireRule(!condition(c,'unconscious')&&!condition(c,'incapacitated'),'REST','Unable to rest')
  if(long) {
    requireRule(!dice&&!recover&&ctx.s.time-(ctx.s.lastRest[c.id]??-86400)>=86400,'REST','One long rest per day')
    advance(ctx,28800)
    ctx.s.lastRest={...ctx.s.lastRest,[c.id]:ctx.s.time}
    heal(ctx,c,c.maxHp)
    c.hd=Math.min(c.maxHd,c.hd+Math.max(1,Math.floor(c.maxHd/2)))
    c.slots=c.maxSlots
    remove(c,'surge')
    remove(c,'channel')
    c.wind=has(c,'Second Wind')
    c.recovery=has(c,'Arcane Recovery')
    c.exhaustion=Math.max(0,c.exhaustion-1)
    c.temp=0
  } else {
    requireRule(dice<=c.hd && (!recover||c.recovery&&c.slots<c.maxSlots),'RESOURCE','Hit dice or recovery unavailable')
    advance(ctx,3600)
    c.hd-=dice
    for(let i=0;i<dice;i++) {
      const maximum=effect(c,'vitality')
      const value=maximum?c.hdSize+mod(c.scores.con):roll(ctx,c,'Hit die',{n:1,sides:c.hdSize},[{source:'Constitution',value:mod(c.scores.con)}]).total
      heal(ctx,c,value)
    }
    if(recover) {c.recovery=false;c.slots++}
    remove(c,'surge')
    remove(c,'channel')
    c.wind=has(c,'Second Wind')
  }
  change(ctx,c,long?'long rest':'short rest')
}
