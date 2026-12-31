import {encounter,hero,monster} from '../src'
import type {Creature,Board} from '../src'
export function scenario(map:'Cellar'|'Well room'|'Lab',seed:number) {
  const party=[hero('fighter',{x:2,y:2}),hero('rogue',{x:2,y:3}),hero('cleric',{x:1,y:2}),hero('wizard',{x:1,y:3})]
  const board:Board={width:10,height:7,light:'bright',tiles:{}}
  let enemies:Creature[]=[]
  if(map==='Cellar') {
    board.light='dark'
    for(const k of ['3,1','4,3','3,5','6,2','6,4']) board.tiles[k]={wall:true}
    enemies=[[0,0],[2,0],[4,0],[5,2],[5,4],[4,6],[2,6],[0,6]].map(([x,y],i)=>monster('giantRat','rat'+i,{x:x!,y:y!}))
  } else if(map==='Well room') {
    for(const k of ['4,2','4,3','5,2','5,3']) board.tiles[k]={wall:true}
    enemies=[0,3,5].map((y,i)=>monster('centipede','bug'+i,{x:6,y}))
  } else {
    for(const k of ['4,2','4,3','4,4']) board.tiles[k]={wall:true}
    for(let x=5;x<10;x++) for(let y=0;y<7;y++) board.tiles[x+','+y]={lair:true}
    const spider=monster('spider','spider',{x:7,y:2})
    spider.hidden=15
    enemies=[spider]
  }
  const s=encounter([...party,...enemies],board,seed)
  if(map==='Cellar') s.flee={team:'monsters',deaths:5}
  return {s,start:{type:'start',actor:'fighter',surprised:map==='Cellar'?party.map(t=>t.id):[]}}
}
