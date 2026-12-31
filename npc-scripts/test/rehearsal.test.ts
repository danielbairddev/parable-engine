import {test,expect,afterAll} from 'vitest'
import {NodeScriptRunner} from '../src/node'
import {tryScript} from '../src'
import {input} from './scene'
const runner=new NodeScriptRunner({timeoutMs:1000})
afterAll(()=>runner.dispose())
const scene={npc:input(),places:input().places,people:[],hour:8,
  notices:[{at:60,notice:{kind:'party' as const,x:3,y:0}}]}
test('rehearsal counts actions in simulated time, notices and speech',async()=>{
  const report=await tryScript(runner,'function next(me){if(me.reason==="noticed")return say("Hi");return [walk("bar"),use("bar",600),walk("home"),wait(300)]}',scene,1)
  expect(report.safe).toBe(true)
  expect(report.elapsed).toBe(3600)
  expect(report.visited.sort()).toEqual(['bar','home'])
  expect(report.standing).toBeLessThan(1)
  expect(report.said).toEqual(['Hi'])
  expect(report.decisions).toBeGreaterThan(2)
})
test('blocked destination and nonadjacent use produce failure feedback and warnings',async()=>{
  const report=await tryScript(runner,'function next(me){if(me.reason==="failed"&&me.failure.code==="no_path")return [say("Locked"),wait(20),use("bar",3)]; return walk("bar")}',
    {...scene,blocked:[{x:3,y:1}]},0.1)
  expect(report.safe).toBe(false)
  expect(report.failures.no_path).toBeGreaterThan(8)
  expect(report.failures.not_adjacent).toBeGreaterThan(8)
  expect(report.warnings.join(' ')).toMatch(/Never moved.*Locked.*bar/)
  expect(report.standing).toBe(1)
})
test('ignoring a notice continues a timed action, errors prevent installation',async()=>{
  const good=await tryScript(runner,'function next(me){return me.reason==="noticed"?null:[walk("bar"),wait(500)]}',scene,.1)
  expect(good.decisions).toBe(2)
  const bad=await tryScript(runner,'function next(){return walk("nowhere")}',scene,2)
  expect(bad.safe).toBe(false)
  expect(bad.errors[0]?.code).toBe('bad_action')
})
