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
  t.send({op:'say',text:'I check the till'},'player')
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

test('words about something that just failed are held back, and the rest of the batch goes on',()=>{
  const t=new Table(taproom),deed=(action:object)=>({op:'deed' as const,action:action as {do:string}}),said=()=>t.game.log.filter(l=>l.kind==='dm').length
  const before=said(),r=t.dispatch({v:1,commands:[deed({do:'go',who:'nobody_here',to:'bar'}),deed({do:'say',who:'host',text:'Mind the step.'}),deed({do:'tell',text:'They vanish downstairs.'})]})
  expect(r.map(x=>x.ok)).toEqual([false,true,false])
  expect(r[2]).toMatchObject({error:{code:'HELD',message:expect.stringContaining('nobody_here')}})
  expect(said()).toBe(before)
  expect(t.dispatch({v:1,commands:[deed({do:'tell',text:'Nobody moves.'})]})[0].ok).toBe(true)
  void t.dispose()
})

test('the DM walks the heroes to people and places, but not out of their choices or turns',()=>{
  const t=new Table(taproom),g=t.game,go=(who:string,to:string)=>g.powers.run({do:'go',who,to,text:'',n:0}),host=g.world.npcs.find(n=>n.id==='host')!
  expect(go('party','host')).toBeNull()
  for(let i=0;i<400&&g.leader.path.length;i++)t.step(.05)
  expect(Math.hypot(g.leader.x-host.x,g.leader.y-host.y)).toBeLessThan(3)
  const was={x:host.x,y:host.y};expect(g.powers.run({do:'move',who:`host ${host.name}`,to:'door',text:'',n:0})).toBeNull()
  for(let i=0;i<80;i++)t.step(.05)
  expect({x:host.x,y:host.y}).not.toEqual(was)
  expect(go('wizard','30,2')).toMatch(/not a place|no way/)
  expect(go('party','atlantis')).toMatch(/not a place/)
  g.ask({title:'Well?',text:'Choose.',choices:[{label:'Yes',run(){}}]})
  expect(go('party','host')).toMatch(/^not now/)
  void t.dispose()
})

test('the DM never puts words in a hero\'s mouth, and a line for a resident is just said',()=>{
  const t=new Table(taproom),say=(who:string)=>t.dispatch({v:1,commands:[{op:'say',who,text:'Hello there.'} as never]})[0],asked=()=>t.events.filter(e=>e.kind==='intent').length
  expect(say('')).toMatchObject({ok:false,error:{message:expect.stringContaining('who speaks')}})
  for(const who of ['fighter','Cleric']){expect(say(who).ok).toBe(true);expect(t.game.log.at(-1)).toMatchObject({kind:'dm',text:'Hello there.'})}
  expect(t.game.log.some(l=>l.who==='Fighter')).toBe(false)
  // What the player typed themselves is in the log already, and is not told a second time.
  t.send({op:'say',text:'Good evening, all!'},'player');const lines=()=>t.game.log.filter(l=>/good evening/i.test(l.text)).length,before=lines()
  t.dispatch({v:1,commands:[{op:'deed',action:{do:'say',who:'fighter',text:'Good evening, all.'}} as never]});expect(lines()).toBe(before)
  const heard=asked();expect(say('host').ok).toBe(true);expect(asked()).toBe(heard)
  void t.dispose()
})

test('the DM does not walk or speak for the heroes until somebody at the table says something',()=>{
  const t=new Table(taproom),g=t.game,send=(...commands:object[])=>t.dispatch({v:1,commands} as never),code=(r:unknown)=>(r as {error?:{code:string}}).error?.code
  while(g.scene)g.scene.choices[0].run()
  const own=[{op:'deed',action:{do:'go',who:'party',to:'bar'}},{op:'deed',action:{do:'command',text:'go taproom'}},{op:'option',id:'accept',who:'host'}]
  for(const c of own)expect(code(send(c)[0]),JSON.stringify(c)).toBe('UNASKED')
  // Words meant for a hero's mouth come from the storyteller instead. Nothing is lost, and nobody speaks for the player.
  for(const c of [{op:'deed',action:{do:'say',who:g.leader.id,text:'There is an inn by the well.'}},{op:'say',who:g.leader.id,text:'It serves eels.'}])expect(send(c)[0]).toMatchObject({ok:true})
  expect(g.log.slice(-2).map(l=>[l.text,l.who])).toEqual([['There is an inn by the well.',undefined],['It serves eels.',undefined]])
  // What the story does to them is still possible, and residents move as ever.
  expect(code(send({...own[1],force:true})[0])).not.toBe('UNASKED')
  expect(code(send({op:'deed',action:{do:'go',who:'host',to:'bar'}})[0])).not.toBe('UNASKED')
  expect(t.send({op:'say',text:'Off to the bar with us'},'player').ok).toBe(true)
  for(const c of own)expect(code(send(c)[0]),JSON.stringify(c)).not.toBe('UNASKED')
})
