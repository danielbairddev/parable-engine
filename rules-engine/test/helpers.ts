import {run} from '../src/engine'
import {abilities,encounter} from '../src'
import type {Creature,State,Point,Event,Command} from '../src'
export function dummy(id:string,x=0,y=0):Creature {
  return {id,name:id,team:id,type:'hero',size:'medium',pos:{x,y},level:1,
    scores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},training:{},saves:[],features:[],
    speed:30,climb:0,darkvision:0,blindsight:0,shield:false,attacks:{},inventory:{},
    hp:30,maxHp:30,hd:1,maxHd:1,hdSize:8,temp:0,xp:0,slots:0,maxSlots:0,spells:{},
    resist:[],immune:[],vulnerable:[],effects:[],dead:false,stable:false,successes:0,failures:0,
    exhaustion:0,diseased:false,action:1,bonus:1,reaction:1,interaction:1,moved:0,dash:0,surprised:false,
    hidden:0,wind:false,recovery:false,recharge:[],sneak:-1}
}
export const setup=(...cs:Creature[])=>encounter(cs,{width:10,height:10,light:'bright',tiles:{}})
export function play(s:State,command:Command,dice?:number[]) {
  const result=run(s,command,dice?[...Array(s.position).fill(0),...dice]:undefined)
  if(!result.ok) throw Error(JSON.stringify([command,result.reason]))
  return {...result,rolls:result.events.filter(e=>e.type==='roll')}
}
export function fight(...cs:Creature[]) {
  const s=setup(...cs)
  s.order=cs.map(c=>c.id)
  s.serial=s.round=1
  return s
}
