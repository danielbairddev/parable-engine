import type {Port,Reply} from './protocol'
declare const Worker: new (url:URL, options:{type:'module'})=>{
  onmessage:(event:{data:Reply})=>void
  onerror:()=>void
  onmessageerror:()=>void
  postMessage(data:unknown):void
  terminate():void
}
export function browserWorker():Port {
  const worker = new Worker(new URL('./web-worker.ts',import.meta.url), {type:'module'})
  return {
    send(request) { worker.postMessage(request) },
    listen(receive,fail) {
      worker.onmessage = (e:{data:Reply})=>receive(e.data)
      worker.onerror = fail
      worker.onmessageerror = fail
    },
    async stop() { worker.terminate() }
  }
}
