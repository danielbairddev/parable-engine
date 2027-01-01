import {expect,test} from 'vitest'
import {apply,monster,resident,monsters,hero,encounter} from '../src'

const board={width:12,height:10,light:'bright' as const,tiles:{}}
test('resident equipment and abilities are copied and an allied creature rolls initiative',()=>{
  const bag={rope:2}
  const friend=resident(monsters.rat!,'friend',{x:2,y:2},'neutral',{hp:38,inventory:bag,features:['Tracker']})
  bag.rope=0
  expect(friend).toMatchObject({hp:38,maxHp:38,inventory:{rope:2},features:['Tracker']})
  const s=encounter([hero('fighter',{x:2,y:1}),friend,monster('rat','foe',{x:3,y:2})],board,27)
  const cmd={type:'start',actor:'fighter',surprised:[],teams:{friend:'party'}}
  const result=apply(s,cmd)
  expect(result).toEqual(apply(s,cmd))
  expect(result.ok).toBe(true)
  if(!result.ok)throw Error(result.reason.message)
  expect(result.state.order).toContain('friend')
  expect(result.state.creatures.friend!.team).toBe('party')
  expect(s.creatures.friend!.team).toBe('neutral')
  expect(s.order).toEqual([])
  for(const teams of [null,['wrong'],{x:'enemy'},{friend:[]},{friend:''},JSON.parse('{"__proto__":"x"}')]){
    expect(apply(s,{...cmd,teams})).toMatchObject({ok:false})
  }
})
