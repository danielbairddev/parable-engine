import type { Admin, Check, Command, Creature, Point, State } from '../../rules-engine/src/index'
import type { Game, Save, Story } from '../src/game'
import type { Made, Order, Reaction } from '../src/town'
import type { Deed } from '../src/powers'
import type { Pt } from '../src/world'
import type { Desk, Wish } from './desk'
import { VERSION } from './version'

import type { Hidden } from '../src/hiding'
import type { Load } from '../src/objects'
import type { Memo } from '../src/manners'
export type Player =
  | {op:'gentle'}
  | {op:'give'; from:string; to:string; item:string}
  | { op:'keys'; x:number; y:number }
  | { op:'walk'; x:number; y:number }
  | { op:'lead'; index:number }
  | { op:'use'|'talk'|'attack'; id:string }
  /** A prepared line, by its id. `who` is whom they say it to. The leader walks over first, if they aren't talking yet. */
  | { op:'option'; id:string; who?:string; force?:boolean }
  /** Looks at any object, or hits it until it breaks. In a fight a smash is one attack. */
  | { op:'look'|'smash'; id:string }
  /** Holds a flame to an object, or beats out the fire on one. */
  | { op:'burn'|'douse'; id:string }
  /** Moves an object one square, toward `to` or away from the leader. */
  | { op:'push'; id:string; to?:Pt }
  /** Throws something small at a square, or at whoever stands on it. In a fight all four take an action. */
  | { op:'throw'; id:string; to:Pt }
  /** Opens a lid or goes through a shelf, and closes a lid. In a fight the first thing handled in a turn is free, the next takes an action. */
  | { op:'open'|'close'; id:string }
  /** Takes one thing, or everything, out of something open. Also picks a small thing up off the floor. */
  | { op:'take'; id:string; item?:string }
  /** Puts something from the bag into something open. */
  | { op:'put'; id:string; item:string }
  /** A hero drinks something: a name from the bag, the id of an object or of something in `things`, or plain words. In a fight it takes an action. */
  | { op:'drink'; what:string; who?:string }
  /** Tips out what sloshes in it. Takes an action. */
  | { op:'pour'; id:string }
  /** Picks up something too big for the bag, in both hands. */
  | { op:'lift'; id:string }
  /** Sets down what is in both hands. */
  | { op:'down'; to?:Pt }
  /** Puts something from the bag on the floor, or throws it. */
  | { op:'lay'; item:string; to?:Pt } | { op:'hurl'; item:string; to:Pt }
  /** Gets out of sight behind an object, or inside an empty barrel or crate. */
  | { op:'hide'; id:string; inside?:boolean }
  | { op:'leave'|'retry'|'halt' }
  | { op:'choice'; index:number; title:string }
  | { op:'say'; text:string }
  /** The owner of the game speaks, not a hero. Short commands run at once. Everything else becomes an order for the dungeon master. */
  | { op:'owner'; text:string }
  /** Answers an objection: go ahead after a warning, or let the plan go. Arguing is done with say. */
  | { op:'answer'; what:'do'|'drop' }
  /** Ends a pause. */
  | { op:'release' }
  | { op:'play'; command:Command; then?:Command[] }
  | { op:'rest'; long:boolean }
  | { op:'settings'; pace?:number; /** How long words stay on screen: 2 is twice as long as usual. */ linger?:number; autoReact?:boolean; autoEnd?:'never'|'nothing'|'steps'; auto?:string[]; together?:boolean; sneaking?:boolean; barks?:boolean }
  | { op:'new'; names?:Record<string,string>; gentle?:boolean }
  | { op:'load'; save:Save }

export interface Behavior { id:string; source:string; every?:number; memory?:unknown; who?:string }
export type Source =
  | { op:'read'; path:string }
  | { op:'write'; path:string; text:string }
  | { op:'commit'; paths:string[]; message:string }
  | { op:'revert'; hash:string }
  | { op:'reload' }
export type Activity = {
  phase:'watching'|'turn'|'tool'|'note'|'error'|'offline'|'heartbeat'
  text?:string; session?:string; tool?:string;
  /** What a turn is for, and what it is about: an answer, an order, the place at the end of a road, or what comes next. */
  task?:'answer'|'order'|'place'|'muse'|'read'; about?:string; road?:string; outcome?:string; observed?:number[]
}
export type Instruction = Player | Source
  | { op:'report'; activity:Activity }
  | { op:'rule'; command:Command }
  | { op:'admin'; change:Admin }
  | { op:'patch'; id:string; value:Partial<Creature> }
  | { op:'spawn'; id:string; person:Made }
  | { op:'fight'; battle:NonNullable<Game['battle']>; teams:Record<string,string> }
  | { op:'join'; id:string; team:string }
  | { op:'order'; id:string; orders:Order[] }
  | { op:'react'; reactions:Reaction[] }
  | { op:'deed'; action:Partial<Deed> & {do:string; force?:boolean}; force?:boolean }
  | { op:'routine'; id:string; source:string }
  | { op:'law'; law:Behavior }
  | { op:'drop'; id:string }
  | { op:'action'; name:string; data?:unknown }
  | { op:'flag'; key:string; value:unknown }
  /** In a fight a scene stops everybody, so it needs `force`. */
  | { op:'scene'; title:string; text:string; choices:{label:string; actions:Instruction[]}[]; force?:boolean }
  /** An ability check by one hero. Answers with ok, total and die, and carries out what follows. In a fight it is how a trick
   * is tried: it takes the action of the hero whose turn it is, and text says what they do ("pulls the bookcase over").
   * A save, or a check by somebody else, costs nothing. */
  | { op:'check'; who?:string; text?:string; stat:Check; dc:number; advantage?:boolean; save?:boolean; win?:Instruction[]; lose?:Instruction[] }
  /** Pushes back before a plan happens. "warn" asks whether they are sure, "no" says it can't work and why. */
  | { op:'object'; firm:'warn'|'no'; text:string; plan?:string }
  /** Pauses the world while something big is worked out, 120 seconds at most. The player can end it. */
  | { op:'hold'; text:string; seconds?:number }
  | { op:'carry' }
  /** Reports that an order from the owner is carried out, and how. */
  | { op:'done'; id:number; text:string }
  | { op:'snapshot' }
export interface Request<T=Instruction> { v:typeof VERSION; commands:T[] }
export type Result = {ok:true; value?:unknown} | {ok:false; error:{code:string; message:string}}
export type Message = {v:typeof VERSION; seq:number; at:number; kind:string; data:unknown}
export type Maker = (g:Game)=>Story
export type Extension = (game:Game,data:unknown,send:(cmd:Instruction)=>Result)=>unknown
/** One object in the room the party is in. Its id works in look, smash, burn, douse, push and throw, and in the deeds for objects. */
export interface Seen { id:string; name:string; material:string; ac:number; hp:number; max:number; squares:Pt[]; /** Pounds. */ weight:number;
  /** On fire. */ burning?:true; /** What runs out when it breaks. */ holds?:string; /** What is in it. The heroes only know once it is open. */ inside?:string[]; open?:true; /** Why the heroes can't move it. */ stuck?:string; broken?:true; /** Why it can't be broken. */ fixed?:string }
export interface Snapshot {
  v:typeof VERSION; seq:number; room:string|null; rooms:Story['map']['names']; state:State
  party:Game['party']; npcs:Story['npcs']; orders:ReturnType<Game['town']['saveOrders']>
  /** Where the party hides outside a fight, and how well. */ hidden?:Hidden; /** What heroes carry in both hands. */ carrying?:Record<string,Load>
  /** What people saw the heroes do with their things, and how angry they are about it. */ manners?:Memo
  goals:string[]; objects:Seen[]; things:Omit<Story['things'][number],'use'|'show'>[]
  scene:Omit<NonNullable<Game['scene']>,'choices'> & {choices:{label:string;hint?:string}[]} | null
  owner:Wish[]; dispute?:Desk['dispute']; held?:string
  keys:Pt; flags:Game['flags']; laws:Behavior[]; time:number
}
