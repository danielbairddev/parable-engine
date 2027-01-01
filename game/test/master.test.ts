import { afterEach, expect, test } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { actions } from '../host/extensions'
import { centre } from '../src/world'
import type { Instruction } from '../host/protocol'

const open:Table[]=[]
function start(save?:ReturnType<Table['save']>){
  const t=new Table(taproom,save)
  open.push(t)
  return t
}
afterEach(async()=>{await Promise.all(open.splice(0).map(t=>t.dispose()));actions.clear()})

test('the taproom assault reaches a scripted DM immediately and consequences run in order',()=>{
  const t=start(),g=t.game, before=Date.now()
  let hit=false
  t.listeners.add(e=>{
    if(e.kind!=='assault')return
    hit=true
    expect(e.data).toMatchObject({victim:'host',witnesses:expect.arrayContaining(['server','guest'])})
  })
  expect(t.send({op:'attack',id:'host'},'player').ok).toBe(true)
  expect(t.send({op:'choice',index:0,title:g.scene!.title},'player').ok).toBe(true)
  expect(hit).toBe(true)
  const commands:Instruction[]=[
    {op:'deed',action:{do:'say',who:'server',text:'Get down! I’ll fetch the watch!'}},
    {op:'order',id:'server',orders:[{do:'go',to:{x:10.5,y:5.5},run:true},{do:'exit'}]},
    {op:'order',id:'guest',orders:[{do:'go',to:{x:2.5,y:3.5},run:true}]},
    {op:'spawn',id:'guard',person:{name:'Alba',role:'guard',look:'warden',hello:'Stop!',at:centre(9,4),
      sheet:{hp:47,maxHp:47,features:['Watch'],inventory:{rope:2},attacks:{baton:{name:'Baton',hit:6,dice:{n:2,sides:6,bonus:1},damage:'bludgeoning'}}}}},
    {op:'join',id:'guard',team:'party'},
    {op:'deed',action:{do:'door',to:'closed'}}
  ]
  const results=t.dispatch({v:1,commands})
  expect(results).toEqual(commands.map(()=>({ok:true})))
  expect(Date.now()-before).toBeLessThan(2000)
  expect(g.state.creatures.guard).toMatchObject({team:'party',hp:47,features:['Watch'],inventory:{rope:2},attacks:{baton:{hit:6}}})
  expect(g.state.order).toContain('guard')
  expect(g.state.board.edges!['v:12,5']).toMatchObject({kind:'door',open:false})
  expect(t.events.some(e=>e.kind==='speech')).toBe(true)
  const x=g.world.npcs.find(n=>n.id==='server')!.x
  for(let i=0;i<20;i++)t.step(.05)
  expect(g.world.npcs.find(n=>n.id==='server')!.x).toBeGreaterThan(x)
  const resumed=start(t.save())
  expect(resumed.game.state.order).toEqual(g.state.order)
  expect(resumed.game.state.creatures.guard.hp).toBe(47)
  expect(resumed.game.town.saveOrders()).toEqual(g.town.saveOrders())
})

test('reports errors and keeps processing the rest of a batch',()=>{
  const t=start()
  expect(t.dispatch({v:1,commands:[{op:'action',name:'missing'},{op:'rule',command:{type:'end',actor:'nobody'}},{op:'flag',key:'fog',value:42}]}))
    .toMatchObject([{ok:false,error:{code:'UNKNOWN'}},{ok:false},{ok:true}])
  expect(t.game.flags.fog).toBe(42)
  expect(t.send(null as never).ok).toBe(false)
})

test('an extension and a command deed work from QuickJS immediately',async()=>{
  const t=start()
  actions.set('plague',(g,data)=>{g.flags.sick=data})
  for(let i=0;i<5;i++)t.send({op:'law',law:{id:String(i),source:
    'function tick(w){w.memory.n=(w.memory.n||0)+1;return [{op:"action",name:"plague",data:w.party[0].id},{op:"deed",action:{do:"command",text:"gold 1"}},...Array.from({length:12},(_,n)=>({op:"flag",key:"mark"+n,value:true})),{op:"drop",id:w.id}]}'}})
  const gold=t.game.gold
  t.step(.05)
  await expect.poll(()=>t.busy.size,{timeout:6000}).toEqual(0)
  expect(t.events.filter(e=>e.kind==='script-error')).toEqual([])
  expect(t.game.flags.sick).toBe(t.game.party[0].id)
  expect(t.game.flags.mark11).toBe(true)
  expect(t.game.gold).toBe(gold+5)
  expect(t.laws.size).toBe(0)
})

test('spawns more than eight people and preserves them across JSON',()=>{
  const t=start()
  for(let i=0;i<14;i++){
    expect(t.send({op:'spawn',id:'visitor'+i,person:{name:'Visitor '+i,role:'sailor',hello:'',look:'worker_a',at:centre(i+1,8)}})).toEqual({ok:true})
  }
  const next=start(t.save())
  expect(next.game.world.npcs).toHaveLength(17)
  expect(next.snapshot().rooms).toEqual({bar:'Taproom'})
})

test('no agent is required for walking, scripted dialogue and combat',()=>{
  const t=start(), g=t.game
  t.send({op:'say',text:'I check the till'})
  expect(t.events.some(e=>e.kind==='intent')).toBe(true)
  t.send({op:'keys',x:0,y:1})
  const y=g.leader.y
  t.step(.05)
  expect(g.leader.y).not.toBe(y)
  expect(g.log.some(l=>l.kind==='dm'&&l.text.includes('till'))).toBe(false)
  t.send({op:'attack',id:'host'})
  t.send({op:'choice',index:1,title:g.scene!.title})
  g.options.auto=new Set(g.party.map(p=>p.id))
  g.options.instant=true
  for(let i=0;i<90 && g.fighting;i++)t.step(.05)
  expect(t.events.filter(e=>e.kind==='rules').length).toBeGreaterThan(1)
})

test('memory and pending DM choices survive a restart',()=>{
  const t=start()
  t.send({op:'scene',title:'Smoke',text:'Follow it?',choices:[{label:'Yes',actions:[{op:'flag',key:'follow',value:true}]}]})
  const next=start(t.save())
  expect(next.send({op:'choice',index:0,title:'Smoke'}).ok).toBe(true)
  expect(next.game.flags.follow).toBe(true)
})
