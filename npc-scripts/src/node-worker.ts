import {parentPort} from 'node:worker_threads'
import {boot} from './sandbox'

const port = parentPort!
void boot(handler=>{port.on('message',handler)},reply=>port.postMessage(reply))
