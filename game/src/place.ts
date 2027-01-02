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
/** A large place under the open sky: where it lies on the map, and where its roads leave. */
export interface LandMark { x: number; y: number; w: number; h: number; kind: string; roads: { side: 'n' | 'e' | 's' | 'w'; to: string; at: { x: number; y: number }[]; /** There is a place at the other end. */ open?: boolean }[] }
/** A building in such a place. Its floor is a room of its own; the roof covers it until somebody is inside. */
export interface Mark { land: string; x: number; y: number; w: number; h: number; style: 'timber' | 'stone' | 'barn'; look: number; ridge: 'x' | 'y'; face: 'n' | 'e' | 's' | 'w'; /** The edge its door is in. */ door: string; /** The place the party came out of, which has an inside of its own elsewhere. */ hall?: true; /** Every room under this roof, if there is more than one. Two roofs of one house name the same rooms. */ rooms?: string[]; /** What it says over the roof, if not the name of its room. */ name?: string; /** Nobody has lit a lamp in it. */ dark?: true; /** The row whose light falls on this roof, for a wing that stands behind another one. */ lit?: number }
export interface GameMap { houses?: Record<string, Mark>; lands?: Record<string, LandMark>; /** What the walls of each room look like, worked out by the host for the page. */ walls?: Record<string, string>; w: number; h: number; rooms: (string | null)[]; names: Record<string, string>; /** Rooms with daylight or many lamps. */ bright: string[]; floors: string[]; props: Prop[]; lights: Light[]; board: Board; /** Rooms that don't belong to the level their light suggests. */ level?: Record<string, string>; /** Which wall art a room's walls use. */ wall?(room: string, x: number): string }
/** The house a room belongs to. Every room of one house gives the same answer. */
export const houseOf = (m: Pick<GameMap, 'houses'>, room: string | null | undefined): string | null => room ? Object.keys(m.houses ?? {}).find(id => id === room || m.houses![id].rooms?.includes(room)) ?? null : null;
/** Whether something stands between two squares that touch. Two rooms without an edge between them are open to each other. */
export const walled = (edges: Board['edges'], key: string, a: string | null, b: string | null) => a !== b && (!a || !b || !!edges?.[key]);
