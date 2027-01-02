import {inSun} from './grid'
import {abilities,skills,mod,proficiency,has,condition,effect,remove,requireRule} from './model'
import type {Context,Creature,Check,Ability,Skill,Modifier,Sources,Dice,Event} from './model'

export const isAbility = (key:unknown):key is Ability => typeof key==='string' && abilities.some(a=>a===key)
export const isCheck = (key:unknown):key is Check => isAbility(key) || typeof key==='string' && Object.hasOwn(skills,key)
export function modifiers(c:Creature,key:Check,save=false):Modifier[] {
  const ability=isAbility(key)?key:skills[key]
  const fixed=!save&&!isAbility(key)?c.skillBonuses?.[key]:undefined
  if(fixed!==undefined) return [{source:key,value:fixed}]
  const list:Modifier[]=[{source:ability,value:mod(c.scores[ability])}]
  const rank=save?Number(c.saves.includes(ability)):isAbility(key)?0:c.training[key]??0
  if(rank) list.push({source:rank===2?'Expertise':'Proficiency',value:rank*proficiency(c.level)})
  return list
}
export function sources(c:Creature,key:Check,save=false,sense:boolean|'smell'|'hearing'|'sight'=false):Sources {
  const adv:string[]=[],dis:string[]=[]
  if(effect(c,'enlarge')&&(isAbility(key)?key:skills[key])==='str') adv.push('Enlarged')
  if(!save) {
    if(condition(c,'poisoned')) dis.push('Poisoned')
    if(condition(c,'frightened')) dis.push('Frightened')
    if(c.exhaustion>=1) dis.push('Exhaustion')
    for(const e of c.effects) if(e.checks) dis.push(e.name)
    if(key==='stealth' && c.armor?.stealth) dis.push('Armor')
    if(key==='perception') {
      if((!sense||sense==='sight')&&condition(c,'blinded')) dis.push('Blinded')
      if((sense===true||sense==='smell')&&has(c,'Keen Smell')) adv.push('Keen Smell')
      if(sense==='sight'&&has(c,'Keen Sight')) adv.push('Keen Sight')
      if(sense==='hearing'&&has(c,'Keen Hearing')) adv.push('Keen Hearing')
    }
    if(effect(c,'help')) adv.push('Help')
  } else {
    if(c.exhaustion>=3) dis.push('Exhaustion')
    if(key==='dex' && condition(c,'restrained')) dis.push('Restrained')
    if(key==='dex' && effect(c,'dodge') && !condition(c,'grappled')) adv.push('Dodge')
  }
  return {adv,dis}
}
export const sum = (mods:Modifier[]) => mods.reduce((total,m)=>total+m.value,0)
export function passive(c:Creature,key:Check,extra:Sources={adv:[],dis:[]}) {
  const {adv,dis}=sources(c,key)
  return 10+sum(modifiers(c,key))+5*(Number(!!(adv.length+extra.adv.length))-Number(!!(dis.length+extra.dis.length)))
}
// Mulberry32, indexed directly so replay needs only the seed and draw count.
function draw(ctx:Context,sides:number) {
  const i=ctx.s.position++
  if(ctx.script) {
    const d=ctx.script[i]
    requireRule(Number.isInteger(d) && d!>=1 && d!<=sides,'DICE','Invalid scripted die')
    return d!
  }
  let t=(ctx.s.seed+Math.imul(i+1,0x6d2b79f5))|0
  t=Math.imul(t^(t>>>15),t|1)
  t^=t+Math.imul(t^(t>>>7),t|61)
  return 1+Math.floor(((t^(t>>>14))>>>0)/4294967296*sides)
}
export function roll(ctx:Context,c:Creature,label:string,d:Dice,mods:Modifier[]=[],target:number|null=null,
  src:Sources={adv:[],dis:[]},mode:'attack'|'check'|'sum'='sum') {
  const direction=Number(!!src.adv.length)-Number(!!src.dis.length)
  const dice=Array.from({length:d.n+Math.abs(direction)},()=>({sides:d.sides,value:draw(ctx,d.sides),kept:true}))
  if(mode!=='sum') {
    let kept=0
    if(direction && (dice[1]!.value-dice[0]!.value)*direction>0) kept=1
    if(has(c,'Lucky')) {
      const index=dice.findIndex(die=>die.value===1)
      if(index>=0) {
        dice[index]!.kept=false
        dice.push({sides:20,value:draw(ctx,20),kept:true})
        const other=index===0?1:0
        kept=direction && (dice[other]!.value-dice.at(-1)!.value)*direction>0?other:dice.length-1
      }
    }
    dice.forEach((die,i)=>die.kept=i===kept)
  }
  if(d.bonus) mods.push({source:label,value:d.bonus})
  const natural=dice.find(die=>die.kept)?.value??0
  const total=dice.reduce((v,die)=>v+(die.kept?die.value:0),0)+sum(mods)
  const success=mode==='attack' && natural===20 || (!(mode==='attack' && natural===1) && total>=(target??0))
  const outcome=target===null?'rolled':success?'success':'failure'
  const event:Extract<Event,{type:'roll'}>={type:'roll',actor:c.id,label,dice,modifiers:mods,
    advantages:src.adv,disadvantages:src.dis,total,target,outcome}
  ctx.events.push(event)
  return {natural,total,success,event}
}
export const d20={n:1,sides:20}
export function check(ctx:Context,c:Creature,key:Check,dc:number|null,save=false,
  extra:Sources={adv:[],dis:[]},sense:boolean|'smell'|'hearing'|'sight'=false,guidance=false,bonus:Modifier[]=[]) {
  const src=sources(c,key,save,sense)
  if(!save&&key==='perception'&&(!sense||sense==='sight')&&inSun(ctx.s,c)) src.dis.push('Sunlight Sensitivity')
  if(!save && key==='stealth'&&has(c,'Lair Stealth')&&ctx.s.board.tiles[c.pos.x+','+c.pos.y]?.lair&&
    !extra.adv.includes('Lair')) src.adv.push('Lair')
  src.adv.push(...extra.adv)
  src.dis.push(...extra.dis)
  if(!save) remove(c,'help')
  if(guidance && !save && effect(c,'guidance')) {
    bonus.push({source:'Guidance',value:roll(ctx,c,'Guidance',{n:1,sides:4}).total})
    const source=effect(c,'guidance')!.source
    if(ctx.s.creatures[source]?.concentration==='guidance') delete ctx.s.creatures[source]!.concentration
    remove(c,'guidance')
  }
  if(save && effect(c,'bless')) bonus.push({source:'Bless',value:roll(ctx,c,'Bless',{n:1,sides:4}).total})
  const result=roll(ctx,c,(save?'save ':'check ')+key,d20,[...modifiers(c,key,save),...bonus],dc,src,'check')
  if(save && (key==='str'||key==='dex') && (['paralyzed','stunned','unconscious'] as const).some(k=>condition(c,k))) {
    result.success=false
    result.event.outcome='automatic failure'
  }
  return result
}
export function contest(ctx:Context,c:Creature,key:Check,t:Creature,opposed:Check) {
  const defender=check(ctx,t,opposed,null)
  const challenger=check(ctx,c,key,defender.total+1)
  defender.event.target=challenger.total
  defender.event.outcome=challenger.success?'failure':'success'
  return challenger.success
}
