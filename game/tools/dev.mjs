import { spawn } from 'node:child_process'
import { watch } from 'node:fs'
import { createServer } from 'vite'

const client=await createServer({configFile:'vite.config.mts'})
let child,stopping=false,change,broken=false
function launch(){
  child=spawn(process.execPath,['node_modules/vite-node/vite-node.mjs','--config','vite.config.mts','tools/host.ts'],{stdio:'inherit'})
  child.on('exit',code=>{
    child=null
    if(stopping)return
    if(code===75)launch()
    else {broken=true;console.error('Host exited. Edit source or restore the last working commit to restart.')}
  })
}
const watchers=['host','src','../rules-engine/src','../npc-scripts/src','tools'].map(dir=>watch(dir,{recursive:true},(_,file)=>{
  if(!file?.endsWith('.ts')||file==='main.ts'||file==='ui.ts')return
  clearTimeout(change)
  change=setTimeout(()=>{
    if(child)child.kill('SIGHUP')
    else if(broken){broken=false;launch()}
  },450)
}))
async function shutdown(){
  stopping=true
  clearTimeout(change)
  for(const w of watchers)w.close()
  child?.kill('SIGTERM')
  await client.close()
}
process.on('SIGTERM',shutdown)
process.on('SIGINT',shutdown)
launch()
await client.listen()
client.printUrls()

