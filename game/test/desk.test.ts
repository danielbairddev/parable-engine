import { afterEach, expect, test, vi } from 'vitest'
import { Table } from '../host/table'
import { short } from '../src/admin'
import { taproom } from '../host/taproom'
import type { Instruction } from '../host/protocol'

const open:Table[]=[]
function start(save?:ReturnType<Table['save']>){
  const t=new Table(taproom,save)
  open.push(t)
  return t
}
afterEach(async()=>{vi.useRealTimers();await Promise.all(open.splice(0).map(t=>t.dispose()))})
const dm=(t:Table,...commands:Instruction[])=>t.dispatch({v:1,commands})
const player=(t:Table,...commands:Instruction[])=>t.dispatch({v:1,commands},true)
const last=(t:Table,kind:string)=>t.events.filter(e=>e.kind===kind).at(-1)?.data as Record<string,any>

test('a short admin command works at once without a DM, and undo takes it back',()=>{
  const t=start(),gold=t.game.gold
  expect(player(t,{op:'owner',text:'/admin gold 50'})[0]).toMatchObject({ok:true})
  expect(t.game.gold).toBe(gold+50)
  expect(t.events.some(e=>e.kind==='owner'||e.kind==='intent')).toBe(false)
  player(t,{op:'owner',text:'undo'})
  expect(t.game.gold).toBe(gold)
  expect(t.desk.lines.at(-1)).toBe('Undone: gold 50')
})
test('an admin order is never spoken aloud in the game',()=>{
  const t=start()
  player(t,{op:'say',text:'/admin make it rain frogs'})
  expect(t.events.some(e=>e.kind==='intent')).toBe(false)
  expect(t.game.log.some(l=>l.kind==='say')).toBe(false)
  expect(last(t,'owner')).toMatchObject({text:'make it rain frogs'})
})
test('an order waits for the DM, survives a restart, and is one step for undo',()=>{
  const first=start()
  player(first,{op:'owner',text:'make everybody rich and start a fire'})
  const t=start(first.save()),gold=t.game.gold
  const [wish]=t.snapshot().owner
  expect(wish.text).toBe('make everybody rich and start a fire')
  dm(t,{op:'deed',action:{do:'command',text:'gold 500'}},{op:'deed',action:{do:'zone',to:'8,4',text:'fire',n:60}},
    {op:'law',law:{id:'heat',source:'function tick(){return []}'}},{op:'done',id:wish.id,text:'Everybody is rich, and the floor burns.'})
  expect(t.game.gold).toBe(gold+500)
  expect(t.snapshot().owner).toEqual([])
  expect(t.game.log.at(-1)!.text).toContain('the floor burns')
  player(t,{op:'owner',text:'undo'})
  expect(t.game.gold).toBe(gold)
  expect(t.game.powers.zones).toEqual([])
  expect(t.laws.size).toBe(0)
  expect(dm(t,{op:'done',id:wish.id,text:'again'})[0].ok).toBe(false)
})
test('words that only look like a short command go to the DM when it is there',()=>{
  const t=start()
  dm(t,{op:'report',activity:{phase:'watching'}})
  player(t,{op:'owner',text:'give everyone a moon crown'})
  expect(last(t,'owner')).toMatchObject({text:'give everyone a moon crown'})
  player(t,{op:'owner',text:'give moon crown'})
  expect(last(t,'owner')).toMatchObject({text:'give moon crown',tried:expect.stringContaining('Items')})
  expect(t.desk.wishes).toHaveLength(2)
})
test('the DM pushes back, the player argues, and the DM sees the whole discussion',()=>{
  const t=start()
  player(t,{op:'say',text:'I leap onto the rafters'})
  dm(t,{op:'object',firm:'no',text:'They are twelve feet up.'})
  expect(t.frame().desk.dispute).toMatchObject({plan:'I leap onto the rafters',firm:'no'})
  player(t,{op:'say',text:'I stack two crates first'})
  expect(t.frame().desk.dispute).toBeUndefined()
  expect(last(t,'intent')).toMatchObject({text:'I stack two crates first',about:{plan:'I leap onto the rafters',answer:'argue',
    said:[{who:'dm',text:'They are twelve feet up.'},{who:'player',text:'I stack two crates first'}]}})
  dm(t,{op:'object',firm:'warn',text:'The crates wobble. Sure?'})
  expect(t.desk.dispute).toMatchObject({plan:'I leap onto the rafters',said:{length:3}})
  player(t,{op:'answer',what:'do'})
  expect(last(t,'intent').about.answer).toBe('do')
  const [r]=dm(t,{op:'check',who:'fighter',stat:'athletics',dc:1,win:[{op:'flag',key:'up',value:true}],lose:[{op:'flag',key:'up',value:false}]})
  expect(r).toMatchObject({ok:true,value:{total:expect.any(Number)}})
  expect(t.game.flags.up).toBe((r as {value:{ok:boolean}}).value.ok)
  player(t,{op:'say',text:'I order a beer'})
  expect(last(t,'intent').about).toBeUndefined()
  expect(dm(t,{op:'check',stat:'juggling' as never,dc:10})[0].ok).toBe(false)
  // Agents write these out in full.
  for(const stat of ['strength','Sleight of Hand','DEX','wisdom save'])expect(dm(t,{op:'check',stat:stat as never,dc:1})[0].ok,stat).toBe(true)
})
test('a pause stops the world, and ends by itself or when the player says so',()=>{
  const t=start()
  dm(t,{op:'hold',text:'Working out the explosion'})
  const time=t.game.time
  t.step(.05)
  expect(t.game.time).toBe(time)
  expect(player(t,{op:'walk',x:6,y:6})[0].ok).toBe(false)
  player(t,{op:'release'})
  expect(last(t,'released')).toEqual({by:'player'})
  t.step(.05)
  expect(t.game.time).toBeGreaterThan(time)
  vi.useFakeTimers({now:Date.now()})
  dm(t,{op:'hold',text:'Again',seconds:10})
  vi.advanceTimersByTime(11_000)
  t.step(.05)
  expect(last(t,'released')).toEqual({by:'time'})
  dm(t,{op:'hold',text:'And gone',seconds:100})
  vi.advanceTimersByTime(30_000)
  t.step(.05)
  expect(t.desk.held).toBeUndefined()
})
test('without a DM, things that are mentioned by name still work',()=>{
  const t=start()
  player(t,{op:'say',text:'I look at the moon'})
  expect(t.game.log.at(-1)).toMatchObject({kind:'info',text:expect.stringContaining('isn\'t here')})
  t.game.town.create('rowena',{name:'Rowena',role:'a smith',look:'farmer',hello:'Yes?',at:{x:6.5,y:5.5}})
  player(t,{op:'say',text:'I talk to Rowena'})
  for(let i=0;i<40&&!t.frame().dialogue;i++)t.step(.05)
  expect(t.frame().dialogue).toMatchObject({name:'Rowena'})
  player(t,{op:'say',text:'Nice hammer'})
  expect(t.frame().dialogue!.lines.slice(-2)).toMatchObject([{kind:'player',text:'Nice hammer'},{kind:'note'}])
  dm(t,{op:'report',activity:{phase:'watching'}})
  player(t,{op:'say',text:'Is it heavy?'})
  expect(t.frame().dialogue!.thinking).toBe(true)
  dm(t,{op:'deed',action:{do:'say',who:'rowena',text:'Try it.'}})
  expect(t.frame().dialogue).toMatchObject({thinking:false,lines:expect.arrayContaining([expect.objectContaining({text:'Try it.'})])})
})

test('plain words for what a short command does work without a DM',()=>{
  const t=new Table(taproom),g=t.game,say=(text:string)=>(t.send({op:'owner',text},'player') as {value:string}).value
  expect(short('teleport the party to the cellar')).toBe('go cellar')
  expect(short('Add some guards into this courtyard')).toBe('guards 2')
  expect(short('bring in three more guards')).toBe('guards 3')
  expect(short('start a fight with Ada')).toBe('fight Ada')
  for(const more of ['add some guards who hate wizards and make them sing','take the sword to bed with you and make it glow','make it rain frogs'])expect(short(more)).toBeNull()
  const before=g.world.npcs.length
  expect(say('add some guards in here')).toMatch(/^2 guards are here/)
  expect(g.world.npcs.length).toBe(before+2)
  expect(say('/undo')).toMatch(/^Undone/)
  expect(g.world.npcs.length).toBe(before)
  say('guards 1')
  expect(say('start a fight with the guards')).toMatch(/^A fight: Guard/)
  for(let i=0;i<40&&!g.fighting;i++)t.step(.05)
  expect(g.fighting).toBe(true)
  void t.dispose()
})

test('with a DM, what the adventure has written answers at once, and the rest is for the DM',()=>{
  const t=start(),g=t.game,heard=()=>last(t,'intent'),scene=()=>g.scene as typeof g.scene
  for(const [id,label,x] of [['runes','Silver runes',4],['altar','Mossy altar',8]] as const)expect(g.built.make({make:'thing',id,label,room:'',x,y:4,item:'desk',text:'Old words about '+id+'.',options:[{label:'Study it',stat:'int',dc:10}]})).toBeNull()
  dm(t,{op:'report',activity:{phase:'watching'}})
  const open=(text:string)=>{while(scene())scene()!.choices.at(-1)!.run();player(t,{op:'say',text});for(let i=0;i<120&&!scene();i++)t.step(.05);return scene()?.text}
  expect(open('I look closely at the silver runes and read them out loud.')).toContain('about runes')
  expect(heard()).toMatchObject({handled:'runes',near:['runes (Silver runes)']})
  const wizard=g.party.find(b=>b.id!==g.leader.id)!
  expect(open(wizard.name+' examines the altar')).toContain('about altar')
  expect(g.leader.id).toBe(wizard.id)
  // These ask for more than a look, so the DM decides. It hears what has been written about them.
  for(const text of ['I read the silver runes and set fire to them','I hit the altar with my axe','We drag the altar over to the silver runes']){
    expect(open(text),text).toBeUndefined()
    expect(heard().handled,text).toBeUndefined()
    expect(heard().near.length,text).toBeGreaterThan(0)
  }
  expect(open('I look at the ceiling')).toBeUndefined()
  expect(heard().near).toBeUndefined()
})
