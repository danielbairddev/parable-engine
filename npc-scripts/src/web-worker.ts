import {boot} from './sandbox'
import type {Request,Reply} from './protocol'
const scope = globalThis as unknown as {
  onmessage: (event: {data:Request})=>void
  postMessage(reply:Reply):void
}
void boot(handler=>{scope.onmessage=e=>handler(e.data)},reply=>scope.postMessage(reply))
