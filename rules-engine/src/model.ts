export const abilities = ['str','dex','con','int','wis','cha'] as const
export type Ability = typeof abilities[number]
export const skills = {
  athletics:'str', acrobatics:'dex', sleightOfHand:'dex', stealth:'dex',
  arcana:'int', history:'int', investigation:'int', nature:'int', religion:'int',
  animalHandling:'wis', insight:'wis', medicine:'wis', perception:'wis', survival:'wis',
  deception:'cha', intimidation:'cha', performance:'cha', persuasion:'cha'
} as const
export type Skill = keyof typeof skills
export type Check = Ability | Skill
export type Condition = 'blinded'|'charmed'|'frightened'|'grappled'|'incapacitated'|'invisible'|
  'paralyzed'|'poisoned'|'prone'|'restrained'|'stunned'|'unconscious'
export type Point = {x:number,y:number}
export type Dice = {n:number,sides:number,bonus?:number}
export type Damage = 'acid'|'bludgeoning'|'cold'|'fire'|'force'|'lightning'|'necrotic'|
  'piercing'|'poison'|'psychic'|'radiant'|'slashing'|'thunder'
export type SaveEffect = {ability:Ability, dc:number, dice:Dice, damage:Damage, half?:boolean, stabilize?:boolean}
/** Harm that comes back every turn until something ends it. */
export type Ongoing = {dice:Dice, damage:Damage,
  /** It hurts when whoever causes it starts a turn, and they have to stay close. Otherwise when the victim does. */
  theirs?:boolean,
  /** How many hit points it takes before it lets go by itself. */
  left?:number,
  /** What an action ends it with. Without this only time or magic does. */
  ends?:'hand'|'fire'}
export type Tile = {sunlight?:boolean,water?:boolean,wall?:boolean, door?:'open'|'closed', difficult?:boolean, cover?:2|5,
  light?:'bright'|'dim'|'dark', source?:number, trap?:SaveEffect & {repeat:boolean}, lair?:boolean,
  /** Furniture: nobody can stand here, but it can be seen and shot over. */
  solid?:boolean,
  /** Flames, acid: hurts whoever steps in or ends a turn here, once a turn. */
  hazard?:SaveEffect,
  /** Oil, ice: slow going for as long as it lasts. */
  slick?:boolean}
/** Something standing on the line between two squares. A rail stops feet but not sight. */
export type Edge = {kind:'wall'|'rail'}|{kind:'door',open:boolean}
export type Board = {width:number,height:number, light:'bright'|'dim'|'dark', tiles:Record<string,Tile>,
  /** Keyed 'h:x,y' for the line above square x,y and 'v:x,y' for the line to its left. */
  edges?:Record<string,Edge>}
export type Weapon = {
  name:string, dice:Dice, damage:Damage, hit?:number, ability?:Ability, finesse?:boolean,
  light?:boolean, range?:[number,number], thrown?:boolean, versatile?:number, ammo?:boolean,
  paralysis?:{dc:number,exceptElves?:boolean}, proneDC?:number, charge?:{dc:number,dice:Dice},
  /** What stays on the target after a hit. */
  clings?:{name:string}&Ongoing,
  /** A swarm bites with fewer mouths at half its hit points. */
  weakened?:Dice,
  rider?:SaveEffect, web?:{recharge:number,dc:number,hp:number,ac:number,burn:Dice}
}
export type Armor = {base:number,dex:boolean,stealth?:boolean,str?:number}
export type Item = {kind:'healing',dice:Dice}|{kind:'invisibility'|'vitality'|'torch',duration:number}|{kind:'enlarge',hours:Dice}
export type Spell = {level:0|1, time:'action'|'bonus'|'reaction', range:number, targets:number,
  effect:'heal'|'attack'|'save'|'shield'|'missile'|'sleep'|'hand'|'buff',
  dice?:Dice,damage?:Damage,duration?:number,concentration?:boolean}
export type Effect = {name:string,source:string,until?:number,condition?:Condition,repeatConDC?:number,
  /** How many more of their own turns it lasts. */
  turns?:number, ongoing?:Ongoing,
  /** Shaken: every ability check is harder. */
  checks?:'disadvantage'}
export type Creature = {
  id:string,name:string,team:string,pos:Point,size:'tiny'|'small'|'medium'|'large',type:string,
  scores:Record<Ability,number>,level:number,saves:Ability[],training:Partial<Record<Skill,number>>,
  cr?:number,unsupported?:string[],skillBonuses?:Partial<Record<Skill,number>>,fly?:number,swim?:number,
  alternateMultiattack?:string[],martialTurn?:number,ambushed?:boolean,ambushUsed?:boolean,
  multiattack?:string[],followUp?:string[],relentless?:number,
  /** Dice of Sneak Attack, if more than one. */
  sneakDice?:number,
  runUp?:{dx:number,dy:number,feet:number},
  features:string[],speed:number,climb:number,darkvision:number,blindsight:number,
  armor?:Armor, naturalAC?:number, shield:boolean, attacks:Record<string,Weapon>, inventory:Record<string,number>,
  spells:Record<string,Spell>,casting?:Ability,slots:number,maxSlots:number,
  hp:number,maxHp:number,temp:number,hd:number,hdSize:number,maxHd:number,xp:number,
  resist:Damage[],immune:Damage[],vulnerable:Damage[],effects:Effect[],
  dead:boolean,stable:boolean,successes:number,failures:number,exhaustion:number,diseased:boolean,
  action:number,bonus:number,reaction:number,interaction:number,moved:number,dash:number,
  surprised:boolean,hidden:number,ready?:Command,concentration?:string,webTarget?:string,webData?:NonNullable<Weapon['web']>,
  awarded?:boolean,wind:boolean,recovery:boolean,recharge:string[],sneak:number
}
export type Command =
  | {type:'check'|'save',actor:string,stat:Check,dc:number,advantage?:boolean,disadvantage?:boolean,smell?:boolean,sense?:'hearing'|'sight'|'smell',guidance?:boolean,against?:'charm'|'fear'|'poison'}
  | {type:'contest',actor:string,stat:Check,target:string,opposed:Check}
  | {type:'move',actor:string,path:Point[],toward?:string}
  | {type:'attack',actor:string,target:string,attack:string,offhand?:boolean,twoHands?:boolean,throw?:boolean,sneak?:boolean}
  | {type:'dash'|'dodge'|'disengage'|'hide'|'search'|'end'|'stand'|'prone'|'escape'|'breakWeb'|'wind'|'surge'|'drop'|'release',actor:string}
  | {type:'grapple'|'shove'|'help'|'stabilize'|'wake',actor:string,target:string,push?:boolean}
  | {type:'ready',actor:string,trigger:'move'|'attack'|'cast',command:Command}
  | {type:'preserve',actor:string,healing:Record<string,number>}
  | {type:'turnUndead',actor:string}
  /** Pulls off or burns out whatever clings to somebody. */
  | {type:'detach',actor:string,target?:string}
  | {type:'door',actor:string,at:Point,side?:'top'|'left'}
  | {type:'item',actor:string,item:string,target?:string}
  | {type:'cast',actor:string,spell:string,targets:string[],at?:Point}
  | {type:'respond',actor:string,choice:number}
  | {type:'rest',actor:string,long:boolean,dice?:number,recover?:boolean}
  | {type:'start',actor:string,surprised:string[],teams?:Record<string,string>}
  | {type:'wait',actor:string,seconds:number}
  /** Anything the rules have no name for. It takes an action, and a check if it could fail. */
  | {type:'improvise',actor:string,what:string,stat?:Check,dc?:number,advantage?:boolean}
  /** Opening, taking or putting down one thing. The first each turn is free, any more take an action. */
  | {type:'handle',actor:string,what:string}
export type Choice = {actor:string,kind:'decline'|'shield'|'opportunity'|'ready',command?:Command,at?:Point}
export type Job = {kind:string,command:Command,remaining?:number,index?:number,critical?:boolean,total?:number,natural?:number,responded?:string[],hit?:{dice:Dice,mods:Modifier[],sneak:boolean,w:Weapon,extra?:string}}
export type State = {
  seed:number,position:number,time:number,board:Board,creatures:Record<string,Creature>,
  order:string[],turn:number,round:number,serial:number,pending?:{choices:Choice[],jobs:Job[]},
  outcome?:string,flee?:{team:string,deaths:number},lastRest:Record<string,number>
}
export type Modifier = {source:string,value:number}
export type Event =
  | {type:'roll',actor:string,label:string,dice:{sides:number,value:number,kept:boolean}[],
     modifiers:Modifier[],advantages:string[],disadvantages:string[],total:number,target:number|null,outcome:string}
  | {type:'admin',old:unknown,value:unknown}
  | {type:'change',actor:string,label:string,value:string|number|boolean}
export type Result = {ok:true,state:State,events:Event[]}|{ok:false,reason:{code:string,message:string}}
export type Context = {s:State,events:Event[],jobs:Job[],script?:readonly number[]}
export type Sources = {adv:string[],dis:string[]}
export const mod = (score:number) => Math.floor((score-10)/2)
export const proficiency = (level:number) => 2+Math.floor((level-1)/4)
export const has = (c:Creature,name:string) => c.features.includes(name)
export const effect = (c:Creature,name:string) => c.effects.find(e=>e.name===name)
export function condition(c:Creature,name:Condition):boolean {
  if(c.effects.some(e=>e.condition===name)) return true
  if(name==='incapacitated') return condition(c,'unconscious') || condition(c,'paralyzed') || condition(c,'stunned')
  if(name==='blinded') return condition(c,'unconscious')
  return name==='prone' && condition(c,'unconscious')
}
export const active = (c:Creature) => !c.dead && !condition(c,'incapacitated')
export function requireRule(test:unknown,code:string,message:string):asserts test {
  if(!test) throw {code,message}
}
export function get(s:State,id:string) {
  requireRule(typeof id==='string' && Object.hasOwn(s.creatures,id),'UNKNOWN_ID','Unknown creature')
  return s.creatures[id]!
}
export const all = (s:State) => Object.values(s.creatures)
export const current = (s:State) => s.order[s.turn]
export function change(ctx:Context,c:Creature,label:string,value:string|number|boolean=true) {
  ctx.events.push({type:'change',actor:c.id,label,value})
}
export function remove(c:Creature,name:string) {
  c.effects=c.effects.filter(e=>e.name!==name)
}
export function add(c:Creature,name:string,source:string,condition?:Condition,until?:number) {
  remove(c,name)
  c.effects.push({name,source,...(condition?{condition}:{}),...(until===undefined?{}:{until})})
}
export function encounter(creatures:Creature[],board:Board,seed=1):State {
  return {seed,position:0,time:0,board,creatures:Object.fromEntries(creatures.map(c=>[c.id,c])),
    order:[],turn:0,round:0,serial:0,lastRest:{}}
}
export const copy = <T>(value:T):T=> JSON.parse(JSON.stringify(value))

