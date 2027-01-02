import {active,all,condition,current,effect,get,copy,mod,has} from './model'
import type {Creature,State,Point,Command,Weapon} from './model'
import {speed,budget,stepCost,neighbors,occupied,key,sees,visibleTo,distance,cells,feet,inside,perilous,tile} from './grid'
import {opportunities} from './reactions'
import {attackInfo,ac,canStrike} from './attack'
import {adjusted} from './health'
import {sum} from './dice'
import {apply} from './engine'
import {clung} from './ongoing'

export type Route={at:Point,cost:number,path:Point[],provokes:string[],
  /** How many squares of the way would hurt. */ perils:number}
function canAct(s:State,c:Creature) {
  return !s.pending&&active(c)&&!c.surprised&&(!s.order.length||current(s)===c.id)
}
export function reachableTiles(s:State,id:string,toward?:Creature) {
  const c=get(s,id),limit=toward?speed(c):s.order.length?budget(c):budget({...c,moved:0,dash:0})
  if(!canAct(s,c)||limit<5||c.type==='object') return []
  const origin:Route={at:c.pos,cost:0,path:[],provokes:[],perils:0}
  const best=new Map([[key(c.pos),origin]]),queue=[origin]
  while(queue.length) {
    queue.sort((a,b)=>b.cost-a.cost)
    const prev=queue.pop()!
    if(best.get(key(prev.at))!==prev||prev.cost+5>limit) continue
    for(const at of neighbors(prev.at)) {
      if(toward&&distance(c,toward,at)>=distance(c,toward,prev.at)) continue
      const cost=prev.cost+stepCost(s,c,prev.at,at,false)
      const old=best.get(key(at))
      if(cost>limit||old&&old.cost<cost) continue
      const ids=opportunities(s,{...c,pos:prev.at},prev.at,at).map(o=>o.actor)
      const provokes=[...new Set([...prev.provokes,...ids])]
      const perils=prev.perils+Number(perilous(s,c,at))
      if(old&&old.cost===cost&&old.provokes.length+old.perils<=provokes.length+perils) continue
      const route={at,cost,path:[...prev.path,at],provokes,perils}
      best.set(key(at),route)
      queue.push(route)
    }
  }
  return [...best.values()].filter(r=>r.cost&&!occupied(s,c,r.at).length&&
    (!effect(c,'holding')||apply(s,{type:'move',actor:id,path:r.path}).ok)).map(copy)
}
export function attackPreview(s:State,id:string,target:string,attack:string,options:Partial<Pick<Extract<Command,{type:'attack'}>,'twoHands'|'throw'|'offhand'|'sneak'>>={}) {
  try {
    const c=get(s,id),t=get(s,target)
    if(!canAct(s,c)||t.hidden||(!options.offhand&&!canStrike(c,attack))||options.offhand&&!c.bonus) return null
    if(options.offhand&&!apply(s,{...options,type:'attack',actor:id,target,attack}).ok) return null
    const info=attackInfo(s,c,t,{...options,type:'attack',actor:id,target,attack})
    const {adv,dis,hit,mods,dice,w,sneak}=info
    const direction=Number(!!adv.length)-Number(!!dis.length)
    let chance=0,critical=0
    // Lucky rerolls at most one 1, even if both original d20s came up 1.
    const luck=has(c,'Lucky')
    const probability=Array<number>(21).fill(0)
    const count=direction?20:1
    for(let i=1;i<=20;i++) for(let j=1;j<=count;j++) {
      const attempts=luck&&(i===1||direction&&j===1)?20:1
      for(let r=1;r<=attempts;r++) {
        const a=attempts>1&&i===1?r:i
        const b=attempts>1&&i!==1?r:j
        const d=direction>0?Math.max(a,b):direction<0?Math.min(a,b):a
        probability[d]!+=1/(attempts*20*count)
      }
    }
    for(let d=1;d<=20;d++) {
      const weight=probability[d]!
      const bonus=effect(c,'bless')?4:1
      for(let k=1;k<=bonus;k++) if(d===20||d!==1&&d+sum(hit)+(bonus===1?0:k)>=info.ac) {
        chance+=weight/bonus
        if(d===20||info.autoCrit) critical+=weight/bonus
      }
    }
    function mean(factor:number) {
      // Round each possible damage result before averaging resistance and vulnerability.
      let mass=[1]
      function append(sides:number) {
        const next=Array<number>(mass.length+sides).fill(0)
        for(const [i,p] of mass.entries()) for(let face=1;face<=sides;face++) next[i+face]!+=p/sides
        mass=next
      }
      for(let i=0;i<dice.n*factor;i++) append(dice.sides)
      if(info.extra) for(let i=0;i<2*factor;i++) append(6)
      if(sneak) for(let i=0;i<factor;i++) append(6)
      if(effect(c,'enlarge')&&dice.n) for(let i=0;i<factor;i++) append(4)
      const flat=(dice.bonus??0)+sum(mods)
      return mass.reduce((v,p,i)=>v+p*adjusted(t,i+flat,w.damage),0)
    }
    return {hitChance:Math.round(chance*1e6)/1e6,advantages:adv,disadvantages:dis,cover:info.protection,
      averageDamage:mean(1),expectedDamage:(chance-critical)*mean(1)+critical*mean(2)}
  } catch {return null}
}
export function describe(s:State,id?:string) {
  const viewer=id===undefined?undefined:get(s,id)
  const visible=viewer?visibleTo(s,viewer.id):null
  const known=all(s).filter(t=>!visible||visible.creatures.includes(t.id))
  const actor=s.pending?.choices[0]?.actor??current(s)
  return {
    round:s.round,time:s.time,turn:known.find(t=>t.id===actor)?.id??null,
    creatures:known.map(t=>({id:t.id,name:t.name,team:t.team,at:{...t.pos},
      health:t.dead?'dead':!t.hp?'down':t.hp<t.maxHp/2?'bloodied':'standing',
      conditions:t.effects.flatMap(e=>e.condition?[e.condition]:[]),
      ...(!viewer||viewer.id===t.id?{hp:t.hp,ac:ac(t),slots:t.slots,action:t.action,bonus:t.bonus,reaction:t.reaction,movement:budget(t)}:{})})),
    terrain:Object.entries(s.board.tiles).flatMap(([k,v])=>{
      if(visible&&!visible.tiles.some(p=>key(p)===k)) return []
      const {trap,lair,...details}=v
      return Object.keys(details).length?[{at:k,...details}]:[]
    }),
    reactions:s.pending?.choices.flatMap((v,i)=>!viewer||v.actor===id?[{choice:i,kind:v.kind}]:[])??[]
  }
}
function* subsets(ids:string[],limit:number,repeat:boolean,start=0,list:string[]=[]):Generator<string[]> {
  if(list.length&&(!repeat||list.length===limit)) yield list
  if(list.length<limit) for(let i=start;i<ids.length;i++)
    yield* subsets(ids,limit,repeat,repeat?i:i+1,[...list,ids[i]!])
}
function* candidates(s:State,c:Creature):Generator<Command> {
  const actor=c.id,list=all(s).filter(t=>!t.dead&&(t===c||!t.hidden))
  if(!s.order.length) {
    yield {type:'start',actor,surprised:[]}
    yield {type:'wait',actor,seconds:6}
    yield {type:'rest',actor,long:true}
    for(let dice=0;dice<=c.hd;dice++) {
      yield {type:'rest',actor,long:false,dice}
      if(c.recovery) yield {type:'rest',actor,long:false,dice,recover:true}
    }
    for(const stat of [...abilities,...Object.keys(skills) as Skill[]]) {
      yield {type:'check',actor,stat,dc:10}
      if(isAbility(stat)) {
        yield {type:'save',actor,stat,dc:10}
        for(const against of ['charm','fear','poison'] as const) yield {type:'save',actor,stat,dc:10,against}
      }
      if(stat==='perception') {
        yield {type:'check',actor,stat,dc:10,smell:true}
        for(const sense of ['sight','hearing'] as const) if(has(c,sense==='sight'?'Keen Sight':'Keen Hearing'))
          yield {type:'check',actor,stat,dc:10,sense}
      }
      if(effect(c,'guidance')) yield {type:'check',actor,stat,dc:10,guidance:true}
    }
    for(const t of list) if(t!==c) {
      yield {type:'contest',actor,stat:'athletics',opposed:'athletics',target:t.id}
      yield {type:'contest',actor,stat:'stealth',opposed:'perception',target:t.id}
    }
  }
  for(const type of ['dash','disengage','dodge','hide','search','prone','stand','escape','release','breakWeb','surge','wind','drop'] as const)
    yield {type,actor}
  for(const t of clung(s,c)) yield {type:'detach',actor,target:t.id}
  if(has(c,'Channel Divinity')&&!effect(c,'channel')) {
    yield {type:'turnUndead',actor}
    const patients=list.filter(t=>distance(c,t)<=30&&t.hp<Math.floor(t.maxHp/2))
    function* shares(i:number,left:number,healing:Record<string,number>):Generator<Command> {
      if(i===patients.length) {
        if(Object.keys(healing).length) yield {type:'preserve',actor,healing}
        return
      }
      const t=patients[i]!
      for(let value=0;value<=Math.min(left,Math.floor(t.maxHp/2)-t.hp);value++)
        yield* shares(i+1,left-value,value?{...healing,[t.id]:value}:healing)
    }
    yield* shares(0,c.level*5,{})
  }
  const prepared:Command[]=[{type:'dodge',actor},{type:'search',actor},{type:'disengage',actor},{type:'dash',actor}]
  for(const route of reachableTiles(s,actor)) {
    const cmd:Command={type:'move',actor,path:route.path}
    yield cmd
    prepared.push(cmd)
  }
  if(s.order.length&&c.bonus&&has(c,'Aggressive')) {
    for(const t of list) if(t.team!==c.team&&t.type!=='object'&&sees(s,c,t))
      for(const route of reachableTiles(s,actor,t)) yield {type:'move',actor,path:route.path,toward:t.id}
  }
  for(const at of cells(c).flatMap(neighbors)) if(tile(s.board,at).door) yield {type:'door',actor,at}
  for(const at of cells(c).flatMap(p=>[p,{x:p.x+1,y:p.y},{x:p.x,y:p.y+1}])) for(const side of ['top','left'] as const)
    if(s.board.edges?.[(side==='top'?'h:':'v:')+key(at)]?.kind==='door') yield {type:'door',actor,at,side}
  for(const t of list) {
    const target=t.id
    if(c!==t&&distance(c,t)<=5) {
      for(const type of ['shove','grapple','stabilize','help','wake'] as const) yield {type,actor,target}
      yield {type:'shove',actor,target,push:true}
    }
    for(const item of Object.keys(c.inventory)) if(Object.hasOwn(items,item)) yield {type:'item',actor,item,target}
    if(!s.order.length||t===c) continue
    for(const [attack,w] of Object.entries(c.attacks)) {
      const cmd={type:'attack',actor,attack,target} as const
      for(const variant of [cmd,...(w.thrown?[{...cmd,throw:true}]:[]),...(w.versatile?[{...cmd,twoHands:true}]:[])]) {
        yield variant
        if(w.light) yield {...variant,offhand:true}
        if(w.finesse||w.ammo) {
          yield {...variant,sneak:false}
          if(w.light) yield {...variant,offhand:true,sneak:false}
        }
        if(c.action&&c.reaction) prepared.push(variant)
      }
    }
  }
  if(c.action&&c.reaction&&s.order.length) for(const command of prepared)
    for(const trigger of ['move','attack','cast'] as const) yield {type:'ready',actor,trigger,command}
  for(const [spell,def] of Object.entries(c.spells)) {
    if(def.level>c.slots||def.time==='reaction'||s.order.length&&!c[def.time]) continue
    if(def.effect==='sleep') {
      for(let y=0;y<s.board.height;y++) for(let x=0;x<s.board.width;x++) {
        const command:Command={type:'cast',actor,spell,targets:[],at:{x,y}}
        yield command
        if(s.order.length&&c.reaction) for(const trigger of ['move','attack','cast'] as const) yield {type:'ready',actor,trigger,command}
      }
    } else if(!def.targets) yield {type:'cast',actor,spell,targets:[]}
    else for(const targets of subsets(list.map(t=>t.id),def.targets,def.effect==='missile')) {
      const command:Command={type:'cast',actor,spell,targets}
      yield command
      if(def.time==='action'&&s.order.length&&c.reaction) for(const trigger of ['move','attack','cast'] as const)
        yield {type:'ready',actor,trigger,command}
    }
  }
  if(s.order.length) yield {type:'end',actor}
}
export function legalActions(s:State,id:string):Command[] {
  if(!Object.hasOwn(s.creatures,id)) return []
  if(s.pending) {
    const replies:Command[]=s.pending.choices.flatMap((v,choice)=>v.actor===id?[{type:'respond' as const,actor:id,choice}]:[])
    return replies.filter(cmd=>apply(s,cmd).ok)
  }
  if(s.order.length&&current(s)!==id) return []
  const c=get(s,id)
  if(c.type==='object') return []
  if(!active(c)||c.surprised) {
    if(s.order.length) return [{type:'end',actor:id}]
    return c.dead?[]:abilities.map(stat=>({type:'save',stat,dc:10,actor:id}))
  }
  return [...candidates(s,c)].filter(cmd=>apply(s,cmd).ok)
}
import {abilities,skills} from './model'
import type {Skill} from './model'
import {isAbility} from './dice'
import {items} from './monsters'
