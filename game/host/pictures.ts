import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { drawn, type Wanted } from '../src/pictures'

/**
 * One picture somebody asked for. Every picture is provisional, and may be asked for again in a better version,
 * until the owner calls it final. `better` says what should be better, and `was` when the one it replaces was made.
 */
export type Entry=Wanted&{asked:string;done?:boolean;better?:string;was?:number;final?:boolean}
export type Standing='stand-in'|'provisional'|'being redrawn'|'final'

/** Pictures the story asked for, and those that were drawn since. They show up in the running game. */
export class Pictures {
  /** Every finished picture, and when it was last changed. */
  ready:Record<string,number>={}
  list:Entry[]=[]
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
  /** Asks for a better version of a picture that is there already. The old one stays until the new one comes. */
  again(w:Wanted,better:string){
    const old=this.list.find(x=>x.name===w.name&&x.kind===w.kind),entry=old??{...w,asked:''}
    if(!old)this.list.push(entry)
    Object.assign(entry,{better,was:this.made(w.name),asked:new Date().toISOString(),done:false})
    delete entry.final
    this.save()
  }
  /** The owner is happy with it. Nobody draws it again, unless the owner asks. */
  settle(w:Wanted){
    let e=this.list.find(x=>x.name===w.name&&x.kind===w.kind)
    if(!e)this.list.push(e={...w,asked:new Date().toISOString()})
    Object.assign(e,{final:true,done:true})
    delete e.better
    delete e.was
    this.save()
  }
  /** What is known about a picture. Things the game draws by itself are stand-ins too. */
  standing(name:string):Standing{
    const e=this.list.find(x=>x.name===name)
    return e?.final?'final':e?.better&&!e.done?'being redrawn':this.made(name)||drawn(name)||drawn(name+'_down')?'provisional':'stand-in'
  }
  /** How things are, in a few lines. */
  summary(){
    const redo=this.list.filter(w=>w.better&&!w.done),open=this.list.filter(w=>!w.done&&!w.better),final=this.list.filter(w=>w.final),names=(l:Entry[])=>l.slice(0,12).map(w=>w.title||w.name).join(', ')+(l.length>12?` and ${l.length-12} more`:'')
    return ['Every picture is provisional until you call it final.',`Final: ${final.length?names(final):'none yet'}.`,`Being redrawn: ${redo.length?redo.map(w=>`${w.title||w.name} (${w.better})`).join(', '):'none'}.`,`Still a stand-in, and asked for: ${open.length?names(open):'none'}.`].join('\n')
  }
  /** When the newest picture of it was made, or 0 if it came with the game or isn't there. */
  private made(name:string){return Math.max(0,...Object.entries(this.ready).filter(([n])=>n===name||/^_(down|up|left|right)$/.test(n.slice(name.length))&&n.startsWith(name)).map(([,at])=>at))}
  private has(name:string){return this.made(name)>0}
  private finished(w:Entry){return !!w.final||this.made(w.name)>(w.was??0)}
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
    for(const w of this.list)if(!!w.done!==this.finished(w)){w.done=this.finished(w);news=true}
    if(news)this.save()
  }
  /** Only names from the list of finished pictures reach the disk. */
  read(name:string){return Object.hasOwn(this.ready,name)?readFileSync(join(this.dir,name+'.png')):null}
  private save(){
    writeFileSync(this.file+'.tmp',JSON.stringify(this.list,null,1)+'\n')
    renameSync(this.file+'.tmp',this.file)
  }
}
