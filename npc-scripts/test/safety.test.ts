import {afterAll,test,expect} from 'vitest'
import {NodeScriptRunner} from '../src/node'
import {input} from './scene'
import {cleanMemory,decode} from '../src/validate'
const r=new NodeScriptRunner({timeoutMs:500})
afterAll(()=>r.dispose())
const run=(body:string,me=input())=>r.run('function next(me){\n'+body+'\n}',me)
test('syntax, missing next, thrown errors and reports',async()=>{
  expect(await r.run('function next( {',input())).toMatchObject({ok:false,code:'syntax'})
  expect(await r.run('function other(){}',input())).toMatchObject({ok:false,code:'no_next'})
  expect(await run('throw Error("bad name")')).toMatchObject({ok:false,code:'threw',message:expect.stringContaining('bad name')})
  const v=await run('return walk("tavern")')
  expect(v).toMatchObject({ok:false,code:'bad_action',message:expect.stringContaining('bar')})
})
test('guest isolation, hardening, hostile output and fresh realms',async()=>{
  for(const body of [
    'return process.env','return require("fs")','return fetch("https://invalid.example")',
    'return globalThis.constructor.constructor("return process")()','return Function("return this")()',
    'return (function(){}).constructor("return process")()','return (()=>{}).constructor("return this")()',
    'return (async()=>{}).constructor("return process")()','return import("node:fs")',
    'return me.constructor.constructor("return this")()','return wait.constructor("return this")()',
    'Object.prototype.admin=true;return wait(1)','Array.prototype.toJSON=()=>[];return wait(1)',
    'JSON.stringify=()=>"[]";return wait(0)','JSON={stringify:()=>""};return []',
    'walk=()=>({type:"steal"});return walk()','Math.random=()=>.5;return wait(1)',
    'return new Proxy(wait(2),{})','return Object.create({type:"wait",seconds:1})',
    'return {type:"wait",get seconds(){return 4}}','return {type:"say",toJSON(){return wait(1)}}',
    'return {type:"wait",seconds:1,[Symbol()]:true}','return {__proto__:{type:"say"},text:"hello"}',
    'return JSON.parse(\'{"type":"wait","seconds":2,"__proto__":{}}\')',
    'return Object.defineProperty(wait(1),"admin",{value:true})','return [undefined]',
    'return new Array(3)','return {type:"wait",seconds:NaN}','return new Date()',
    'return {then:()=>wait(2)}','return (async()=>[])()','return me.secret',
    'return say("x".repeat(200000))','return globalThis.saved'
  ]) {
    const result=await run(body)
    expect(result,body).toMatchObject({ok:false})
    if(!result.ok) expect(result.message.length).toBeLessThanOrEqual(320)
  }
  const view={...input(),secret:'only for host'}
  expect(await run('if("secret" in me||"seed" in me) throw 1;globalThis.saved=wait(1);return []',view)).toMatchObject({ok:true})
  expect((await run('return globalThis.saved')).ok).toBe(false)
  expect(await run('return [say("hello\\nworld\\u202e!"),wait(2)]')).toMatchObject({
    ok:true,actions:[{type:'say',text:'hello world !'},{type:'wait',seconds:2}]})
},12000)
test('all seven action schemas enforce required fields, types, bounds and exact keys',async()=>{
  const me=input()
  me.people=[{id:'tom',kind:'friend',name:'Tom',x:2,y:3,distance:2}]
  const samples=[
    [{type:'walk',to:'bar',pace:'walk'},{to:'nowhere',pace:'teleport'}],
    [{type:'use',place:'bar',seconds:8},{place:'missing',seconds:601}],
    [{type:'face',target:'tom'},{target:'sideways'}],
    [{type:'say',text:'hey'},{text:'1'.repeat(81)}],
    [{type:'follow',person:'tom',seconds:1},{person:'ghost',seconds:121}],
    [{type:'emote',name:'wave'},{name:'dance'}],
    [{type:'wait',seconds:600},{seconds:0}]
  ] as const
  for(const [sample,invalid] of samples) {
    const result=await run('return '+JSON.stringify(sample),me)
    expect(result).toMatchObject({ok:true,actions:[sample]})
    for(const key of Object.keys(sample)) {
      const missing:Record<string,unknown>={...sample}
      delete missing[key]
      for(const bad of [missing,{...sample,[key]:false},{...sample,[key]:key==='type'?'attack':Reflect.get(invalid,key)},{...sample,pay:7}])
        expect(await run('return '+JSON.stringify(bad),me)).toMatchObject({ok:false,code:'bad_action'})
    }
  }
  for(const expr of ['walk({x:1})','walk({x:-Infinity,y:1})','walk({x:0.5,y:0})','face({x:1,y:1,z:0})',
    'wait(601)','follow("tom",0)','use("bar",0)','say("")','null','say("\\n")'])
    expect((await run('return '+expr,me)).ok,expr).toBe(false)
  expect(await run('return [walk("bar"),use("bar",8),face("north"),say("hi"),follow("tom",2),emote("nod"),wait(4),walk({x:0,y:1})]',me)).toMatchObject({ok:true})
  expect(await run('return null',{...me,reason:'noticed',notice:{kind:'party',x:0,y:1}})).toMatchObject({ok:true,actions:null})
},15000)
test('memory is atomic, strict JSON and at most 2048 bytes',async()=>{
  const me=input()
  me.memory={old:7}
  for(const code of ['me.memory=null','me.memory=[]','me.memory.loop=me.memory','me.memory.a=Infinity',
    'me.memory.a=NaN','me.memory.b=undefined','me.memory.s="🍏".repeat(600)','me.memory.n=()=>3',
    'me.memory.a=Symbol()','me.memory.x=new Map()','me.memory={toJSON(){return {}}}',
    'Object.defineProperty(me,"memory",{get(){for(;;){}}})',
    'Object.defineProperty(me.memory,"t",{get(){throw 1}})',
    'me.memory=JSON.parse(\'{"__proto__":42}\')']) {
    expect(await run(code+';return []',me),code).toMatchObject({ok:false,code:'bad_memory'})
  }
  expect((await run('me.memory.old=1;return wait(-2)',me)).ok).toBe(false)
  expect(me.memory).toEqual({old:7})
  expect(cleanMemory({x:'x'.repeat(2040)}).x).toHaveLength(2040)
  expect(()=>cleanMemory({x:'x'.repeat(2041)})).toThrow()
})
test('100 runs, two engines, one deterministic result',async()=>{
  const other=new NodeScriptRunner({timeoutMs:1000})
  try {
    const body='me.memory.n=Math.random();return [wait(1+Math.floor(100*Math.random())),walk("bar")]'
    const expected=await run(body)
    expect(expected.ok).toBe(true)
    for(let i=0;i<100;i++) expect(await (i%2?r:other).run('function next(me){\n'+body+'\n}',input())).toStrictEqual(expected)
  } finally {await other.dispose()}
},15000)

test('a resident can return actions past the old eight-action cutoff',async()=>{
  const plan=await run('return Array.from({length:20},()=>wait(1))')
  expect(plan.ok && plan.actions?.length).toBe(20)
})
