import {mod,copy} from './model'
import type {Creature,Point,Armor,Weapon,Spell,Ability} from './model'

export function baseCreature(id:string,pos:Point,team:string):Creature {
  return {id,name:id,team,type:'hero',size:'medium',pos:{...pos},level:1,
    scores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},training:{},saves:[],features:[],
    speed:30,climb:0,darkvision:0,blindsight:0,shield:false,attacks:{},inventory:{},
    hp:1,maxHp:1,hd:1,maxHd:1,hdSize:8,temp:0,xp:0,slots:0,maxSlots:0,spells:{},
    resist:[],immune:[],vulnerable:[],effects:[],dead:false,stable:false,successes:0,failures:0,
    exhaustion:0,diseased:false,action:1,bonus:1,reaction:1,interaction:1,moved:0,dash:0,surprised:false,
    hidden:0,wind:false,recovery:false,recharge:[],sneak:-1}
}
export const weapons:Record<string,Weapon>={
  longsword:{name:'Longsword',dice:{n:1,sides:8},versatile:10,damage:'slashing'},
  handaxe:{name:'Handaxe',dice:{n:1,sides:6},light:true,thrown:true,range:[20,60],damage:'slashing'},
  staff:{name:'Quarterstaff',dice:{n:1,sides:6},versatile:8,damage:'bludgeoning'},
  shortsword:{name:'Shortsword',dice:{n:1,sides:6},light:true,finesse:true,damage:'piercing'},
  shortbow:{name:'Shortbow',dice:{n:1,sides:6},range:[80,320],ammo:true,damage:'piercing'},
  mace:{name:'Mace',dice:{n:1,sides:6},damage:'bludgeoning'}
}
export const armors:Record<string,Armor>={
  chain:{base:16,dex:false,stealth:true,str:13},leather:{base:11,dex:true}
}
export const spells:Record<string,Spell>={
  fireBolt:{level:0,time:'action',range:120,targets:1,effect:'attack',dice:{n:1,sides:10},damage:'fire'},
  rayOfFrost:{level:0,time:'action',range:60,targets:1,effect:'attack',dice:{n:1,sides:8},damage:'cold'},
  light:{level:0,time:'action',range:5,targets:1,effect:'buff',duration:3600},
  mageHand:{level:0,time:'action',range:30,targets:0,effect:'hand',duration:60},
  magicMissile:{level:1,time:'action',range:120,targets:3,effect:'missile',dice:{n:1,sides:4,bonus:1},damage:'force'},
  shield:{level:1,time:'reaction',range:0,targets:1,effect:'shield'},
  sleep:{level:1,time:'action',range:90,targets:0,effect:'sleep',dice:{n:5,sides:8},duration:60},
  mageArmor:{level:1,time:'action',range:5,targets:1,effect:'buff',duration:28800},
  sacredFlame:{level:0,time:'action',range:60,targets:1,effect:'save',dice:{n:1,sides:8},damage:'radiant'},
  guidance:{level:0,time:'action',range:5,targets:1,effect:'buff',duration:60,concentration:true},
  cureWounds:{level:1,time:'action',range:5,targets:1,effect:'heal',dice:{n:1,sides:8}},
  healingWord:{level:1,time:'bonus',range:60,targets:1,effect:'heal',dice:{n:1,sides:4}},
  bless:{level:1,time:'action',range:30,targets:3,effect:'buff',duration:60,concentration:true},
  guidingBolt:{level:1,time:'action',range:120,targets:1,effect:'attack',dice:{n:4,sides:6},damage:'radiant'},
  faith:{level:1,time:'bonus',range:60,targets:1,effect:'buff',duration:600,concentration:true}
}
export type Role='fighter'|'wizard'|'rogue'|'cleric'
const classes:Record<Role,{name:string,scores:number[],die:number,saves:Ability[],features:string[],gear:string[],magic:string[]}> = {
  fighter:{name:'Human Fighter',scores:[16,13,15,9,14,11],die:10,saves:['str','con'],
    features:['Dueling','Second Wind'],gear:['longsword','handaxe','handaxe'],magic:[]},
  wizard:{name:'High Elf Wizard',scores:[8,16,13,16,12,10],die:6,saves:['int','wis'],
    features:['Elf','Fey Ancestry','Trance','Arcane Recovery'],gear:['staff'],
    magic:['fireBolt','rayOfFrost','light','mageHand','magicMissile','shield','sleep','mageArmor']},
  rogue:{name:'Lightfoot Halfling Rogue',scores:[8,17,13,12,10,15],die:8,saves:['dex','int'],
    features:['Sneak Attack','Lucky','Brave','Nimble','Naturally Stealthy','Expertise'],
    gear:['shortsword','shortsword','shortbow'],magic:[]},
  cleric:{name:'Hill Dwarf Life Cleric',scores:[14,8,15,10,16,12],die:8,saves:['wis','cha'],
    features:['Dwarf','Dwarven Resilience','Dwarven Toughness','Disciple of Life'],gear:['mace'],
    magic:['sacredFlame','guidance','light','cureWounds','healingWord','bless','guidingBolt','faith']}
}
export function hero(role:Role,pos:Point,level:1|2=1,id:string=role) {
  const d=classes[role],c=baseCreature(id,pos,'party')
  c.name=d.name
  c.level=c.hd=c.maxHd=level
  c.saves=[...d.saves]
  c.features=[...d.features]
  c.hdSize=d.die
  const [str,dex,con,int,wis,cha]=d.scores as [number,number,number,number,number,number]
  c.scores={str,dex,con,int,wis,cha}
  c.hp=c.maxHp=d.die+(level-1)*(d.die/2+1)+level*(mod(con)+Number(role==='cleric'))
  for(const key of d.gear) {
    c.attacks[key]=copy(weapons[key]!)
    c.inventory[key]=(c.inventory[key]??0)+1
  }
  c.inventory.torch=1
  if(role==='fighter'||role==='cleric') {
    c.armor=copy(armors.chain!)
    c.shield=true
  }
  // Background and class skills beyond the ones each role below adds for itself.
  if(role==='cleric') c.training={insight:1,persuasion:1,medicine:1}
  if(role==='fighter') {
    c.training={athletics:1,intimidation:1,survival:1}
    c.wind=true
    if(level===2) c.features.push('Action Surge')
  }
  if(role==='rogue') {
    c.armor=copy(armors.leather!)
    c.training={stealth:2,perception:2,deception:1,sleightOfHand:1,investigation:1}
    c.size='small'
    c.speed=25
    c.inventory.arrows=20
    if(level===2) c.features.push('Cunning Action')
  }
  if(d.magic.length) {
    c.casting=role==='wizard'?'int':'wis'
    c.slots=c.maxSlots=level+1
    c.darkvision=60
    c.spells=Object.fromEntries(d.magic.map(key=>[key,copy(spells[key]!)]))
    if(role==='wizard') {
      c.recovery=true
      c.training={perception:1,arcana:1,history:1,investigation:1}
    } else {
      c.speed=25
      c.resist.push('poison')
      if(level===2) c.features.push('Channel Divinity')
    }
  }
  return c
}
