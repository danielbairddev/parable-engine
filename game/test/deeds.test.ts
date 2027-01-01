import { afterEach, describe, expect, it } from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
import { alike, drinkable, thirst } from '../src/drinks'
import { craft } from '../src/repairs'
import type { Story } from '../src/game'
import type { Instruction } from '../host/protocol'

/** A taproom with a wall across it that somebody knocked a hole in, tools in front of it, a shelf, and a chipped vial with a little left in it. */
function bar(g:import('../src/game').Game):Story {
  const s=taproom(g),m=s.map,at=(x:number,y:number)=>[{x,y}]
  m.rooms=m.rooms.map((r,i)=>r&&Math.floor(i/m.w)<5?'back':r)
  m.names.back='Back room'
  for(let x=1;x<15;x++)if(x!==6)m.board.edges![`h:${x},5`]={kind:'wall'}
  m.props.push({sprite:'hole',x:6.5,y:5.02,wall:true,id:'hole'})
  const left=()=>!g.flags.licked
  s.things.push(
    {id:'tools',label:'Mason\'s tools',at:at(8,7),about:'Picks and hammers.',use:()=>g.tell('Picks and hammers.')},
    {id:'hole',label:'Hole in the wall',also:'gap',at:at(6,5),about:'Knocked through old brick.',use:()=>g.tell('It is dark behind it.')},
    {id:'shelf',label:'Shelves',also:'bottles potions',at:at(3,9),about:'Rings where bottles stood.',use:()=>g.tell('Only rings.')},
    {id:'vial',label:'Chipped green vial',at:at(10,8),about:'Dregs of a potion of enlargement.',use:()=>g.tell('A few drops.'),
      drink:{of:'enlargement',name:'Dregs of a potion of enlargement',left,gone:()=>{g.flags.licked=true}}},
    {id:'flask',label:'Cracked flask',at:at(12,9),about:'Somebody left a healing potion in it.',use:()=>g.tell('It is red.')})
  return s
}
let t:Table
afterEach(()=>t?.dispose())
const start=()=>{t=new Table(bar);t.game.options.instant=true;t.game.world.npcs.splice(0);return t.game}
const dm=(...commands:Instruction[])=>t.dispatch({v:1,commands})
const deed=(action:Record<string,unknown>)=>dm({op:'deed',action:{force:true,...action}} as Instruction)[0]
const listening=()=>dm({op:'report',activity:{phase:'watching'}} as Instruction)
const say=(text:string)=>{t.dispatch({v:1,commands:[{op:'say',text}]},true);run()}
const run=()=>{for(let i=0;i<200;i++)t.step(.05)}
const last=(kind:string)=>t.events.filter(e=>e.kind===kind).at(-1)?.data as Record<string,any>
const big=(who:string)=>t.game.state.creatures[who].effects.some(e=>e.name==='enlarge')

describe('drinking what is there',()=>{
  it('reads a wish to drink, and leaves anything else alone',()=>{
    const party=[{id:'wizard',name:'Mira'},{id:'rogue',name:'Rogue'}]
    expect(thirst('Can I drink the potion of enlargement on the ground ?',party)).toEqual({what:'the potion of enlargement on the ground'})
    expect(thirst('Mira picks up the red vial and drinks it.',party)).toEqual({who:'wizard',what:'the red vial'})
    expect(thirst('the wizard drinks the ale',party)).toEqual({who:'wizard',what:'the ale'})
    for(const text of ['I ask if they want to drink the ale','We look at the drinks','I pour the potion out'])expect(thirst(text,party),text).toBeUndefined()
    expect([alike('enlagement','enlargement'),alike('ale','all'),alike('healing','vitality')]).toEqual([true,false,false])
    expect(['Potion of growth','Bottle of wine','Mug of ale','Empty bottle','Clay mug','Rope'].map(drinkable)).toEqual([true,true,true,false,false,false])
  })
  it.each(['Can I drink the potion of enlargement on the ground ?','Can I drink potion of enlagement on ground'])('walks to the dregs on the floor and drinks them: %s',text=>{
    const g=start()
    listening()
    say(text)
    expect(big(g.leader.id)).toBe(true)
    expect(g.leader.conds).toContain('Enlarged')
    expect(g.flags.licked).toBe(true)
    expect(last('intent').handled).toMatch(/^drink /)
    expect(last('drink')).toMatchObject({who:g.leader.id,of:'enlargement'})
    expect(Math.hypot(g.leader.x-10.5,g.leader.y-8.5)).toBeLessThan(2)
    // Once is all there is, and now it is for the dungeon master to answer.
    say(text)
    expect(last('intent').handled).toBeUndefined()
    expect(g.state.creatures[g.leader.id].inventory.enlargement).toBe(0)
  })
  it('works without a dungeon master, for a hero by name, and for an order of the owner',()=>{
    const g=start()
    say('the rogue drinks the potion of enlargement')
    expect([big('rogue'),g.leader.id]).toEqual([true,'rogue'])
    expect(g.log.some(l=>/isn't here/.test(l.text))).toBe(false)
    const h=start()
    t.dispatch({v:1,commands:[{op:'owner',text:'I drink the potion of enlargement on the ground'}]},true)
    run()
    expect(big(h.leader.id)).toBe(true)
    expect(t.desk.wishes).toHaveLength(0)
  })
  it('is a deed of its own, which says what there is when nothing fits',()=>{
    const g=start()
    expect(deed({do:'drink',who:'wizard',to:'vial'})).toMatchObject({ok:true})
    run()
    expect(big('wizard')).toBe(true)
    const no=deed({do:'drink',who:'wizard',to:'moonshine'}) as {ok:false;error:{message:string}}
    expect(no.ok).toBe(false)
    expect(no.error.message).toContain('flask')
    g.edit('wizard',c=>{c.hp=1})
    expect(deed({do:'drink',who:'wizard',to:'healing'})).toMatchObject({ok:true})
    run()
    expect(g.state.creatures.wizard.hp).toBeGreaterThan(1)
    // A description that names a potion is enough, and it is empty after that.
    expect(g.flags.drained).toEqual(['flask'])
    expect(deed({do:'drink',who:'wizard',to:'flask'})).toMatchObject({ok:false})
  })
  it('takes things out of the bag and off the floor, asks which one, and leaves an empty bottle',()=>{
    const g=start()
    g.stash.push('Bottle of wine')
    const id=g.bags.lay('Potion of giant growth',{x:5,y:7})
    t.dispatch({v:1,commands:[{op:'drink',what:'Bottle of wine'}]},true)
    run()
    expect(g.stash).toEqual(['Empty bottle'])
    g.edit(g.leader.id,c=>{c.inventory.healing=1;c.inventory.invisibility=1})
    say('I drink the potion')
    expect(g.log.at(-1)!.text).toMatch(/^Which one\? There is .*healing.* and /i)
    t.dispatch({v:1,commands:[{op:'drink',what:id}]},true)
    run()
    expect([big(g.leader.id),g.objects.get(id)]).toEqual([true,undefined])
  })
  it('takes the action of a hero in a fight, and no more',()=>{
    const g=start()
    deed({do:'monsters',to:'giantRat',n:1})
    for(let i=0;i<1200&&!(g.fighting&&g.mine&&!g.acting);i++){
      // The rat may go first, and then a wizard is asked about Shield.
      g.scene?.choices.at(-1)!.run()
      t.step(.05)
    }
    const me=g.mine!
    g.edit(me,c=>{c.action=1;c.moved=0;c.hp=c.maxHp})
    g.stash.push('Potion of growth')
    expect(g.drinks.drink('Potion of growth')).toBeNull()
    for(let i=0;i<100;i++)t.step(.05)
    expect([big(me),g.stash,g.state.creatures[me].inventory.enlargement]).toEqual([true,[],0])
    if(g.mine===me)expect(g.state.creatures[me].action).toBe(0)
  })
})

describe('repairing a wall',()=>{
  const hole='h:6,5',party="The party picks up the hammers and repairs the hole in the wall filling it in with bricks"
  const edge=()=>t.game.state.board.edges![hole]?.kind
  it('reads a wish to repair, and leaves anything more to the dungeon master',()=>{
    expect(craft(party,[])).toEqual({what:'the hole in the wall'})
    expect(craft('We brick up the gap with rubble.',[])).toEqual({what:'the gap'})
    expect(craft('I knock the wall open again',[])).toMatchObject({open:true})
    for(const text of ['I block the hole with the barrel','I repair the wall and then go upstairs','I smash the barrel next to the wall','I fill the mug with ale'])
      expect(craft(text,[]),text).not.toMatchObject({what:expect.stringMatching(/hole|wall$/)})
  })
  it('closes the hole for good, with everybody on the same side, and opens it again',()=>{
    const g=start(),time=g.state.time
    listening()
    Object.assign(g.party.find(b=>b!==g.leader)!,{x:6.5,y:3.5})
    say(party)
    expect(edge()).toBe('wall')
    expect(last('intent').handled).toBe('repair the hole in the wall')
    expect(g.log.some(l=>l.text==='Picks and hammers.')).toBe(false)
    expect(g.state.time-time).toBeGreaterThanOrEqual(600)
    expect([g.world.crosses(6,5,6,4),g.story.things.some(t=>t.id==='hole'),g.objects.list().some(o=>/hole/i.test(o.kind.name))]).toEqual([false,false,false])
    expect(new Set(g.party.map(b=>g.roomAt(b)))).toEqual(new Set(['bar']))
    const save=t.save()
    void t.dispose()
    t=new Table(bar,save)
    t.game.options.instant=true
    expect(edge()).toBe('wall')
    say('We knock the wall open again')
    expect(edge()).toBeUndefined()
    expect(t.game.story.things.some(t=>t.id==='hole')).toBe(true)
  })
  it('is what the mend deed does, and a whole wall or barrel is no success',()=>{
    const g=start()
    expect(deed({do:'mend',who:'party',to:'hole'})).toMatchObject({ok:true})
    run()
    expect(edge()).toBe('wall')
    expect(deed({do:'mend',to:'wall'})).toMatchObject({ok:false})
    g.built.make({make:'prop',item:'barrel',x:4,y:8})
    expect(deed({do:'mend',to:'barrel'})).toMatchObject({ok:false})
    g.wreck(g.objects.find('barrel')!.id)
    say('I repair the barrel')
    expect(g.objects.find('barrel')!.broken).toBe(false)
  })
})

describe('what the dungeon master is told and what the players see of it',()=>{
  it('hears about everything the words could mean, the best match first',()=>{
    start()
    listening()
    say('I smell the potion of enlargement on the ground')
    expect(last('intent').near.slice(0,2)).toEqual(['vial (Chipped green vial)','shelf (Shelves)'])
  })
  it('leaves a line for what it does with the heroes, before what comes of it',()=>{
    const g=start(),lines=()=>g.log.filter(l=>l.kind==='did').map(l=>l.text)
    deed({do:'go',who:'party',to:'shelf'})
    run()
    expect(g.log.slice(-2).map(l=>l.text)).toEqual(['The Dungeon Master sends the party to the shelves.','Only rings.'])
    // "The" in the name of the hole in the wall is no reason to walk there.
    expect(deed({do:'go',who:'party',to:'the moon'})).toMatchObject({ok:false})
    deed({do:'tell',text:'It rains.'})
    expect(lines()).toHaveLength(1)
    deed({do:'drink',who:'wizard',to:'vial'})
    run()
    deed({do:'mend',to:'hole'})
    expect(lines().slice(1)).toEqual(['The Dungeon Master has the Wizard drink: the chipped green vial.','The Dungeon Master repairs the hole in the wall.'])
    // Players act by themselves, without its hand.
    say('We knock the wall open again')
    expect(lines()).toHaveLength(3)
  })
})
