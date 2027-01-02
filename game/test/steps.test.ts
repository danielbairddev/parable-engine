import { afterEach, describe, expect, it, vi } from 'vitest'

/** Just enough of a page to hang pictures in. */
function page() {
  const canvas = () => {
    const c = { width: 1, height: 1, getContext: () => ({ imageSmoothingEnabled: true, translate() {}, scale() {}, drawImage() {}, fillRect() {}, putImageData() {},
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) }) }
    return c
  }
  vi.stubGlobal('document', { createElement: canvas })
  vi.stubGlobal('Image', class { width = 24; height = 38; onload = () => {}; set src(_: string) { queueMicrotask(() => this.onload()) } })
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

describe('steps of people in borrowed clothes', () => {
  it('come along when somebody paints them after the person was dressed', async () => {
    page()
    const art = await import('../src/art')
    art.figure('commoner')
    expect(art.walking('commoner', 'left', 2)).toBe('commoner_left')
    art.gather({ farmer_left_0: 1, farmer_left_1: 1, farmer_left_2: 1, farmer_left_3: 1 })
    await vi.waitFor(() => expect(art.gallery.version).toBe(4))
    art.figure('commoner')
    for (const step of [0, 1, 2, 3]) {
      expect(art.walking('commoner', 'left', step)).toBe(`commoner_left_${step}`)
      expect(art.walking('commoner', 'right', step)).toBe(`commoner_right_${step}`)
    }
  })
  it('are dyed once, not again for every other picture that comes in', async () => {
    page()
    const art = await import('../src/art')
    art.figure('commoner')
    const first = art.sheets['own:commoner_down']
    art.gather({ oak_tree: 1 })
    await vi.waitFor(() => expect(art.gallery.version).toBe(1))
    art.figure('commoner')
    expect(art.sheets['own:commoner_down']).toBe(first)
  })
})
