import {active,all,condition,current,effect,get} from './model'
import type {Command,State,Creature,Point} from './model'
import {budget,distance,sees,stepCost,neighbors,occupied,cover,key,light,perilous} from './grid'
import {apply} from './engine'
import {legalActions,reachableTiles} from './queries'
import {clung,prey} from './ongoing'

/** The first stretch of the shortest way around walls to a place where an enemy can be attacked. */
function around(s:State,c:Creature,enemies:Creature[]):Command|null {
  const shoots=!!c.casting||Object.values(c.attacks).some(w=>w.range&&!w.thrown),left=budget(c)
  const ready=(p:Point)=>{
    const me={...c,pos:p}
    return enemies.some(e=>distance(me,e)<=(shoots?60:5)&&isFinite(cover(s,me,e))&&(!shoots||distance(me,e)>5||distance(c,e)<=5))
  }
  // Going around a fire is worth some extra steps.
  type Step={at:Point,cost:number,walked:number,prev:Step|null}
  const best=new Map([[key(c.pos),0]]),queue:Step[]=[{at:c.pos,cost:0,walked:0,prev:null}]
  let goal:Step|null=null
  while(queue.length) {
    let i=0
    for(let j=1;j<queue.length;j++) if(queue[j]!.cost<queue[i]!.cost) i=j
    const step=queue.splice(i,1)[0]!
    if(step.cost>best.get(key(step.at))!) continue
    if(step.prev&&!occupied(s,c,step.at).length&&ready(step.at)) {goal=step;break}
    for(const at of neighbors(step.at)) {
      const feet=stepCost(s,c,step.at,at,false),cost=step.cost+feet+(perilous(s,c,at)?25:0)
      if(isFinite(cost)&&cost<(best.get(key(at))??Infinity)) {best.set(key(at),cost);queue.push({at,cost,walked:step.walked+feet,prev:step})}
    }
  }
  for(;goal?.prev;goal=goal.prev) if(goal.walked<=left&&!occupied(s,c,goal.at).length) {
    const path:Point[]=[]
    for(let q:Step=goal;q.prev;q=q.prev) path.unshift(q.at)
    return {type:'move',actor:c.id,path}
  }
  return null
}
function approach(s:State,c:Creature,enemies:Creature[]):Command|null {
  const left=budget(c)
  if(left<5||!enemies.length) return null
  const way=around(s,c,enemies)
  if(way) return way
  const actor=c.id
  const gap=(p:Point)=>Math.min(...enemies.map(e=>distance(c,e,p)))
  let from=c.pos,remaining=left
  const path:Point[]=[]
  while(remaining>=5&&gap(from)>5) {
    const next=neighbors(from).filter(p=>gap(p)<gap(from)&&stepCost(s,c,from,p,true)<=remaining)
      .sort((a,b)=>Math.min(...enemies.map(t=>Math.hypot(t.pos.x-a.x,t.pos.y-a.y)))-
        Math.min(...enemies.map(t=>Math.hypot(t.pos.x-b.x,t.pos.y-b.y))))[0]
    if(!next) break
    remaining-=stepCost(s,c,from,next,true)
    path.push(next)
    from=next
  }
  if(path.length) return {type:'move',actor,path}
  const best=reachableTiles(s,actor).sort((a,b)=>gap(a.at)-gap(b.at)||a.cost-b.cost)[0]
  return best&&gap(best.at)<gap(c.pos)?{type:'move',actor,path:best.path}:null
}
export function suggestCommand(s:State,id:string):Command|null {
  if(!Object.hasOwn(s.creatures,id)||s.creatures[id]!.type==='object') return null
  const actor=id,c=get(s,id)
  if(s.pending) {
    const choices=s.pending.choices
    if(choices[0]?.actor!==actor) return null
    let choice=choices.length>1?1:0
    const job=s.pending.jobs[0]
    if(choices[1]?.kind==='shield'&&job?.natural===20) choice=0
    const response={type:'respond',actor,choice} as const
    return apply(s,response).ok?response:{...response,choice:0}
  }
  if(!s.order.length) {
    const options=legalActions(s,id)
    return options.find(a=>a.type==='start')??options[0]??null
  }
  if(current(s)!==actor) return null
  const end={type:'end',actor} as const
  if(!active(c)||c.surprised) return end
  const legal=(cmd:Command)=>apply(s,cmd).ok
  if(condition(c,'prone')&&legal({type:'stand',actor})) return {type:'stand',actor}
  if(c.wind&&c.hp*2<=c.maxHp&&c.bonus&&legal({type:'wind',actor})) return {type:'wind',actor}
  const targets=all(s).filter(t=>t.team!==c.team&&t.type!=='object'&&!t.dead&&t.hp>0)
  if(c.bonus&&c.slots&&c.spells.healingWord) {
    const friend=all(s).find(t=>t.team===c.team&&!t.dead&&!t.hp&&sees(s,c,t))
    if(friend) {
      const cmd:Command={type:'cast',actor,spell:'healingWord',targets:[friend.id]}
      if(legal(cmd)) return cmd
    }
  }
  // Someone who cannot see the enemy for darkness lights a torch, unless a friend already carries a light.
  if((c.inventory.torch??0)>0&&!all(s).some(t=>t.team===c.team&&(effect(t,'torch')||effect(t,'light')))&&
    targets.some(t=>!t.hidden&&light(s,t.pos)==='dark'&&!sees(s,c,t))&&legal({type:'item',actor,item:'torch'})) return {type:'item',actor,item:'torch'}
  const enemies=targets.filter(t=>!t.hidden).sort((a,b)=>distance(c,a)-distance(c,b)||a.hp-b.hp)
  // Someone right behind a wall is not within reach.
  const near=enemies.filter(t=>distance(c,t)<=5&&isFinite(cover(s,c,t)))
  if(effect(c,'turned')) return end
  if(c.action&&clung(s,c).some(t=>t.team===c.team)) {
    const cmd:Command={type:'detach',actor,target:(clung(s,c).find(t=>t===c)??clung(s,c).find(t=>t.team===c.team)!).id}
    if(legal(cmd)) return cmd
  }
  // With its mouth full it stays where it is.
  if(prey(s,c)) return end
  if(c.action&&effect(c,'web')&&legal({type:'breakWeb',actor})) return {type:'breakWeb',actor}
  if(c.action&&targets.some(t=>t.hidden)&&!enemies.length&&legal({type:'search',actor})) return {type:'search',actor}
  if(c.action||c.followUp?.length) {
    for(const t of enemies) {
      const target=t.id
      if(c.casting&&distance(c,t)>5) {
        const spell=c.spells.magicMissile&&c.slots?'magicMissile':(['fireBolt','sacredFlame','rayOfFrost'].find(k=>c.spells[k])??'sacredFlame')
        const cast:Command={type:'cast',actor,spell,targets:spell==='magicMissile'?[target,target,target]:[target]}
        if(legal(cast)) return cast
      }
      for(const [attack,w] of Object.entries(c.attacks)) {
        if(!c.action&&!c.followUp?.includes(attack)) continue
        const dist=distance(c,t)
        if(dist>5&&(!w.range||dist>w.range[1]) || w.ammo&&near.length) continue
        if(w.thrown&&dist>5&&dist<=budget(c)+5) continue
        const cmd:Command={type:'attack',actor,target,attack,...(w.thrown&&dist>5?{throw:true}:{})}
        if(legal(cmd)) return cmd
      }
    }
    if(!near.length&&Object.keys(c.attacks).length) {
      const move=approach(s,c,enemies)
      if(move&&legal(move)) return move
    }
    if(targets.some(t=>t.hidden)&&legal({type:'search',actor})) return {type:'search',actor}
  }
  if(c.bonus&&effect(c,'dual')) for(const t of near) {
    const cmd:Command={type:'attack',actor,attack:'shortsword',offhand:true,target:t.id}
    if(legal(cmd)) return cmd
  }
  // Nobody ends their turn in a fire if they can help it.
  if(perilous(s,c)) {
    const gap=(p:Point)=>Math.min(...enemies.map(t=>distance(c,t,p)),999)
    const out=reachableTiles(s,actor).filter(r=>!r.provokes.length&&!perilous(s,c,r.at)).sort((a,b)=>gap(a.at)-gap(b.at)||a.cost-b.cost)[0]
    if(out&&legal({type:'move',actor,path:out.path})) return {type:'move',actor,path:out.path}
  }
  return end
}
