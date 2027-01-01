import type { Story } from '../src/game'
import { centre } from '../src/world'

// Public smoke campaign. The full campaign is an optional local module.
export function taproom(g: import('../src/game').Game): Story {
  const w=16, h=12
  const rooms=Array.from({length:w*h},(_,i)=>i%w && i%w<w-1 && i>=w && i<w*(h-1)?'bar':null)
  const tiles=Object.fromEntries(rooms.flatMap((room,i)=>room?[]:[[i%w+','+Math.floor(i/w),{wall:true}]]))
  const map:Story['map']={w,h,rooms,names:{bar:'Taproom'},bright:['bar'],floors:rooms.map(()=>'floor'),props:[],lights:[],
    board:{width:w,height:h,light:'bright',tiles,edges:{'v:12,5':{kind:'door',open:true}}}}
  return {
    title:'The Copper Bell',tagline:'The last inn before the pass.',
    words:{levels:['Inn','Cellar'],slept:'A new morning.',lost:'The last bell.',won:['Daybreak','The pass is open.']},
    map,
    props:()=>map.props,people:{},npcs:[],ends:{},things:[],hall:centre(10,5),door:{at:{x:12,y:5},key:'v:12,5'},
    begin(){
      g.move([{x:5,y:5},{x:4,y:6},{x:5,y:6},{x:4,y:5}],'right')
      for(const [id,name,x,y] of [['host','Ada',6,5],['server','Pip',8,6],['guest','Rue',7,3]] as const) {
        g.town.create(id,{name,role:id,look:'farmer',hello:'Good evening.',at:centre(x,y)})
      }
    },
    restore(){},tick(){},gate:()=>true,provoke(){},danger:()=>null, facts:()=> 'An inn at the pass.',
    keeper:()=>'host',
    ready:()=>false,reward(){},goals:()=>[],marks:()=>[],glows:()=>[]
  }
}
