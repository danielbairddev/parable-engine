import { createServer, type ServerResponse } from 'node:http'
import { mkdirSync, writeFileSync, readFileSync, renameSync, realpathSync, existsSync, lstatSync } from 'node:fs'
import { resolve, dirname, relative, join, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import type { Table } from './table'
import { encode, split, type Health, type Parts } from './patch'
import { VERSION } from './version'

export function workspace(root:string,reload:()=>void):NonNullable<Table['source']>{
  const git=(args:string[])=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  const pathFor=(file:string)=>{
    const path=resolve(root,file),scope=relative(root,path).split(sep)[0]
    if(!['game','rules-engine','npc-scripts','art','.opencode'].includes(scope))throw Error('Expected a project source path')
    let p=path
    while(!existsSync(p)){
      if(dirname(p)===p)throw Error('Missing root')
      p=dirname(p)
    }
    if(realpathSync(p)!==p || relative(root,path).split(sep).includes('.git'))throw Error('Use a real workspace file')
    return path
  }
  return cmd=>{
    switch(cmd.op){
      case 'read':return readFileSync(pathFor(cmd.path),'utf8')
      case 'write':{
        const file=pathFor(cmd.path)
        mkdirSync(dirname(file),{recursive:true})
        const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp'
        writeFileSync(temp,cmd.text,{flag:'wx',mode:existsSync(file)?lstatSync(file).mode:0o644})
        renameSync(temp,file)
        break
      }
      case 'commit':{
        const paths=cmd.paths.map(file=>relative(root,pathFor(file)))
        if(paths.some(path=>!lstatSync(join(root,path)).isFile()))throw Error('List individual source files')
        if(!paths.length)throw Error('List the edited files')
        git(['add','--',...paths])
        git(['commit','--only','-m',cmd.message,'--',...paths])
        return git(['rev-parse','HEAD']).trim()
      }
      case 'revert':{
        if(!/^[a-f0-9]{7,40}$/.test(cmd.hash))throw Error('Expected a commit id')
        const files=git(['diff-tree','--no-commit-id','--name-only','-r','-z',cmd.hash]).split('\0').filter(Boolean)
        files.forEach(pathFor)
        if(!files.length || git(['status','--porcelain','--untracked-files=no']))throw Error('Revert a project commit from a clean tree')
        return git(['revert','--no-edit',cmd.hash])
      }
      case 'reload':setImmediate(reload);return 'Restart requested'
    }
  }
}

export function serve(table:Table, token:string) {
  const players=new Set<ServerResponse>()
  /** What every page has now, and the pages that fell behind and need all of it again. */
  let sent:Parts|undefined
  const behind=new Set<ServerResponse>()
  const sockets=new Set<ServerResponse>()
  const server=createServer(async(req,res)=>{
    const finish=(status:number,data:unknown)=>{
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(data))
    }
    try{
      const url=new URL(req.url!,'http://localhost')
      const player=url.pathname.startsWith('/play/')
      if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host??''))return finish(403,'Local table only')
      if(!player && req.headers.authorization!=='Bearer '+token)return finish(403,'DM credential required')
      const path=url.pathname
      if(req.method==='GET' && path==='/dm/state')return finish(200,table.snapshot())
      if(req.method==='GET' && (path==='/play/events'||path==='/play/watch'||path==='/dm/events')){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'})
        res.flushHeaders()
        sockets.add(res)
        const write=(e:typeof table.events[number])=>res.write('id: '+e.seq+'\ndata: '+JSON.stringify(e)+'\n\n')
        res.on('close',()=>{players.delete(res);behind.delete(res);sockets.delete(res);table.listeners.delete(write)})
        if(path==='/play/events'){
          const alone=!players.size
          if(alone||!sent)sent=split(table.frame())
          players.add(res)
          res.write('data: '+encode(sent,undefined,alone?table.pulse():undefined)+'\n\n')
        } else {
          const start=path==='/play/watch'?Math.max(0,table.seq-350):table.seq
          const since=Number(req.headers['last-event-id']??url.searchParams.get('since')??start)
          if(Number.isSafeInteger(since)&&since>=0){
            for(const event of table.since(since))write(event)
          }
          table.listeners.add(write)
        }
        return
      }
      const picture=req.method==='GET'&&/^\/play\/art\/([a-z0-9_]+)\.png$/.exec(path)
      if(picture){
        const data=table.pictures?.read(picture[1])
        if(!data)return finish(404,'No such picture')
        res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'})
        return res.end(data)
      }
      if(req.method!=='POST'||!['/dm/commands','/play/commands'].includes(path))return finish(404,'No route')
      if(req.headers['content-type']!=='application/json')return finish(415,'Use application/json')
      const chunks:Buffer[]=[]
      for await(const chunk of req)chunks.push(chunk)
      const input=JSON.parse(Buffer.concat(chunks).toString())
      const results=table.dispatch(input,player)
      finish(200,{v:VERSION,seq:table.seq,results})
    } catch(e){finish(400,{error:{code:'BAD_REQUEST',message:String(e)}})}
  })
  function broadcast(host?:Health){
    if(!players.size)return
    const now=split(table.frame()),pulse={...table.pulse(),host}
    const line='data: '+encode(now,sent,pulse)+'\n\n'
    sent=now
    let all:string|undefined
    for(const client of players){
      if(client.writableNeedDrain){behind.add(client);continue}
      if(behind.delete(client))client.write(all??='data: '+encode(now,undefined,pulse)+'\n\n')
      else client.write(line)
    }
  }
  function close(){
    for(const socket of sockets)socket.end()
    server.close()
    server.closeIdleConnections()
  }
  return {server,close,broadcast}
}
