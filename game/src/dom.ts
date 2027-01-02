/** Small helpers for building the page. */
import { canvasOf, figure, head, portrait, sheets, sprites } from './art';
import { good } from './goods';
import type { Face } from './pictures';
import iconsUrl from '../../art/game/icons.png?url';
import facesUrl from '../../art/game/portraits.png?url';

type Kid = Node | string | null | undefined | false;
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { style?: string } = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const { style, ...rest } = props, e = Object.assign(document.createElement(tag), rest); if (style) e.style.cssText = style; e.append(...kids.filter((k): k is Node | string => !!k || k === '')); return e;
}
const cell = (url: string, i: number, cols: number, rows: number) => `background-image:url("${url}");background-size:${cols * 100}% ${rows * 100}%;background-position:${(i % cols) / (cols - 1) * 100}% ${Math.floor(i / cols) / (rows - 1) * 100}%`;
/** A name is the look of somebody without a portrait in the sheet. It may have come later. */
export const face = (who: Face, cls = '') => {
  if (typeof who === 'number') return make('span', { className: `face ${cls}`, style: cell(facesUrl, who, 4, 5) });
  const url = portrait(who); if (!url) { figure(who); const own = head(who); if (own) return make('span', { className: `face ${cls}`, style: `background:#262636 url("${own}") center/contain no-repeat;image-rendering:pixelated` }); }
  return url ? make('span', { className: `face ${cls}`, style: `background:url("${url}") center/cover` }) : make('span', { className: `face unknown ${cls}` }, (who[0] ?? '?').toUpperCase());
};
export const icon = (i: number, cls = '') => i < 0 ? make('span', { className: `icon glyph ${cls}` }, i === -1 ? '?' : '☰') : make('span', { className: `icon ${cls}`, style: cell(iconsUrl, i, 4, 10) });
/** A small thing as it looks in the bag. What nobody has drawn yet gets its first letter. */
export const thumb = (name: string) => {
  const art = good(name).art, s = sprites[`icon_${art}`] ?? sprites[`item_${art}`]; if (!s || !sheets[s.sheet]) return make('span', { className: 'thumb none' }, name.replace(/^(a|an|the)\s+/i, '')[0]?.toUpperCase() ?? '?');
  const w = s.w ?? 32, h = s.h ?? 32, [c, g] = canvasOf(32, 32), k = Math.min(1, 32 / w, 32 / h); g.drawImage(sheets[s.sheet], s.x, s.y, w, h, Math.round(16 - w * k / 2), Math.round(16 - h * k / 2), w * k, h * k); c.className = 'thumb'; return c;
};
/** Words between stars are stressed. Line breaks are kept. */
export const rich = (text: string) => text.split(/(\*[^*]+\*|\n)/).filter(Boolean).map(t => t === '\n' ? make('br') : /^\*.+\*$/.test(t) ? make('em', { textContent: t.slice(1, -1) }) : t);
export const button = (label: string, run: () => void, o: { cls?: string; title?: string; disabled?: boolean; hint?: string; icon?: number } = {}) =>
  make('button', { type: 'button', className: o.cls ?? '', title: o.title ?? '', disabled: !!o.disabled, onclick: run }, o.icon !== undefined && icon(o.icon), make('span', {}, label), o.hint && make('small', {}, o.hint));
export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
