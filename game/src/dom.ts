/** Small helpers for building the page. */
import { portrait } from './art';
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
  const url = portrait(who); return url ? make('span', { className: `face ${cls}`, style: `background:url("${url}") center/cover` }) : make('span', { className: `face unknown ${cls}` }, (who[0] ?? '?').toUpperCase());
};
export const icon = (i: number, cls = '') => i < 0 ? make('span', { className: `icon glyph ${cls}` }, i === -1 ? '?' : '☰') : make('span', { className: `icon ${cls}`, style: cell(iconsUrl, i, 4, 10) });
/** Words between stars are stressed. Line breaks are kept. */
export const rich = (text: string) => text.split(/(\*[^*]+\*|\n)/).filter(Boolean).map(t => t === '\n' ? make('br') : /^\*.+\*$/.test(t) ? make('em', { textContent: t.slice(1, -1) }) : t);
export const button = (label: string, run: () => void, o: { cls?: string; title?: string; disabled?: boolean; hint?: string; icon?: number } = {}) =>
  make('button', { type: 'button', className: o.cls ?? '', title: o.title ?? '', disabled: !!o.disabled, onclick: run }, o.icon !== undefined && icon(o.icon), make('span', {}, label), o.hint && make('small', {}, o.hint));
export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
