import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Wanted } from '../src/pictures'

/** Pictures the story asked for, and those that were drawn since. They show up in the running game. */
export class Pictures {
  /** Every finished picture, and when it was last changed. */
  ready:Record<string,number>={}
  list:(Wanted&{asked:string;done?:boolean})[]=[]
  private file:string
  constructor(private dir:string){
    mkdirSync(dir,{recursive:true})
    // The list describes the adventure, so its name keeps it out of Git.
    this.file=join(dir,'list.local.json')
    if(existsSync(this.file))try{this.list=JSON.parse(readFileSync(this.file,'utf8'))}catch(e){
      console.error('The list of wanted pictures could not be read. It was kept as list.local.json.broken.',e)
      renameSync(this.file,this.file+'.broken')
    }
    this.scan()
  }
  want(w:Wanted){
    const old=this.list.find(x=>x.name===w.name&&x.kind===w.kind)
    if(old){
      // Described better the second time, and nobody has drawn it yet.
      if(!old.done&&old.about!==w.about&&!w.about.startsWith('Nothing special')){Object.assign(old,w);this.save()}
      return
    }
    this.list.push({...w,asked:new Date().toISOString(),...(this.has(w.name)&&{done:true})})
    this.save()
  }
  private has(name:string){return Object.keys(this.ready).some(n=>n===name||/^_(down|up|left|right)$/.test(n.slice(name.length))&&n.startsWith(name))}
  /** Looks for new pictures. Called every few seconds. */
  scan(){
    const found:Record<string,number>={}
    for(const f of readdirSync(this.dir))if(/^[a-z0-9_]{1,60}\.png$/.test(f)){
      const {mtimeMs,size}=statSync(join(this.dir,f))
      if(size)found[f.slice(0,-4)]=Math.round(mtimeMs)
    }
    if(JSON.stringify(found)===JSON.stringify(this.ready))return
    this.ready=found
    let news=false
    for(const w of this.list)if(!!w.done!==this.has(w.name)){w.done=this.has(w.name);news=true}
    if(news)this.save()
  }
  /** Only names from the list of finished pictures reach the disk. */
  read(name:string){return Object.hasOwn(this.ready,name)?readFileSync(join(this.dir,name+'.png')):null}
  private save(){
    writeFileSync(this.file+'.tmp',JSON.stringify(this.list,null,1)+'\n')
    renameSync(this.file+'.tmp',this.file)
  }
}
