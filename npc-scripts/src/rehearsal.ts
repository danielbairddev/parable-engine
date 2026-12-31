import type {Action,Input,Entity,Fault,NPC,Notice,Point,Runner,Reason,Failure} from './types'
import {fault} from './types'
import {cleanInput,decode} from './validate'

export type Landmark=Omit<Entity,'distance'> & {description?:string}
export type Scene={
  npc:NPC,places:Landmark[],people:Landmark[],blocked?:Point[],
  width?:number,height?:number,seed?:number,day?:number,hour?:number,minute?:number,
  notices?:{at:number,notice:Notice}[]
}
export type Rehearsal={
  safe:boolean,errors:Fault[],decisions:number,visited:string[],standing:number,said:string[],
  warnings:string[],failures:Record<string,number>,elapsed:number
}
const key=(p:Point)=>p.x+','+p.y
const distance=(a:Point,b:Point)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))
export function viewOf(npc:NPC,scene:Scene,seconds:number):Omit<Input,'reason'|'memory'|'seed'> {
  const minutes=Math.floor(seconds/60)+(scene.hour??8)*60+(scene.minute??0)
  function list(entries:Landmark[]) {
    return entries.map(({id,name,kind,x,y})=>({id,name,kind,x,y,distance:distance(npc,{x,y})}))
  }
  return {...npc,day:(scene.day??1)+Math.floor(minutes/1440),hour:Math.floor(minutes/60)%24,minute:minutes%60,
    places:list(scene.places),people:list(scene.people)}
}
function navigator(scene:Scene) {
  const width=scene.width??32,height=scene.height??32
  const walls=new Set((scene.blocked??[]).map(key))
  const inside=(p:Point)=>p.x>=0&&p.y>=0&&p.x<width&&p.y<height&&!walls.has(key(p))
  return function path(from:Point,to:Point,reach:number) {
    if(width>128||height>128||!inside(from)) return null
    const queue:Point[]=[from],prev=new Map<string,Point|null>([[key(from),null]])
    for(let i=0;i<queue.length;i++) {
      const p=queue[i]!
      if(distance(p,to)<=reach) {
        const path:Point[]=[]
        let q:Point|null=p
        while(q&&prev.get(key(q))) {
          path.push(q)
          q=prev.get(key(q))!
        }
        return path.reverse()
      }
      for(const [x,y] of [[p.x+1,p.y],[p.x,p.y+1],[p.x-1,p.y],[p.x,p.y-1]]) {
        const at={x:x!,y:y!}
        if(inside(at)&&!prev.has(key(at))) {
          prev.set(key(at),p)
          queue.push(at)
        }
      }
    }
    return null
  }
}
export async function tryScript(runner:Runner,source:string,scene:Scene,hours:number):Promise<Rehearsal> {
  const report:Rehearsal={safe:false,decisions:0,errors:[],visited:[],standing:0,said:[],warnings:[],failures:{},elapsed:0}
  if(!Number.isFinite(hours)||hours<=0||hours>168) {
    report.errors.push(fault('too_big','Rehearse for more than zero and at most 168 hours.'))
    return report
  }
  const npc={...scene.npc}
  const end=hours*3600,route=navigator(scene)
  const notices=[...(scene.notices??[])].sort((a,b)=>a.at-b.at)
  const visited=new Set<string>(),spoken=new Map<string,number>(),blocked=new Map<string,number>()
  let now=0,idle=0,steps=0,afterDark=0,earliest=0
  let reason:Reason='start',failure:Failure|undefined,memory:Input['memory']={}
  let actions:Action[]=[],remaining=0,path:Point[]=[]
  const clock=(value:number)=>viewOf(npc,scene,value)
  function tick(seconds:number,moving=false) {
    const elapsed=Math.min(end-now,seconds)
    if(!moving) idle+=elapsed
    else {
      const hour=clock(now).hour
      if(hour>=22||hour<6) afterDark+=elapsed
    }
    now+=elapsed
  }
  function finish() {
    actions.shift()
    remaining=0
    path=[]
    reason='done'
    failure=undefined
  }
  function fail(action:Action,code:string,target:string) {
    failure={action,code}
    reason='failed'
    blocked.set(target,(blocked.get(target)??0)+1)
    report.failures[code]=(Object.hasOwn(report.failures,code)?report.failures[code]!:0)+1
    actions=[]
    remaining=0
    path=[]
  }
  function arrive() {
    for(const p of scene.places) if(distance(p,npc)===0) visited.add(p.id)
  }
  arrive()
  while(now<end) {
    const due=notices[0]?.at??Infinity
    if(now>=earliest&&(!actions.length||due<=now)) {
      if(report.decisions>=30000) {
        report.errors.push(fault('too_big','More than 30000 decisions. Return longer actions.'))
        break
      }
      const notice=due<=now?notices.shift()?.notice:undefined
      const input:Input={...clock(now),reason:notice?'noticed':reason,memory,seed:((scene.seed??1)+report.decisions)>>>0,
        ...(notice?{notice}:failure?{failure}:{})}
      report.decisions++
      earliest=now+.5
      try {
        const result=await runner.run(source,input)
        if(!result.ok) {report.errors.push(result);break}
        const checked=decode(JSON.stringify({memory:result.memory,actions:result.actions}),cleanInput(input))
        if(!checked.ok) {report.errors.push(checked);break}
        memory=checked.memory
        if(checked.actions!==null) {
          actions=checked.actions
          path=[]
          remaining=0
          failure=undefined
          reason='done'
        }
      } catch {report.errors.push(fault('crashed','The rehearsal runner failed.'));break}
      continue
    }
    const untilNotice=Math.max(due,earliest)-now
    const action=actions[0]
    if(!action) {tick(Math.min(earliest-now,untilNotice));continue}
    if(action.type==='walk'||action.type==='follow') {
      const target=action.type==='walk'?action.to:action.person
      const goal=typeof target==='string'?(action.type==='walk'?scene.places:scene.people).find(p=>p.id===target):target
      if(!goal) {fail(action,'unknown_place',String(target));continue}
      if(!remaining) {
        const stepsToGoal=route(npc,goal,action.type==='walk'?0:1)
        if(!stepsToGoal) {fail(action,'no_path',typeof target==='string'?target:key(target));continue}
        path=stepsToGoal
        remaining=action.type==='follow'?action.seconds:path.length*({stroll:2,walk:1,run:.5}[action.pace])
      }
      const perStep=action.type==='follow'?1:{stroll:2,walk:1,run:.5}[action.pace]
      if(!remaining) {finish();continue}
      const seconds=Math.min(perStep,remaining,untilNotice,end-now)
      tick(seconds,!!path.length)
      remaining-=seconds
      if(seconds===perStep&&path.length) {
        const next=path.shift()!
        npc.facing=next.x!==npc.x?next.x>npc.x?'east':'west':next.y>npc.y?'south':'north'
        npc.x=next.x
        npc.y=next.y
        steps++
        arrive()
      }
      if(remaining<=0) finish()
      continue
    }
    if(!remaining) {
      switch(action.type) {
        case 'use': {
          const place=scene.places.find(t=>t.id===action.place)
          if(!place||distance(place,npc)>1) {
            fail(action,place?'not_adjacent':'unknown_place',action.place)
            continue
          }
          visited.add(place.id)
          remaining=action.seconds
          break
        }
        case 'wait':remaining=action.seconds;break
        case 'say':
          report.said.push(action.text)
          spoken.set(action.text,(spoken.get(action.text)??0)+1)
          remaining=2
          break
        case 'emote':remaining=2;break
        case 'face': {
          const target=action.target
          const p=typeof target==='string'?[...scene.people,...scene.places].find(t=>t.id===target):target
          if(p) npc.facing=Math.abs(p.x-npc.x)>Math.abs(p.y-npc.y)?p.x>npc.x?'east':'west':p.y>npc.y?'south':'north'
          else npc.facing=target as NPC['facing']
          remaining=.5
        }
      }
    }
    const dt=Math.min(remaining,untilNotice,end-now)
    tick(dt)
    remaining-=dt
    if(!remaining) finish()
  }
  report.elapsed=now
  report.standing=now?idle/now:1
  report.visited=[...visited]
  if(!steps) report.warnings.push('Never moved.')
  for(const [text,count] of spoken) if(count>=10) report.warnings.push('Said '+JSON.stringify(text)+' '+count+' times.')
  if(afterDark>=Math.min(3600,hours*1800)) report.warnings.push('Walks through the night.')
  for(const [place,count] of blocked) if(count>=3) report.warnings.push('Tried to reach '+place+' '+count+' times and failed.')
  report.safe=!report.errors.length&&!report.warnings.length&&now===end
  return report
}
