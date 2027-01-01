/** What a dungeon master decides on the spot, when the players try something no rule has a name for. */
import {check,isAbility,isCheck,roll} from './dice'
import {damage} from './health'
import {integer} from './engine'
import {add,change,copy,get,has,remove,requireRule} from './model'
import {resume} from './reactions'
import {cleanup} from './turns'
import type {Ability,Check,Condition,Context,Damage,Dice,Result,State} from './model'

export const damages:readonly Damage[]=['acid','bludgeoning','cold','fire','force','lightning','necrotic',
  'piercing','poison','psychic','radiant','slashing','thunder']
export const conditions:readonly Condition[]=['blinded','charmed','frightened','grappled','incapacitated','invisible',
  'paralyzed','poisoned','prone','restrained','stunned','unconscious']
export type Ruling =
  /** A roll that costs nobody anything. */
  {type:'check',target:string,stat:Check,dc:number,save?:boolean,advantage?:boolean}
  /** Dice of damage. Resistance, falling to 0 and the end of the fight follow the rules. A save halves it, or avoids it. */
  |{type:'harm',target:string,dice:Dice,damage:Damage,save?:{ability:Ability,dc:number,half?:boolean}}
  /** A condition until the end of so many of their own turns. 0 turns takes it away again. */
  |{type:'afflict',target:string,condition:Condition,turns:number}

export function ruling(state:State,r:Ruling,script?:readonly number[]):Result {
  try {
    const ctx:Context={s:copy(state),events:[],jobs:[],...(script?{script}:{})},c=get(ctx.s,r.target)
    requireRule(!ctx.s.pending,'PENDING','Respond to the pending reaction first')
    requireRule(!c.dead,'DEAD','They are dead')
    if(r.type==='check') {
      requireRule((r.save?isAbility(r.stat):isCheck(r.stat))&&integer(r.dc),'CHECK','Invalid DC or statistic')
      check(ctx,c,r.stat,r.dc,r.save,{adv:r.advantage?['Circumstance']:[],dis:[]})
    } else if(r.type==='harm') {
      requireRule(integer(r.dice.n,0,40)&&integer(r.dice.sides,1,100)&&integer(r.dice.bonus??0),'DICE','Invalid dice')
      requireRule(damages.includes(r.damage),'DAMAGE','Unknown kind of damage')
      requireRule(!r.save||isAbility(r.save.ability)&&integer(r.save.dc),'CHECK','Invalid DC or statistic')
      const passed=!!r.save&&check(ctx,c,r.save.ability,r.save.dc,true).success
      if(!passed||r.save!.half) {
        const n=roll(ctx,c,r.damage,r.dice).total
        damage(ctx,c,passed?Math.floor(n/2):n,r.damage)
      }
    } else {
      requireRule(conditions.includes(r.condition)&&integer(r.turns,0,100),'CONDITION','Unknown condition, or too many turns')
      const name='ruling '+r.condition
      if(r.turns&&(r.condition==='poisoned'&&has(c,'Poisoned Immunity')||
        r.condition==='charmed'&&has(c,'Charmed Immunity'))) {
        change(ctx,c,'immune',r.condition)
      } else {
        if(!r.turns) {remove(c,name);if(r.condition==='prone') remove(c,'prone')}
        // Getting up ends it, as it does for anybody else who was knocked down.
        else if(r.condition==='prone') add(c,'prone',c.id,'prone')
        else {add(c,name,c.id,r.condition);c.effects.at(-1)!.turns=r.turns}
        change(ctx,c,r.turns?'afflicted':'relieved',r.condition)
      }
    }
    resume(ctx)
    if(!ctx.s.pending) cleanup(ctx)
    return {ok:true,state:ctx.s,events:ctx.events}
  } catch(error) {
    const e=error as {code?:string,message?:string}
    return {ok:false,reason:typeof e?.code==='string'&&typeof e.message==='string'?{code:e.code,message:e.message}:{code:'MALFORMED',message:'Invalid ruling'}}
  }
}
