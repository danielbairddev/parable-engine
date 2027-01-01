import {bind} from './monsters'
import {active,has,condition,mod,proficiency,change,add,effect,remove,all,get,requireRule} from './model'
import type {Command,State,Creature,Context,Weapon,Sources,Modifier,Job} from './model'
import {cover,sees,distance,speed} from './grid'
import {roll,d20,sum} from './dice'
import {damage,saveEffect} from './health'
export type Attack=Extract<Command,{type:'attack'}>
export function ac(c:Creature) {
  let base=c.naturalAC??((c.armor?.base??(effect(c,'mageArmor')?13:10))+(c.armor?.dex===false?0:mod(c.scores.dex)))
  if(c.shield) base+=2
  if(effect(c,'shield')) base+=5
  if(effect(c,'faith')) base+=2
  return base
}
export const allyNear=(s:State,c:Creature,t:Creature,team=c.team)=>all(s).some(a=>
  a.id!==c.id && a.id!==t.id && a.team===team && active(a) && distance(a,t)<=5)
export function attackInfo(s:State,c:Creature,t:Creature,cmd:Attack) {
  requireRule(Object.hasOwn(c.attacks,cmd.attack),'WEAPON','Unknown attack')
  const w=c.attacks[cmd.attack]!,dist=distance(c,t)
  requireRule(!cmd.offhand||w.light&&!w.ammo,'OFFHAND','Use a light melee weapon')
  const ranged=!!w.range && (!w.thrown || !!cmd.throw)
  requireRule(!w.web||t.type!=='object'&&!effect(t,'web'),'WEB','Already webbed or invalid target')
  requireRule(!t.dead && c!==t && !t.hidden && !c.recharge.includes(cmd.attack),'TARGET','Unavailable target or weapon')
  requireRule(!cmd.throw||w.thrown,'THROW','Cannot throw this weapon')
  requireRule(!cmd.twoHands||w.versatile&&!c.shield&&!ranged&&!effect(c,'holding'),'HANDS','Requires two free hands')
  requireRule(!w.ammo||!c.shield&&(c.inventory.arrows??0)>0,'AMMO','Requires a free hand and ammunition')
  requireRule(!cmd.throw||(c.inventory[cmd.attack]??0)>0,'QUANTITY','No thrown weapon left')
  requireRule(dist<=(ranged?w.range![1]:5),'RANGE','Target out of range')
  requireRule(!effect(c,'charm:'+t.id) && !c.effects.some(e=>e.condition==='charmed'&&e.source===t.id),'CHARM','Cannot attack charmer')
  const protection=cover(s,c,t)
  requireRule(isFinite(protection),'COVER','Total cover')
  const adv:string[]=[],dis:string[]=[]
  // A table has no eyes to be surprised with.
  if(t.type!=='object'&&!sees(s,t,c)) adv.push('Unseen attacker')
  if(condition(c,'blinded')&&!(c.blindsight&&dist<=c.blindsight)) dis.push('Blinded')
  if(!sees(s,c,t)) dis.push('Unseen target')
  if(has(c,'Pack Tactics')&&allyNear(s,c,t)) adv.push('Pack Tactics')
  if(effect(t,'dodge')&&active(t)&&speed(t)&&sees(s,t,c)) dis.push('Dodge')
  if(condition(t,'prone')) (dist<=5?adv:dis).push('Prone target')
  for(const k of ['blinded','restrained','paralyzed','stunned','unconscious'] as const)
    if(condition(t,k)) adv.push(k+' target')
  for(const k of ['prone','restrained','poisoned'] as const) if(condition(c,k)) dis.push(k)
  if(c.effects.some(e=>e.condition==='frightened'&&Object.hasOwn(s.creatures,e.source)&&sees(s,c,get(s,e.source)))) dis.push('Frightened')
  if(c.exhaustion>=3) dis.push('Exhaustion')
  if(ranged) {
    if(dist>w.range![0]) dis.push('Long range')
    if(all(s).some(e=>active(e)&&e.team!==c.team&&distance(c,e)<=5&&sees(s,e,c))) dis.push('Close enemy')
  }
  if(effect(t,'guided')) adv.push('Guiding Bolt')
  if(t.effects.some(e=>e.name==='assisted'&&get(s,e.source).team===c.team && e.source!==c.id)) adv.push('Help')
  const ability=w.ability??(w.finesse&&c.scores.dex>c.scores.str||ranged&&!w.thrown?'dex':'str')
  const score=mod(c.scores[ability])
  const hit:Modifier[]=w.hit===undefined?[{source:ability,value:score},{source:'Proficiency',value:proficiency(c.level)}]:
    [{source:w.name,value:w.hit}]
  const mods:Modifier[]=[]
  if(w.hit===undefined && (!cmd.offhand||score<0)) mods.push({source:ability,value:score})
  if(w.hit===undefined&&has(c,'Dueling')&&!cmd.twoHands&&!cmd.offhand&&!ranged&&!effect(c,'dual')) mods.push({source:'Dueling',value:2})
  const sneak=t.type!=='object'&&has(c,'Sneak Attack')&&c.sneak!==s.serial && (w.finesse||ranged&&!w.thrown)
    && (adv.length&&!dis.length || (!dis.length||adv.length)&&allyNear(s,c,t)) && cmd.sneak!==false
  return {adv,dis,hit,mods,w,ranged,sneak,protection,ac:ac(t)+protection,
    autoCrit:dist<=5&&(condition(t,'paralyzed')||condition(t,'unconscious')),
    dice:{...w.dice,sides:cmd.twoHands?w.versatile!:w.dice.sides}}
}
export function attack(ctx:Context,cmd:Attack,reaction=false) {
  const s=ctx.s,c=get(s,cmd.actor),t=get(s,cmd.target)
  const info=attackInfo(s,c,t,cmd)
  const {w,adv,dis,hit}=info
  if(!reaction) {
    if(cmd.offhand) {
      const first=effect(c,'dual')
      requireRule(c.bonus && first && !c.shield && !effect(c,'holding') && w.light &&
        (first.source!==cmd.attack||(c.inventory[cmd.attack]??0)>=2||!!effect(c,'thrownFirst')),'OFFHAND','Requires another light weapon and bonus action')
      c.bonus--
      remove(c,'dual')
    } else {
      requireRule(c.action,'ACTION','Action spent')
      c.action--
      if(w.light&&!c.shield&&!effect(c,'holding')) {
        add(c,'dual',cmd.attack)
        if(cmd.throw) add(c,'thrownFirst',c.id)
      }
    }
  }
  change(ctx,c,'attack '+cmd.attack,t.id)
  if(w.ammo) c.inventory.arrows!--
  if(cmd.throw) {
    c.inventory[cmd.attack]!--
    if(!c.inventory[cmd.attack]) delete c.attacks[cmd.attack]
  }
  if(w.web) c.recharge.push(cmd.attack)
  if(effect(c,'bless')) hit.push({source:'Bless',value:roll(ctx,c,'Bless',{n:1,sides:4}).total})
  const r=roll(ctx,c,w.name,d20,hit,info.ac,{adv,dis},'attack')
  c.hidden=0
  remove(c,'invisibility')
  remove(t,'guided')
  if(adv.includes('Help')) remove(t,'assisted')
  if(!r.success) {r.event.outcome='miss';return}
  const critical=r.natural===20||info.autoCrit
  r.event.outcome=critical?'critical':'hit'
  if(canShield(s,t)) {
    r.event.outcome='pending Shield'
    ctx.jobs.unshift({kind:'hit',command:cmd,total:r.total,natural:r.natural,index:info.protection,critical,
      hit:{dice:info.dice,mods:info.mods,sneak:!!info.sneak,w}})
    s.pending={choices:[{actor:t.id,kind:'decline'},{actor:t.id,kind:'shield'}],jobs:ctx.jobs}
    return
  }
  resolveHit(ctx,cmd,{...info,sneak:!!info.sneak},critical)
}
export function resolveHit(ctx:Context,cmd:Attack,info:NonNullable<Job['hit']>,critical:boolean) {
  const c=get(ctx.s,cmd.actor),t=get(ctx.s,cmd.target)
  const {w,dice,mods,sneak}=info
  const factor=critical?2:1
  if(sneak) {
    c.sneak=ctx.s.serial
    mods.push({source:'Sneak Attack',value:roll(ctx,c,'Sneak Attack',{n:factor,sides:6}).total})
  }
  if(dice.n || dice.bonus || mods.length) {
    const amount=roll(ctx,c,w.damage,{...dice,n:dice.n*factor},mods).total
    damage(ctx,t,amount,w.damage,critical)
  }
  if(!t.dead&&w.web) bind(ctx,c,t,w.web)
  if(!t.dead&&w.rider) saveEffect(ctx,t,w.rider)
}
export function canShield(s:State,t:Creature) {
  return !!(s.order.length&&active(t)&&t.reaction&&t.slots&&t.spells.shield&&!effect(t,'shield')&&!(current(s)===t.id&&effect(t,'bonusSpell')))
}
import {current} from './model'
