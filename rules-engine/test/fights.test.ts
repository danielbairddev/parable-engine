import {test,expect} from 'vitest'
import {apply,current,suggestCommand} from '../src'
import {scenario} from './maps'
for(const name of ['Cellar','Well room','Lab'] as const) test(name+' — 500 full battles',()=>{
  let wins=0,rounds=0,longest=0,commands=0
  for(let seed=1;seed<=500;seed++) {
    const {s,start}=scenario(name,seed)
    const init=apply(s,start)
    if(!init.ok) throw Error(init.reason.message)
    let state=init.state
    for(let i=0;!state.outcome;i++) {
      const actor=state.pending?.choices[0]?.actor??current(state)!
      const cmd=suggestCommand(state,actor)
      if(!cmd||state.round>100||i>10000) throw Error(JSON.stringify({name,seed,actor,cmd,round:state.round,party:Object.values(state.creatures).map(t=>[t.id,t.hp,t.pos,t.hidden])}))
      const r=apply(state,cmd)
      if(!r.ok) throw Error(JSON.stringify({name,seed,cmd,reason:r.reason,round:state.round}))
      state=r.state
      commands++
    }
    wins+=Number(state.outcome==='party')
    rounds+=state.round
    longest=Math.max(state.round,longest)
  }
  expect(longest).toBeLessThanOrEqual(100)
  console.log(name,{wins,winRate:wins/500,average:rounds/500,longest,commands})
},55000)
