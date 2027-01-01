import {DefaultIntrinsics,newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core'
import type {QuickJSWASMModule, QuickJSContext,QuickJSHandle} from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-mjs-release-sync'
import type {Request,Reply} from './protocol'
import {fault} from './types'
import type {Result} from './types'
import {prelude} from './guest'
import {decode} from './validate'

function execute(vm:QuickJSContext,request:Request,interrupted:()=>boolean):Result {
  if(request.world!==undefined) {
    // Bind the serializer before guest code runs. Only JSON crosses the worker boundary.
    const program = `((encode, world) => {
      "use strict";
      ${request.source}
      const commands=tick(world)
      return encode({commands,memory:world.memory})
    })(JSON.stringify,JSON.parse(${JSON.stringify(request.world)}))`
    const result=vm.evalCode(program,'world.js')
    if(result.error) {
      try {return fault(interrupted()?'too_long':'threw',String(vm.dump(result.error)))}
      finally {result.error.dispose()}
    }
    try {return {ok:true,actions:[],memory:{json:vm.getString(result.value)}}}
    finally {result.value.dispose()}
  }
  const setup=vm.evalCode(prelude(request.input!),'bootstrap.js')
  if(setup.error) {
    setup.error.dispose()
    return fault('crashed','Could not initialize the isolated context.')
  }
  const tools=setup.value
  const report=vm.getProp(tools,'report'),invoke=vm.getProp(tools,'invoke')
  tools.dispose()
  function error(handle:QuickJSHandle,compiling=false):Result {
    try {
      if(interrupted()) return fault('too_long','Instruction budget exhausted. Bound every loop and recursion.')
      const described=vm.callFunction(report,vm.undefined,handle)
      if(described.error) {
        described.error.dispose()
        return fault('out_of_memory','Cannot inspect the exception. Reduce memory or stack use.')
      }
      try {
        const msg=vm.getString(described.value)
        if(/out of memory|allocation failed/i.test(msg)) return fault('out_of_memory',msg)
        if(/stack overflow|recursion/i.test(msg)) return fault('stack',msg)
        return fault(compiling&&/syntaxerror/i.test(msg)?'syntax':'threw',msg)
      } finally {described.value.dispose()}
    } finally {handle.dispose()}
  }
  try {
    const compiled=vm.evalCode('"use strict";\n'+request.source,'npc.js',{type:'global'})
    if(compiled.error) return error(compiled.error,true)
    compiled.value.dispose()
    const next=vm.evalCode('typeof next === "function" ? next : undefined','entry.js')
    if(next.error) return error(next.error)
    try {
      if(vm.typeof(next.value)!=='function') return fault('no_next','Define function next(me) { return wait(5) }')
      const answer=vm.callFunction(invoke,vm.undefined,next.value)
      if(answer.error) return error(answer.error)
      try {
        if(interrupted()) return fault('too_long','Instruction limit exceeded. Reduce loop iterations.')
        if(vm.typeof(answer.value)!=='string') return fault('bad_action','Expected a JSON action.')
        return decode(vm.getString(answer.value),request.input!)
      } finally {answer.value.dispose()}
    } finally {next.value.dispose()}
  } finally {invoke.dispose();report.dispose()}
}
function run(module:QuickJSWASMModule,request:Request):Result {
  const runtime=module.newRuntime()
  try {
    runtime.setMemoryLimit(request.memoryBytes)
    runtime.setMaxStackSize(64*1024)
    let calls=0
    const interrupted=()=>calls>=request.interruptLimit
    runtime.setInterruptHandler(()=>{calls++;return interrupted()})
    const vm=runtime.newContext({intrinsics:{...DefaultIntrinsics,Date:false,Proxy:false,TypedArrays:false}})
    try {return execute(vm,request,interrupted)}
    finally {vm.dispose()}
  } finally {runtime.dispose()}
}
export async function boot(listen:(handle:(req:Request)=>void)=>void,send:(reply:Reply)=>void) {
  const module=await newQuickJSWASMModuleFromVariant(variant)
  // Read only the backing store size after disposal. Older WASM builds may omit this API.
  let heap:ReturnType<typeof module.getWasmMemory>|undefined
  try {heap=module.getWasmMemory()} catch { /* Optional diagnostic. */ }
  listen(request=>{
    try {
      const result=run(module,request)
      send({type:'result',result,...(heap?{wasmBytes:heap.buffer.byteLength}:{}),retire:!result.ok&&result.code==='out_of_memory'})
    } catch {
      // A WASM trap may leave the whole module unusable. Retire it before accepting more work.
      send({type:'result',result:fault('crashed','QuickJS terminated unexpectedly. Reduce recursion and allocation.'),retire:true})
    }
  })
  send({type:'ready'})
}
