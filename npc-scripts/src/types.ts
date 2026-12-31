export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type Memory = Record<string, Json>
export type Point = { x: number, y: number }
export type Direction = 'north' | 'south' | 'east' | 'west'
export type Pace = 'stroll' | 'walk' | 'run'
export type Emote = 'nod' | 'wave' | 'laugh' | 'sigh' | 'yawn' | 'shrug' | 'point' | 'startle'
export type Action =
  | { type: 'walk', to: string | Point, pace: Pace }
  | { type: 'wait', seconds: number }
  | { type: 'face', target: string | Point }
  | { type: 'use', place: string, seconds: number }
  | { type: 'say', text: string }
  | { type: 'emote', name: Emote }
  | { type: 'follow', person: string, seconds: number }
export type Entity = Point & { id: string, name: string, kind: string, distance: number }
export type Notice = Point & { kind: 'party' | 'person' | 'noise' | 'fight', who?: string }
export type Failure = { action: Action, code: string }
export type NPC = Point & { id: string, name: string, facing: Direction, home: string, work: string }
export type Reason = 'start' | 'done' | 'failed' | 'noticed'
export type Input = NPC & {
  day: number, hour: number, minute: number, reason: Reason, failure?: Failure, notice?: Notice,
  places: Entity[], people: Entity[], memory: Memory, seed?: number
}
export type Code = 'syntax' | 'no_next' | 'threw' | 'too_long' | 'out_of_memory' | 'stack' |
  'frozen' | 'bad_action' | 'bad_memory' | 'too_big' | 'crashed'
export type Fault = { ok: false, code: Code, message: string }
export type Success = { ok: true, actions: Action[] | null, memory: Memory }
export type Result = Fault | Success
export interface Runner {
  run(source: string, input: Input): Promise<Result>
}
export type Options = {
  timeoutMs?: number
  queueLimit?: number
  memoryBytes?: number
  interruptLimit?: number
  startupMs?: number
}
export function fault(code: Code, message: string): Fault {
  return {ok: false, code, message: message.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, 320)}
}
