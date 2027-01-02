/** What the map browser needs to know about an adventure. An adventure may bring a guide.ts of its own. Without one, `plain` makes do with what the story itself says. */
import type { Creature } from '../../rules-engine/src/index'
import type { Game } from '../src/game'
import { levelOf } from '../src/build'

export interface Spot { x: number; y: number }
export type Kind = 'treasure' | 'secret' | 'danger' | 'clue' | 'note'
/** One part of a map: its number in the book, what the players are told, and what the dungeon master knows. */
export interface Area { number?: number; name?: string; read?: string; notes?: [Kind, string][] }
export interface Floor {
  id: string; name: string; /** Which part of the adventure it belongs to. */ place: string; about: string
  /** Any room on it. */ room: string; /** The rooms that get a number on the map, in order. */ areas: string[]
}
/** Somebody or something standing ready. Without `at` they are on the move on that floor. */
export interface Cast { creature: Creature; room: string; floor?: string; at?: Spot; /** What makes them appear, or what they do. */ when?: string; /** On the side of the heroes, or of nobody. */ friend?: boolean }
export interface Person { name: string; look: string; role: string; about: string; floor?: string; room?: string }
/** A map that is only notes so far. */
export interface Chart { id: string; name: string; about: string; rows: string[]; colors: Record<string, string>; pins: { id: string; number?: number; name: string; x: number; y: number; about: string; notes?: [Kind, string][]; people?: { name: string; role: string; about: string }[] }[] }
export interface Guide {
  about: string
  chapters: { name: string; about: string; state: 'playable' | 'notes' | 'not started'; floor?: string }[]
  places: { id: string; name: string; moods?: { id: string; name: string }[] }[]
  floors: Floor[]; areas: Record<string, Area>; people: Person[]
  secrets: { edge: string; name: string }[]
  cast(place: string, mood?: string): Cast[]
  charts?(): Promise<Chart[]>
}

export const KINDS: Record<Kind, string> = { treasure: 'Treasure', secret: 'Hidden', danger: 'Danger', clue: 'Clue', note: 'Good to know' }

/** A guide for an adventure that has none. */
export function plain(g: Game): Guide {
  const m = g.story.map, order: string[] = [], levels = new Map<string, string[]>()
  for (const r of m.rooms) if (r && !order.includes(r)) order.push(r)
  for (const r of order) { const l = levelOf(m, r); levels.set(l, [...(levels.get(l) ?? []), r]) }
  const [up, down] = g.story.words?.levels ?? ['Above', 'Below']
  return {
    about: g.story.tagline ?? '', chapters: [], places: [{ id: 'all', name: 'Maps' }], secrets: [], areas: {}, cast: () => [],
    floors: [...levels].map(([id, rooms], i) => ({ id: `floor-${i + 1}`, name: id === 'up' ? up : id === 'down' ? down : m.names[id.replace(/^place:/, '')] ?? `Map ${i + 1}`, place: 'all', about: '', room: rooms[0], areas: rooms })),
    people: g.story.npcs.map(n => ({ name: n.name, look: n.sprite, role: g.story.people?.[n.id]?.role ?? '', about: '', room: g.roomAt(n) ?? undefined }))
  }
}
