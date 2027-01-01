import {afterEach,describe,expect,it} from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { good,named,some,stock } from '../src/goods'
import { through } from '../src/hiding'
import { square } from '../src/world'
let t:Table
afterEach(()=>t?.dispose())
const make=(...l:[string,number,number,string?][])=>{
  t=new Table(taproom);t.game.options.instant=true
  for(const [item,x,y,inside] of l)expect(t.game.built.make({make:'prop',item,x,y,...(inside===undefined?{}:{inside})})).toBeNull()
  return l.map(([item,x,y])=>t.game.objects.list().find(o=>o.prop?.sprite.startsWith(item)&&o.squares.some(s=>s.x===x&&s.y===y))!.id)
}
const run=(secs:number,done=()=>false)=>{for(let i=0;i<secs*20&&!done();i++)t.step(.05)}
const item=(id:string)=>t.game.objects.get(id)!
const loose=()=>t.game.objects.list().filter(o=>o.loose)
const walk=()=>run(8,()=>!t.game.leader.path.length&&!t.game.leader.moving)
const does=(why:string|null)=>{expect(why).toBeNull();run(.2);walk();run(.2)}
const empty=()=>{t.game.world.npcs.splice(0)}
const fight=()=>{
  t.send({op:'deed',action:{do:'monsters',to:'giantRat',n:1}})
  run(60,()=>!!t.game.fighting&&!!t.game.mine&&!t.game.acting)
  const me=t.game.mine!;expect(me).toBeTruthy()
  t.game.edit(me,c=>{c.action=1;c.interaction=1;c.moved=0})
  return me
}

describe('names of things',()=>{
  it('become something with a picture, a weight and a nature',()=>{
    expect(good('Flask of lamp oil')).toMatchObject({art:'flask_oil',holds:'oil',weak:true})
    expect(good('30 gold coins')).toMatchObject({coins:30,art:'coins'})
    expect(good("Wizard's spellbook (Detect Magic, Identify, Arcane Lock)").art).toBe('book')
    expect(good('Clockwork beetle')).toMatchObject({art:'clockwork_beetle',size:'tiny'})
  })
  it('are understood however they are said',()=>{
    const l=['Coil of rope','Old boots','Mouldy book']
    expect(named(l,'the rope')).toBe('Coil of rope');expect(named(l,'books')).toBe('Mouldy book');expect(named(l,'sword')).toBeUndefined()
    expect([some('Apple'),some('Coil of rope'),some('Old boots'),some('Three candles')]).toEqual(['an apple','a coil of rope','old boots','three candles'])
  })
  it('a crate holds the same things every time',()=>{expect(stock('crate','crate@1,1')).toEqual(stock('crate','crate@1,1'));expect(Array.from({length:30},(_,i)=>stock('crate',`crate@${i},1`).length).some(n=>n>1)).toBe(true)})
})
describe('containers',()=>{
  it('open, give up what is in them, and take things back',()=>{
    const [crate]=make(['crate',9,8,'Coil of rope, 12 gold coins']),b=t.game.bags,gold=t.game.gold
    expect(item(crate).inside).toBeUndefined();expect(b.take(crate)).toMatch(/Open it/)
    does(b.open(crate));expect(item(crate)).toMatchObject({open:true,inside:['Coil of rope','12 gold coins']})
    does(b.take(crate));expect(t.game.stash).toContain('Coil of rope');expect(t.game.gold).toBe(gold+12)
    expect(item(crate).inside).toEqual([]);expect(b.take(crate)).toMatch(/nothing in it/)
    does(b.put(crate,'Coil of rope'));expect(t.game.stash).not.toContain('Coil of rope');expect(item(crate).inside).toEqual(['Coil of rope'])
    does(b.close(crate));expect(item(crate).open).toBeUndefined()
  })
  it('a full barrel takes nothing until it is poured out, and is lighter then',()=>{
    const [barrel]=make(['barrel',9,8]),b=t.game.bags,heavy=item(barrel).weight;t.game.stash.push('Mug')
    does(b.open(barrel));expect(b.put(barrel,'Mug')).toMatch(/full of ale/)
    does(b.pour(barrel));expect(t.game.hazards.zones.some(z=>z.kind==='ale')).toBe(true)
    expect(item(barrel).weight).toBeLessThan(heavy);expect(item(barrel).about).toMatch(/empty/)
    does(b.put(barrel,'Mug'));expect(item(barrel).inside).toEqual(['Mug'])
  })
  it('spill their contents when they break, and fire leaves only what cannot burn',()=>{
    const [a,c]=make(['crate',9,8,'Coil of rope, Iron key'],['crate',12,8,'Coil of rope, Iron key'])
    empty();t.game.wreck(a);expect(loose().map(o=>o.loose).sort()).toEqual(['Coil of rope','Iron key'])
    t.game.hazards.ignite(c);run(200,()=>item(c).broken);expect(loose().map(o=>o.loose).sort()).toEqual(['Coil of rope','Iron key','Iron key'])
  })
  it('stay as they were through a save, and cost nothing until touched',()=>{
    const [crate]=make(['crate',9,8,'Coil of rope']);expect(t.game.flags.objects??{}).toEqual({})
    does(t.game.bags.open(crate));does(t.game.bags.take(crate));t.game.bags.lay('Mug',{x:11,y:8})
    t.game.restore(JSON.parse(JSON.stringify(t.game.serialize(''))))
    expect(item(crate)).toMatchObject({open:true,inside:[]});expect(loose()).toMatchObject([{loose:'Mug',squares:[{x:11,y:8}]}])
  })
  it('the first thing handled in a turn is free, the next takes the action',()=>{
    const [crate]=make(['crate',6,7,'Coil of rope, Mug, Apple']),me=fight(),c=()=>t.game.state.creatures[me],b=t.game.bags
    const go=(why:string|null)=>{expect(why).toBeNull();run(3,()=>!t.game.acting&&!!t.game.mine)}
    go(b.open(crate));expect(c()).toMatchObject({interaction:0,action:1});expect(item(crate).open).toBe(true)
    go(b.take(crate,'Mug'));expect(c().action).toBe(0);expect(t.game.stash).toContain('Mug')
    expect(b.take(crate,'Apple')).toMatch(/already used/)
  })
})
describe('small things on the floor',()=>{
  it('can be put down, looked at and picked up again',()=>{
    make();const g=t.game,at=square(g.leader);g.stash.push('Iron key')
    does(g.bags.drop('Iron key'));expect(g.stash).not.toContain('Iron key');const [key]=loose()
    expect(key).toMatchObject({name:'Iron key',squares:[at]});expect(g.objects.find('the key')?.id).toBe(key.id)
    does(g.bags.take(key.id));expect(g.stash).toContain('Iron key');expect(loose()).toEqual([])
  })
  it('a flask of oil thrown from the bag breaks and spills',()=>{
    make();const g=t.game;empty();g.stash.push('Flask of oil');const to={x:10,y:8}
    does(g.bags.hurl('Flask of oil',to));expect(g.stash).toEqual([]);expect(g.hazards.at(to)?.kind).toBe('oil')
  })
  it('a throw that cannot be done leaves it in the bag',()=>{
    make();const g=t.game;g.stash.push('Mug');expect(g.bags.hurl('Mug',{x:0,y:0})).toBeTruthy()
    expect(g.stash).toEqual(['Mug']);expect(loose()).toEqual([])
  })
  it('hits somebody in a fight',()=>{
    make();const me=fight(),g=t.game,rat=Object.values(g.state.creatures).find(c=>c.team!=='party'&&!c.dead)!;g.stash.push('Rock')
    g.edit(rat.id,c=>{c.pos={x:g.state.creatures[me].pos.x+2,y:g.state.creatures[me].pos.y}})
    expect(g.bags.hurl('Rock',g.state.creatures[rat.id].pos)).toBeNull();run(3,()=>!g.acting)
    expect(g.state.creatures[me].action).toBe(0);expect(loose()).toHaveLength(1);expect(g.stash).toEqual([])
  })
  it('asks for a picture of something nobody has drawn',()=>{
    make();const seen:unknown[]=[];const was=t.game.observe;t.game.observe=(k,d)=>{if(k==='wanted')seen.push(d);was(k,d)}
    t.game.bags.lay('Clockwork beetle',{x:9,y:8});expect(seen).toMatchObject([{name:'item_clockwork_beetle',flat:true}])
  })
})
describe('carrying',()=>{
  it('lifts a chair, walks off with it and sets it down',()=>{
    const [chair]=make(['chair',9,8]),g=t.game;empty()
    does(g.bags.lift(chair));expect(item(chair)).toBeUndefined();expect(g.bags.held()).toMatchObject({id:chair});expect(g.world.open(9,8)).toBe(true)
    expect(g.bags.down({x:12,y:8})).toBeNull();run(6,()=>!g.bags.held());expect(item(chair).squares).toEqual([{x:12,y:8}])
  })
  it('a barrel full of ale is too much, and one thing at a time is enough',()=>{
    const [barrel,a,b]=make(['barrel',9,8],['crate',11,8],['chair',12,10]),g=t.game
    expect(g.bags.lift(barrel)).toMatch(/too big to carry/);does(g.bags.lift(a));expect(g.bags.lift(b)).toMatch(/hands are full/)
  })
  it('survives a save, and lets go when the hero falls or draws a weapon',()=>{
    const [crate]=make(['crate',9,8,'Mug']),g=t.game;does(g.bags.lift(crate));g.restore(JSON.parse(JSON.stringify(g.serialize(''))))
    expect(g.bags.held()).toMatchObject({id:crate});expect(item(crate)).toBeUndefined()
    g.hurt(g.leader.id,g.state.creatures[g.leader.id].hp,'test');run(.3);expect(g.flags.carry).toEqual({});expect(item(crate)).toBeTruthy();expect(g.objects.inside(item(crate))).toEqual(['Mug'])
  })
  it('throws what it holds without putting it down first',()=>{
    const [crate]=make(['crate',9,8,'Iron key']),g=t.game;empty();does(g.bags.lift(crate));const at=square(g.leader),to={x:at.x+3,y:at.y}
    expect(g.hands.toss(crate,to)).toBeNull();run(1);expect(g.bags.held()).toBeUndefined();expect(item(crate).squares).toEqual([to])
  })
})
describe('hiding',()=>{
  it('a line is blocked by what stands on it',()=>{
    expect(through([{x:2,y:0}],{x:.5,y:.5},{x:4.5,y:.5})).toBe(true);expect(through([{x:2,y:1}],{x:.5,y:.5},{x:4.5,y:.5})).toBe(false)
  })
  it('needs a side nobody is looking at',()=>{
    const [barrel]=make(['barrel',12,8]),g=t.game,n=g.world.npcs[0];g.world.npcs.splice(1);Object.assign(n,{x:9.5,y:8.5,dir:'right',path:[],roam:0,wait:99});t.game.life=null
    does(g.hiding.hide(barrel));expect(g.hiding.now).toMatchObject({at:barrel});expect(square(g.leader)).toEqual({x:13,y:8})
    expect(g.leader.hidden).toBe(true);expect(t.snapshot().hidden).toMatchObject({at:barrel})
    Object.assign(n,{x:13.5,y:10.5,dir:'up'});run(2);expect(g.hiding.now).toBeUndefined()
  })
  it('climbs into an empty barrel, and out again by walking off',()=>{
    const [barrel]=make(['barrel',12,8]),g=t.game;empty()
    expect(g.hiding.hide(barrel,true)).toMatch(/full of ale/);does(g.bags.open(barrel));does(g.bags.pour(barrel));does(g.hiding.hide(barrel,true))
    expect(g.hiding.now).toMatchObject({inside:true});expect(g.bags.full(item(barrel))).toMatch(/Somebody/)
    g.leader.x+=1;run(.2);expect(g.hiding.now).toBeUndefined();expect(g.leader.hidden).toBe(false)
  })
  it('ends when the hiding place burns or breaks',()=>{
    const [barrel]=make(['barrel',12,8]),g=t.game;empty();does(g.hiding.hide(barrel));expect(g.hiding.now).toBeTruthy();g.wreck(barrel);run(.2);expect(g.hiding.now).toBeUndefined()
  })
  it('catches foes by surprise when a fight breaks out',()=>{
    const [barrel]=make(['barrel',12,8]),g=t.game;empty();does(g.hiding.hide(barrel));g.hiding.now!.scores=Object.fromEntries(g.party.map(b=>[b.id,30]))
    t.send({op:'deed',action:{do:'monsters',to:'giantRat',n:1}});run(1,()=>g.fighting)
    expect(g.flags.hidden).toBeUndefined();expect(g.party.some(b=>g.state.creatures[b.id].hidden>0)).toBe(true)
  })
  it('in a fight a hero ducks behind a barrel by the rules',()=>{
    const [barrel]=make(['barrel',9,8]),me=fight(),g=t.game,rat=Object.values(g.state.creatures).find(c=>c.team!=='party'&&!c.dead)!
    g.edit(rat.id,c=>{c.pos={x:13,y:8}});g.edit(me,c=>{c.pos={x:8,y:9};c.moved=0})
    expect(g.hiding.hide(barrel)).toBeNull();run(3,()=>!g.acting&&!g.state.pending&&!!g.mine);expect(g.state.creatures[me].pos.x).toBeLessThan(9);expect(g.log.some(l=>/Stealth/i.test(l.text))).toBe(true)
  })
})
describe('water',()=>{
  it('puts out a burning table it only runs up against',()=>{
    const [table]=make(['table',9,8]),g=t.game;g.hazards.ignite(table);expect(item(table).burning).toBe(true)
    g.hazards.spill([{x:9,y:10}],'water',6);expect(item(table).burning).toBeUndefined()
  })
})
describe('without a dungeon master',()=>{
  const say=(text:string)=>{t.dispatch({v:1,commands:[{op:'say',text}]},true);run(.2);walk();run(.2);return t.game.log.at(-1)!.text}
  it('understands opening, taking, putting away, carrying and hiding in plain words',()=>{
    const [crate,chair,barrel]=make(['crate',9,8,'Coil of rope, Note in a bottle'],['chair',12,9],['barrel',12,6]),g=t.game;empty()
    say('I open the crate');expect(item(crate).open).toBe(true)
    say('I take the rope out of the crate');expect(g.stash).toEqual(['Coil of rope'])
    say('grab the note');expect(g.stash).toContain('Note in a bottle')
    say('I put the rope back in the crate');expect(item(crate).inside).toEqual(['Coil of rope'])
    expect(say('take the sword from the crate')).toMatch(/isn't in there/)
    say('take everything from the crate');expect(item(crate).inside).toEqual([])
    say('I pick up the chair');expect(g.bags.held()?.id).toBe(chair)
    say('I put down the chair');expect(g.bags.held()).toBeUndefined()
    say('I drop the note');expect(loose().map(o=>o.loose)).toEqual(['Note in a bottle'])
    say('I pick up the note');expect(loose()).toEqual([])
    say('I hide behind the barrel');expect(g.hiding.now).toMatchObject({at:barrel})
    say('I climb out and hide in the crate');expect(g.hiding.now).toMatchObject({at:crate,inside:true})
    say('I open the barrel');say('I pour out the barrel');expect(g.hazards.zones.some(z=>z.kind==='ale')).toBe(true)
    say('I throw the rope at the chair');expect(loose().map(o=>o.loose)).toEqual(['Coil of rope'])
  })
})
describe('the dungeon master',()=>{
  const deed=(action:{do:string;[k:string]:unknown})=>t.game.powers.run({who:'',to:'',text:'',n:0,...action})
  it('opens, fills and empties things, and can find whoever hides',()=>{
    const [crate]=make(['crate',9,8,'Mug']),g=t.game;empty()
    expect(deed({do:'put',to:crate,text:'Silver ring, Skull'})).toBeNull();expect(t.snapshot().objects.find(o=>o.id===crate)).toMatchObject({inside:['Mug','Silver ring','Skull']})
    expect(deed({do:'take',to:crate,text:'ring'})).toBeNull();expect(g.objects.inside(item(crate))).toEqual(['Mug','Skull'])
    expect(deed({do:'take',to:crate,text:'crown'})).toMatch(/not in/);expect(deed({do:'open',to:crate})).toBeNull();expect(item(crate).open).toBe(true)
    expect(deed({do:'put',to:'11,8',text:'Bone'})).toBeNull();expect(loose()).toHaveLength(1);expect(deed({do:'take',to:loose()[0].id})).toBeNull();expect(loose()).toEqual([])
    expect(deed({do:'reveal'})).toMatch(/nobody/);does(g.hiding.hide(crate));expect(deed({do:'reveal',who:'The cook'})).toBeNull();expect(g.hiding.now).toBeUndefined()
    does(g.bags.lift(crate));expect(deed({do:'drop'})).toBeNull();expect(g.bags.held()).toBeUndefined()
  })
  it('is obeyed by the owner too, and undo takes it back',()=>{
    const [crate]=make(['crate',9,8,'Mug']);expect(t.game.powers.admin!.run('item golden key in crate')).toMatch(/Golden key is in the crate/)
    expect(t.game.powers.admin!.run('open crate')).toMatch(/a mug and a golden key/);t.game.powers.admin!.run('undo');t.game.powers.admin!.run('undo');expect(t.game.objects.inside(item(crate))).toEqual(['Mug'])
  })
})
describe('wardens',()=>{
  it('a hidden party is searched for by a roll, and a tie is not enough',()=>{
    const [crate]=make(['crate',9,8]),g=t.game;empty();does(g.hiding.hide(crate));const h=g.hiding.now!;h.scores={a:30};expect(g.hiding.search('Warden',2)).toBe(false);expect(g.hiding.now).toBeTruthy()
    h.scores={a:0};expect(g.hiding.search('Warden',2)).toBe(true);expect(g.hiding.now).toBeUndefined()
  })
})
