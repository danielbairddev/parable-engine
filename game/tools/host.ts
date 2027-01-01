import { readdirSync } from 'node:fs'
import { mkdirSync, existsSync, writeFileSync, readFileSync, renameSync, realpathSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { Table } from '../host/table'
import { serve,workspace } from '../host/http'
import { Pictures } from '../host/pictures'
import { Library } from '../host/library'
import { wants } from '../src/library'
import { taproom } from '../host/taproom'
import type { Maker } from '../host/protocol'

const local=join(process.cwd(),'local')
mkdirSync(local,{recursive:true,mode:0o700})
const found=import.meta.glob('../src/campaign/story.ts',{eager:true}) as Record<string,Record<string,Maker>>
const campaign=Object.values(Object.values(found)[0]??{}).find(x=>typeof x==='function')
const make=process.env.PARABLE_SAMPLE==='1'||!campaign?taproom:campaign
const pictures=new Pictures(process.env.PARABLE_PICTURES??join(process.cwd(),'../art/wanted'))
const library=new Library(join(process.cwd(),'library'),join(process.env.PARABLE_LOCAL??join(process.cwd(),'local'),'library'))
// Everything that could turn up gets its picture in good time, even if nobody ever goes there.
for(const w of wants(library.list))pictures.want(w)
const save=join(local,make===taproom?'sample.json':'campaign.json')
const checkpoint=()=>JSON.parse(readFileSync(save,'utf8'))
const table=new Table(make,existsSync(save)?checkpoint():undefined)
table.pictures=pictures
table.game.town.unseen.forEach(w=>pictures.want(w))
const looking=setInterval(()=>{try{pictures.scan()}catch(e){console.error(e)}},2000)
// Index whole sealed segments. Reload can replay to a lagging subscriber or a long-running law.
const directory=save+'.events'
mkdirSync(directory,{recursive:true,mode:0o700})
const history=readdirSync(directory).filter(f=>/^\d+\.json$/.test(f)).map(f=>parseInt(f,10))
  .filter(n=>n<=table.seq-table.events.length).sort((a,b)=>a-b)
table.archive=function*(cursor){
  for(const end of history)if(end>cursor){
    const segment=JSON.parse(readFileSync(join(directory,end+'.json'),'utf8'))
    for(const event of segment)if(event.seq>cursor)yield event
  }
}
const token=randomBytes(32).toString('hex')
const http=serve(table,token)
const port=Number(process.env.PARABLE_PORT??5200)
let stopping=false,written=0,saving=0
function persist(){
  const from=performance.now()
  // Writing holds up the game, so old events move out of the save before it gets big.
  if(table.events.length>=4096||written>1_000_000&&table.events.length){
    const end=table.seq
    const path=join(directory,end+'.json')
    writeFileSync(path+'.tmp',JSON.stringify(table.events),{mode:0o600})
    renameSync(path+'.tmp',path)
    history.push(end)
    table.events.length=0
  }
  const text=JSON.stringify(table.save())
  written=text.length
  writeFileSync(save+'.tmp',text,{mode:0o600})
  renameSync(save+'.tmp',save)
  saving=performance.now()-from
}
async function stop(code:number){
  if(stopping)return
  stopping=true
  clearInterval(ticks)
  clearInterval(saves)
  clearInterval(looking)
  http.close()
  persist()
  await table.dispose()
  process.exit(code)
}
table.library=library
table.source=workspace(realpathSync('..'),()=>void stop(75))
let last=performance.now(),spent:number[]=[],told=last
const ticks=setInterval(()=>{
  try{
    const now=performance.now()
    table.step(Math.min(.1,(now-last)/1000))
    last=now
    const report=now-told>1000&&spent.length?{tick:spent.reduce((a,b)=>a+b)/spent.length,worst:Math.max(...spent),save:saving,saveKB:written/1024}:undefined
    if(report){told=now;spent=[]}
    http.broadcast(report)
    spent.push(performance.now()-now)
  } catch(e){console.error(e);void stop(1)}
},33)
const saves=setInterval(()=>{if(!table.game.scene&&!table.game.acting)persist()},5000)
process.on('SIGTERM',()=>void stop(0))
process.on('SIGINT',()=>void stop(0))
process.on('SIGHUP',()=>void stop(75))
http.server.listen(port,'127.0.0.1',()=>{
  writeFileSync(join(local,'table.json'),JSON.stringify({port,token}),{mode:0o600})
  console.log('Serving '+table.game.story.title+' on 127.0.0.1:'+port)
})

