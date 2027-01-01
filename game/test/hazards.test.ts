import {afterEach,describe,expect,it} from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { square } from '../src/world'
let t:Table
afterEach(()=>t.dispose())
/** The test tavern with some furniture in it. */
const make=(...l:[string,number,number][])=>{
  t=new Table(taproom);t.game.options.instant=true
  for(const [item,x,y] of l)expect(t.game.built.make({make:'prop',item,x,y})).toBeNull()
  return l.map(([item,x,y])=>t.game.objects.list().find(o=>o.prop?.sprite.startsWith(item)&&o.squares.some(s=>s.x===x&&s.y===y))!.id)
}
const run=(secs:number,done=()=>false)=>{for(let i=0;i<secs*20&&!done();i++)t.step(.05)}
const zones=(kind?:string)=>t.game.hazards.zones.filter(z=>!kind||z.kind===kind)
const item=(id:string)=>t.game.objects.get(id)!
const fight=()=>{
  t.send({op:'deed',action:{do:'monsters',to:'giantRat',n:1}})
  run(60,()=>!!t.game.fighting&&!!t.game.mine&&!t.game.acting)
  expect(t.game.mine).toBeTruthy()
  const me=t.game.mine!
  t.game.edit(me,c=>{c.action=1;c.moved=0})
  return me
}

/** Nobody is there to fetch water. What people do about a fire is in manners.test.ts. */
const alone=()=>{t.game.world.npcs.splice(0)}

describe('fire',()=>{
  it('burns what can burn until nothing is left, and says why other things do not',()=>{
    const [crate]=make(['crate',9,8])
    alone()
    expect(t.game.hazards.ignite(crate)).toBeNull()
    expect(item(crate).burning).toBe(true)
    expect(t.snapshot().objects.find(o=>o.id===crate)).toMatchObject({burning:true})
    run(120,()=>item(crate).broken)
    expect(item(crate)).toMatchObject({broken:true,about:expect.stringMatching(/charcoal/)})
    expect(t.game.objects.burning).not.toContain(crate)
    expect(t.game.hazards.ignite(crate)).toMatch(/nothing left/)
  })
  it('a brazier pushed into oil or knocked over sets it alight',()=>{
    const [brazier]=make(['brazier',9,8])
    t.game.hazards.spill([{x:11,y:8}],'oil',1)
    expect(zones('oil')).toHaveLength(1)
    expect(t.game.built.shift(brazier,{x:2,y:0},true)).toBeNull()
    expect(zones('oil')).toHaveLength(0)
    expect(zones('fire')).toMatchObject([{x:11,y:8}])
    t.game.hazards.clear()
    t.game.hazards.spill([{x:11,y:9}],'oil',1)
    expect(t.game.powers.run({do:'burn',who:'',to:brazier,text:'',n:0})).toMatch(/tip/)
    expect(t.game.powers.run({do:'tip',who:'',to:brazier,text:'',n:0})).toBeNull()
    expect(zones('fire')).toMatchObject([{x:11,y:9}])
    expect(item(brazier).broken).toBe(true)
  })
  it('coals from a brazier skitter on to oil near the spot they were aimed at',()=>{
    const [brazier]=make(['brazier',8,8])
    t.game.hazards.spill([{x:11,y:8}],'oil',1)
    expect(t.game.powers.run({do:'tip',who:'',to:brazier,text:'10,8',n:0})).toBeNull()
    expect(zones('oil')).toHaveLength(0)
    expect(zones('fire').map(z=>z.x).sort()).toEqual([10,11,9].sort())
  })
  it('a barrel knocked over runs empty once',()=>{
    const [barrel]=make(['barrel',9,8])
    expect(t.game.powers.run({do:'tip',who:'',to:barrel,text:'12,8',n:0})).toBeNull()
    expect(zones('ale').some(z=>z.x===10&&z.y===8)).toBe(true)
    expect(item(barrel).broken).toBe(false)
    expect(t.snapshot().objects.find(o=>o.id===barrel)!.holds).toBeUndefined()
    const n=zones('ale').length
    t.game.wreck(barrel)
    expect(zones('ale')).toHaveLength(n)
  })
  it('spreads to what stands close but never takes the whole house',()=>{
    const ids=make(...Array.from({length:12},(_,i)=>['sacks',2+i%10,i<10?9:10] as [string,number,number]))
    alone()
    t.game.random=()=>.05
    t.game.hazards.ignite(ids[0])
    run(13)
    expect(t.game.objects.burning.length).toBeGreaterThan(1)
    expect(t.game.objects.burning.length).toBeLessThanOrEqual(8)
  })
  it('is part of the map the rules use, and hurts who stands in it',()=>{
    make();const g=t.game,s=square(g.leader),hp=g.leader.hp
    g.hazards.put(s,'fire',60)
    expect(g.state.board.tiles[`${s.x},${s.y}`].hazard).toMatchObject({damage:'fire'})
    run(1)
    expect(g.leader.hp).toBeLessThan(hp)
    g.hazards.clear()
    expect(Object.values(g.state.board.tiles).some(t=>t.hazard)).toBe(false)
  })
  it('makes people step out of the flames',()=>{
    make();const g=t.game,n=g.world.npcs[0],s=square(n)
    g.hazards.put(s,'fire',600)
    run(5)
    expect(square(n)).not.toEqual(s)
  })
  it('goes out after a while, also when a lot of time passes at once',()=>{
    make();t.game.hazards.put({x:10,y:8},'fire',30)
    expect(zones('fire')).toHaveLength(1)
    t.send({op:'admin',change:{field:'encounter',value:{time:t.game.state.time+600}}})
    run(7)
    expect(zones('fire')).toHaveLength(0)
  })
  it('keeps burning after loading a saved game',()=>{
    const [crate]=make(['crate',9,8]);t.game.hazards.ignite(crate);t.game.hazards.put({x:10,y:3},'oil')
    const save=JSON.parse(JSON.stringify(t.game.serialize('test')))
    t.game.hazards.calm();t.game.hazards.clear()
    t.game.restore(save)
    expect(item(crate).burning).toBe(true)
    expect(zones('oil')).toHaveLength(1)
    expect(t.game.state.board.tiles['9,8'].hazard).toBeTruthy()
    expect(t.game.state.board.tiles['10,3'].slick).toBe(true)
  })
})
describe('spills',()=>{
  it('run out of what breaks, over open floor',()=>{
    const [barrel]=make(['barrel',9,8])
    t.send({op:'deed',action:{do:'break',to:barrel}})
    expect(zones('ale').length).toBeGreaterThan(2)
    for(const z of zones())expect(t.game.world.open(z.x,z.y)).toBe(true)
  })
  it('of oil go up in flames all at once, and water does not',()=>{
    make();const h=t.game.hazards
    h.spill([{x:9,y:8}],'oil',5);h.spill([{x:3,y:9}],'water',3)
    h.kindle({x:9,y:8});h.kindle({x:3,y:9})
    expect(zones('fire')).toHaveLength(5);expect(zones('oil')).toHaveLength(0);expect(zones('water')).toHaveLength(3)
  })
  it('of water put out a fire',()=>{
    const [crate]=make(['crate',9,8]);t.game.hazards.ignite(crate);t.game.hazards.put({x:9,y:9},'fire')
    t.game.hazards.spill([{x:9,y:9}],'water',4)
    expect(zones('fire')).toHaveLength(0)
  })
  it('catch fire from a brazier that is knocked over',()=>{
    const [brazier]=make(['brazier',9,8]);t.game.hazards.spill([{x:9,y:9}],'oil',3)
    t.game.hazards.put({x:9,y:8},'oil')
    t.game.wreck(brazier)
    expect(zones('fire').length).toBeGreaterThan(2)
  })
})
describe('pushing',()=>{
  it('moves an object one square, with the ground it blocks',()=>{
    const [barrel]=make(['barrel',9,7])
    expect(t.send({op:'push',id:barrel,to:{x:10,y:7}},'player')).toEqual({ok:true})
    run(20,()=>item(barrel).squares[0].x===10)
    expect(item(barrel).squares).toEqual([{x:10,y:7}])
    expect(t.game.world.open(9,7)).toBe(true);expect(t.game.world.open(10,7)).toBe(false)
    const save=JSON.parse(JSON.stringify(t.game.serialize('test')));t.game.restore(save)
    expect(item(barrel).squares).toEqual([{x:10,y:7}])
  })
  it('says what is in the way',()=>{
    const [a,,wall]=make(['barrel',9,7],['barrel',10,7],['barrel',14,9])
    expect(t.game.hands.push(a,{x:10,y:7})).toMatch(/stands in the way/)
    expect(t.game.hands.push(wall,{x:15,y:9})).toMatch(/wall/)
    expect(t.send({op:'push',id:t.game.objects.list().find(o=>o.edge)!.id},'player')).toMatchObject({ok:false,error:{message:expect.stringMatching(/hinges/)}})
  })
  it('takes the action in a fight, and a heavy thing takes strength',()=>{
    const [barrel]=make(['barrel',9,8]);const me=fight()
    t.game.edit(me,c=>{c.pos={x:8,y:8};c.scores.str=18})
    expect(t.game.hands.push(barrel,{x:10,y:8})).toBeNull()
    expect(t.game.state.creatures[me].action).toBe(0)
    expect(item(barrel).squares).toEqual([{x:10,y:8}])
    expect(t.game.hands.push(barrel,{x:11,y:8})).toMatch(/Action already used/)
  })
})
describe('throwing',()=>{
  it('breaks a pot where it lands and spills the oil',()=>{
    const [pot]=make(['pot',6,8])
    expect(t.send({op:'throw',id:pot,to:{x:11,y:8}},'player')).toEqual({ok:true})
    run(20,()=>item(pot)?.broken)
    expect(item(pot).squares[0]).toEqual({x:11,y:8})
    expect(zones('oil').some(z=>z.x===11&&z.y===8)).toBe(true)
  })
  it('keeps big and built-in things where they are',()=>{
    const [table,pot]=make(['table',8,9],['pot',6,8])
    expect(t.game.hands.toss(table,{x:11,y:8})).toMatch(/too big/)
    expect(t.game.hands.toss(pot,{x:0,y:0})).toMatch(/wall/)
    expect(t.send({op:'throw',id:pot} as never,'player')).toMatchObject({ok:false})
  })
  it('is an attack in a fight, and leaves no weapon behind',()=>{
    const [crate]=make(['crate',9,8]);const me=fight(),foe=t.game.foes.find(f=>!f.dead)!
    t.game.edit(me,c=>{c.pos={x:8,y:8};c.scores.str=18});t.game.edit(foe.id,c=>{c.pos={x:12,y:8};c.hidden=0});t.game.sync()
    const said=t.game.log.length
    expect(t.game.hands.toss(crate,{x:12,y:8})).toBeNull()
    expect(t.game.log.slice(said).some(l=>/thrown crate/i.test(JSON.stringify(l)))).toBe(true)
    expect(t.game.state.creatures[me].action).toBe(0)
    expect(t.game.state.creatures[me].attacks).not.toHaveProperty('thrown')
    expect(t.game.state.creatures[me].inventory).not.toHaveProperty('thrown')
    expect(t.game.objects.marked(crate).away).toBeUndefined()
    expect(Math.abs(item(crate).squares[0].x-12)).toBeLessThanOrEqual(2)
  })
})
describe('the dungeon master and plain words',()=>{
  it('can burn, douse, spill, move and throw',()=>{
    const [crate,pot]=make(['crate',9,8],['pot',6,8]),deed=(action:object)=>t.send({op:'deed',action} as never)
    expect(deed({do:'burn',to:crate})).toMatchObject({ok:true});expect(item(crate).burning).toBe(true)
    expect(deed({do:'douse',to:crate})).toMatchObject({ok:true});expect(item(crate).burning).toBeFalsy()
    expect(deed({do:'spill',to:'11,3',text:'wine',n:3})).toMatchObject({ok:true});expect(zones('wine')).toHaveLength(3)
    expect(deed({do:'move',who:crate,to:'11,9'})).toMatchObject({ok:true});expect(item(crate).squares).toEqual([{x:11,y:9}])
    expect(deed({do:'throw',who:t.game.world.npcs[0].id,text:pot,to:'12,9'})).toMatchObject({ok:true});expect(item(pot).broken).toBe(true)
    expect(deed({do:'burn',to:'no such thing'})).toMatchObject({ok:false})
  })
  it('understands typed words when nobody runs the table',()=>{
    const [crate]=make(['crate',9,8])
    t.send({op:'say',text:'I set fire to the crate'},'player');run(20,()=>!!item(crate).burning)
    expect(item(crate).burning).toBe(true)
    t.send({op:'say',text:'put out the burning crate'},'player');run(1);t.game.random=()=>.9
    t.send({op:'say',text:'put out the burning crate'},'player');run(20,()=>!item(crate).burning)
    expect(item(crate).burning).toBeFalsy()
  })
  it('obeys the owner',()=>{
    const [crate]=make(['crate',9,8]),say=(text:string)=>t.send({op:'owner',text},'player')
    say('burn crate');expect(item(crate).burning).toBe(true)
    say('douse');expect(item(crate).burning).toBeFalsy()
    say('push crate right');expect(item(crate).squares).toEqual([{x:10,y:8}])
    say('undo');expect(item(crate).squares).toEqual([{x:9,y:8}])
    say('spill oil 4');expect(zones('oil')).toHaveLength(4)
    say('clean');expect(zones()).toHaveLength(0)
  })
  it('sends nothing while puddles just lie there',()=>{
    make();t.game.hazards.spill([{x:9,y:8}],'ale',6);run(1)
    const before=JSON.stringify(t.frame().zones);run(14)
    expect(JSON.stringify(t.frame().zones)).toBe(before)
  })
})
