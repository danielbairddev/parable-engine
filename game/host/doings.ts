import { itemName } from '../src/combat'
import type { Game } from '../src/game'
import type { Deed } from '../src/powers'

/** Deeds on an object, as the players read them. */
const ON:Record<string,string>={break:'breaks',burn:'sets fire to',douse:'puts out',tip:'tips over',open:'opens',close:'closes'}
/** One sentence on what the dungeon master does with the heroes or the things around them, so that nobody has to guess whose hand it was.
 * Nothing for what shows by itself, such as words, or for what goes on behind the screen. */
export function doing(g:Game,{do:what,who,to,text}:Deed):string|undefined {
  const dm='The Dungeon Master ',low=who.trim().toLowerCase(),hero=g.party.find(b=>b.id===low||b.name.toLowerCase()===low)
  const party=/^(the )?(party|heroes|hero|leader|everyone)$/.test(low),them=hero?g.the(hero.id):'the party'
  const called=(w:string)=>{
    const key=w.trim().toLowerCase(),thing=g.story.things.find(t=>t.id.toLowerCase()===key),names=g.story.map.names,room=Object.keys(names).find(r=>r.toLowerCase()===key)
    const someone=g.state.creatures[w.trim()]&&g.the(w.trim())||g.world.npcs.find(n=>n.id===key)?.name
    if(someone)return someone
    const name=thing?.label??(room?names[room]:/@/.test(w)?g.objects.get(w)?.kind.name:undefined)
    return name?'the '+name.replace(/^The /,'').replace(/^[A-Z](?=[a-z])/,c=>c.toLowerCase()):/^\s*\d+\s*,\s*\d+\s*$/.test(w)?'another spot':w.trim()
  }
  const object=(w:string)=>{const o=w&&g.objects.find(w);return o?g.objects.the(o.id):called(w)}
  switch(what){
    case 'go':return hero||party||!who&&to?dm+'sends '+them+' to '+called(to)+'.':undefined
    case 'command':{const m=/^\/?go (.+)$/i.exec(text.trim());return m?dm+'puts the party in '+called(m[1])+'.':undefined}
    case 'act':return dm+'has '+(hero||!g.mine?them:g.the(g.mine))+(/^(end|end ?turn|wait|done|pass)$/i.test(text)?' end the turn.':/^(move|walk|go|step|run)$/i.test(text)?' move toward '+called(to)+'.':!text||/^(attack|hit|strike|shoot)$/i.test(text)?' attack '+(/^(the )?(nearest|closest)?$/i.test(to)?'the nearest enemy':called(to))+'.':': '+itemName(text)+(to?', '+called(to):'')+'.')
    case 'drink':return dm+'has '+(hero?them:g.the(g.mine??g.leader.id))+' drink: '+called(to||text)+'.'
    case 'mend':return dm+'repairs '+(/^all$/i.test(to||text)?'everything':object(to||text||who))+'.'
    case 'harm':case 'afflict':return hero||party?dm+(what==='harm'?'rules that '+them+(party?' take':' takes')+' harm: '+text+'.':/^off$/i.test(to)?'rules that '+them+(party?' are':' is')+' no longer '+text+'.':'rules that '+them+(party?' are':' is')+' '+text+'.'):undefined
    case 'lose':return dm+'takes this from '+them+': '+text+'.'
    case 'move':return hero||party?dm+'sends '+them+' to '+called(to)+'.':g.objects.find(who||text)?dm+'moves '+object(who||text)+'.':undefined
  }
  const on=to||text||who
  return ON[what]&&on?dm+ON[what]+' '+object(on)+'.':undefined
}
