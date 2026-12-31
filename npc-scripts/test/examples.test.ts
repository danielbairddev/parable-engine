import {expect,test,afterAll} from 'vitest'
import {examples,tryScript} from '../src'
import type {Scene} from '../src'
import {input} from './scene'
import {NodeScriptRunner} from '../src/node'
const runner=new NodeScriptRunner({timeoutMs:1000})
afterAll(()=>runner.dispose())
const ids=['home','bar','window','table','hearth','brewery','warehouse','gate','wall','tower',
  'well','bench','market','tree','bridge','fountain','cart']
const scene:Scene={npc:input(),width:20,height:14,places:ids.map((id,i)=>({
  id,name:id,kind:'place',x:1+(i%6)*3,y:1+Math.floor(i/6)*4
})),blocked:[{x:3,y:3},{x:3,y:4},{x:3,y:5},{x:10,y:6}],seed:91,
  people:[{id:'kit',name:'Kit',kind:'gossip',x:6,y:2}],
  notices:[{at:100,notice:{kind:'party',x:5,y:6}},{at:13000,notice:{kind:'noise',x:6,y:6}},
    {at:90000,notice:{kind:'person',who:'kit',x:6,y:2}}]}
for(const [name,source] of Object.entries(examples)) test(name+' runs for two days',async()=>{
  expect(source.split('\n').length).toBeLessThan(40)
  const report=await tryScript(runner,source,scene,48)
  expect(report.errors).toEqual([])
  expect(report.warnings).toEqual([])
  expect(report.failures).toEqual({})
  expect(report.safe).toBe(true)
  expect(report.elapsed).toBe(172800)
  expect(report.visited.length).toBeGreaterThan(1)
  if(name==='brewer') expect(report.visited).toEqual(expect.arrayContaining(['brewery','warehouse']))
  if(name==='drunk') expect(report.visited).toContain('home')
  console.log(name,report.decisions,'decisions;',report.visited.length,'places')
},20000)
test('second gossip can work alone',async()=>{
  const report=await tryScript(runner,examples.gossip,{...scene,people:[]},48)
  expect(report.safe).toBe(true)
  expect(report.failures).toEqual({})
},15000)
