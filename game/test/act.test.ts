import {afterEach,expect,it} from 'vitest'
import { Table } from '../host/table'
import { taproom } from '../host/taproom'
let t:Table
afterEach(()=>t?.dispose())
const run=(secs:number,done=()=>false)=>{for(let i=0;i<secs*20&&!done();i++)t.step(.05)}
const act=(who:string,text:string,to='')=>t.game.powers.run({do:'act',who,text,to,n:0})
const begin=(n=2)=>{
  t=new Table(taproom);t.game.options.instant=true
  // Everybody stays on their feet, also when the rats go first, so that turns come round.
  const tough=()=>{for(const b of t.game.party)t.game.edit(b.id,c=>{c.hp=c.maxHp=200})}
  tough()
  t.send({op:'deed',action:{do:'monsters',to:'giantRat',n}})
  run(60,()=>!!t.game.mine)
  tough()
}
/** Ends turns until this hero's comes round. */
const turnOf=(id:string)=>{
  for(let i=0;i<40&&t.game.mine!==id;i++){const me=t.game.mine;if(me)expect(act(me,'end')).toBeNull();run(20,()=>!!t.game.mine&&t.game.mine!==me)}
  expect(t.game.mine).toBe(id)
}
const shown=()=>t.snapshot() as unknown as {turn?:{who:string;feet?:number;can?:string[]}}

it('an attack in words walks up to the enemy and strikes by the rules',()=>{
  begin();turnOf('fighter')
  expect(shown().turn).toMatchObject({who:'fighter',can:expect.arrayContaining(['longsword'])})
  const foe=t.game.foes.find(f=>!f.dead)!
  t.game.edit(foe.id,c=>{c.hp=c.maxHp=500})
  expect(act('fighter','attack',foe.id)).toBeNull();run(6,()=>!!t.game.mine)
  expect(t.game.state.creatures.fighter.action).toBe(0)
  expect(act('fighter','longsword','nearest')).toMatch(/already used.*can:/)
})
it('says whose turn it is, and what is possible, when something is not',()=>{
  begin();turnOf('wizard')
  expect(act('rogue','attack','nearest')).toMatch(/Wizard's turn/)
  expect(act('wizard','fireball','nearest')).toMatch(/nothing they can do now.*fireBolt/)
  expect(act('wizard','fireBolt','dragon')).toMatch(/nobody.*There is:/)
  expect(act('dragon','attack')).toMatch(/not one of the heroes/)
})
it('knows spells by name, steps and the end of a turn',()=>{
  begin();turnOf('wizard')
  for(const f of t.game.foes)t.game.edit(f.id,c=>{c.hp=c.maxHp=500})
  const was={...t.game.state.creatures.wizard.pos},c=()=>t.game.state.creatures.wizard
  expect(act('wizard','Magic Missile','nearest')).toBeNull();run(6,()=>!!t.game.mine);expect(c().action).toBe(0)
  const step=act('wizard','move',`${was.x},${was.y+2}`);if(step)expect(step).toMatch(/closer|square/);else {run(4,()=>!!t.game.mine);expect(c().pos).not.toEqual(was)}
  expect(act('wizard','end')).toBeNull();run(20,()=>!!t.game.mine);expect(t.game.mine).not.toBe('wizard')
})
it('in a fight, the words belong to whoever has the turn',()=>{
  begin();turnOf('cleric')
  t.dispatch({v:1,commands:[{op:'say',text:'Stand fast!'}]},true)
  expect(t.game.log.at(-1)).toMatchObject({who:'Cleric',text:'Stand fast!'})
})
it('heals outside a fight too, and leaves the rest to other deeds',()=>{
  t=new Table(taproom);t.game.options.instant=true;t.game.edit('fighter',c=>{c.hp=1})
  expect(act('cleric','cure wounds','fighter')).toBeNull();run(3)
  expect(t.game.state.creatures.fighter.hp).toBeGreaterThan(1)
  expect(act('fighter','move','3,3')).toMatch(/use go/);expect(act('fighter','end')).toMatch(/no turn/);expect(shown().turn).toBeUndefined()
})
it('a question from the DM stops a fight only when it insists',()=>{
  begin();const ask={op:'scene' as const,title:'Well?',text:'What now?',choices:[{label:'Fight on',actions:[]}]}
  expect(t.send(ask)).toMatchObject({ok:false,error:{message:expect.stringContaining('act deed')}});expect(t.game.scene).toBeFalsy()
  expect(t.send({...ask,force:true}).ok).toBe(true);expect(t.game.scene?.title).toBe('Well?')
})
