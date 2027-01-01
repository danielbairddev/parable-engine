import {cleanInput} from './validate'
import {browserWorker} from './browser'
import type {Factory,Port,Reply,Request} from './protocol'
import {fault} from './types'
import type {Options,Input,Runner,Result} from './types'

type Ticket={request:Request, settle:(result:Result)=>void}
const closed=fault('crashed','Runner disposed. Create a new runner before submitting work.')
const crash=fault('crashed','The sandbox worker stopped. Simplify this routine.')
const encoder=new TextEncoder()
function limit(n:number|undefined,fallback:number,min=1,max=60000) {
  return Number.isSafeInteger(n)&&n!>=min&&n!<=max?n!:fallback
}

export class ScriptRunner implements Runner {
  private readonly options:Required<Options>
  private readonly queue:Ticket[]=[]
  private running:Ticket|undefined
  private worker:Port|undefined
  private timer:ReturnType<typeof setTimeout>|undefined
  private startup:Promise<void>|undefined
  private stopped=false
  private ready=false
  private stopping=new Set<Promise<void>>()
  readonly stats={runs:0,peakQueue:0,restarts:0,readyWorkers:0,wasmBytes:0}
  constructor(options:Options={},private readonly create:Factory=browserWorker) {
    this.options={
      timeoutMs:limit(options.timeoutMs,250),queueLimit:limit(options.queueLimit,128,1,2048),
      memoryBytes:limit(options.memoryBytes,4*1024*1024,512*1024,16*1024*1024),
      interruptLimit:limit(options.interruptLimit,150,1,100000),startupMs:limit(options.startupMs,5000)
    }
  }
  get queued() { return this.queue.length }
  get busy() { return !!this.running }
  run(source:string,input:Input):Promise<Result> {
    if(this.stopped) return Promise.resolve({...closed})
    if(typeof source!=='string'||source.length>8192||encoder.encode(source).length>8192)
      return Promise.resolve(fault('too_big','Source must be at most 8192 UTF-8 bytes.'))
    if(this.queue.length>=this.options.queueLimit)
      return Promise.resolve(fault('too_big','Worker queue is full. Retry on a later tick.'))
    try {
      const {memoryBytes,interruptLimit}=this.options
      const request={source,input:cleanInput(input),memoryBytes,interruptLimit}
      return this.enqueue(request)
    } catch(e) {return Promise.resolve(fault('bad_memory',e instanceof Error?e.message:'Input must be plain JSON.'))}
  }

  /** Game behaviors return JSON directly, without passing through the resident action grammar. */
  async world(source:string, view:unknown):Promise<unknown> {
    if(this.stopped) throw new Error(closed.message)
    const {memoryBytes,interruptLimit}=this.options
    const result=await this.enqueue({source,world:JSON.stringify(view),memoryBytes,interruptLimit})
    if(!result.ok) throw new Error(result.code+': '+result.message)
    return JSON.parse(String(result.memory.json))
  }

  private enqueue(request:Request) {
      return new Promise<Result>(settle=>{
        this.queue.push({request,settle})
        this.stats.peakQueue=Math.max(this.stats.peakQueue,this.queue.length)
        this.pump()
      })
  }
  private clear() {
    if(this.timer!==undefined) clearTimeout(this.timer)
    this.timer=undefined
  }
  private start() {
    if(this.startup||this.worker||this.stopped) return
    this.startup=Promise.resolve().then(()=>this.create()).then(async worker=>{
      if(this.stopped) return worker.stop()
      this.worker=worker
      this.timer=setTimeout(()=>this.lost(worker),this.options.startupMs)
      worker.listen(reply=>this.receive(worker,reply),()=>this.lost(worker))
    }).catch(()=>{
      for(const t of this.queue.splice(0)) t.settle({...crash})
    }).finally(()=>{
      this.startup=undefined
      if(!this.worker&&this.queue.length&&!this.stopped) this.start()
    })
  }
  private pump() {
    if(this.stopped||this.running||!this.queue.length) return
    const worker=this.worker
    if(!worker) return this.start()
    if(!this.ready) return
    this.running=this.queue.shift()!
    this.stats.runs++
    this.timer=setTimeout(()=>this.lost(worker,fault('frozen',
      'Worker deadline exceeded. Avoid large arrays, scans and expensive string operations.')),this.options.timeoutMs)
    try {worker.send(this.running.request)} catch {this.lost(worker)}
  }
  private receive(worker:Port,reply:Reply) {
    if(this.worker!==worker) return
    this.clear()
    if(reply.type==='ready'&&!this.ready) {
      this.ready=true
      this.stats.readyWorkers++
    } else if(reply.type==='result'&&this.running) {
      const ticket=this.running
      this.running=undefined
      this.stats.wasmBytes=reply.wasmBytes??0
      ticket.settle(reply.result)
      if(reply.retire) return this.lost(worker)
    } else return this.lost(worker)
    this.pump()
  }
  private terminate(worker:Port) {
    this.worker=undefined
    this.ready=false
    const stop=worker.stop().catch(()=>{})
    this.stopping.add(stop)
    void stop.then(()=>this.stopping.delete(stop))
  }
  private lost(worker:Port,result:Result=crash) {
    if(this.worker!==worker) return
    this.clear()
    const wasReady=this.ready
    this.terminate(worker)
    this.running?.settle(result)
    this.running=undefined
    if(!wasReady) {
      for(const t of this.queue.splice(0)) t.settle({...crash})
      return
    }
    this.stats.restarts++
    this.start()
  }
  async dispose() {
    this.stopped=true
    this.clear()
    this.running?.settle({...closed})
    this.running=undefined
    for(const ticket of this.queue.splice(0)) ticket.settle({...closed})
    if(this.worker) this.terminate(this.worker)
    await this.startup
    await Promise.all(this.stopping)
  }
}
