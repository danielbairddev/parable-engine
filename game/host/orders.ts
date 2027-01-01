import { distance, type Creature, type State } from '../../rules-engine/src/index'
import { actionsFor, type Action } from '../src/combat'

/** What the rules can carry out as it stands, in the form the `act` deed takes. */
export type Order = { text: string; to: string }

const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean)
const the = '(?:the |a |an |my |his |her |their |our |that |this )?'

/** An action by its name or the last part of it: "bow" for a shortbow, "potion" only when there is just one. */
function called(list: Action[], name: string) {
  const want = words(name.replace(new RegExp('^' + the), '')).join(' ')
  if (!want) return undefined
  const label = (a: Action) => words(a.label).join(' ')
  const whole = list.find(a => label(a) === want || a.key.toLowerCase() === want)
  if (whole) return whole
  const part = list.filter(a => want.length > 2 && (label(a).endsWith(want) || label(a).startsWith(want + ' ')))
  return part.length === 1 ? part[0] : undefined
}

/** Plain words for something the rules have a name for, such as "attack the rat with my axe", "fire bolt on the spider" or "end my turn".
 * Every word has to fit. With anything left over, as in "stab it in the eye", there is something to judge, and this answers nothing. */
export function order(text: string, s: State, me: string, name: (id: string) => string): Order | undefined {
  const fight = !!s.order.length, self = s.creatures[me]
  if (!self) return undefined
  const line = text.trim().toLowerCase().replace(/\u2019/g, "'").replace(/[.!]+$/, '').replace(/^i'(?:ll|d like to|m going to) /, 'i ')
    .replace(new RegExp(`^(?:i|we|let's|(?:the )?${name(me).toLowerCase()}),? `), '').replace(/^(?:(?:want to|try to|will|going to|quickly|carefully|now|then|please|just) )+/, '').replace(/ (?:now|please|again)$/, '')
  if (fight && /^(?:(?:ends?|finish(?:es)?|pass(?:es)?|skips?)(?: (?:my|the|his|her|their|this|our))?(?: turn)?|(?:i'm |i am )?done)$/.test(line)) return { text: 'end', to: '' }

  const list = actionsFor(s, me), near = (l: Creature[]) => l.sort((a, b) => distance(self, a) - distance(self, b))
  const seen = near(Object.values(s.creatures).filter(c => c.type !== 'object' && !c.dead && !c.hidden)), foes = seen.filter(c => c.team !== self.team && c.hp > 0)
  /** The one somebody means. Among several of a kind it is the nearest, as for anybody who says "the rat". */
  const whom = (said: string, of: Creature[]) => {
    const w = said.replace(new RegExp('^' + the), '')
    if (/^(?:me|myself|self)$/.test(w)) return of.find(c => c.id === me)
    if (/^(?:it|him|them|enemy|foe|monster|nearest|closest|(?:nearest|closest) (?:one|enemy|foe|monster))$/.test(w)) return of[0]?.team === self.team ? undefined : of[0]
    const want = words(w.replace(/^(?:nearest|closest) /, ''))
    return want.length ? of.find(c => { const has = words(name(c.id) + ' ' + c.id); return want.every(x => has.includes(x)) }) : undefined
  }
  const use = (a: Action | undefined, on: string): Order | undefined => {
    if (!a) return undefined
    if (a.aim === 'now') return on ? undefined : { text: a.key, to: '' }
    const hostile = a.aim === 'foe' || a.aim === 'darts' || a.aim === 'spot', of = hostile ? foes : seen.filter(c => c.team === self.team)
    // Nobody named: an attack goes for whoever is nearest. Help could be meant for anybody, except what one drinks.
    const t = on ? whom(on, of) : hostile && a.group !== 'move' ? foes[0] : a.group === 'item' ? self : undefined
    return t && { text: a.key, to: t.id }
  }
  let m: RegExpExecArray | null
  if (fight && (m = /^(?:attacks?|hits?|strikes?|stabs?|slash(?:es)?|smash(?:es)?|shoots?|fights?)(?: (.+?))?(?: (?:with|using) (.+))?$/.exec(line))) {
    const shoot = line.startsWith('shoot'), foe = m[1] ? whom(m[1], foes) : foes[0]
    if (foe && m[2]) return use(called(list.filter(a => a.aim === 'foe' || a.aim === 'darts'), m[2]), foe.id)
    if (foe && shoot) return use(list.find(a => a.group === 'attack' && a.range > 20), foe.id)
    return foe && { text: 'attack', to: foe.id }
  }
  if (fight && (m = /^(?:moves?|goe?s?|walks?|runs?|steps?|charges?)(?: (?:up|over|closer|right))?(?: (?:to|toward|towards|next to|at))? (.+)$/.exec(line))) {
    const foe = whom(m[1], seen.filter(c => c.id !== me))
    return foe && { text: 'move', to: foe.id }
  }
  const body = line.replace(new RegExp('^(?:casts?|uses?|takes?|drinks?|do) ' + the), ''), drink = /^drinks? /.test(line)
  for (const a of list) {
    if (drink && a.group !== 'item') continue
    // Outside a fight "light" and "help" are also everyday words, so there a spell has to be cast, and a potion drunk or used.
    if (!fight && body === line) continue
    const label = a.label.toLowerCase()
    if (body === label) return use(a, '')
    if (body.startsWith(label + ' ')) return use(a, body.slice(label.length + 1).replace(/^(?:on|at|against|to|over) /, ''))
  }
  if ((m = /^(.+?)(?: (?:on|at|against) (.+))?$/.exec(body)) && body !== line) return use(called(list, m[1]), m[2] ?? '')
  return undefined
}
