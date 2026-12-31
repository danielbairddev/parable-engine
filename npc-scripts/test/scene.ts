import type {Input} from '../src'
export function input():Input {
  return {id:'host',name:'Rowan',home:'home',work:'bar',x:1,y:1,facing:'east',
    day:1,hour:8,minute:0,reason:'start',memory:{},seed:73,people:[],
    places:[{id:'home',name:'Room',kind:'house',x:0,y:0,distance:1},
      {id:'bar',name:'Counter',kind:'work',x:3,y:1,distance:2}]}
}
