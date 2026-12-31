import type {Input} from './types'
export function prelude(input:Input) {
  const {seed=1,...me}=input
  return String.raw`
  (function () {
    "use strict"
    const parse=JSON.parse,stringify=JSON.stringify
    const proto=Object.getPrototypeOf,keys=Reflect.ownKeys,isArray=Array.isArray
    const objProto=Object.prototype,arrProto=Array.prototype,own=Object.hasOwn
    const finite=Number.isFinite,same=Object.is,syntax=SyntaxError.prototype,max=Math.max
    const helpers={
      walk:(to,pace='walk')=>({type:'walk',to,pace}),
      wait:seconds=>({type:'wait',seconds}),
      face:target=>({type:'face',target}),
      use:(place,seconds)=>({type:'use',place,seconds}),
      say:text=>({type:'say',text}),
      emote:name=>({type:'emote',name}),
      follow:(person,seconds)=>({type:'follow',person,seconds})
    }
    for(const name of Object.keys(helpers)) Object.defineProperty(globalThis,name,{value:Object.freeze(helpers[name])})
    const me=parse(${JSON.stringify(JSON.stringify(me))})
    let state=${seed>>>0}
    const imul=Math.imul
    Math.random=()=>{
      state=(state+0x6d2b79f5)|0
      let x=imul(state^(state>>>15),state|1)
      x^=x+imul(x^(x>>>7),x|61)
      return ((x^(x>>>14))>>>0)/4294967296
    }
    for(const key of ['Proxy','Date','WeakRef','FinalizationRegistry','Atomics','SharedArrayBuffer','eval','Function'])
      delete globalThis[key]
    for(const f of [function(){},async function(){},function*(){},async function*(){}])
      Object.defineProperty(Object.getPrototypeOf(f),'constructor',{value:undefined,writable:false,configurable:false})
    const desc=Object.getOwnPropertyDescriptor
    const slice=FunctionPrototypeBind(String.prototype.slice)
    const match=FunctionPrototypeBind(String.prototype.match)
    function FunctionPrototypeBind(fn) {return fn.call.bind(fn)}
    function report(e) {
      if(typeof e==='string') return slice(e,0,220)
      if(!e||typeof e!=='object') return 'Routine threw a non-error value.'
      const stack=desc(e,'stack')?.value
      const message=desc(e,'message')?.value
      const line=typeof stack==='string'&&match(slice(stack,0,512),/npc\.js:(\d+)/)
      const prefix=proto(e)===syntax?'SyntaxError: ':''
      return (line?'line '+max(1,+line[1]-1)+': ':'')+prefix+
        (typeof message==='string'?slice(message,0,240):'Routine threw an exception.')
    }
    for(const o of [Object,Array,JSON,Math,Reflect,Number,String,RegExp,Error,SyntaxError,
      Object.prototype,Array.prototype,String.prototype,RegExp.prototype,Error.prototype,
      Object.getPrototypeOf(function(){})]) Object.freeze(o)
    Object.defineProperty(globalThis,'constructor',{value:undefined})
    for(const name of ['JSON','Object','Array','Math','Reflect','Number','String','Error','RegExp','SyntaxError'])
      Object.defineProperty(globalThis,name,{value:globalThis[name],writable:false,configurable:false})
    const primitive=FunctionPrototypeBind(Object.prototype.hasOwnProperty)
    // Reject lossy values before JSON conversion. Use only descriptors and captured intrinsics.
    function bounded(root,limit) {
      let nodes=0,units=0
      function visit(value,depth) {
        if(++nodes>limit||depth>12) return false
        if(value===null||typeof value==='boolean') return true
        if(typeof value==='number') return finite(value)&&!same(value,-0)
        if(typeof value==='string') return (units+=value.length)<=8192
        if(typeof value!=='object') return false
        const array=isArray(value),parent=proto(value)
        if(array?parent!==arrProto:parent!==objProto) return false
        const names=keys(value)
        if(names.length>limit+1) return false
        let count=0
        for(let i=0;i<names.length;i++) {
          const key=names[i]
          if(array&&key==='length') continue
          if(typeof key!=='string'||key.length>256||key==='__proto__'||key==='constructor'||key==='prototype'||key==='toJSON') return false
          if(array&&key!==''+count++) return false
          const field=desc(value,key)
          if(!field.enumerable||!primitive(field,'value')||!visit(field.value,depth+1)) return false
        }
        return !array||count===desc(value,'length').value
      }
      return visit(root,0)
    }
    return {report,invoke(next){
      const result=next(me)
      if(!bounded(result,128))
        return '{"issue":"action","message":"Return small plain actions without accessors, custom keys, cycles or non-finite values."}'
      const memory=desc(me,'memory')
      if(!memory||!primitive(memory,'value')||!memory.value||typeof memory.value!=='object'||
        isArray(memory.value)||!bounded(memory.value,1024))
        return '{"issue":"memory","message":"me.memory must be a plain JSON object with finite values and depth at most 12."}'
      const encoded=stringify(memory.value)
      if(encoded.length>2048) return '{"issue":"memory","message":"Reduce me.memory to 2048 UTF-8 bytes."}'
      return stringify({actions:result,memory:memory.value})
    }}
  })()`
}
