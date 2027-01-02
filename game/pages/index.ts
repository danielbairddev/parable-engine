/** The front page: every campaign as a row of small floor plans, and links to the rest. */
import { make } from '../src/dom'
import { campaigns, open } from './campaigns'
import type { Chart, Guide } from './guide'
import { chartPlan, plan } from './plan'

interface Link { title: string; about: string; url: string; picture?: string }
const $ = (q: string) => document.querySelector<HTMLElement>(q)!, get = async <A>(url: string): Promise<A> => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); };
const card = (l: Link) => make('a', { href: l.url, className: 'link' }, l.picture && make('img', { src: l.picture, alt: '', loading: 'lazy' }), make('span', {}, make('b', {}, l.title), make('small', {}, l.about)));
const fill = (at: string, list: Link[]) => $(`${at} .links`).replaceChildren(...list.map(card));
const STATE: Record<Guide['chapters'][number]['state'], string> = { playable: 'Playable', notes: 'Notes only', 'not started': 'Not started' };

fill('#art', [
  { title: 'Art review', about: 'Every picture and animation, searchable, and a few scenes to see them in', url: '/tools/art-review/index.html', picture: '/shots/objects/preview_1.png' },
  { title: 'Test room', about: 'The room that set the style', url: '/shots/test-room.png', picture: '/shots/test-room.png' }, { title: 'Walking', about: 'The first walk cycles, moving', url: '/shots/walk-preview.gif', picture: '/shots/walk-preview.gif' },
  ...[['Furniture', 'Everything that stands in a room'], ['More objects', 'Plants, pools, webs and what is left after a fight'], ['Small items', 'What fits in a bag'], ['People and creatures', 'Everybody in the game\'s own sheets']].map(([title, about], n) => [title, about, n + 1] as const).map(([title, about, i]) => ({ title, about, url: `/shots/objects/preview_${i}.png`, picture: `/shots/objects/preview_${i}.png` })),
]);
get<{ game: boolean; address: string }>('/running').then(r => fill('#play', r.game
  ? [{ title: 'The game', about: 'It is running now', url: `${r.address}/` }, { title: 'Behind the screen', about: 'What the dungeon master sees and does, live', url: `${r.address}/watch.html` }]
  : [{ title: 'The game is not running', about: 'Start it with ./setup.sh, then refresh this page', url: '#play' }]));
get<{ links: Link[] }>('/links').then(({ links }) => { $('#more').hidden = !links.length; fill('#more', links); });

const main = $('#campaigns'), jump = $('#jump'); main.replaceChildren();
for (const id of campaigns) {
  const section = make('section', { id: `campaign-${id}`, className: 'campaign' }, make('p', { className: 'wait' }, 'Opening…')); main.append(section);
  try {
    const { game, guide } = await open(id), m = game.story.map, edges = game.state.board.edges ?? {}, link = (floor: string) => `/pages/atlas.html?campaign=${id}#${floor}`;
    let charts: Chart[] = []; try { charts = await guide.charts?.() ?? []; } catch (e) { console.warn('The notes are not here', e); }
    const small = (name: string, sub: string, url: string, pic: HTMLCanvasElement) => make('a', { href: url, className: 'plan' }, pic, make('b', {}, name), make('small', {}, sub));
    const floors = guide.places.map(p => { const list = guide.floors.filter(f => f.place === p.id); return make('div', { className: 'place' }, guide.places.length > 1 && make('h3', {}, p.name), make('div', { className: 'plans' }, ...list.map(f => small(f.name, f.areas.length === 1 ? '1 area' : `${f.areas.length} areas`, link(f.id), plan(m, edges, f))))); });
    section.replaceChildren(make('div', { className: 'head' }, make('h2', {}, game.story.title), make('p', {}, guide.about), make('a', { href: link(guide.floors[0].id), className: 'go' }, 'Walk through the maps')), ...floors,
      ...(charts.length ? [make('div', { className: 'place' }, make('h3', {}, 'Not playable yet'), make('div', { className: 'plans' }, ...charts.map(c => small(c.name, `${c.pins.length} places, notes only`, link(c.id), chartPlan(c)))))] : []),
      ...(guide.chapters.length ? [make('ol', { className: 'chapters' }, ...guide.chapters.map(c => make('li', { className: c.state.replace(' ', '-') }, c.floor && (c.state === 'playable' || charts.some(x => x.id === c.floor)) ? make('a', { href: link(c.floor) }, c.name) : make('b', {}, c.name), make('span', {}, STATE[c.state]), make('p', {}, c.about))))] : []));
    jump.append(make('a', { href: `#${section.id}` }, game.story.title));
  } catch (e) { console.error(e); section.replaceChildren(make('h2', {}, id), make('p', {}, `This campaign could not be opened: ${e instanceof Error ? e.message : e}`)); }
}
jump.append(...['play', 'art'].map(x => make('a', { href: `#${x}` }, x === 'play' ? 'Play' : 'Art')));
