/** What passes between the people at the table and whoever runs it: the owner's orders, objections to a plan, and pauses. */
import { HELP } from '../src/admin'
import type { Activity } from './protocol'

/** Something the owner of the game wants done, in their own words. */
export interface Wish { id:number; text:string; /** What a short command of the same name answered. */ tried?:string }
/** The dungeon master objects to a plan. "warn" asks whether they are sure, "no" says it can't work. */
export interface Dispute { plan:string; firm:'warn'|'no'; said:{who:'dm'|'player'; text:string}[] }
export interface Held { text:string; until:number }

/** Without a word from the dungeon master for this long, nobody is there. Its program reports every ten seconds. */
const AWAY=25_000, OPEN=120_000, LONGEST=120
export class Desk {
  wishes:Wish[]=[]
  /** What the admin page shows. */
  lines:string[]=[]
  dispute?:Dispute
  held?:Held
  private answered?:Dispute
  private asked=0
  private seen=0
  private phase:Activity['phase']='offline'
  private count=0
  /** What the dungeon master is busy with. `hear` means that somebody spoke, and it is about to answer. */
  private job?:{task:NonNullable<Activity['task']>|'hear';about?:string;road?:string;since:number}

  save(){return {wishes:this.wishes,lines:this.lines,count:this.count}}
  restore(s?:ReturnType<Desk['save']>){if(s){this.wishes=s.wishes;this.lines=s.lines;this.count=s.count}}

  /** Any sign of life from the dungeon master. */
  hear(phase?:Activity['phase'],a?:Activity){
    if(phase==='turn')this.job={task:a?.task??'muse',about:a?.about,road:a?.road,since:this.job?.task==='hear'&&a?.task==='answer'?this.job.since:Date.now()}
    // Words that came in meanwhile still wait for an answer.
    else if(phase==='watching'&&this.job?.task!=='hear'||phase==='offline'||phase==='error')this.job=undefined
    this.seen=phase==='offline'?0:Date.now()
    if(phase&&phase!=='heartbeat')this.phase=phase
    else if(this.phase==='offline')this.phase='watching'
  }
  /** Somebody at the table said something to the dungeon master. */
  heard(){if(this.master!=='off'&&this.job?.task!=='answer')this.job={task:'hear',since:Date.now()}}
  get master():'off'|'on'|'busy'|'error'{
    if(Date.now()-this.seen>AWAY)return 'off'
    return this.phase==='error'?'error':['turn','tool','note'].includes(this.phase)?'busy':'on'
  }
  print(...text:string[]){this.lines.push(...text);this.lines.splice(0,this.lines.length-40)}
  wish(text:string,tried?:string){
    const wish:Wish={id:++this.count,text,...(tried?{tried}:{})}
    this.wishes.push(wish)
    return wish
  }
  fulfil(id:number){
    const i=this.wishes.findIndex(w=>w.id===id)
    if(i<0)throw new Error('No open order '+id)
    return this.wishes.splice(i,1)[0]
  }

  object(firm:'warn'|'no',text:string,plan:string){
    // An objection to the answer they just gave carries on the same discussion.
    const old=this.answered
    this.answered=undefined
    this.asked=Date.now()
    this.dispute={plan:old?.plan??plan,firm,said:[...(old?.said??[]),{who:'dm',text}]}
  }
  /** The player answers, which closes the objection. The dungeon master may object again. */
  answer(text:string):Dispute|undefined{
    const d=this.dispute
    this.dispute=undefined
    this.answered=d&&{...d,said:[...d.said,{who:'player',text}]}
    return this.answered
  }
  drop(){this.dispute=this.answered=undefined}
  hold(text:string,seconds=45){this.held={text,until:Date.now()+1000*Math.max(1,Math.min(LONGEST,seconds))}}
  /** Nobody waits for an answer or a pause for ever. Returns true if a pause just ran out. */
  tick(){
    if(this.dispute&&Date.now()-this.asked>OPEN)this.drop()
    if(!this.held||Date.now()<this.held.until&&this.master!=='off')return false
    this.held=undefined
    return true
  }
  view(){return {master:this.master,dispute:this.dispute,held:this.held?.text,lines:this.lines,wishes:this.wishes.length,
    ...(this.job&&this.master!=='off'&&{job:{task:this.job.task,about:this.job.about,road:this.job.road,secs:Math.floor((Date.now()-this.job.since)/1000)}})}}
}

/** Whether words that start like a short command really are one, and not an order such as "give everyone a hat". */
export function exact(words:string){
  const w=words.split(/\s+/),rule=HELP.find(([c])=>c.split(' ')[0]===w[0].toLowerCase())
  return !!rule&&(/words/.test(rule[0])||w.length<=rule[0].split(' ').length+1)
}
