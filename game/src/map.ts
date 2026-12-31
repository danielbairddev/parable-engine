/** The test dungeon: a guard room, stairs, and a cellar with a pool. One character = one 5 ft tile. */
export type Terrain = 'void' | 'floor' | 'cobble' | 'stairs' | 'water';
export interface Prop { sprite: string; x: number; y: number; blocks: [number, number][]; flat?: boolean; wall?: boolean; opens?: string }
export interface Light { x: number; y: number; radius: number; color: [number, number, number]; flame: [number, number] }
export interface DungeonMap {
  w: number; h: number; terrain: Terrain[]; face: boolean[]; props: Prop[]; lights: Light[];
  party: [number, number]; creatures: { sprite: string; kind: 'rat' | 'centipede' | 'gnome'; x: number; y: number }[];
}

const ROWS = [
  '                        ',
  '                        ',
  '                        ',
  '                        ',
  '     ..............     ',
  '     ..............     ',
  '     ..............     ',
  '     ..............     ',
  '     ..............     ',
  '     ..............     ',
  '     ..............     ',
  '     ..............     ',
  '           ==           ',
  '           ==           ',
  '           ==           ',
  '           ==           ',
  '           ==           ',
  '   ,,,,,,,,,,,,,,,,,,   ',
  '   ,,,,,,,,,,,,,,,,,,   ',
  '   ,~~~~~,,,,,,,,,,,,   ',
  '   ,~~~~~,,,,,,,,,,,,   ',
  '   ,~~~~~,,,,,,,,,,,,   ',
  '   ,,,,,,,,,,,,,,,,,,   ',
  '   ,,,,,,,,,,,,,,,,,,   ',
  '                        ',
  '                        ',
];
const KEY: Record<string, Terrain> = { ' ': 'void', '.': 'floor', ',': 'cobble', '=': 'stairs', '~': 'water' };

const TORCH: [number, number, number] = [1, 0.74, 0.42];
/** A wall torch above floor tile (x, y). */
const torch = (x: number, y: number): [Prop, Light] => [
  { sprite: 'torch', x: x + 0.5, y: y - 0.45, blocks: [], wall: true },
  { x: x + 0.5, y: y - 0.9, radius: 6.5, color: TORCH, flame: [x + 0.5, y - 1.45] },
];
/** A prop standing on one tile. */
const on = (sprite: string, x: number, y: number, extra: Partial<Prop> = {}): Prop => ({ sprite, x: x + 0.5, y: y + 0.95, blocks: [[x, y]], ...extra });

export function buildMap(): DungeonMap {
  const h = ROWS.length, w = ROWS[0].length;
  const terrain = ROWS.flatMap(r => [...r].map(c => KEY[c]));
  // Any floor with nothing behind it gets a wall face two tiles tall.
  const face = terrain.map(() => false);
  for (let y = 2; y < h; y++) for (let x = 0; x < w; x++) {
    if (terrain[y * w + x] !== 'void' && terrain[(y - 1) * w + x] === 'void')
      for (const up of [1, 2]) if (terrain[(y - up) * w + x] === 'void') face[(y - up) * w + x] = true;
  }
  const torches = [torch(8, 4), torch(15, 4), torch(7, 17), torch(17, 17)];
  return {
    w, h, terrain, face,
    props: [
      ...torches.map(t => t[0]),
      on('barrel', 5, 4), on('crates', 6, 4), on('pot', 7, 4), on('chest_closed', 17, 4, { opens: 'chest_open' }),
      on('brazier', 11, 5), { sprite: 'weapon_rack', x: 13, y: 4.95, blocks: [[12, 4], [13, 4]] },
      { sprite: 'table', x: 8, y: 9, blocks: [[7, 8], [8, 8]] },
      on('stool', 6, 8), on('stool', 9, 9), on('barrel', 5, 11), on('crate', 6, 11),
      { sprite: 'straw', x: 18, y: 22.8, blocks: [], flat: true },
      on('barrel', 20, 17), on('barrel', 19, 17), on('barrel', 20, 18), on('crates', 14, 17), on('barrel', 12, 21), on('crate', 13, 21),
    ],
    lights: [...torches.map(t => t[1]), { x: 11.5, y: 5.7, radius: 7, color: [1, 0.7, 0.38], flame: [11.5, 4.7] }],
    party: [12, 9],
    creatures: [
      { sprite: 'glowkindle', kind: 'gnome', x: 15, y: 7 },
      { sprite: 'giant_rat_small', kind: 'rat', x: 17, y: 21 }, { sprite: 'giant_rat_small', kind: 'rat', x: 18, y: 19 },
      { sprite: 'giant_rat_small', kind: 'rat', x: 10, y: 22 }, { sprite: 'giant_rat_small', kind: 'rat', x: 15, y: 20 },
      { sprite: 'giant_centipede_small', kind: 'centipede', x: 3, y: 22 },
    ],
  };
}
