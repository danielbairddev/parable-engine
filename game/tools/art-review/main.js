import { loadArt, sprites, sheets, canvasOf } from '../../src/art'
import atlas from '../../../art/game/atlas.json'
import { View, T } from '../../src/render'
import { locations, stage } from './scenes'

const $ = selector => document.querySelector(selector)
const byId = id => document.getElementById(id)
const button = (id,action) => { byId(id).onclick = action }
const status = $('#status')
const world = $('#world'), dialog = $('dialog'), main = $('main')
const search = $('#search'), filter = $('#filter'), scene = $('#scene')
const entries = new Map()
const overlay = {hover:null, reach:null, path:[], mark:[], area:null, ring:null,
  good:true, labels:false, all:false, object:null}
let view, game, paused = false, full = false, clock = 0, last = 0
let results = [], selected, frames = [], frame = 0, playing = false

function report(error) {
  status.hidden = false
  status.textContent = String(error)
  console.error(error)
}
window.addEventListener('error', e => report(e.message))
window.addEventListener('unhandledrejection', e => report(e.reason))

function register(key, piece, source) {
  entries.set(key,{piece,source})
}
function piece(sheet,x,y,w,h) {
  return {sheet,x,y,w,h,ax:Math.round(w/2),ay:h,size:[w,h]}
}
async function load() {
  await loadArt()
  for (const [key,p] of Object.entries(sprites)) register(key,p,'Game sheets')
  for (const [key,p] of Object.entries(atlas.tiles)) register(key,p,'Tiles')
  for (const [source,sheet,rows] of [['Portraits','portraits.png',5],['Icons','icons.png',10]]) {
    const w = sheets[sheet].width/4, h = sheets[sheet].height/rows
    for (let i=0;i<4*rows;i++) register(source.toLowerCase()+'_'+i,piece(sheet,i%4*w,Math.floor(i/4)*h,w,h),source)
  }
  const response = await fetch('./catalog')
  if (!response.ok) throw Error('Could not read the art folders')
  const files = await response.json()
  await Promise.all(files.map(async ({key,stamp,source})=>{
    const img = new Image()
    img.src = './'+key+'.png?'+stamp
    await img.decode()
    const id = 'review:'+key
    sheets[id] = img
    const p = piece(id,0,0,img.width,img.height)
    if (entries.has(key)) register('original_'+key,entries.get(key).piece,'Game sheets')
    register(key,p,source==='wanted'?'Latest art':'Objects')
    sprites[key] = p
    if (key==='ground_grass') {
      for (let i=0;i<16;i++) sprites['grassPatch'+i] = piece(id,i%4*T,Math.floor(i/4)*T,T,T)
    }
  }))
  // As in the game, rightward steps are reflections of leftward ones.
  for (const {key} of files) {
    if (!/_left(_\d+)?$/.test(key)) continue
    const right = key.replace(/_left(?=_|$)/,'_right')
    if (files.some(file=>file.key===right)) continue
    const p = sprites[key], [c,g] = canvasOf(p.w,p.h)
    g.translate(p.w,0)
    g.scale(-1,1)
    g.drawImage(sheets[p.sheet],0,0)
    sheets[right] = c
    sprites[right] = {...p,sheet:right}
  }
  for (const key of entries.keys()) {
    if (/_(left|right|up|down)_0$/.test(key) && entries.has(key.slice(0,-2)+'_1')) sprites[key.slice(0,-2)] = sprites[key]
  }
}

function picture(key,width,height) {
  const p = entries.get(key).piece
  const w = p.w ?? atlas.cell, h = p.h ?? atlas.cell
  const [c,g] = canvasOf(w,h)
  g.drawImage(sheets[p.sheet],p.x,p.y,w,h,0,0,w,h)
  const scale = Math.max(1,Math.floor(Math.min(width/w,height/h,10)))
  c.style.width = w*scale+'px'
  c.style.height = h*scale+'px'
  return c
}
function sequence(key) {
  const base = key.replace(/_\d+$/,'')
  if (!entries.has(base+'_0') || !entries.has(base+'_1') || /^(tile_|counter|bookcase|rubble|icons|portraits)/.test(base)) return [key]
  const list = []
  while (entries.has(base+'_'+list.length)) list.push(base+'_'+list.length)
  return list
}
function refresh() {
  const query = search.value.toLowerCase().trim().replaceAll(' ','_')
  results = [...entries.keys()].filter(key => key.includes(query) &&
    (!filter.selectedIndex || (filter.value==='Animations' ? sequence(key).length>1 && key.endsWith('_0') : entries.get(key).source===filter.value)))
    .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
  $('#count').textContent = results.length+' assets'
  const grid = $('#grid')
  grid.replaceChildren()
  for (const key of results) {
    const tile = document.createElement('button')
    const box = document.createElement('span')
    box.append(picture(key,122,111))
    tile.append(box,key.replaceAll('_',' '))
    tile.title = key
    tile.onclick = ()=>inspect(key)
    grid.append(tile)
  }
  if (!results.length) grid.textContent = 'No matches. Try a shorter name or another collection.'
}
function showAssets(open) {
  main.hidden = !open
  $('footer').hidden = open
  $('.tools').hidden = open
  $('#assets').setAttribute('aria-pressed',String(open))
  $('#maps').setAttribute('aria-pressed',String(!open))
  if (open) { refresh(); search.focus() }
}
function paint() {
  const key = frames[frame], p = entries.get(key).piece
  const box = $('#stage')
  box.replaceChildren(picture(key,box.clientWidth-12,box.clientHeight-12))
  $('code').textContent = p.size.join(' × ')+' px'+(frames.length>1?' · Frame '+(frame+1)+' / '+frames.length:'')
  $('#loop').textContent = playing?'Pause':'Play'
}
function inspect(key) {
  if (!entries.has(key)) return
  selected = key
  frames = sequence(key)
  frame = Math.max(0,frames.indexOf(key))
  playing = frames.length>1
  $('#frames').hidden = frames.length===1
  $('#source').textContent = entries.get(key).source
  $('h1').textContent = key.replaceAll('_',' ')
  if (!dialog.open) dialog.showModal()
  paint()
}
function step(n) {
  frame = (frame+n+frames.length)%frames.length
  paint()
}
function browse(n) {
  const keys = main.hidden ? [...entries.keys()].sort() : results
  inspect(keys[(keys.indexOf(selected)+n+keys.length)%keys.length])
}
button('close',()=>dialog.close())
button('last',()=>browse(-1))
button('forward',()=>browse(1))
button('before',()=>{playing=false;step(-1)})
button('after',()=>{playing=false;step(1)})
button('loop',()=>{playing=!playing;paint()})
button('backdrop',()=>{const box=$('#stage'); box.className = ({'':'light',light:'dark',dark:''})[box.className]})
button('find',()=>{
  dialog.close()
  filter.selectedIndex = 0
  search.value = selected.replace(/_(left|right|down|up)(_[0-9]+)?$/,'').replace(/_(broken|damaged|ashes|burnt)$/,'')
  showAssets(true)
  main.scrollTop = 0
})
setInterval(()=>{ if (dialog.open && playing) step(1) },160)
dialog.onclick = e => {
  if (e.target!==dialog) return
  const r = dialog.getBoundingClientRect()
  if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close()
}
search.oninput = filter.onchange = ()=>{main.scrollTop=0;refresh()}
button('maps',()=>{
  showAssets(false)
  history.replaceState(null,'','#'+(scene.selectedIndex+1))
})
button('assets',()=>showAssets(true))

function fit() {
  const scale = Math.min(innerWidth/(24*T),(innerHeight-125)/(17*T))
  view.zoomed = Math.max(1.5,Math.floor(scale*devicePixelRatio)/devicePixelRatio)
  view.free = {x:13*T,y:9.5*T}
}
function change(index) {
  scene.selectedIndex = (index+locations.length)%locations.length
  game = stage(scene.selectedIndex)
  view = new View(world,$('#over'),game)
  view.draw(clock,.2,overlay)
  fit()
  history.replaceState(null,'','#'+(scene.selectedIndex+1))
}
function draw(now) {
  const dt = Math.min(.1,(now-last)/1000)
  if (!main.hidden || dialog.open || document.hidden || dt<.03) {
    requestAnimationFrame(draw)
    return
  }
  last = now
  if (!paused) clock += dt
  for (const n of game.world.npcs) if (n.pace) {
    const length = n.pace, progress = (clock*1.55)%(length*2)
    const horiz = n.dir==='left'||n.dir==='right'
    n.dir = horiz ? (progress<length?'right':'left') : (progress<length?'down':'up')
    n[horiz?'x':'y'] = n.home[horiz?'x':'y']+Math.min(progress,2*length-progress)
    n.walked = clock*2.3
  }
  view.draw(clock,paused?0:dt,overlay)
  requestAnimationFrame(draw)
}

function hit(x,y) {
  const pt = view.toWorld(x,y)
  const person = [...game.bodies,...game.world.npcs].find(n=>!n.gone && Math.abs(n.x-pt.x)<.5 && pt.y>n.y-1.45 && pt.y<n.y+.25)
  if (person) {
    const pose = person.sprite+'_'+person.dir
    if (entries.has(pose+'_0')) return pose+'_0'
    if (entries.has(pose.replace('_right','_left')+'_0')) return pose.replace('_right','_left')+'_0'
    return entries.has(pose) ? pose : pose.replace(/_right$/,'_left')
  }
  const prop = view.objectAt(pt)
  if (prop) return prop.split('@')[0]
  const m = game.story.map, tile = m.floors[Math.floor(pt.y)*m.w+Math.floor(pt.x)]
  return tile?.startsWith('grassPatch')?'ground_grass':tile
}
let drag
world.onpointerdown = e => {
  world.setPointerCapture(e.pointerId)
  drag = {x:e.clientX,y:e.clientY,distance:0}
}
world.onpointermove = e => {
  if (!drag) return
  const dx=e.clientX-drag.x, dy=e.clientY-drag.y
  drag.distance+=Math.hypot(dx,dy)
  view.pan(dx,dy)
  drag.x=e.clientX
  drag.y=e.clientY
}
world.onpointerup = e => {
  if (drag && drag.distance<5) inspect(hit(e.clientX,e.clientY))
  drag = null
}
world.onpointercancel = ()=>{drag=null}
world.onwheel = e=>{
  e.preventDefault()
  view.zoomBy(-Math.sign(e.deltaY),{x:e.clientX,y:e.clientY})
}
button('light',()=>{
  full = !full
  world.style.filter = full?'brightness(1.65)':''
  $('#light').textContent = full?'Scene light':'Brighten'
})
button('pause',()=>{paused=!paused;$('#pause').textContent = paused?'Play':'Pause'})
button('prev',()=>change(scene.selectedIndex-1))
button('next',()=>change(scene.selectedIndex+1))
button('plus',()=>view.zoomBy(1))
button('minus',()=>view.zoomBy(-1))
button('fit',fit)
scene.onchange = ()=>change(scene.selectedIndex)
window.onresize = ()=>{view?.resize(); if (dialog.open) paint()}
window.onkeydown = e=>{
  if (e.metaKey || e.altKey || e.ctrlKey) return
  if (dialog.open) {
    if (e.key==='ArrowRight') browse(1)
    if (e.key==='ArrowLeft') browse(-1)
    return
  }
  if (e.key==='Escape') return showAssets(false)
  if (!main.hidden || !view || e.target===scene) return
  const actions = {ArrowLeft:()=>view.pan(75,0), ArrowRight:()=>view.pan(-75,0),
    ArrowUp:()=>view.pan(0,75),ArrowDown:()=>view.pan(0,-75),'+':()=>view.zoomBy(1),
    '-':()=>view.zoomBy(-1),PageDown:()=>change(scene.selectedIndex+1),PageUp:()=>change(scene.selectedIndex-1)}
  if (Object.hasOwn(actions,e.key)) {e.preventDefault();actions[e.key]()}
}
async function start() {
  await load()
  for (const name of locations) scene.add(new Option(name))
  const latest = location.hash==='#latest'
  change(Math.max(0,(parseInt(location.hash.slice(1),10)||1)-1))
  if (latest) {
    filter.selectedIndex = 1
    showAssets(true)
    history.replaceState(null,'','#latest')
  }
  status.hidden = true
  requestAnimationFrame(draw)
}
start().catch(report)
