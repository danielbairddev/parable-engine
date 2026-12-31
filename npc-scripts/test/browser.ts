import {ScriptRunner} from '../src'
import {input} from './scene'

// Open /test/browser.html through Vite to exercise the actual browser adapter.
async function verify() {
  const runner=new ScriptRunner({startupMs:10000})
  const view=input()
  try {
    const first=await runner.run('function next(me){me.memory.test=1;return wait(8)}',view)
    if(!first.ok||first.memory.test!==1) throw Error(JSON.stringify(first))
    const spin=await runner.run('function next(){for(;;){}}',view)
    if(spin.ok||spin.code!=='too_long') throw Error(JSON.stringify(spin))
    const frozen=runner.run('function next(){let a=[];a[4294967290]=1;a.indexOf(5);return []}',view)
    const good=runner.run('function next(){return say("Hello!")}',view)
    const failure=await frozen
    if(failure.ok||failure.code!=='frozen') throw Error(JSON.stringify(failure))
    const recovered=await good
    if(!recovered.ok||recovered.actions?.[0]?.type!=='say') throw Error(JSON.stringify(recovered))
    return 'PASS: module worker, QuickJS, interrupt, termination and recovery. '+JSON.stringify(runner.stats)
  } finally {await runner.dispose()}
}
declare const document:{getElementById(id:string):{textContent:string}}
verify().then(text=>{document.getElementById('result').textContent=text},
  e=>{document.getElementById('result').textContent='FAIL: '+String(e)})
