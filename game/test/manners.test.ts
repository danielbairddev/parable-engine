import {afterEach,describe,expect,it} from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
// @ts-expect-error a plain script without types
import { glance } from '../tools/table.mjs'
import { centre } from '../src/world'
let t:Table
afterEach(()=>t?.dispose())
const make=(...l:[string,number,number,string?][])=>{
  t=new Table(taproom);t.game.options.instant=true;t.game.life!.chatty=false
  for(const [item,x,y,inside] of l)expect(t.game.built.make({make:'prop',item,x,y,...(inside===undefined?{}:{inside})})).toBeNull()
  return l.map(([item,x,y])=>t.game.objects.list().find(o=>o.prop?.sprite.startsWith(item)&&o.squares.some(s=>s.x===x&&s.y===y))!.id)
}
const run=(secs:number,done=()=>false)=>{for(let i=0;i<secs*20&&!done();i++)t.step(.05)}
const item=(id:string)=>t.game.objects.get(id)!
const person=(id:string)=>t.game.world.npcs.find(n=>n.id===id)!
const walk=()=>run(8,()=>!t.game.leader.path.length&&!t.game.leader.moving)
const does=(why:string|null)=>{expect(why).toBeNull();run(.2);walk();run(.2)}
const heard=()=>t.events.filter(e=>e.kind==='speech').map(e=>(e.data as {text:string}).text)
const steps=()=>t.events.filter(e=>e.kind==='people').map(e=>(e.data as {step?:string}).step)
/** Nobody in the room looks at anything but the far wall. */
const blind=()=>{for(const n of t.game.world.npcs)Object.assign(n,centre(14,1),{dir:'up',path:[],home:centre(14,1),roam:0})}
const deed=(action:object)=>t.send({op:'deed',action} as never)
const law=()=>{t.game.story.guests={hale:{law:true,name:'Warden Hale',sprite:'warden',face:1,role:'a warden',hello:'Well?',nerve:'bold'} as never}}

describe('people and their things',()=>{
  it('mind it when somebody takes what they can see, and calm down when it comes back',()=>{
    const [crate]=make(['crate',9,8,'Coil of rope']),{manners,bags}=t.game;does(bags.open(crate));const before=manners.state?.anger??0
    for(const n of t.game.world.npcs){const L=t.game.leader;n.x=L.x+1;n.y=L.y;n.dir='left'}
    does(bags.take(crate));expect(manners.memo.loot.map(l=>l.name)).toEqual(['Coil of rope']);expect(manners.memo.anger).toBeGreaterThan(before+.9)
    expect(heard().length).toBeGreaterThan(0)
    const angry=manners.memo.anger;does(bags.put(crate,'Coil of rope'));expect(manners.memo.loot).toEqual([]);expect(manners.memo.anger).toBeLessThan(angry)
  })
  it('do not know who took what nobody saw, and wonder about it later',()=>{
    const [crate]=make(['crate',9,8,'Coil of rope']),{manners,bags}=t.game;blind();t.game.world.npcs.splice(1)
    does(bags.open(crate));blind();does(bags.take(crate));expect(t.game.stash).toContain('Coil of rope')
    expect(manners.memo).toMatchObject({anger:0,loot:[],seen:[]});expect(manners.memo.missed).toHaveLength(1)
    manners.memo.missed[0].at=t.game.state.time;run(20,()=>heard().some(w=>/coil of rope/.test(w)));expect(heard().some(w=>/coil of rope/.test(w))).toBe(true)
  })
  it('never miss what was put back in time, and it is still theirs',()=>{
    const [crate]=make(['crate',9,8,'Coil of rope']),{manners,bags}=t.game;blind();does(bags.open(crate));blind();does(bags.take(crate));expect(manners.memo.secret).toEqual(['Coil of rope'])
    blind();does(bags.put(crate,'Coil of rope'));expect(manners.memo).toMatchObject({anger:0,secret:[],missed:[],ours:[]})
    for(const n of t.game.world.npcs){const L=t.game.leader;Object.assign(n,{x:L.x+1,y:L.y,dir:'left',path:[]})}
    does(bags.take(crate));expect(manners.memo.loot).toEqual([{name:'Coil of rope',from:crate}])
  })
  it('count a warden in the room as a witness',()=>{
    const [crate]=make(['crate',9,8]);law();t.game.world.npcs.splice(1);t.game.world.npcs.push({...person('host'),id:'hale',name:'Warden Hale'});person('host').down=true
    t.game.manners.saw('break',item(crate));expect(t.game.manners.memo.seen[0].who).toEqual(['hale'])
  })
  it('have no say over what the heroes brought themselves',()=>{
    make();const {manners,bags}=t.game;t.game.stash.push('Mug');does(bags.drop('Mug'))
    const mug=t.game.objects.list().find(o=>o.loose==='Mug')!;does(bags.take(mug.id));expect(t.game.stash).toContain('Mug');expect(manners.memo.anger).toBe(0);expect(manners.memo.loot).toEqual([])
  })
  it('remark first, then warn, and only then send for the wardens',()=>{
    const [crate]=make(['crate',9,8]),{manners}=t.game;law();for(let i=0;i<5;i++)manners.saw('break',item(crate))
    expect(steps()).toEqual(['remark','remark','warning','remark','wardens']);expect(t.game.town.trouble).toBe(true)
    expect(t.game.story.people.host.voice.story.grudge).toBe('angry')
  })
  it('let a thief give it all back to the wardens, and call it settled',()=>{
    const [crate]=make(['crate',9,8,'Mug, 5 gold coins']),{manners,town}=t.game;law();t.game.stash.push('Mug');t.game.gold=20
    manners.memo.loot=[{name:'Mug',from:crate},{name:'5 gold coins',from:crate}];manners.memo.seen=[{act:'take',id:crate,the:'the crate',names:['Mug'],who:['host'],at:0}];manners.memo.anger=5
    t.game.objects.mark(crate,{in:[]});expect(manners.call()).toBe(true);expect(town.trouble).toBe(true);run(60,()=>!!t.game.scene)
    expect(t.game.scene!.text).toMatch(/you took a mug/);const give=t.game.scene!.choices.find(c=>/Give back/.test(c.label))!;expect(give.hint).toMatch(/mug and 5 gold coins/);give.run!()
    expect(t.game.stash).not.toContain('Mug');expect(t.game.gold).toBe(15);expect(t.game.objects.inside(item(crate))).toEqual(['Mug','5 gold coins']);expect(manners.memo).toMatchObject({anger:0,loot:[]});expect(town.trouble).toBe(false)
  })
  it('have nobody to send for in a place without wardens',()=>{
    const [crate]=make(['crate',9,8]);for(let i=0;i<6;i++)t.game.manners.saw('break',item(crate));expect(t.game.town.trouble).toBe(false);expect(heard().join(' ')).not.toMatch(/warden/i)
  })
  it('forgive after an apology, and forget with time',()=>{
    const [crate]=make(['crate',9,8]),{manners}=t.game,s=t.game.story.people.host.voice.story;for(let i=0;i<3;i++)manners.saw('break',item(crate))
    expect(s.grudge).toBe('angry');delete s.grudge;run(.2);expect(manners.memo).toMatchObject({anger:0,seen:[]});expect(manners.memo.warned).toBeUndefined()
    for(let i=0;i<3;i++)manners.saw('break',item(crate));expect(s.grudge).toBe('angry');manners.memo.anger=1.001;run(3);expect(s.grudge).toBeUndefined()
  })
  it('do not lay blame for what the dungeon master does',()=>{
    const [crate]=make(['crate',9,8]);expect(deed({do:'break',to:crate}).ok).toBe(true);run(1);expect(t.game.manners.state?.anger??0).toBe(0)
  })
  it('keep what they saw through a save',()=>{
    const [crate]=make(['crate',9,8]);for(let i=0;i<3;i++)t.game.manners.saw('break',item(crate));const was=JSON.parse(JSON.stringify(t.game.manners.memo))
    t.game.restore(JSON.parse(JSON.stringify(t.game.serialize(''))));expect(t.game.manners.memo).toEqual(was)
  })
  it('an older save without any of this loads',()=>{
    make();const old=JSON.parse(JSON.stringify(t.game.serialize('')));delete old.flags.manners;t.game.restore(old);run(2);expect(t.game.manners.state?.anger??0).toBe(0)
  })
})
describe('fire and mess',()=>{
  it('somebody runs for water and puts a fire out',()=>{
    const [crate]=make(['crate',9,8],['barrel_water',3,8]);t.game.story.people.host.nerve='bold';t.game.hazards.ignite(crate)
    run(40,()=>!t.game.hazards.ablaze('bar'));expect(t.game.hazards.ablaze('bar')).toBe(false);expect(item(crate).broken).toBeFalsy();expect(heard().some(w=>/fire|water/i.test(w))).toBe(true)
  })
  it('somebody mops up a puddle that has been there for a while',()=>{
    make();t.game.hazards.put({x:10,y:8},'water');run(140,()=>!t.game.hazards.zones.length);expect(t.game.hazards.zones).toEqual([])
  })
})
describe('the dungeon master',()=>{
  it('decides whose things they are',()=>{
    const [crate]=make(['crate',9,8]),{manners}=t.game;expect(deed({do:'own',to:crate,who:'party'}).ok).toBe(true);manners.saw('break',item(crate));expect(manners.memo.anger).toBe(0)
    expect(deed({do:'own',to:crate,who:'guest'}).ok).toBe(true);manners.saw('break',item(crate));expect(manners.memo.anger).toBe(1)
    expect(deed({do:'own',to:crate,who:'the moon'}).ok).toBe(false)
  })
  it('sets how angry people are, and may run them without any reflexes',()=>{
    const [crate]=make(['crate',9,8]),{manners}=t.game;expect(deed({do:'mood',n:4}).ok).toBe(true);expect(manners.memo.anger).toBe(4);expect(deed({do:'mood',n:0}).ok).toBe(true);expect(manners.memo.anger).toBe(0)
    expect(deed({do:'quiet',text:'on'}).ok).toBe(true);const n=heard().length;for(let i=0;i<4;i++)manners.saw('break',item(crate));t.game.hazards.ignite(crate);run(3)
    expect(heard()).toHaveLength(n);expect(steps().every(s=>s==='none')).toBe(true);expect(manners.memo.anger).toBeGreaterThan(3);expect(deed({do:'quiet',text:'off'}).ok).toBe(true);expect(manners.memo.quiet).toBeUndefined()
  })
  it('sends for the wardens, and sends them home',()=>{
    make();expect(deed({do:'wardens'}).ok).toBe(false);law();expect(deed({do:'wardens',text:'sang too loudly'}).ok).toBe(true);expect(t.game.town.trouble).toBe(true)
    expect(deed({do:'wardens',to:'off'}).ok).toBe(true);expect(t.game.town.trouble).toBe(false)
  })
  it('sees all of it in the state',()=>{
    const [crate]=make(['crate',9,8]);expect(t.snapshot().manners).toBeUndefined();t.game.manners.saw('break',item(crate))
    expect(glance(t.snapshot() as never)).toMatchObject({manners:{anger:1,saw:[`break ${crate}`]}})
  })
})
