/** Which pictures the game comes with. Anything else shows a stand-in until somebody has drawn it: see art/wanted/README.md. */
import atlas from '../../art/game/atlas.json';

export const SIDES = ['down', 'up', 'left', 'right'] as const;
/** The name a picture goes by. */
export const slug = (v: unknown) => (typeof v === 'string' ? v : '').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30).replace(/^_|_$/g, '');
export const drawn = (name: string) => Object.hasOwn(atlas.sprites, name);
/** People and creatures need to be drawn from all four sides. */
export const standing = (look: string) => SIDES.every(d => drawn(`${look}_${d}`));
/** A portrait: a number in the game's own sheet, or the look of somebody whose portrait came later or is still missing. */
export type Face = number | string;
/** A picture somebody has to draw. `name` is its file name. */
export interface Wanted { name: string; kind: 'person' | 'object'; title: string; about: string; flat?: boolean; wide?: number }
