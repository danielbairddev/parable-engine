import {baseCreature} from './content'
import {add,copy,effect,remove,change,all,get,requireRule,has,active,condition} from './model'
import type {Creature,Context,Weapon,Point,Item,Damage,Command} from './model'
import {check,roll} from './dice'
import {damage,heal} from './health'
import {touches} from './grid'

export type MonsterData=Pick<Creature,'name'|'size'|'naturalAC'|'speed'|'darkvision'|'blindsight'|'xp'|'attacks'|'features'> &
  {scores:[number,number,number,number,number,number],hp:number,climb?:number,resist?:Damage[]}
export const monsters:Record<string,MonsterData>={
  giantRat:{name:'Giant Rat',size:'small',naturalAC:12,hp:7,speed:30,darkvision:60,blindsight:0,xp:25,
    scores:[7,15,11,2,10,4],features:['Keen Smell','Pack Tactics'],
    attacks:{bite:{name:'Bite',hit:4,dice:{n:1,sides:4,bonus:2},damage:'piercing'}}},
  centipede:{name:'Giant Centipede',size:'small',naturalAC:13,hp:4,speed:30,climb:30,darkvision:0,blindsight:30,xp:50,
    scores:[5,14,12,1,7,3],features:[],
    attacks:{bite:{name:'Bite',hit:4,dice:{n:1,sides:4,bonus:2},damage:'piercing',
      rider:{ability:'con',dc:11,dice:{n:3,sides:6},damage:'poison',stabilize:true}}}},
  spider:{name:'Giant Inferno Spider',size:'large',naturalAC:14,hp:32,speed:30,climb:30,darkvision:60,blindsight:10,xp:200,
    scores:[14,14,12,2,11,4],features:['Spider Climb','Lair Stealth'],resist:['fire'],
    attacks:{bite:{name:'Flaming Bite',hit:5,dice:{n:1,sides:8,bonus:2},damage:'piercing',
      rider:{ability:'con',dc:11,dice:{n:2,sides:6},damage:'fire'}},
      web:{name:'Burning Web',hit:5,dice:{n:0,sides:6},damage:'fire',range:[30,60],
        web:{dc:12,recharge:5,ac:10,hp:5,burn:{n:1,sides:6}}}}},
  rat:{name:'Rat',size:'tiny',naturalAC:10,hp:1,speed:20,darkvision:30,blindsight:0,xp:10,
    scores:[2,11,9,2,10,4],features:['Keen Smell'],
    attacks:{bite:{name:'Bite',hit:0,dice:{n:0,sides:1,bonus:1},damage:'piercing'}}}
}
export type Sheet = Partial<Omit<Creature,'id'|'pos'|'team'>>

/** A stat block supplies the defaults. The sheet may customize any combat field.
 * Copy both layers so later changes to gear, spells and effects cannot leak to the caller. */
export function resident(data:MonsterData,id:string,pos:Point,team:string,sheet:Sheet={}):Creature {
  const base=monster(data,id,copy(pos),team)
  const additions=copy(sheet)
  return {...base,...additions,id,team,pos:copy(pos),maxHp:additions.maxHp??additions.hp??base.maxHp}
}

export function monster(kind:string|MonsterData,id:string,pos:Point,team='monsters') {
  const data=typeof kind==='string'?monsters[kind]!:kind
  const {scores, ...stats}=copy(data)
  const [str,dex,con,int,wis,cha]=scores
  const c={...baseCreature(id,pos,team),...stats,scores:{str,dex,con,int,wis,cha},maxHp:data.hp,type:'beast'}
  if(has(c,'Lair Stealth')) {c.type='monstrosity';c.training.stealth=2}
  return c
}
/** Something without a mind that can be broken: a barrel, a door. It never acts, and nothing walks around it. */
export function thing(id:string,name:string,pos:Point,ac:number,hp:number,maxHp=hp):Creature {
  return {...baseCreature(id,pos,'objects'),name,type:'object',naturalAC:ac,hp,maxHp,
    speed:0,action:0,bonus:0,reaction:0,interaction:0,immune:['poison','psychic']}
}
export function bind(ctx:Context,c:Creature,t:Creature,web:NonNullable<Weapon['web']>) {
  if(effect(t,'web')) return
  const id='web:'+t.id
  const obj=baseCreature(id,t.pos,'objects')
  obj.type='object'
  obj.name='Burning Web'
  obj.hp=obj.maxHp=web.hp
  obj.naturalAC=web.ac
  obj.speed=obj.reaction=0
  obj.webTarget=t.id
  obj.immune=['bludgeoning','poison','fire','psychic']
  obj.webData=copy(web)
  ctx.s.creatures[id]=obj
  add(t,'web',id,'restrained')
  change(ctx,t,'restrained',id)
}
export function webTurn(ctx:Context,c:Creature) {
  const e=effect(c,'web')
  if(e) {
    const web=get(ctx.s,e.source)
    damage(ctx,c,roll(ctx,web,'Burning Web',web.webData!.burn).total,'fire')
  }
  c.recharge=c.recharge.filter(id=>{
    const dc=c.attacks[id]!.web!.recharge
    return !roll(ctx,c,'Recharge '+id,{n:1,sides:6},[],dc).success
  })
}
export function breakWeb(ctx:Context,c:Creature) {
  const e=effect(c,'web')
  requireRule(e && c.action,'WEB','Need a web and an action')
  c.action--
  if(check(ctx,c,'str',get(ctx.s,e.source).webData!.dc).success) {
    remove(c,'web')
    delete ctx.s.creatures[e.source]
    change(ctx,c,'escaped web')
  }
}
export const items:Record<string,Item>={
  healing:{kind:'healing',dice:{n:2,sides:4,bonus:2}},invisibility:{kind:'invisibility',duration:3600},
  vitality:{kind:'vitality',duration:86400},torch:{kind:'torch',duration:3600}
}
export function useItem(ctx:Context,c:Creature,cmd:Extract<Command,{type:'item'}>) {
  const t=get(ctx.s,cmd.target??c.id),id=cmd.item
  requireRule(Object.hasOwn(items,id)&&Object.hasOwn(c.inventory,id)&&c.inventory[id]!>0,'ITEM','Unavailable item')
  const item=items[id]!
  requireRule(!t.dead&&touches(ctx.s,c,t)&&(item.kind!=='torch'||c===t),'TARGET','Choose an adjacent living target')
  if(item.kind==='torch'&&c.interaction) c.interaction--
  else {
    requireRule(c.action,'ACTION','No action left')
    c.action--
  }
  c.inventory[id]!--
  change(ctx,c,id,t.id)
  if(item.kind==='healing') heal(ctx,t,roll(ctx,c,id,item.dice).total)
  else {
    if(item.kind==='vitality') {
      t.exhaustion=0
      t.diseased=false
      t.effects=t.effects.filter(e=>e.condition!=='poisoned'&&e.name!=='venom paralysis')
    }
    add(t,item.kind,c.id,item.kind==='invisibility'?'invisible':undefined,ctx.s.time+item.duration)
  }
}
