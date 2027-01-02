import { describe, expect, it } from 'vitest';
import { costumed, dye, FIGURES, toHsl, toRgb } from '../src/costumes';
import atlas from '../../art/game/atlas.json';

describe('figures made by the game itself', () => {
  it('starts from people who are really painted', () => {
    const names = new Set(Object.keys((atlas as any).sprites ?? atlas));
    for (const look of FIGURES) { const from = costumed(look); if (from) expect([...names].some(n => n.startsWith(`${from}_down`)), `${look} from ${from}`).toBe(true); }
  });
  it('turns colours over and back', () => { for (const c of [[0, 0, 0], [255, 255, 255], [200, 40, 90], [12, 130, 77]]) { const back = toRgb(...toHsl(c[0], c[1], c[2])); back.forEach((v, i) => expect(Math.abs(v - c[i])).toBeLessThanOrEqual(1)); } });
  it('dyes cloth, and leaves empty pixels alone', () => {
    const img = { width: 2, height: 1, data: new Uint8ClampedArray([110, 70, 35, 255, 110, 70, 35, 0]) } as unknown as ImageData; dye('bandit', img);
    expect([...img.data.slice(0, 3)]).not.toEqual([110, 70, 35]); expect([...img.data.slice(4)]).toEqual([110, 70, 35, 0]);
  });
});
