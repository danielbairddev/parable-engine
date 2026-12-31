import {fault} from './types'
import type {Action,Direction,Emote,Entity,Input,Memory,Pace,Point,Result,Json,Notice} from './types'

const utf8=new TextEncoder()
const directions=['north','south','east','west'] as const
const paces=['stroll','walk','run'] as const
const emotes=['nod','wave','laugh','sigh','yawn','shrug','point','startle'] as const
const dangerous=['__proto__','prototype','constructor','toJSON']
const control=/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u206f\ufeff]/gu
export const cleanText=(text:string)=>text.replace(control,' ').replace(/ +/gu,' ').trim()
export const bytes=(text:string)=>utf8.encode(text).length
function assert(test:unknown,msg:string):asserts test {
  if(!test) throw new Error(msg)
}
function record(value:unknown):asserts value is Record<string,unknown> {
  assert(value&&typeof value==='object'&&!Array.isArray(value)&&
    (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null),'expected plain object')
}
function exact(obj:Record<string,unknown>,keys:string[]) {
  const names=Object.keys(obj)
  assert(names.length===keys.length&&keys.every(k=>Object.hasOwn(obj,k)), 'expected exactly '+keys.join(', '))
}
function string(v:unknown,limit=128) {
  assert(typeof v==='string'&&v.length>0&&v.length<=limit,'expected text of length 1–'+limit)
  return v
}
function number(v:unknown,min:number,max:number) {
  assert(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max,'expected a number from '+min+' to '+max)
  return v
}
function integer(v:unknown,min=0,max=1_000_000) {
  const n=number(v,min,max)
  assert(Number.isSafeInteger(n),'expected whole number')
  return n
}
function oneOf<T extends string>(v:unknown,values:readonly T[]):T {
  assert(typeof v==='string'&&values.some(t=>t===v),'choose '+values.join(', '))
  return v as T
}
function point(v:unknown):Point {
  record(v)
  exact(v,['x','y'])
  return {x:integer(v.x,-1000000),y:integer(v.y,-1000000)}
}
// Read own data properties only. Never invoke a caller's accessor or serialization hook.
export function jsonCopy(value:unknown,maxNodes=768):Json {
  let nodes=0,units=0
  function visit(v:unknown,depth:number):Json {
    assert(depth<=12&&++nodes<=maxNodes,'JSON is too deeply nested or complex')
    if(v===null||typeof v==='boolean') return v
    if(typeof v==='number') {
      assert(Number.isFinite(v)&&!Object.is(v,-0),'use a finite JSON number')
      return v
    }
    if(typeof v==='string') {
      units+=v.length
      assert(units<=131072,'text too long')
      return v
    }
    assert(v&&typeof v==='object','expected JSON data')
    const array=Array.isArray(v)
    if(array) assert(v.length<=maxNodes&&Object.getPrototypeOf(v)===Array.prototype,'invalid array')
    else record(v)
    const names=Reflect.ownKeys(v)
    assert(names.length<=maxNodes+1,'too many keys')
    const clean:Record<string,Json>={}
    const list:Json[]=[]
    for(const name of names) {
      if(array&&name==='length') continue
      assert(typeof name==='string'&&name.length<=256&&!dangerous.includes(name),'invalid or unsafe key')
      const d=Object.getOwnPropertyDescriptor(v,name)!
      assert(d.enumerable&&Object.hasOwn(d,'value'),'only enumerable data fields are allowed')
      if(array) {
        assert(name===String(list.length),'use dense arrays without extra keys')
        list.push(visit(d.value,depth+1))
      } else clean[name]=visit(d.value,depth+1)
    }
    assert(!array||list.length===v.length,'sparse array')
    return array?list:clean
  }
  return visit(value,0)
}
export function cleanMemory(value:unknown):Memory {
  const clean=jsonCopy(value,1024)
  record(clean)
  assert(bytes(JSON.stringify(clean))<=2048,'memory exceeds 2048 UTF-8 bytes')
  return clean
}
function entities(list:unknown):Entity[] {
  assert(Array.isArray(list)&&list.length<=256,'expected at most 256 visible entities')
  return list.map(row=>{
    record(row)
    return {id:string(row.id),name:string(row.name,256),kind:string(row.kind),
      x:integer(row.x,-1000000),y:integer(row.y,-1000000),distance:number(row.distance,0,1e9)}
  })
}
export function cleanInput(raw:unknown):Input {
  const v=jsonCopy(raw,6000)
  record(v)
  const reason=oneOf(v.reason,['start','done','failed','noticed'] as const)
  const input:Input={id:string(v.id),name:string(v.name,256),x:integer(v.x,-1000000),y:integer(v.y,-1000000),
    facing:oneOf(v.facing,directions),home:string(v.home),work:string(v.work),
    day:integer(v.day),hour:integer(v.hour,0,23),minute:integer(v.minute,0,59),
    seed:integer(v.seed??1,0,4294967295),reason,places:entities(v.places),people:entities(v.people),memory:cleanMemory(v.memory)}
  if(reason==='noticed') {
    const n=v.notice
    record(n)
    input.notice={kind:oneOf(n.kind,['party','person','noise','fight'] as const),x:integer(n.x,-1000000),y:integer(n.y,-1000000),
      ...(n.who!==undefined?{who:string(n.who)}:{})}
  }
  if(reason==='failed') {
    const f=v.failure
    record(f)
    input.failure={code:string(f.code),action:action(f.action,input,true)}
  }
  assert(bytes(JSON.stringify(input))<=65536,'NPC view exceeds 64 KB')
  return input
}
function action(value:unknown,input:Input,history=false):Action {
  record(value)
  const type=value.type
  function known(v:unknown,which:'places'|'people') {
    const id=string(v)
    assert(history||input[which].some(t=>t.id===id),JSON.stringify(id.slice(0,50))+
      ' is unknown. Available '+which+': '+input[which].slice(0,12).map(t=>t.id.slice(0,32)).join(', '))
    return id
  }
  switch(type) {
    case 'wait':
      exact(value,['type','seconds'])
      return {type,seconds:number(value.seconds,1,600)}
    case 'walk':
      exact(value,['type','to','pace'])
      return {type,to:typeof value.to==='string'?known(value.to,'places'):point(value.to),pace:oneOf(value.pace,paces)}
    case 'use':
      exact(value,['type','place','seconds'])
      return {type,place:known(value.place,'places'),seconds:number(value.seconds,1,600)}
    case 'face': {
      exact(value,['type','target'])
      const v=value.target
      if(typeof v!=='string') return {type,target:point(v)}
      if(directions.some(d=>v===d)||input.people.some(p=>p.id===v)) return {type,target:v}
      return {type,target:known(v,'places')}
    }
    case 'say': {
      exact(value,['type','text'])
      const text=cleanText(string(value.text,512))
      assert(text.length&&[...text].length<=80,'say text must be 1–80 characters on one line')
      return {type,text}
    }
    case 'emote':
      exact(value,['type','name'])
      return {type,name:oneOf(value.name,emotes)}
    case 'follow':
      exact(value,['type','person','seconds'])
      return {type,person:known(value.person,'people'),seconds:number(value.seconds,1,120)}
    default: throw new Error('unknown action. Use walk, wait, face, use, say, emote or follow.')
  }
}
export function decode(value:string,input:Input):Result {
  if(value.length>32768) return fault('too_big','Return a smaller plan and memory.')
  let label='return value'
  try {
    const packet:unknown=JSON.parse(value)
    record(packet)
    if(typeof packet.issue==='string') return fault(packet.issue==='memory'?'bad_memory':'bad_action',string(packet.message,320))
    exact(packet,['actions','memory'])
    const {actions}=packet
    const list=Array.isArray(actions)?actions:[actions]
    assert(list.length<=8,'return at most 8 actions')
    const checked=actions===null&&input.reason==='noticed'?null:list.map((a,i)=>{
      label='action '+(i+1)+(a&&typeof a.type==='string'?' '+a.type.slice(0,14)+'()':'')
      return action(a,input)
    })
    label='memory'
    return {ok:true,actions:checked,memory:cleanMemory(packet.memory)}
  } catch(e) {
    return fault(label==='memory'?'bad_memory':'bad_action',label+': '+(e instanceof Error?e.message:'expected JSON'))
  }
}
