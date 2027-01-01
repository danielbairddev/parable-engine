/** The performance meter. Type /perf in the chat box to show or hide it. */
import type { Health } from '../host/patch'
import { make } from './dom'

const KEY='parable:perf', WIDTH=180, HEIGHT=36
/** Filled in by the connection to the host. */
export const net={bytes:0,updates:0,gap:0,last:0,order:0,host:null as Health|null,lost:false}
let box:HTMLElement|null=null,text:HTMLElement,graph:CanvasRenderingContext2D
let frames:number[]=[],work:number[]=[],split:Record<string,number>={},since=0,previous=0
const history:number[]=[]

const show=(on:boolean)=>{
  box?.remove(); box=null; if(!on)return
  const canvas=make('canvas',{width:WIDTH,height:HEIGHT}); text=make('pre',{}); graph=canvas.getContext('2d')!
  box=make('div',{id:'perf',ariaHidden:'true'},text,canvas); document.body.append(box)
  frames=[];work=[];split={};since=previous=0;history.length=0;Object.assign(net,{bytes:0,updates:0,gap:0})
}
/** Runs a line that is meant for the page and not for the table. Returns false for everything else. */
export function local(line:string):boolean{
  if(!/^\/perf\b/i.test(line.trim()))return false
  const on=!box; show(on); try{localStorage.setItem(KEY,on?'1':'')}catch{/* it just won't be remembered */} return true
}
export const resume=()=>{try{if(localStorage.getItem(KEY))show(true)}catch{/* no storage */}}

const mean=(l:number[])=>l.reduce((a,b)=>a+b,0)/(l.length||1), ms=(n:number)=>n.toFixed(1).padStart(5)
/** Times one part of a frame. */
export function timed<T>(name:string,run:()=>T):T{
  if(!box)return run(); const from=performance.now(); try{return run()}finally{split[name]=(split[name]??0)+performance.now()-from}
}
/** Call at the end of every frame, with the time it started. */
export function measure(start:number){
  if(!box)return; const now=performance.now()
  if(previous){frames.push(start-previous);history.push(start-previous);if(history.length>WIDTH/2)history.shift()}
  previous=start;work.push(now-start);since||=now
  if(now-since<1000||!frames.length)return
  const s=(now-since)/1000,h=net.host,n=work.length
  text.textContent=[
    `${Math.round(frames.length/s)} fps   slowest frame ${Math.max(...frames).toFixed(0)} ms`,
    `page ${ms(mean(work))} ms   worst ${Math.max(...work).toFixed(1)}`,
    ...Object.entries(split).map(([k,t])=>`  ${k.padEnd(8)}${ms(t/n)} ms`),
    net.lost?'host  not connected':`host  ${Math.round(net.updates/s)} updates/s   ${(net.bytes/1024/s).toFixed(0)} KB/s`,
    `  longest wait ${net.gap.toFixed(0)} ms`,
    ...(h?[`  tick ${ms(h.tick)} ms   worst ${h.worst.toFixed(0)}`,`  save ${ms(h.save)} ms   ${Math.round(h.saveKB)} KB`]:[]),
    `  your last order took ${net.order.toFixed(0)} ms`].join('\n')
  graph.clearRect(0,0,WIDTH,HEIGHT)
  // Green is smooth, yellow misses a beat, red is a visible hitch.
  history.forEach((f,i)=>{const tall=Math.min(HEIGHT,f/100*HEIGHT*2);graph.fillStyle=f<20?'#7fce7a':f<40?'#ffd678':'#ff7a66';graph.fillRect(i*2,HEIGHT-tall,1,tall)})
  frames=[];work=[];split={};since=now;net.bytes=net.updates=net.gap=0
}
