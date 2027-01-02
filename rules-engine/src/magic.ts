import {change,active,add,remove,effect,mod,has,get,all,condition,proficiency,requireRule,copy} from './model'
import type {Creature,Context,Command,Job,Spell,State,Point} from './model'
import {damage,heal,stopConcentration} from './health'
import {spend} from './turns'
import {distance,cover,sees,cells,feet,inside,sight} from './grid'
import {check,roll,d20} from './dice'
import {attackInfo,canShield,ac} from './attack'
type Cast=Extract<Command,{type:'cast'}>
/** Advantage on saves against spells. */
const ward=(t:Creature)=>({adv:has(t,'Magic Resistance')?['Magic Resistance']:[],dis:[] as string[]})
export const castingMod=(c:Creature)=>mod(c.scores[c.casting!])
export const spellAttack=(c:Creature)=>castingMod(c)+proficiency(c.level)
export const spellDC=(c:Creature)=>8+spellAttack(c)
export function cast(ctx:Context,c:Creature,cmd:Cast,releasing=false) {
  const s=ctx.s,id=cmd.spell
  requireRule(c.casting && Object.hasOwn(c.spells,id),'SPELL','Unknown spell')
  const spell=c.spells[id]!,targets=cmd.targets.map(t=>get(s,t))
  requireRule(spell.time!=='reaction'&&(releasing||c.slots>=spell.level),'SPELL','Requires a slot or a reaction trigger')
  requireRule(spell.targets?targets.length>0&&targets.length<=spell.targets:!targets.length,'TARGETS','Invalid number of targets')
  if(spell.effect==='missile') requireRule(targets.length===3,'DARTS','Allocate all three darts')
  else requireRule(new Set(cmd.targets).size===targets.length,'DUPLICATE','Choose distinct targets')
  if(spell.effect==='sleep') {
    requireRule(cmd.at&&inside(s.board,cmd.at)&&feet(c.pos,cmd.at)<=spell.range&&isFinite(cover(s,c,{...c,pos:cmd.at})),'AREA','Invalid sleep center')
  } else requireRule(!cmd.at,'AREA','Spell does not use an area')
  for(const t of targets) {
    requireRule(!t.dead&&distance(c,t)<=spell.range&&Number.isFinite(cover(s,c,t)),'RANGE','Out of range or behind total cover')
    if(['missile','save'].includes(spell.effect)||id==='healingWord'||id==='faith')
      requireRule(sees(s,c,t),'SIGHT','Target must be visible')
    requireRule((t===c||!t.hidden)&&!(id==='mageArmor'&&t.armor)&&!(spell.effect==='attack'&&c===t),'TARGET','Invalid spell target')
    if(['missile','save'].includes(spell.effect)) requireRule(t.type!=='object','TARGET','This spell only affects creatures')
    if(['missile','attack','save'].includes(spell.effect))
      requireRule(!c.effects.some(e=>e.condition==='charmed'&&e.source===t.id),'CHARM','Cannot harm charmer')
  }
  if(!releasing&&s.order.length) {
    if(spell.time==='bonus') requireRule(!effect(c,'leveled'),'BONUS','Already cast a leveled spell')
    else requireRule(!spell.level||!effect(c,'bonusSpell'),'BONUS','Only action cantrips after a bonus spell')
    if(spell.time==='bonus') add(c,'bonusSpell',c.id)
    if(spell.level) add(c,'leveled',c.id)
  }
  if(!releasing) {
    spend(c,spell.time)
    c.slots-=spell.level
  }
  c.hidden=0
  remove(c,'invisibility')
  change(ctx,c,'cast',id)
  if(spell.concentration) {
    stopConcentration(ctx,c)
    c.concentration=id
  }
  if(id==='light') for(const t of all(s)) if(effect(t,id)?.source===c.id) remove(t,id)
  const t=targets[0]!,until=s.time+(spell.duration??0)
  switch(spell.effect) {
    case 'hand': change(ctx,c,'Mage Hand',spell.duration!);break
    case 'heal': {
      const mods:import('./model').Modifier[]=[{source:c.casting,value:castingMod(c)}]
      if(has(c,'Disciple of Life')) mods.push({source:'Disciple of Life',value:2+spell.level})
      if(t.type!=='undead'&&t.type!=='construct') heal(ctx,t,roll(ctx,c,id,spell.dice!,mods).total)
      break
    }
    case 'buff':
      for(const target of targets) {
        if(id==='light'&&c.team!==target.team&&check(ctx,target,'dex',spellDC(c),true,ward(target)).success) continue
        add(target,id,c.id,undefined,until)
        change(ctx,target,id,until)
      }
      break
    case 'sleep': {
      let pool=roll(ctx,c,id,spell.dice!).total
      const area=all(s).filter(a=>!a.dead&&a.type!=='undead'&&a.type!=='object'&&!condition(a,'unconscious')&&
        !has(a,'Fey Ancestry')&&!has(a,'Charm Immunity')&&cells(a).some(q=>feet(q,cmd.at!)<=20))
      for(const a of area.sort((a,b)=>a.hp-b.hp)) {
        if(pool<a.hp) break
        pool-=a.hp
        add(a,'sleep',c.id,'unconscious',until)
        add(a,'prone',c.id,'prone')
        change(ctx,a,'asleep',until)
      }
      break
    }
    case 'save':
      if(!check(ctx,t,'dex',spellDC(c),true,ward(t)).success) damage(ctx,t,roll(ctx,c,id,spell.dice!).total,spell.damage!)
      break
    case 'missile':ctx.jobs.unshift({kind:'missile',command:copy(cmd)});break
    case 'attack': {
      const w={name:id,dice:spell.dice!,damage:spell.damage!,range:[spell.range,spell.range] as [number,number],hit:spellAttack(c)}
      const info=attackInfo(s,{...c,attacks:{[id]:w}},t,{type:'attack',actor:c.id,target:t.id,attack:id})
      if(effect(c,'bless')) info.hit.push({source:'Bless',value:roll(ctx,c,'Bless',{n:1,sides:4}).total})
      const r=roll(ctx,c,id,d20,info.hit,info.ac,info,'attack')
      c.hidden=0
      remove(t,'guided')
      if(!r.success) {r.event.outcome='miss';break}
      r.event.outcome=r.natural===20||info.autoCrit?'critical':'hit'
      const job={kind:'spellHit',command:copy(cmd),index:info.protection,total:r.total,natural:r.natural,critical:r.natural===20||info.autoCrit}
      ctx.jobs.unshift(job)
      if(canShield(s,t)) {
        r.event.outcome='pending Shield'
        s.pending={choices:[{actor:t.id,kind:'decline'},{actor:t.id,kind:'shield'}],jobs:ctx.jobs}
      }
      break
    }
  }
}
export function finishSpell(ctx:Context,job:Job,cmd:Cast) {
  const s=ctx.s,c=get(s,cmd.actor),spell=c.spells[cmd.spell]!
  if(job.kind==='missile') {
    for(const id of new Set(cmd.targets)) {
      const t=get(s,id)
      if(canShield(s,t)&&!job.responded?.includes(id)) {
        job.responded=[...(job.responded??[]),id]
        ctx.jobs.unshift(job)
        s.pending={choices:[{actor:id,kind:'decline'},{actor:id,kind:'shield'}],jobs:ctx.jobs}
        return
      }
    }
    const amount=roll(ctx,c,'Magic Missile',spell.dice!).total
    for(const id of cmd.targets) {
      const t=get(s,id)
      if(effect(t,'shield')) change(ctx,t,'Shield blocked dart')
      else damage(ctx,t,amount,'force')
    }
    return
  }
  const t=get(s,cmd.targets[0]!)
  if(job.natural!==20&&job.total!<ac(t)+job.index!) return change(ctx,t,'Shield blocked spell')
  const dice=spell.dice!
  damage(ctx,t,roll(ctx,c,cmd.spell,{...dice,n:dice.n*(job.critical?2:1)}).total,spell.damage!,job.critical)
  if(!t.dead && cmd.spell==='rayOfFrost') add(t,'frost',c.id)
  if(!t.dead && cmd.spell==='guidingBolt') add(t,'guided',c.id,undefined,s.time+12)
}

export function channel(ctx:Context,c:Creature,cmd:Extract<Command,{type:'turnUndead'|'preserve'}>) {
  requireRule(has(c,'Channel Divinity')&&!effect(c,'channel'),'CHANNEL','Channel Divinity unavailable')
  spend(c)
  add(c,'channel',c.id)
  if(cmd.type==='preserve') {
    const shares=Object.entries(cmd.healing)
    requireRule(shares.length&&shares.reduce((n,[,v])=>n+v,0)<=5*c.level,'POOL','Exceeds healing pool')
    for(const [id,value] of shares) {
      const t=get(ctx.s,id)
      requireRule(!t.dead&&!['undead','construct','object'].includes(t.type)&&distance(c,t)<=30&&
        t.hp+value<=Math.floor(t.maxHp/2),'HEAL','Choose a living target within 30 feet and heal up to half HP')
      heal(ctx,t,value)
    }
  } else {
    const defenders=all(ctx.s).filter(t=>!t.dead&&has(t,'Turn Defiance'))
    for(const t of all(ctx.s)) if(t.type==='undead'&&!t.dead&&distance(c,t)<=30) {
      const adv=has(t,'Turn Defiance')||has(t,'Ghoul')&&defenders.some(d=>distance(d,t)<=30)?['Turn Defiance']:[]
      if(check(ctx,t,'wis',spellDC(c),true,{adv,dis:[]}).success) continue
      add(t,'turned',c.id,'frightened',ctx.s.time+60)
      t.reaction=0
      change(ctx,t,'turned')
    }
  }
}
