/** What a place is made of. Campaign maps are written with these types. */
import type { Board } from '../../rules-engine/src/index';
import type { Liquid, Material, Size } from './objects';

export interface Prop {
  id?: string; sprite: string;
  /** What it is, for a thing that was thought up while playing. */ like?: { name?: string; of?: Material; size?: Size; about?: string; opens?: 'lid' | 'shelf'; holds?: Liquid; weak?: boolean; light?: boolean };
  /** What is in it. Without this it holds whatever such a thing usually does. */ in?: string[]; /** Nothing runs out of it. */ dry?: boolean;
  /** Where its feet are, in squares. */
  x: number; y: number;
  /** Something to sit on: whoever is in its square is drawn on top of it. */ seat?: boolean;
  /** Names this one object for good. */ key?: string; /** The squares it fills, if it is in the way. */ on?: { x: number; y: number }[]; /** Only pieces are left. */ broken?: boolean; /** Broken, but still in its place. */ cracked?: boolean; /** Broken by fire. */ burnt?: boolean;
  flat?: boolean; /** Hangs on the wall behind it, and vanishes when that wall is cut away. */ wall?: boolean; hidden?: boolean; shadow?: boolean;
}
export interface Light { x: number; y: number; radius: number; color: [number, number, number]; flame?: [number, number]; steady?: boolean }
export interface GameMap { w: number; h: number; rooms: (string | null)[]; names: Record<string, string>; /** Rooms with daylight or many lamps. */ bright: string[]; floors: string[]; props: Prop[]; lights: Light[]; board: Board; /** Rooms that don't belong to the level their light suggests. */ level?: Record<string, string>; /** Which wall art a room's walls use. */ wall?(room: string, x: number): string }
