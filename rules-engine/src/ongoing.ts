import {add,all,change,effect,get,requireRule,active} from './model'
import type {Context,Creature,Ongoing,State} from './model'
import {roll} from './dice'
import {damage} from './health'
import {distance,neighbors,occupied,stepCost,touches} from './grid'

/** Harm that goes on by itself: blood being drained, acid that sticks, something under the skin. */
export function cling(ctx:Context,c:Creature,t:Creature,name:string,what:Ongoing) {
  add(t,name+':'+c.id,c.id)
  t.effects.at(-1)!.ongoing={...what}
  change(ctx,t,'clings',name)
}
/** Whom this creature hangs on to. It has its mouth full for as long as it does. */
export const prey=(s:State,c:Creature)=>all(s).find(t=>!t.dead&&t.effects.some(e=>e.ongoing?.theirs&&e.source===c.id))

function hurt(ctx:Context,t:Creature,name:string) {
  const e=effect(t,name),o=e?.ongoing
  if(!e||!o||t.dead) return
  const before=t.hp
  damage(ctx,t,roll(ctx,t,name.split(':')[0]!,o.dice).total,o.damage)
  if(o.left!==undefined) {
    o.left-=before-t.hp
    if(o.left<=0||t.dead) t.effects=t.effects.filter(x=>x!==e)
  }
}
/** At the start of a turn: what has hold of this creature hurts it, and this creature hurts what it has hold of. */
export function ongoingTurn(ctx:Context,c:Creature) {
  for(const e of [...c.effects]) if(e.ongoing&&!e.ongoing.theirs) hurt(ctx,c,e.name)
  const t=prey(ctx.s,c)
  if(t) for(const e of [...t.effects]) if(e.ongoing?.theirs&&e.source===c.id) hurt(ctx,t,e.name)
}
/** The same while nobody takes turns: once every six seconds. */
export function ongoingTime(ctx:Context,c:Creature,seconds:number) {
  for(let n=0;n<Math.floor(seconds/6)&&!c.dead&&c.hp>0&&c.effects.some(e=>e.ongoing);n++)
    for(const e of [...c.effects]) if(e.ongoing&&!c.dead) hurt(ctx,c,e.name)
}
/** Whatever drains somebody goes where they go, and lets go when it can't hold on. */
export function holdOn(ctx:Context) {
  const s=ctx.s
  for(const t of all(s)) for(const e of [...t.effects]) if(e.ongoing?.theirs) {
    const c=s.creatures[e.source]
    const lose=()=>{t.effects=t.effects.filter(x=>x!==e);change(ctx,t,'let go',e.source)}
    if(!c||!active(c)||c.hp<=0) lose()
    else if(distance(c,t)>5) {
      const at=neighbors(t.pos).find(p=>!occupied(s,c,p).length&&isFinite(stepCost(s,c,t.pos,p,true)))
      if(at) c.pos=at
      else lose()
    }
  }
}
const flame=(c:Creature)=>(c.inventory.torch??0)>0||!!effect(c,'torch')||!!c.spells.fireBolt
/** An action to end it, on yourself or on somebody within reach. What burrows needs a flame, and that hurts a little. */
export function detach(ctx:Context,c:Creature,t:Creature) {
  const held=t.effects.filter(e=>e.ongoing?.ends),e=held.find(x=>x.ongoing!.ends==='hand')??held[0]
  requireRule(c.action,'ACTION','No action left')
  requireRule(e&&!t.dead&&(c===t||touches(ctx.s,c,t)),'DETACH','Nothing to pull off within reach')
  requireRule(e.ongoing!.ends==='hand'||flame(c),'FIRE','That takes a flame: a torch will do')
  c.action--
  t.effects=t.effects.filter(x=>x!==e)
  change(ctx,t,'freed',e.name)
  if(e.ongoing!.ends==='fire') damage(ctx,t,1,'fire')
}
/** Everybody this creature could free of something. */
export const clung=(s:State,c:Creature)=>all(s).filter(t=>!t.dead&&(t===c||touches(s,c,t))&&t.effects.some(e=>e.ongoing?.ends&&(e.ongoing.ends==='hand'||flame(c))))
export const held=(s:State,id:string)=>get(s,id).effects.filter(e=>e.ongoing)
