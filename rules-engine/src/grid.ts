import {saveEffect} from './health'
import {all,active,add,has,condition,effect,get,change,requireRule,mod} from './model'
import type {State,Creature,Point,Board,Context,Tile,Edge} from './model'

export const key=(p:Point)=>p.x+','+p.y
export const tile=(b:Board,p:Point):Tile=>b.tiles[key(p)]??{}
export const inside=(b:Board,p:Point)=>p.x>=0&&p.y>=0&&p.x<b.width&&p.y<b.height
export function point(p:unknown):p is Point {
  if(!p||typeof p!=='object'||Object.keys(p).length!==2) return false
  const {x,y}=p as Point
  return Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&x>=0&&y>=0
}
export function blocked(b:Board,p:Point) {
  const t=tile(b,p)
  return !inside(b,p)||t.wall||t.door==='closed'
}
/** Whatever stands on the line between two squares that share a side. */
export function between(b:Board,p:Point,q:Point):Edge|undefined {
  return b.edges?.[p.x!==q.x?`v:${Math.max(p.x,q.x)},${p.y}`:`h:${p.x},${Math.max(p.y,q.y)}`]
}
const shut=(e:Edge|undefined)=>!!e&&(e.kind==='wall'||e.kind==='door'&&!e.open)
/** Can feet cross between two squares that share a side? */
const passable=(b:Board,p:Point,q:Point)=>{
  const e=between(b,p,q)
  return !shut(e)&&e?.kind!=='rail'
}
export const width=(c:Creature)=>c.size==='large'?2:1
export const feet=(a:Point,b:Point)=>5*Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))
export function cells(c:Creature,p=c.pos) {
  return width(c)===1?[p]:[p,{x:p.x+1,y:p.y},{x:p.x,y:p.y+1},{x:p.x+1,y:p.y+1}]
}
export function distance(a:Creature,b:Creature,from=a.pos,to=b.pos) {
  const gap=(n:number)=>Math.max(0,n-width(a)+1,-n-width(b)+1)
  return 5*Math.max(gap(to.x-from.x),gap(to.y-from.y))
}
export function neighbors(p:Point) {
  const list:Point[]=[]
  for(let y=p.y-1;y<=p.y+1;y++) for(let x=p.x-1;x<=p.x+1;x++)
    if(x!==p.x||y!==p.y) list.push({x,y})
  return list
}
export function speed(c:Creature) {
  if(c.dead || c.exhaustion>=5 || (['grappled','stunned','unconscious','restrained','paralyzed'] as const).some(k=>condition(c,k))) return 0
  // The encounter board has no elevation. Fly over ground on the same plane.
  let base=Math.max(c.speed,c.fly??0)
  if(!has(c,'Dwarf') && (c.armor?.str??0)>c.scores.str) base-=10
  if(effect(c,'frost')) base-=10
  if(effect(c,'holding')) base=Math.floor(base/2)
  if(c.exhaustion>=2) base=Math.floor(base/2)
  return Math.max(0,base)
}
export const budget=(c:Creature)=>Math.max(0,speed(c)*(1+c.dash)-c.moved)
/** How big somebody counts as. Enlarged is one size up, on the same square. */
export const sizeRank=(c:Creature)=>Math.min(3,['tiny','small','medium','large'].indexOf(c.size)+Number(!!effect(c,'enlarge')))
export function fits(s:State,c:Creature,p:Point) {
  const b=s.board
  return cells(c,p).every(q=>!blocked(b,q)&&!tile(b,q).solid)&&(width(c)===1||
    passable(b,p,{x:p.x+1,y:p.y})&&passable(b,p,{x:p.x,y:p.y+1})&&
    passable(b,{x:p.x+1,y:p.y},{x:p.x+1,y:p.y+1})&&passable(b,{x:p.x,y:p.y+1},{x:p.x+1,y:p.y+1}))
}
/** Can a creature that fits in both places slide one square sideways without crossing a wall? */
const slides=(s:State,c:Creature,from:Point,to:Point)=>cells(c,from).every(q=>
  passable(s.board,q,{x:q.x+to.x-from.x,y:q.y+to.y-from.y}))
export function occupied(s:State,c:Creature,p:Point) {
  return all(s).filter(t=>t.id!==c.id&&!t.dead&&t.type!=='object'&&distance(c,t,p)===0)
}
export function stepCost(s:State,c:Creature,from:Point,to:Point,stop:boolean) {
  if(feet(from,to)!==5 || !fits(s,c,to)) return Infinity
  if(effect(c,'holding')) {
    const held=get(s,effect(c,'holding')!.source)
    if(!fits(s,held,from)||occupied(s,held,from).some(t=>t!==c)||distance(c,held,to,from)===0) return Infinity
  }
  if(from.x!==to.x&&from.y!==to.y) {
    // A diagonal step needs both ways around the corner to be open.
    for(const via of [{x:from.x,y:to.y},{x:to.x,y:from.y}])
      if(!fits(s,c,via)||!slides(s,c,from,via)||!slides(s,c,via,to)) return Infinity
  } else if(!slides(s,c,from,to)) return Infinity
  const others=occupied(s,c,to)
  if(stop && others.length) return Infinity
  for(const t of others) {
    const diff=sizeRank(t)-sizeRank(c)
    if(c.team!==t.team && Math.abs(diff)<2 && !(has(c,'Nimble')&&diff>0)) return Infinity
  }
  for(const e of c.effects) if(e.condition==='frightened') {
    const source=get(s,e.source)
    if(distance(c,source,to)<distance(c,source,from)) return Infinity
  }
  const ground=cells(c,to).map(q=>tile(s.board,q))
  const difficult=others.length || !c.fly&&ground.some(t=>t.difficult||t.slick)
  const swimming=!c.fly&&ground.some(t=>t.water)&&!c.swim
  return 5+(swimming?5:0)+(difficult?5:0)+(condition(c,'prone')?5:0)
}
/** Would standing here hurt this creature? */
export const perilous=(s:State,c:Creature,p=c.pos)=>cells(c,p).some(q=>{
  const h=tile(s.board,q).hazard
  return !!h&&!c.immune.includes(h.damage)
})
/** Flames and acid hurt whoever steps in or ends a turn there, once a turn. */
export function sear(ctx:Context,c:Creature) {
  if(c.dead||effect(c,'seared')||!perilous(ctx.s,c)) return
  const h=cells(c).flatMap(q=>tile(ctx.s.board,q).hazard??[]).find(h=>!c.immune.includes(h.damage))!
  add(c,'seared',c.id)
  saveEffect(ctx,c,h)
}
/** Springs whatever waits in the squares a creature has just come into. */
function spring(ctx:Context,c:Creature,previous:Point[]) {
  for(const q of cells(c)) {
    const t=tile(ctx.s.board,q)
    if(!t.trap||previous.some(a=>feet(a,q)===0)) continue
    change(ctx,c,'trap',key(q))
    saveEffect(ctx,c,t.trap)
    if(!t.trap.repeat) delete t.trap
    if(!active(c)) return
  }
}
/** Something forces a creature into another square. */
export function thrust(ctx:Context,c:Creature,to:Point) {
  const previous=cells(c)
  delete c.runUp
  c.pos={...to}
  change(ctx,c,'move',key(to))
  spring(ctx,c,previous)
  sear(ctx,c)
}
export function move(ctx:Context,c:Creature,path:Point[],stop=true,remaining?:number) {
  for(const [i,p] of path.entries()) {
    const cost=stepCost(ctx.s,c,c.pos,p,stop&&i===path.length-1)
    requireRule(cost<=(remaining??budget(c)),'MOVE','Blocked, occupied or beyond movement budget')
    const origin=c.pos
    if(has(c,'Charge')) {
      const dx=p.x-origin.x,dy=p.y-origin.y
      const straight=c.runUp?.dx===dx&&c.runUp.dy===dy
      c.runUp={dx,dy,feet:straight?c.runUp!.feet+5:5}
    }
    if(remaining===undefined) c.moved+=cost
    else remaining-=cost
    const previous=cells(c)
    c.pos={...p}
    if(c.hidden&&all(ctx.s).some(o=>o.team!==c.team&&active(o)&&sees(ctx.s,o,{...c,hidden:0}))) {
      c.hidden=0
      change(ctx,c,'revealed')
    }
    const held=effect(c,'holding')
    if(held) {
      const t=get(ctx.s,held.source)
      requireRule(fits(ctx.s,t,origin)&&occupied(ctx.s,t,origin).length===0,'DRAG','No room to drag the grappled creature')
      t.pos={...origin}
      change(ctx,t,'dragged',key(t.pos))
    }
    const falls=()=>{
      if(active(c)) return false
      if(occupied(ctx.s,c,c.pos).length) c.pos=origin
      return true
    }
    spring(ctx,c,previous)
    if(falls()) return
    change(ctx,c,'move',key(p))
    sear(ctx,c)
    if(falls()) return
  }
}
/** One object a turn can be handled for free. After that it takes an action. */
export function handle(c:Creature) {
  if(c.interaction) c.interaction--
  else {
    requireRule(c.action,'ACTION','Object interaction already spent')
    c.action--
  }
}
export function door(ctx:Context,c:Creature,at:Point,side?:'top'|'left') {
  const t=tile(ctx.s.board,at),id=(side==='top'?'h:':'v:')+key(at),edge=side?ctx.s.board.edges?.[id]:undefined
  if(side) {
    const beyond=side==='top'?{x:at.x,y:at.y-1}:{x:at.x-1,y:at.y}
    requireRule(edge?.kind==='door'&&cells(c).some(p=>feet(p,at)===0||feet(p,beyond)===0),'DOOR','Stand next to the door')
  } else {
    requireRule(t.door && cells(c).some(p=>feet(p,at)===5),'DOOR','Door must be adjacent')
    requireRule(!all(ctx.s).some(t=>!t.dead&&cells(t).some(p=>feet(p,at)===0)),'OCCUPIED','Occupied doorway')
  }
  handle(c)
  if(edge?.kind==='door') {
    edge.open=!edge.open
    change(ctx,c,'door '+id,edge.open?'open':'closed')
    return
  }
  t.door=t.door==='open'?'closed':'open'
  change(ctx,c,'door '+key(at),t.door)
}
// Trace between tile centers. At an exact vertex both adjacent walls together obscure sight.
function ray(s:State,a:Point,b:Point,cover:boolean,into=false) {
  const board=s.board,wall=(p:Point,q:Point)=>shut(between(board,p,q))
  const dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y)
  const sx=Math.sign(b.x-a.x),sy=Math.sign(b.y-a.y)
  let x=a.x,y=a.y,i=0,j=0,value=0
  while(x!==b.x||y!==b.y) {
    const delta=(1+2*i)*dy-(1+2*j)*dx
    if(delta===0) {
      const here={x,y},to={x:x+sx,y:y+sy},l={x:x+sx,y},r={x,y:y+sy}
      const left=blocked(board,l)||wall(here,l)||wall(l,to),right=blocked(board,r)||wall(here,r)||wall(r,to)
      if(left&&right) return Infinity
      if(left||right) value=Math.max(value,2)
    }
    const last={x,y}
    if(delta<=0) {x+=sx;i++}
    if(delta>=0) {y+=sy;j++}
    const p={x,y}
    if(delta&&wall(last,p)) return Infinity
    if(blocked(s.board,p)&&!(into&&!feet(p,b))) return Infinity
    if(cover) {
      // Furniture hides what is behind it, never itself.
      if(!into||feet(p,b)>0) value=Math.max(value,tile(s.board,p).cover??0)
      if(feet(p,b)>0 && all(s).some(c=>!c.dead && cells(c).some(q=>feet(q,p)===0)
        && !cells(c).some(q=>!feet(q,a)||!feet(q,b)))) value=Math.max(value,2)
    }
  }
  return value
}
export function cover(s:State,c:Creature,t:Creature) {
  return Math.min(...cells(c).flatMap(p=>cells(t).map(q=>ray(s,p,q,true,t.type==='object'))))
}
/** Close enough to touch, with no wall in between. */
export const touches=(s:State,c:Creature,t:Creature)=>c===t||distance(c,t)<=5&&isFinite(cover(s,c,t))
/** Whether furniture right next to this creature stands between it and whoever is looking. */
export function screened(s:State,from:Creature,c:Creature) {
  if(cover(s,from,c)<2) return false
  const at=c.pos,dx=from.pos.x-at.x,dy=from.pos.y-at.y
  for(let y=-1;y<=1;y++) for(let x=-1;x<=1;x++)
    if((x||y)&&x*dx+y*dy>0&&(tile(s.board,{x:at.x+x,y:at.y+y}).cover??0)>=2) return true
  return false
}
// A torch or an indoor bright room does not count as direct sunlight.
export const inSun=(s:State,c:Creature)=>has(c,'Sunlight Sensitivity')&&cells(c).some(p=>tile(s.board,p).sunlight)
export function light(s:State,p:Point) {
  if(tile(s.board,p).sunlight) return 'bright'
  const base=tile(s.board,p).light??s.board.light
  if(base==='bright') return base
  let dim=base==='dim'
  function shines(q:Point,r:number) {
    if(feet(p,q)>r*2||!Number.isFinite(ray(s,q,p,false))) return false
    dim=true
    return feet(p,q)<=r
  }
  for(const c of all(s)) if((effect(c,'torch')||effect(c,'light'))&&shines(c.pos,20)) return 'bright'
  // Something made of fire lights up its own surroundings for as long as it lives.
  for(const c of all(s)) if(has(c,'Illumination')&&!c.dead&&cells(c).some(q=>shines(q,10))) return 'bright'
  for(const [k,t] of Object.entries(s.board.tiles)) {
    const r=t.source??(t.hazard?.damage==='fire'?10:0)
    if(!r) continue
    const [x,y]=k.split(',').map(Number)
    if(shines({x:x!,y:y!},r)) return 'bright'
  }
  return dim?'dim':'dark'
}
export function sight(s:State,c:Creature,p:Point,into=false) {
  if(!inside(s.board,p)||!cells(c).some(q=>isFinite(ray(s,q,p,false,into)))) return 'none'
  const dist=Math.min(...cells(c).map(q=>feet(q,p)))
  if(c.dead||condition(c,'unconscious')) return 'none'
  if(c.blindsight && dist<=c.blindsight) return 'clear'
  if(condition(c,'blinded')) return 'none'
  const level=light(s,p)
  if(level==='bright'||level==='dim'&&dist<=c.darkvision) return 'clear'
  if(level==='dim'||c.darkvision>0&&dist<=c.darkvision) return 'dim'
  return 'none'
}
export function sees(s:State,c:Creature,t:Creature) {
  if(c.id===t.id) return true
  if(c.dead || condition(c,'unconscious') || t.hidden && t.team!==c.team) return false
  if(condition(t,'invisible') && !(c.blindsight && distance(c,t)<=c.blindsight)) return false
  return cells(t).some(q=>sight(s,c,q,t.type==='object')!=='none')
}
export function visibleTo(s:State,id:string) {
  const c=get(s,id),tiles:Point[]=[]
  if(!c.dead && !condition(c,'unconscious')) for(let y=0;y<s.board.height;y++) for(let x=0;x<s.board.width;x++)
    if(sight(s,c,{x,y})!=='none') tiles.push({x,y})
  return {tiles,creatures:all(s).filter(t=>sees(s,c,t)).map(t=>t.id)}
}
