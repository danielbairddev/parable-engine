import {expect,it,afterEach} from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
let t:Table
afterEach(()=>t.dispose())

it('sends objections and replies as an ordered transcript and lets the party decide',()=>{
  t=new Table(taproom)
  const words=['I fly up','I flap harder','Could I climb instead?']
  for (const text of words){
    t.send({op:'say',text},'player')
    t.send({op:'deed',action:{do:'tell',text:'The rafters are high.'}})
  }
  const intents=t.events.filter(e=>e.kind==='intent').map(e=>e.data)
  expect(intents).toEqual(words.map(text=>({actor:t.game.leader.id,text})))
  expect(t.game.log.filter(l=>l.text==='The rafters are high.')).toHaveLength(3)
  expect(t.game.time).toBe(0)
  t.step(.05)
  expect(t.game.time).toBeGreaterThan(0)
})
it('allows an agent to resolve a dispute with a choice and rejects stale choices',()=>{
  t=new Table(taproom)
  t.send({op:'scene',title:'The rafters',text:'Climb?',choices:[{label:'Go',actions:[{op:'flag',key:'climbing',value:true}]}]})
  const cmd={op:'choice',title:'The rafters',index:0} as const
  expect(t.send(cmd)).toEqual({ok:true})
  expect(t.game.flags.climbing).toBe(true)
  expect(t.send(cmd)).toMatchObject({ok:false})
})
