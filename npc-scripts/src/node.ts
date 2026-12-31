/// <reference types="node" />
import {Worker} from 'node:worker_threads'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {ScriptRunner} from './runner'
import type {Port} from './protocol'
import type {Options} from './types'

// Compile only the trusted worker entry and dependencies. NPC text arrives later by message.
async function bundle() {
  const result=await build({
    entryPoints:[fileURLToPath(new URL('./node-worker.ts',import.meta.url))],
    format:'esm',platform:'node',bundle:true,write:false,define:{'import.meta.url':JSON.stringify(import.meta.url)},target:'node20',
    banner:{js:"import {createRequire} from 'node:module';const require=createRequire(process.cwd()+'/package.json');"}
  })
  return new URL('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0]!.contents).toString('base64'))
}
let moduleURL:ReturnType<typeof bundle>|undefined
async function nodeWorker():Promise<Port> {
  const url=await (moduleURL??=bundle())
  const worker=new Worker(url)
  return {
    send(request) { worker.postMessage(request) },
    listen(receive,fail) {
      worker.on('message',receive)
      worker.on('error',fail)
      worker.on('exit',fail)
      worker.on('messageerror',fail)
    },
    async stop() { await worker.terminate() }
  }
}
export class NodeScriptRunner extends ScriptRunner {
  constructor(options:Options={}) { super(options,nodeWorker) }
}
export const createNodeRunner=(options:Options={})=>new NodeScriptRunner(options)
export {NodeScriptRunner as ScriptRunner}
