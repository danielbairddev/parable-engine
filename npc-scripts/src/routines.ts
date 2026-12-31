import {fault} from './types'
import type {Action,Input,Notice,Runner,Fault,Result,Memory} from './types'
import {cleanInput,decode} from './validate'

export type View=Omit<Input,'reason'|'failure'|'notice'|'memory'|'seed'>
type Question={reason:'start'|'done'}|{reason:'failed',failure:NonNullable<Input['failure']>}|
  {reason:'noticed',notice:Notice}
export type RoutineState={
  id:string, scriptId:string, memory:Memory, actions:Action[], index:number,
  strikes:number, disabled:boolean, errors:Fault[], counter:number, nextAt:number,
  question:Question|null
}
export type SavedRoutines={version:1,seed:number,scripts:Record<string,string>,npcs:RoutineState[]}
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x))
function hash(id:string,seed:number) {
  let n=seed>>>0
  for(const ch of id) n=Math.imul(n^ch.codePointAt(0)!,16777619)
  return n>>>0
}
function fallback(me:View,count:number):Action[] {
  const home=me.places.find(p=>p.id===me.home)
  const rest:Action={type:'wait',seconds:30}
  if(!home) return [rest]
  const night=me.hour>=22||me.hour<6
  if(night) return home.x===me.x&&home.y===me.y?[{type:'wait',seconds:600}]:
    [{type:'walk',to:home.id,pace:'stroll'},rest]
  const offsets=[[0,1],[1,0],[0,-1],[-1,0]]
  const [dx,dy]=offsets[hash(me.id,count)%4]!
  return [{type:'walk',to:{x:home.x+dx!,y:home.y+dy!},pace:'stroll'},rest]
}

// State stays serializable. Only pending promises and their generation tags live here.
class Slot {
  revision=0
  running:Promise<void>|undefined
  constructor(readonly data:RoutineState) {}
  ask(q:Question|null) {
    this.revision++
    this.data.question=q
  }
}
export class Routines {
  private readonly slots=new Map<string,Slot>()
  private readonly scripts=new Map<string,string>()
  private readonly seed:number
  constructor(private readonly runner:Runner,save?:SavedRoutines,seed=1) {
    this.seed=save?.seed??seed
    if(save) {
      for(const [id,source] of Object.entries(save.scripts)) this.scripts.set(id,source)
      for(const data of save.npcs) this.slots.set(data.id,new Slot(clone(data)))
    }
  }
  save():SavedRoutines {
    return {version:1,seed:this.seed,scripts:Object.fromEntries(this.scripts),
      npcs:[...this.slots.values()].map(slot=>clone(slot.data))}
  }
  state(id:string) {return clone(this.slot(id).data)}
  private slot(id:string) {
    const record=this.slots.get(id)
    if(!record) throw new Error('Install a routine first for '+id)
    return record
  }
  // Script ids identify immutable source revisions. Install a different id to share a new revision.
  install(id:string,scriptId:string,source:string) {
    if(this.scripts.has(scriptId)&&this.scripts.get(scriptId)!==source) {
      // Preserve a previous version for other NPCs that still refer to it.
      for(const slot of this.slots.values()) if(slot.data.id!==id&&slot.data.scriptId===scriptId) {
        let revision=scriptId+'.old'
        while(this.scripts.has(revision)) revision+='_'
        this.scripts.set(revision,this.scripts.get(scriptId)!)
        slot.data.scriptId=revision
      }
    }
    this.scripts.set(scriptId,source)
    let slot=this.slots.get(id)
    const previous=slot?.data.scriptId
    if(previous&&previous!==scriptId&&![...this.slots.values()].some(other=>other!==slot&&other.data.scriptId===previous))
      this.scripts.delete(previous)
    if(!slot) {
      slot=new Slot({id,scriptId,memory:{},actions:[],index:0,strikes:0,disabled:false,errors:[],counter:0,nextAt:0,question:null})
      this.slots.set(id,slot)
    }
    const d=slot.data
    d.scriptId=scriptId
    d.errors=[]
    d.strikes=d.counter=0
    d.memory={}
    d.disabled=false
    slot.ask(d.actions[d.index]?null:{reason:'start'})
  }
  /** Is a decision still needed before this NPC can act? Cheap enough to ask every frame. */
  pending(id:string) {return this.slot(id).data.question!==null}
  start(id:string) {this.slot(id).ask({reason:'start'})}
  current(id:string):Action {
    const d=this.slot(id).data
    return clone(d.actions[d.index]??{type:'wait',seconds:1})
  }
  actionDone(id:string) {
    const slot=this.slot(id),d=slot.data
    if(!d.actions[d.index]) return
    d.index++
    slot.ask(d.index===d.actions.length?{reason:'done'}:null)
  }
  actionFailed(id:string,code:string) {
    const slot=this.slot(id),d=slot.data,action=d.actions[d.index]
    if(!action) return
    d.actions=[]
    d.index=0
    slot.ask({reason:'failed',failure:{action,code}})
  }
  notice(id:string,notice:Notice) {
    const slot=this.slot(id)
    if(!slot.data.disabled) slot.ask({reason:'noticed',notice:clone(notice)})
  }
  // A view contains the NPC's own knowledge at dispatch, never the entire scene.
  tick(now:number,view:View) {
    const slot=this.slot(view.id),d=slot.data,q=d.question
    if(!Number.isFinite(now)||!q||slot.running||now<d.nextAt) return
    d.nextAt=now+0.5
    if(d.disabled) {
      d.actions=fallback(view,d.counter++)
      d.index=0
      slot.ask(null)
      return
    }
    const revision=slot.revision
    const input:Input={...view,...q,memory:clone(d.memory),seed:hash(d.id,this.seed+d.counter++)}
    const source=this.scripts.get(d.scriptId)!
    // The world may move a person or update visibility while this ticket waits.
    const snapshot=clone(input)
    const finish=(result:Result)=>{
      if(slot.revision!==revision) return
      // This also defends the game when a replacement runner is supplied by a test or tool.
      if(result.ok) {
        try {result=decode(JSON.stringify({actions:result.actions,memory:result.memory}),cleanInput(snapshot))}
        catch {result=fault('bad_action','Runner supplied invalid data.')}
      }
      if(!result.ok) {
        d.errors.push({...result})
        d.strikes++
        if(d.strikes>=3) {
          d.disabled=true
          d.index=0
          d.actions=fallback(view,d.counter++)
          slot.ask(null)
        }
        return
      }
      d.strikes=0
      d.memory=result.memory
      if(result.actions===null) {
        slot.ask(d.actions[d.index]?null:{reason:'done'})
        return
      }
      d.actions=result.actions
      d.index=0
      slot.ask(d.actions.length?null:{reason:'done'})
    }
    let answer:Promise<Result>
    try {answer=this.runner.run(source,input)}
    catch {answer=Promise.resolve(fault('crashed','The runner failed to start.'))}
    slot.running=answer.then(finish,()=>finish(fault('crashed','The runner stopped.')))
      .finally(()=>{slot.running=undefined})
  }
  async settled(id?:string) {
    if(id!==undefined) await this.slot(id).running
    else await Promise.all([...this.slots.values()].map(s=>s.running))
  }
}
