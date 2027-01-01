import type {Input, Result} from './types'
export type Request = { source: string, input?: Input, world?: string, memoryBytes: number, interruptLimit: number }
export type Reply = {type:'ready'} | {type:'result', result:Result, retire:boolean,wasmBytes?:number}
export interface Port {
  send(request:Request):void
  listen(onMessage:(reply:Reply)=>void, failed:()=>void):void
  stop():Promise<void>
}
export type Factory = ()=>Port|Promise<Port>
