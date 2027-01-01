/** The host says where everybody is a few dozen times a second. This fills in the steps between, so nobody moves in jerks. */
import type { Unit } from './world'

/** Further than this in one update is a jump, such as taking the stairs, and not a walk. */
const JUMP=1.5
type Trip={shown:Unit;from:{x:number;y:number;walked:number};to:{x:number;y:number;walked:number}}
export class Smooth {
  private trips=new Map<string,Trip>(); private next=new Map<string,Trip>(); private at=0; private span=50; private effects:{shown:{age:number;life:number};age:number}[]=[]
  /** Call once for each update, before the lists. `now` is in milliseconds. */
  begin(now:number){
    if(this.at)this.span+=(Math.max(16,Math.min(120,now-this.at))-this.span)*.15
    this.at=now;this.trips=this.next;this.next=new Map()
  }
  /** Copies of these people, which start where they are on screen now. */
  people<T extends Unit>(list:T[]):T[]{
    return list.map(u=>{
      const was=this.trips.get(u.id)?.shown, to={x:u.x,y:u.y,walked:u.walked}, near=was&&Math.hypot(was.x-u.x,was.y-u.y)<JUMP
      const from=near?{x:was.x,y:was.y,walked:Math.min(was.walked,u.walked)}:to, shown={...u,...from}
      this.next.set(u.id,{shown,from,to})
      return shown
    })
  }
  fx<T extends {age:number;life:number}>(list:T[]):T[]{
    const shown=list.map(f=>({...f})); this.effects=shown.map(f=>({shown:f,age:f.age})); return shown
  }
  /** Moves everything on to this moment. */
  move(now:number){
    const k=Math.max(0,Math.min(1,(now-this.at)/this.span))
    for(const {shown,from,to} of this.next.values()){
      shown.x=from.x+(to.x-from.x)*k; shown.y=from.y+(to.y-from.y)*k; shown.walked=from.walked+(to.walked-from.walked)*k
    }
    const more=Math.max(0,Math.min(.15,(now-this.at)/1000))
    for(const f of this.effects)f.shown.age=Math.min(f.shown.life,f.age+more)
  }
}
