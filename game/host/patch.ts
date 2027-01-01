/** Pages get the whole table once, and after that only what changed. Shared by the host and the pages that watch it. */
import { VERSION } from './version'

/** These are compared field by field. Everything else is sent whole when any of it changes. */
const OPEN=new Set(['map','save','save/state','save/life','save/flags','save/flags/town'])
/** Large, and never changed in place: a new one is made whenever something in it changes. So the text of the last one is kept. */
const KEPT=new Set(['save/state/board','map/rooms','map/floors']), texts=new WeakMap<object,string>()
const kept=(v:object)=>{let s=texts.get(v);if(s===undefined)texts.set(v,s=JSON.stringify(v));return s}
export type Parts=Map<string,string>
export interface Health { /** Milliseconds per tick, and the slowest in the last second. */ tick:number; worst:number; /** The last write to disk. */ save:number; saveKB:number }
export interface Pulse { sounds:string[]; narration:string[]; autosave:boolean; host?:Health }
export interface Patch { v:number; full?:boolean; set:Record<string,unknown>; gone?:string[]; pulse?:Pulse }

export function split(value:object,at='',out:Parts=new Map()):Parts{
  for(const [key,v] of Object.entries(value)){
    const path=at?at+'/'+key:key
    if(OPEN.has(path)&&v&&typeof v==='object')split(v,path,out)
    else if(v!==undefined)out.set(path,v&&KEPT.has(path)?kept(v as object):JSON.stringify(v))
  }
  return out
}

/** Writes the message. The parts are JSON already, so nothing is encoded twice. Without `old` it holds everything. */
export function encode(now:Parts,old?:Parts,pulse?:Pulse):string{
  const set:string[]=[]
  for(const [path,json] of now)if(old?.get(path)!==json)set.push(JSON.stringify(path)+':'+json)
  const gone=old?[...old.keys()].filter(path=>!now.has(path)):[]
  return '{"v":'+VERSION+(old?'':',"full":true')+',"set":{'+set.join()+'}'+
    (gone.length?',"gone":'+JSON.stringify(gone):'')+(pulse?',"pulse":'+JSON.stringify(pulse):'')+'}'
}

/** Returns the next frame. Parts that didn't change are the same objects as before. */
export function merge<T extends object>(old:T|undefined,patch:Patch):T{
  const next={...(patch.full?undefined:old)} as Record<string,unknown>, own=new Set<string>()
  const change=(path:string,f:(box:Record<string,unknown>,key:string)=>void)=>{
    const keys=path.split('/'),last=keys.pop()!
    let box=next,at=''
    for(const key of keys){
      at+='/'+key
      if(!own.has(at)){own.add(at);box[key]={...(box[key] as object|undefined)}}
      box=box[key] as Record<string,unknown>
    }
    f(box,last)
  }
  for(const path of patch.gone??[])change(path,(box,key)=>{delete box[key]})
  for(const [path,v] of Object.entries(patch.set))change(path,(box,key)=>{box[key]=v})
  return next as T
}
