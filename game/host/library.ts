import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { wrong, type Form, type Layout } from '../src/library'
import { KINDS_OF_LAND, kindFor, type LandKind } from '../src/land'

/** Places ready to drop in. Those in the shared folder come with the game. Whatever the dungeon master writes is kept in the own folder, for the next game or the next adventure. */
export class Library {
  list:Layout[]=[]
  /** The layout each place of this game is kept in, by the id of the place. */
  private open=new Map<string,Layout>()
  constructor(private shared:string,private own:string){this.scan()}
  /** Reads both folders again. A layout of the own folder replaces a shared one with the same id. */
  scan(){
    const all=new Map<string,Layout>()
    for(const dir of [this.shared,this.own])if(existsSync(dir))for(const f of readdirSync(dir).sort())if(f.endsWith('.json'))try{
      const l=JSON.parse(readFileSync(join(dir,f),'utf8')) as Layout,why=wrong(l)
      if(why)console.error('The layout '+f+' was left out: '+why+'.')
      else all.set(l.id,l)
    }catch(e){console.error('The layout '+f+' could not be read.',(e as Error).message)}
    this.list=[...all.values()]
  }
  /** Keeps what was just built in the open. A place that came out of the library is only kept again once something was added to it. */
  keep(place:string,forms:Form[],start:boolean,copy=false){
    let l=this.open.get(place)
    if(start){
      const land=forms[0],name=String(land.name??place),base=name.toLowerCase().replace(/^(the|an?) /,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,32)||'place'
      let id=base
      for(let n=2;this.list.some(x=>x.id===id);n++)id=base+'_'+n
      const kind=KINDS_OF_LAND.includes(land.kind as LandKind)?land.kind as LandKind:kindFor(name)??'field'
      l={id,name,kind,about:String(land.about??'').slice(0,200)||name,forms:[]}
      this.open.set(place,l)
    }
    if(!l)return
    l.forms.push(...forms)
    if(copy)return
    if(!this.list.includes(l))this.list.push(l)
    mkdirSync(this.own,{recursive:true})
    const file=join(this.own,l.id+'.json')
    writeFileSync(file+'.tmp',JSON.stringify(l,null,1)+'\n')
    renameSync(file+'.tmp',file)
  }
  /** Another game begins, with places of its own. */
  close(){this.open.clear()}
}
