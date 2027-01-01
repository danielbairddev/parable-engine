import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Pictures } from '../host/pictures'
import { Table } from '../host/table'
import { sketched } from '../src/outdoors'
import { taproom } from '../host/taproom'
import { ITEMS } from '../src/build'
import { drawn, slug } from '../src/pictures'
import { centre } from '../src/world'

let t:Table,dir:string
const wanted=()=>t.pictures!.list.map(w=>w.name)
beforeEach(()=>{dir=mkdtempSync(join(tmpdir(),'parable-'));t=new Table(taproom);t.pictures=new Pictures(dir)})
afterEach(()=>rmSync(dir,{recursive:true}))

it('lets in somebody nobody has drawn, and asks for a picture once',()=>{
  const dog={name:'Biscuit',role:'a friendly stray',look:'Shaggy Dog',hello:'Woof.',at:centre(6,8)}
  expect(t.game.town.create('biscuit',{...dog})).toBeNull()
  expect(t.game.town.create('biscuit2',{...dog,name:'Crumb'})).toBeNull()
  expect(t.game.world.npcs.find(n=>n.id==='biscuit')!.sprite).toBe('shaggy_dog')
  expect(t.pictures!.list).toMatchObject([{name:'shaggy_dog',kind:'person',title:'Biscuit',about:'a friendly stray'}])
  expect(t.game.town.create('carl',{...dog,look:'carter'})).toBeNull()
  expect(wanted()).toEqual(['shaggy_dog'])
})
it('builds a thing nobody has drawn as a real object of the right stuff',()=>{
  const piano={make:'prop',item:'grand piano',label:'Grand piano',of:'wood',size:'large',wide:2,about:'Badly out of tune.',room:'',x:8,y:8}
  expect(t.game.built.trial([piano])).toEqual([])
  expect(wanted()).toEqual([])
  expect(t.game.built.make(piano)).toBeNull()
  expect(t.game.built.make({make:'prop',item:'gong',of:'metal',room:'',x:3,y:3})).toBeNull()
  const list=t.snapshot().objects,it=list.find(o=>o.name==='Grand piano')!
  expect(it.squares).toHaveLength(2)
  expect(it.max).toBeGreaterThan(20)
  expect(t.game.world.open(it.squares[0].x,it.squares[0].y)).toBe(false)
  expect(t.pictures!.list).toMatchObject([{name:'grand_piano',kind:'object',wide:2},{name:'gong',about:expect.stringMatching(/count it as metal, but paint what the words describe/)}])
  t.game.wreck(it.id)
  expect(t.snapshot().objects.find(o=>o.id===it.id)!.broken).toBe(true)
})
it('shows a picture as soon as it is there, and remembers requests',()=>{
  t.game.town.create('dog',{name:'Dog',role:'a dog',look:'dog',hello:'',at:centre(6,8)})
  expect(t.frame().art).toEqual({})
  writeFileSync(join(dir,'dog_left.png'),'x');writeFileSync(join(dir,'notes.txt'),'x')
  t.pictures!.scan()
  expect(Object.keys(t.frame().art)).toEqual(['dog_left'])
  expect(t.pictures!.read('dog_left')!.toString()).toBe('x')
  expect(t.pictures!.read('../list')).toBeNull()
  const again=new Pictures(dir)
  expect(again.list).toMatchObject([{name:'dog',done:true}])
  expect(JSON.parse(readFileSync(join(dir,'list.local.json'),'utf8'))).toHaveLength(1)
})
it('has a picture for everything it can build by itself',()=>{
  for(const k of Object.values(ITEMS))expect(drawn(k.sprite)||sketched(k.sprite)||existsSync(`../art/wanted/${k.sprite}.png`),k.sprite).toBe(true)
  expect(slug("  The Duke's  Hat! ")).toBe('the_duke_s_hat')
})

it('takes every picture as provisional, asks for better ones, and leaves the final ones alone',()=>{
  const say=(text:string)=>t.dispatch({v:1,commands:[{op:'owner',text}]},true)[0],entry=(name:string)=>t.pictures!.list.find(w=>w.name===name),stands=(name:string)=>t.pictures!.standing(name)
  expect(t.game.built.make({make:'prop',item:'well',room:'',x:8,y:8})).toBeNull()
  // The game came with this one.
  expect(stands('well')).toBe('provisional')
  expect(say('redraw the well: older, with moss')).toMatchObject({ok:true})
  expect(entry('well')).toMatchObject({kind:'object',title:'Well',better:'older, with moss',done:false})
  expect(stands('well')).toBe('being redrawn')
  writeFileSync(join(dir,'well.png'),'picture')
  t.pictures!.scan()
  expect(entry('well')!.done).toBe(true)
  expect(stands('well')).toBe('provisional')
  expect(say('redraw well: rounder')).toMatchObject({ok:true})
  expect(entry('well')!.done).toBe(false)
  // The same old file doesn't count as the better one.
  t.pictures!.scan()
  expect(stands('well')).toBe('being redrawn')
  expect(say('final well')).toMatchObject({ok:true})
  expect(stands('well')).toBe('final')
  say('redraw grass: calmer')
  expect(entry('ground_grass')).toMatchObject({better:'calmer'})
  say('pictures')
  expect(t.pictures!.summary()).toMatch(/Final: Well\.\nBeing redrawn: grass \(calmer\)/)
  // It is all still known after a restart.
  expect(new Pictures(dir).standing('well')).toBe('final')
  say('redraw nonsense: nicer')
  expect(t.pictures!.list).toHaveLength(2)
  // What the game sketches by itself can be asked for too, wherever it grows.
  say('redraw oak tree: a real one')
  expect(entry('oak_tree')).toMatchObject({better:'a real one',done:false})
})
