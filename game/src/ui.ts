/** Everything around the picture: party, actions, turn order, cards, menus, and turning clicks into orders. */
import { apply, condition, current, items, speed, type Point } from '../../rules-engine/src/index';
import { Admin, HELP, helpText } from './admin';
import { actionsFor, armour, itemName, mainAttack, movement, plan, reach, SPELL_NAMES, type Action, type Plan } from './combat';
import { ping, status } from './dm';
import { $, button, face, icon, make, rich } from './dom';
import { pretty, type Body, type Game, type Save } from './game';
import { levelOf } from './build';
import { Director } from './director';
import { Laws } from './laws';
import { bark, colour, gossip, judge, outcome, script, uproar, wish, type Dispute } from './master';
import { TalkPanel } from './panel';
import type { Overlay, View } from './render';
import { type Sound, VOICES, type VoiceName } from './sound';
import { Watch } from './watch';
import { centre, dist, square, type Pt } from './world';

export interface Settings { effects: number; music: number; voices: number; pace: number; autoReact: boolean; narrate: boolean; barks: boolean; labels: boolean; /** The dungeon master may stop the world and change it. */ holds: boolean }
type Page = 'journal' | 'bag' | 'map' | 'rest' | 'menu' | 'help' | 'admin' | 'end' | 'lost';
/** Test games, by hand (?test) or by the AI player (?tester), keep their saves apart from the player's. */
const KEY = import.meta.env.DEV && /[?&]test/.test(globalThis.location?.search ?? '') ? 'dndtest:' : 'dnd:', signed = (n: number) => n < 0 ? `−${-n}` : `+${n}`;
export const loadSettings = (): Settings => ({ effects: 0.6, music: 0.35, voices: 0.6, pace: 1, autoReact: true, narrate: true, barks: true, labels: false, holds: true, ...read<Partial<Settings>>('settings') });
export function read<T>(k: string): T | null { try { return JSON.parse(localStorage.getItem(KEY + k) ?? 'null') as T | null; } catch { return null; } }
export function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch { return false; } }
export const readSave = (k: string) => { const s = read<Save>(k); return s?.v === 2 ? s : null; };

export class Ui {
  readonly talk: TalkPanel; readonly admin: Admin; page: Page | null = null; hover: Pt | null = null; mouse = { x: 0, y: 0 }; started = false; quit: () => void = () => {}; report: () => void = () => {};
  overlay: Overlay = { hover: null, reach: null, path: [], mark: [], area: null, ring: null, good: true, labels: false };
  /** Picking somebody to attack, outside a fight. */ private threat = false; readonly watcher: Watch; readonly director: Director; readonly laws: Laws;
  private aim: Action | null = null; private darts: string[] = []; private shown = new Map<string, string>(); private told: { text: string; until: number; since: number }[] = []; private toastUntil = 0;
  private weighed = new Map<string, number>(); private seenLog = 0; private lastColour = 0; private nextBark = 18; private asking: AbortController | null = null; /** What the Dungeon Master pushed back on, while the player may still answer. */ private before: { text: string; until: number } | null = null; private dispute: (Dispute & { until: number }) | null = null; private away = new AbortController(); private adminLines: string[] = []; private bagPick: { from: string; item: string } | null = null;

  constructor(private game: Game, private view: View, private sound: Sound, private options: Settings) {
    this.talk = new TalkPanel(game, () => { const id = game.world.partner?.id; game.world.endTalk(); game.checkpoint(); if (id) this.reflect(id); }); this.admin = new Admin(game); this.admin.direct = (id, wish) => void this.direct(id, wish, false).then(said => { this.adminLines.push(said); this.game.log.push({ kind: 'info', text: `Admin: ${said}` }); if (this.page === 'admin') this.render(); });
    this.laws = new Laws(game, game.powers, game.life!.runner); this.director = new Director(game, game.powers, this.laws, this.away.signal); game.powers.admin = this.admin; game.powers.routine = (id, wish) => void this.direct(id, wish, true);
    game.built.write = what => this.director.soon(what);
    this.watcher = new Watch(game, this.director, (id, wish) => void this.direct(id, wish, true), this.away.signal);
    game.town.director = async (victim, near) => (await uproar(victim.name, near.map(n => `${n.id} = ${n.name}, ${game.story.people[n.id]?.role ?? 'a visitor'}, ${game.story.people[n.id]?.nerve ?? 'steady'}`).join('\n'), near.map(n => n.id), this.away.signal));
    // About half of what people talk about is made up on the spot. The rest is prepared.
    game.life!.chatter.write = async (a, b) => { if (!status.online || !this.options.narrate || Math.random() < 0.45) return null; const who = (n: typeof a) => ({ id: n.id, name: n.name, who: game.story.people[n.id]?.role ?? 'a visitor' }), lines = await gossip(who(a), who(b), `${game.flags.day ?? ''} ${game.story.facts().slice(0, 400)}`, this.away.signal); return lines.length ? { id: `gossip${Date.now()}`, lines } : null; };
    this.admin.ask = words => void this.director.order(words).then(said => { this.adminLines.push(said); this.game.log.push({ kind: 'info', text: `Admin: ${said}` }); if (this.page === 'admin') this.render(); }); this.admin.rules = () => this.laws; $('#held button').onclick = () => this.director.carryOn();
    game.heard = s => { if (!s.startsWith('voice:')) return sound.play(s); const [, who, clear] = s.split(':'); sound.phrase(this.voiceOf(who), 7, clear === undefined ? 1 : Number(clear)); }; this.talk.murmur = (who, letter) => sound.murmur(this.voiceOf(who), letter); game.spoke = t => { const now = this.told[0]; if (now?.until && game.time - now.since > 3) this.told.shift(); this.told.push({ text: t, until: 0, since: 0 }); if (this.told.length > 4) this.told.splice(1, 1); };
    game.saved = () => write('auto', game.serialize(this.where())); this.apply();
    const tools: [string, number, Page, string][] = [['Journal', 29, 'journal', 'J'], ['Bags and heroes', 27, 'bag', 'I'], ['Map', 31, 'map', 'M'], ['Rest', 28, 'rest', 'R'], ['Help', -1, 'help', 'H'], ['Menu', -2, 'menu', 'Esc']];
    $('#tools').replaceChildren(...tools.map(([t, i, p, k]) => button(t, () => this.open(p), { icon: i, title: `${t} (${k})`, cls: i < 0 ? 'sign' : '' })));
    $('#told').onclick = () => this.skip(); $('#free').onclick = () => this.view.follow();
    const form = $<HTMLFormElement>('#feed form'), box = form.querySelector('input')!; box.placeholder = 'Tell the DM what you do… (Enter)';
    this.talk.command = line => void this.slash(line);
    form.onsubmit = e => { e.preventDefault(); const t = box.value.trim(); if (!t) { box.blur(); return; } if (this.asking && !t.startsWith('/')) return; box.value = ''; box.blur(); void this.attempt(t); };
    status.changed = () => this.light(); void ping();
  }
  /** Everyone sounds a little different. The campaign can pick a voice, and the others get one by name. */
  private voiceOf(who: string): VoiceName { const names = Object.keys(VOICES) as VoiceName[], own: Record<string, VoiceName> = { fighter: 'gruff', wizard: 'old', rogue: 'hushed', cleric: 'warm' }; return this.game.story.people[who]?.murmur ?? own[who] ?? names[[...who].reduce((n, c) => n + c.charCodeAt(0), 0) % names.length]; }
  private light() { const d = $('#feed form .dm'); d.className = `dm ${status.busy() ? 'busy' : status.online ? 'on' : status.online === false ? 'off' : ''}`; d.title = status.busy() ? 'The Dungeon Master is thinking' : status.online ? 'The Dungeon Master is here' : 'The Dungeon Master model can\'t be reached. The game works without it.'; }
  apply() { this.sound.effects = this.options.effects; this.sound.music = this.options.music; this.sound.voices = this.options.voices; this.sound.levels(); this.game.options.pace = this.options.pace; this.game.options.autoReact = this.options.autoReact; this.overlay.labels = this.options.labels; if (this.game.life) this.game.life.chatty = this.options.barks; write('settings', this.options); }
  private where() { const r = this.game.room; return r ? this.game.story.map.names[r] : this.game.story.title; }
  toast(t: string) { const e = $('#toast'); e.textContent = t; e.hidden = false; this.toastUntil = this.game.time + 2.4; }
  skip() { this.told.shift(); $('#told').hidden = true; }
  /** Reads out the last thing the Dungeon Master said, for example the opening of a new game. */
  recap() { const l = [...this.game.log].reverse().find(l => l.kind === "dm"); if (l) this.told = [{ text: l.text, until: 0, since: 0 }]; }
  dispose() { this.away.abort(); this.asking?.abort(); this.talk.forget(); }

  // ---- Orders ----
  private get actor() { return this.game.fighting ? this.game.mine : this.game.leader.down ? null : this.game.leader.id; }
  private actions() { const id = this.actor; return id ? actionsFor(this.game.state, id) : []; }
  cancel() { this.threat = false; this.aim = null; this.darts = []; }
  choose(a: Action) {
    if (!a.ok) return this.toast(a.why!); this.sound.play('click');
    if (this.aim?.key === a.key) return this.cancel(); this.cancel();
    if (a.aim === 'now') return this.order(a, []); this.aim = a;
  }
  private order(a: Action, targets: string[], at?: Point, p?: Plan) {
    const g = this.game, id = this.actor; if (!id) return; const cmd = a.make(targets, at), walk = p?.path.length ? [{ type: 'move' as const, actor: id, path: p.path }, cmd] : [cmd];
    const why = g.command(walk[0], walk.slice(1)); if (why) return this.toast(why); this.cancel(); if (!g.fighting) { g.witness(a.key === 'cure' || a.key === 'potion' ? 1 : 2, `${g.name(id)} uses ${a.label}${targets[0] ? ` on ${g.name(targets[0])}` : ''}, out in the open.`); g.checkpoint(); }
  }
  private target(id: string) {
    const g = this.game, me = this.actor, t = g.state.creatures[id]; if (!me || !t) return; const foe = t.team !== 'party', a = this.aim ?? (foe && g.fighting ? mainAttack(g.state, me, id) : null);
    if (!a) { if (g.fighting && foe) this.toast('Nothing left to attack with this turn'); return; }
    if ((a.aim === 'foe' || a.aim === 'darts') && !foe) return this.toast('Pick an enemy'); if ((a.aim === 'friend' || a.aim === 'body') && foe) return this.toast('Pick one of your own');
    const state = g.fighting ? g.state : this.together(), p = plan(state, me, a, id); if (!p) return this.toast(a.key === 'mageArmor' && t.armor ? 'They already wear armour' : 'Out of reach or out of sight');
    if (a.aim === 'darts') { if (p.path.length) return this.toast('No clear line from here. Move first'); this.darts.push(id); this.sound.play('click'); if (this.darts.length === 3) { const all = this.darts; this.darts = []; this.order(a, all); } return; }
    this.order(a, [id], undefined, p);
  }
  /** Outside a fight, everyone counts as standing next to each other. */
  private together() { const g = this.game, pos = square(g.leader); return { ...g.state, creatures: Object.fromEntries(Object.entries(g.state.creatures).map(([k, c]) => [k, c.type === 'hero' ? { ...c, pos } : c])) }; }
  /** A click in the world. */
  click(p: Pt) {
    const g = this.game, x = Math.floor(p.x), y = Math.floor(p.y); if (!this.started || g.scene || g.held || g.over || this.page || this.talk.isOpen) return;
    const body = g.bodyAt(p.x, p.y), seen = body && this.view.seen(body) ? body : undefined;
    if (g.fighting) {
      const id = g.mine; if (!id) return; const a = this.aim;
      if (a?.aim === 'spot') return this.order(a, [], { x, y });
      if (seen && (a || seen.team !== 'party')) return this.target(seen.id);
      if (a) return this.toast('Pick a target, or press Esc');
      const r = this.steps(id).find(r => r.at.x === x && r.at.y === y); if (r) { const why = g.command({ type: 'move', actor: id, path: r.path }); if (why) this.toast(why); } else if (g.world.open(x, y)) this.toast('Too far for this turn');
      return;
    }
    if (this.aim) { if (seen?.team === 'party') this.target(seen.id); else this.cancel(); return; }
    if (seen && seen.team !== 'party') return g.story.provoke(seen);
    if (this.threat) { const n = g.world.personAt(p.x, p.y); this.cancel(); if (n) g.town.assault(n.id); return; }
    const thing = g.thingAt(x, y), npc = g.world.personAt(p.x, p.y); if (npc && (!thing || (Math.floor(npc.x) === x && Math.floor(npc.y) === y))) { if (!g.world.talkTo(npc, () => this.talk.open(npc.id))) this.toast('No way there'); return; }
    if (thing) { if (!g.use(thing)) this.toast('No way there'); return; }
    if (seen && seen !== g.leader) return g.world.setLeader(g.party.indexOf(seen));
    if (this.view.lighting.known[y * g.story.map.w + x] && !g.world.go(x, y) && g.world.open(x, y)) this.toast('No way there');
  }
  private portrait(b: Body) { const g = this.game; if (this.aim) return this.target(b.id); this.view.follow(); if (!g.fighting && !b.down) { g.world.setLeader(g.party.indexOf(b)); this.sound.play('click'); } }
  private end() { const id = this.game.mine; if (id) { this.cancel(); this.game.command({ type: 'end', actor: id }); } }
  private toggle(what: 'sneak' | 'group') { const g = this.game; if (what === 'sneak') { g.flags.sneaking = !g.flags.sneaking; this.toast(g.flags.sneaking ? 'Moving quietly' : 'Walking normally'); } else { g.world.together = !g.world.together; this.toast(g.world.together ? 'The party follows the leader' : 'The others wait here'); } this.sound.play('click'); }
  /** The way to start a fight with somebody who isn't an enemy. */
  private threaten() { const on = !this.threat; this.cancel(); this.threat = on; if (on) this.toast('Click on the person to attack. Esc to stop'); this.sound.play('click'); }
  interact() { const n = this.game.near(); if (n?.npc) this.game.world.talkTo(n.npc, () => this.talk.open(n.npc!.id)); else if (n?.thing) this.game.use(n.thing); else this.toast('Nothing within reach'); }

  key(e: KeyboardEvent): boolean {
    const g = this.game, typing = e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox';
    if (this.talk.isOpen) { this.talk.key(e); return true; }
    if (typing) { if (e.key === 'Escape') { (e.target as HTMLElement).blur(); if (this.page) this.close(); } return true; }
    if (e.metaKey || e.ctrlKey || e.altKey) return true;
    if (g.held) { if (e.key === 'Escape') this.director.carryOn(); return true; }
    if (g.scene) { const c = g.scene.choices[Number(e.key) - 1] ?? (g.scene.choices.length === 1 && [' ', 'Enter', 'Escape'].includes(e.key) ? g.scene.choices[0] : null); if (c) { e.preventDefault(); c.run(); } return true; }
    if (this.page) { if (e.key === 'Escape' && this.page !== 'lost') this.close(); return true; } if (!this.started) return true;
    if (e.key === 'Escape') { if (this.aim || this.threat) this.cancel(); else if (this.told.length) this.skip(); else this.open('menu'); return true; }
    const page = ({ KeyJ: 'journal', KeyI: 'bag', KeyM: 'map', KeyR: 'rest', KeyH: 'help', Backquote: 'admin' } as Record<string, Page>)[e.code]; if (page) { e.preventDefault(); this.open(page); return true; }
    if (e.key === 'Enter') { e.preventDefault(); $<HTMLInputElement>('#feed input').focus(); return true; }
    if (e.code === 'KeyF') { this.view.toggle(); return true; } if (e.key === '+' || e.key === '=' || e.key === '-') { this.view.zoomBy(e.key === '-' ? -1 : 1); write('zoom', this.view.zoomed); return true; }
    if (e.code === 'KeyL') { this.options.labels = !this.options.labels; this.apply(); return true; }
    const n = Number(e.key);
    if (g.fighting) { if (e.code === 'Space') { e.preventDefault(); this.end(); } else if (n >= 1) { const a = this.actions()[n - 1]; if (a) this.choose(a); } return true; }
    if (e.code === 'Space' && this.told.length) { e.preventDefault(); this.skip(); return true; }
    if (e.code === 'KeyE') { this.interact(); return true; } if (e.code === 'KeyX') { this.threaten(); return true; } if (e.code === 'KeyC') { this.toggle('sneak'); return true; } if (e.code === 'KeyG') { this.toggle('group'); return true; }
    if (n >= 1 && n <= 4) { this.portrait(g.party[n - 1]); return true; } return false;
  }

  // ---- The dungeon master ----
  private nearby() { const g = this.game, L = g.leader, ids: Record<string, () => void> = {}; const r = g.room;
    for (const t of g.story.things) if ((t.show?.() ?? true) && t.at.some(p => g.roomAt(centre(p.x, p.y)) === r && dist(centre(p.x, p.y), L) < 9)) ids[t.id] = () => { g.use(t); };
    for (const n of g.world.npcs) if (g.roomAt(n) === r) { ids[`talk:${n.id}`] = () => { g.world.talkTo(n, () => this.talk.open(n.id)); }; ids[`attack:${n.id}`] = () => g.town.assault(n.id); } return ids; }
  private describe(id: string) { const g = this.game; if (id.startsWith('attack:')) return `physically attack ${g.story.people[id.slice(7)].voice.name}`; if (!id.startsWith('talk:')) { const t = g.story.things.find(t => t.id === id)!; return `look at, open or use this: ${t.label}`; } const p = g.story.people[id.slice(5)]; return `talk to ${p.voice.name}${p.role ? `, ${p.role}` : ''}`; }
  async attempt(typed: string) {
    const g = this.game; if (typed.startsWith('/')) return this.slash(typed);
    if (g.fighting) return this.toast('In a fight, use the actions below'); if (!this.actor || g.held) return;
    g.say('say', typed, g.leader.name); const about = this.dispute; this.dispute = null; const ids = this.nearby(), stop = this.asking = new AbortController(), hero = g.leader, signal = AbortSignal.any([stop.signal, this.away.signal]);
    const carried = [...g.party.flatMap(b => Object.entries(g.state.creatures[b.id].inventory).filter(([, n]) => n > 0).map(([k]) => `${b.id}:${k}`)), ...g.stash.map(s => `party:${s}`)];
    try {
      const facts = `${g.story.facts()}\nSTANDING IN THIS ROOM ${g.built.furniture(g.room) || 'nothing much'}`, v = await judge(facts, hero.name, typed, Object.fromEntries(Object.keys(ids).map(id => [id, this.describe(id)])), signal, about, this.before && g.time < this.before.until ? this.before.text : '', carried); if (g.fighting || g.scene || g.over || this.talk.isOpen) return;
      const did = `${hero.name} did this: "${about ? `${about.typed.slice(0, 160)}. ${typed.slice(0, 160)}` : typed.slice(0, 200)}".`;
      if (v.kind === 'object') { g.say('dm', v.words, 'Dungeon Master'); g.spoke(v.words); g.heard('note'); this.dispute = { typed: about?.typed ?? typed, firm: v.firm, said: [...(about ? [...about.said, { who: 'PLAYER' as const, text: typed }] : []), { who: 'DM' as const, text: v.words }], until: g.time + 120 }; }
      else if (v.kind === 'use') ids[v.id](); else if (v.kind === 'wild') { if (this.options.holds) void this.director.hold(`${did} ${v.words}`, 'party'); else { g.tell(v.words); g.witness(4, did); } } else if (v.kind === 'tell') { g.tell(v.words); if (v.lose) { const [who, ...what] = v.lose.split(':'); g.powers.run({ do: 'lose', who: who === 'party' ? '' : who, to: '', text: what.join(':'), n: 1 }); } this.before = { text: `The player said "${typed.slice(0, 200)}" and you answered "${v.words.slice(0, 300)}"`, until: g.time + 90 }; if (v.stir) g.witness(v.stir, `${did} What happened: ${v.words}`); }
      else { if (v.words) g.say('dm', v.words); const ok = g.check(hero.id, v.stat, v.dc).ok; if (ok && v.change && this.options.holds) { void this.director.hold(`${did} It worked. ${v.change}`, 'party'); return; } let words = ok ? 'It works, as well as it could.' : 'It doesn\'t work.'; try { words = await outcome(facts, hero.name, typed, ok, signal); } catch { /* the dice still stand */ } g.tell(words); if (v.stir) g.witness(v.stir, `${did} It ${ok ? 'worked' : 'failed'}: ${words}`); }
    } catch { if (signal.aborted) return;
      // Without the model, look for something nearby that was mentioned by name.
      const low = typed.toLowerCase(), blow = /\b(attack|hit|punch|stab|kill|slap|shoot|strike|slash)\b/.test(low), hit = Object.keys(ids).find(id => { if (id.startsWith('attack:') !== blow) return false; const label = /^(talk|attack):/.test(id) ? g.story.people[id.split(':')[1]].voice.name : g.story.things.find(t => t.id === id)!.label; return label.toLowerCase().split(/\W+/).some(w => w.length > 3 && low.includes(w)); });
      if (hit) ids[hit](); else g.say('info', 'The Dungeon Master isn\'t available right now. Click on things to use them.');
    } finally { if (this.asking === stop) this.asking = null; }
  }
  /** Typed with a slash: the owner speaks, not a hero. Works in a fight and in the middle of a conversation too. */
  async slash(line: string) {
    const m = /^\/admin\b\s*(.*)$/is.exec(line); if (!m) return this.command(line); const words = m[1].trim(); if (!words) return this.open('admin');
    this.game.log.push({ kind: 'info', text: `Admin: “${words}”` }); await this.wishFor(words);
  }
  private command(line: string) { const said = /^\/?help$/.test(line.trim()) ? helpText : this.admin.run(line); if (/^\/?undo\b/i.test(line.trim())) { this.told = []; $('#told').hidden = true; } this.adminLines.push(`> ${line}`, said); this.game.log.push({ kind: 'info', text: `Admin: ${said.split('\n')[0]}` }); if (this.page === 'admin') this.render(); }
  private async wishFor(words: string) {
    const first = words.replace(/^\//, '').split(' ')[0].toLowerCase(); if (words.startsWith('/') || first === 'help' || this.exact(words)) return this.command(words);
    const g = this.game; this.adminLines.push(`> ${words}`, '…'); this.render();
    try { const list = await wish(helpText, `Room: ${g.room}. Places: ${Object.keys(g.story.map.names).join(', ')}. Creatures: ${g.bodies.filter(b => !b.gone).map(b => `${b.id} ${b.hp}/${b.maxHp}`).join(', ')}.`, words, this.away.signal); this.adminLines.pop(); if (!list.length) list.push(`dm ${words}`); for (const c of list) this.command(this.exact(c) ? c : `dm ${words}`); }
    catch { this.adminLines.pop(); this.adminLines.push('The model isn\'t available. The short commands still work. Type help to see them.'); } this.render();
  }
  /** Whether words that start like a command really are one, and not an order such as "give everyone a hat". */
  private exact(words: string) { const w = words.trim().replace(/^\//, '').split(/\s+/), cmd = w[0].toLowerCase(), rule = HELP.find(([c]) => c.split(' ')[0] === cmd); return !!rule && (/words/.test(rule[0]) || w.length <= rule[0].split(' ').length + 1); }
  /** Asks for a new routine for one resident. */
  private async direct(id: string, wish: string, idle: boolean) {
    const life = this.game.life; if (!life) return 'Nobody here has a routine.';
    try { return (await life.rewrite(id, wish, (m, s) => script(m, s, idle), this.away.signal)).said; } catch { return 'The model isn\'t available, so nobody changed their routine.'; }
  }
  /** After a real conversation, the dungeon master may change what that person does next. Only while nothing else needs the model. */
  private reflect(id: string) {
    const lines = this.talk.transcript()[id] ?? [], said = lines.filter(l => 'text' in l && l.text).slice(-6), g = this.game;
    if (!this.options.narrate || !status.online || said.length < 3 || g.over || lines.length === this.weighed.get(id)) return; this.weighed.set(id, lines.length);
    void this.direct(id, `They just spoke with the adventurers: ${said.map(l => `${l.name ?? 'narrator'}: ${'text' in l ? l.text : ''}`).join(' / ').slice(-330)}. Let their next hours fit it.`, true);
  }
  /** Follows the fight and the idle chatter, and adds a line when there is something to say. */
  private watch(dt: number) {
    if (this.game.held) return; this.watcher.on = this.options.narrate; this.watcher.tick(); this.director.tick(); if (!this.game.fighting) this.laws.tick(dt);
    const g = this.game, fresh = g.log.slice(this.seenLog > g.log.length ? 0 : this.seenLog); this.seenLog = g.log.length;
    if (g.fighting && this.options.narrate && status.online && g.time - this.lastColour > 14 && fresh.some(l => /Critical hit|dies\.|and falls|is dead|caught in/.test(l.text))) {
      this.lastColour = g.time; const from = g.time, events = g.log.slice(-6).filter(l => l.kind !== 'dm').map(l => l.text).join('\n');
      colour(events, this.away.signal).then(w => { if (w && g.fighting && g.time - from < 8) g.say('dm', w); }).catch(() => {});
    }
    if (!g.fighting && !g.scene && !this.talk.isOpen && this.options.barks && (this.nextBark -= dt) < 0) {
      this.nextBark = 35 + Math.random() * 35; const n = g.world.npcs.filter(n => !n.down && !g.town.busy(n.id) && !g.life?.chatter.talking.includes(n.id) && g.roomAt(n) === g.room && dist(n, g.leader) < 7).sort(() => Math.random() - 0.5)[0]; if (!n) return;
      const p = g.story.people[n.id], show = (t: string) => { if (t && !g.fighting && !this.talk.isOpen) g.bubble(n.id, t); }, spare = g.story.barks?.(n.id) ?? [], back = () => { if (spare.length) show(spare[Math.floor(Math.random() * spare.length)]); };
      if (Math.random() < 0.5) return back(); bark(n.name, p.voice.prompt, `${g.story.facts().slice(0, 500)} The heroes: ${g.party.map(b => `${b.name}${b.down ? ' (unconscious)' : b.hp < b.maxHp / 2 ? ' (bleeding)' : ''}`).join(', ')}.`, this.away.signal).then(show).catch(back);
    }
  }

  // ---- What is on screen ----
  /** Rebuilds a part of the page only when what it shows has changed. */
  private part(id: string, key: string, build: () => (Node | string)[]) { if (this.shown.get(id) === key) return; this.shown.set(id, key); $(id).replaceChildren(...build()); }
  update(dt: number) {
    const g = this.game, s = g.state, busy = this.talk.isOpen, id = g.mine, me = id ? s.creatures[id] : null;
    if (this.aim && !this.actor) this.cancel(); if (!g.fighting) g.world.speed = g.flags.sneaking ? 0.55 : 1;
    const held = $('#held'); held.hidden = !g.held; if (g.held) { held.querySelector('b')!.textContent = 'The Dungeon Master is holding the world'; held.querySelector('p')!.textContent = `${g.held.step}…`; } document.body.classList.toggle('held', !!g.held);
    const goals = g.goals(); this.part('#place', `${g.room}|${goals}`, () => [make('b', {}, this.where()), ...goals.map(t => make('p', { className: t.startsWith('✓') ? 'done' : '' }, t))]);
    const order = $('#order'); order.hidden = !g.fighting;
    if (g.fighting) { const list = s.order.map(i => g.find(i)).filter((b): b is Body => !!b && !b.gone && (!b.dead || b.team === 'party') && (b.team === 'party' || !b.hidden)); this.part('#order', list.map(b => `${b.id}${b.hp}${b.id === g.turn}`).join(), () => list.map(b => make('div', { className: `${b.team === 'party' ? 'hero' : 'foe'}${b.id === g.turn ? ' now' : ''}`, title: `${b.name} ${b.hp}/${b.maxHp}` }, face(b.face), make('i', { style: `width:${b.hp / b.maxHp * 100}%` })))); }
    $('#bar').hidden = busy; $('#feed').hidden = busy;
    const over = this.talk.isOpen ? $('#talk') : busy ? null : $('#bar'); this.view.foot = over ? Math.max(0, innerHeight - over.getBoundingClientRect().top) : 0;
    this.part('#party', g.party.map(b => `${b.hp}/${b.maxHp}${b.conds}${b.dead}${b.down}${(g.fighting ? g.turn : g.leader.id) === b.id}${s.creatures[b.id].slots}`).join('|'), () => g.party.map((b, i) => { const c = s.creatures[b.id], on = (g.fighting ? g.turn : g.leader.id) === b.id;
      return make('button', { type: 'button', className: `${b.down ? 'down' : ''}${b.hp <= b.maxHp / 3 ? ' low' : ''}`, ariaPressed: String(on), title: `${b.name}, level ${c.level}. ${b.conds.join(', ')}${c.maxSlots ? ` ${c.slots} of ${c.maxSlots} spell slots.` : ''} (${i + 1})`, onclick: () => this.portrait(b) }, face(b.face), b.conds.length ? make('span', { className: 'conds' }, b.conds.slice(0, 2).join(', ')) : '', make('span', { className: 'hp' }, make('i', { style: `width:${Math.max(0, b.hp / b.maxHp * 100)}%` }), make('span', {}, b.dead ? 'Dead' : `${b.hp}/${b.maxHp}`))); }));
    const hero = g.fighting ? (g.turn && g.find(g.turn)?.team === 'party' ? g.turn : this.lastHero) : this.actor; if (hero) this.lastHero = hero;
    const acts = hero && s.creatures[hero] ? actionsFor(s, hero) : [], wait = g.fighting && !id, done = !!me && !me.action && !me.bonus && movement(me) < 5;
    this.part('#turn', !g.fighting ? '' : `${g.turn}${id}${me?.action}${me?.bonus}${me && movement(me)}${me?.slots}${this.aim?.key}${this.darts.length}${g.options.auto.size}`, () => {
      if (!g.fighting) return []; if (!me) return [make('b', {}, g.turn ? `${g.find(g.turn)?.hidden && g.find(g.turn)?.team !== 'party' ? 'Something in the dark' : g.name(g.turn)}'s turn` : '…')];
      if (this.aim) return [make('b', {}, this.aim.label), this.aim.aim === 'darts' ? `Pick a target for dart ${this.darts.length + 1} of 3` : this.aim.aim === 'spot' ? 'Pick the middle of the area' : this.aim.aim === 'foe' ? 'Pick an enemy' : 'Pick a friend, in the world or by portrait', button('Cancel', () => this.cancel())];
      return [make('b', {}, g.name(id!)), make('span', { className: `dot${me.action ? '' : ' spent'}` }, 'Action'), make('span', { className: `dot bonus${me.bonus ? '' : ' spent'}` }, 'Bonus'), make('span', {}, `Move ${movement(me)} ft`), ...(me.maxSlots ? [make('span', {}, `Spell slots ${me.slots}`)] : [])]; });
    this.part('#actions', `${hero}${wait}${g.fighting}${acts.map(a => `${a.key}${a.ok}${a.left}`)}${this.aim?.key}${g.flags.sneaking}${g.world.together}${done}${this.bagPick}${this.threat}${!g.fighting && g.world.npcs.some(n => g.roomAt(n) === g.room)}`, () => {
      this.tip(null);
      const list: Node[] = acts.map((a, i) => { const b = button(a.label, () => this.choose(a), { icon: a.icon, cls: `${a.cost === 'bonus' ? 'bonus' : ''}${this.aim?.key === a.key ? ' on' : ''}` }); b.ariaLabel = a.label; if (!a.ok || wait) b.style.opacity = wait ? '.55' : '.4'; if (wait) b.disabled = true; b.append(...(g.fighting && i < 9 ? [make('b', {}, `${i + 1}`)] : []), ...(a.left !== undefined ? [make('i', {}, `${a.left}`)] : []));
        const about = () => this.tip([make('b', {}, a.label), a.tip, make('p', { className: a.ok ? '' : 'bad' }, a.why ?? { action: 'Uses your action.', bonus: 'Uses your bonus action.', free: '' }[a.cost])]); this.explain(b, about); return b; });
      if (g.fighting) { list.push(button('End turn', () => this.end(), { icon: 23, disabled: wait, cls: `wide${done ? ' glow' : ''}`, title: 'End turn (Space)', hint: 'Space' }));
        const who = hero; if (who) list.push(button(g.options.auto.has(who) ? 'Take over' : 'Auto', () => { const a = g.options.auto; if (a.has(who)) a.delete(who); else a.add(who); this.cancel(); }, { cls: 'wide', title: 'Let this hero fight on their own' })); }
      else list.push(button('Sneak', () => this.toggle('sneak'), { icon: 19, cls: g.flags.sneaking ? 'on' : '', title: 'Move quietly (C)' }), button('Stay together', () => this.toggle('group'), { icon: 38, cls: g.world.together ? 'on' : '', title: 'The party follows the leader (G)' }), ...(g.world.npcs.some(n => g.roomAt(n) === g.room) ? [button('Attack', () => this.threaten(), { icon: 0, cls: this.threat ? 'on' : '', title: 'Attack somebody who isn\'t an enemy (X). You are asked first' })] : []));
      return list; });
    const D = this.dispute; if (D && (g.time > D.until || g.fighting || g.over)) this.dispute = null;
    this.part('#dispute', `${this.dispute?.said.length}${this.dispute?.firm}${!!this.asking}`, () => { const box = $<HTMLInputElement>('#feed form input'); box.placeholder = this.dispute ? 'Answer the DM, or do something else…' : 'Tell the DM what you do… (Enter)'; if (!this.dispute || this.asking) return []; return [...(this.dispute.firm === 'warn' ? [button('Do it anyway', () => void this.attempt('I know. I do it anyway.'))] : []), button('Argue', () => box.focus()), button('Never mind', () => { this.dispute = null; })]; });
    this.part('#feed .lines', `${g.log.length}${g.log.at(-1)?.text}${!!this.asking}`, () => { setTimeout(() => { const f = $('#feed .lines'); f.scrollTop = f.scrollHeight; }); return [...g.log.slice(-60).map(l => make('p', { className: l.kind }, l.who ? make('b', {}, `${l.who}: `) : '', ...rich(l.text))), ...(this.asking ? [make('p', { className: 'dm' }, 'The Dungeon Master considers…')] : [])]; });
    const told = $('#told'), now = this.told[0], quiet = !!g.scene || busy || !!this.page || !this.started; if (now && !now.until && !quiet) { now.since = g.time; now.until = g.time + 3 + now.text.length * 0.045; told.replaceChildren(...rich(now.text)); } told.hidden = !now?.until || quiet; if (now?.until && g.time > now.until) this.skip();
    if (g.time > this.toastUntil) $('#toast').hidden = true; $('#free').hidden = !this.view.free || busy;
    if (g.scene) { const sc = g.scene; $('#cover').hidden = false; this.part('#card', `scene${g.time < 0}${sc.title}${sc.text}${sc.choices.length}`, () => { const card = $('#card'); card.className = ''; return [make('div', { className: 'top' }, sc.face !== undefined && face(sc.face, 'big'), make('div', {}, make('h2', {}, sc.title), make('p', { className: 'tale' }, ...rich(sc.text)))), make('div', { className: 'choices' }, ...sc.choices.map((c, i) => button(`${i + 1}. ${c.label}`, c.run, { hint: c.hint })))]; }); }
    else if (!this.page) { if (!$('#cover').hidden) { $('#cover').hidden = true; this.shown.delete('#card'); } }
    if (this.started) { if (g.over === 'lost' && this.page !== 'lost' && !g.acting) this.open('lost'); if (g.flags.finished && !g.flags.shownEnd && !busy && !g.scene) { g.flags.shownEnd = true; this.open('end'); } this.watch(dt); }
    this.look();
  }
  /** Hovering shows what an action does. So does a long press or a right click, which then doesn't use it. */
  private explain(b: HTMLButtonElement, about: () => void) {
    let timer = 0, held = false; const stop = () => clearTimeout(timer), run = b.onclick;
    b.onpointerenter = e => { if (e.pointerType !== 'touch') about(); }; b.onpointerleave = () => { stop(); this.tip(null); };
    b.onpointerdown = e => { held = false; this.mouse = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'touch') timer = window.setTimeout(() => { held = true; about(); }, 320); };
    b.onpointerup = stop; b.onpointercancel = stop; b.oncontextmenu = e => { e.preventDefault(); about(); };
    b.onclick = e => { if (held) { held = false; e.preventDefault(); return; } run?.call(b, e); };
  }
  private tip(kids: (Node | string)[] | null) { const t = $('#tip'); this.fixed = !!kids; t.hidden = !kids; if (kids) { t.replaceChildren(...kids); this.place(); } }
  private fixed = false; private lastHero: string | null = null;
  private place() { const t = $('#tip'), w = t.offsetWidth, h = t.offsetHeight; t.style.left = `${Math.min(innerWidth - w - 8, this.mouse.x + 16)}px`; t.style.top = `${this.mouse.y + h + 24 > innerHeight ? this.mouse.y - h - 14 : this.mouse.y + 18}px`; }
  /** What the pointer is over, and what a click there would do. */
  private look() {
    const g = this.game, o = this.overlay, p = this.hover, id = g.mine, s = g.state; Object.assign(o, { hover: g.scene || this.page || this.talk.isOpen ? null : p, reach: null, path: [], area: null, ring: null, good: true });
    if (id && !this.aim) o.reach = this.squares(id); let tip: (Node | string)[] | null = null;
    if (o.hover && p) {
      const x = Math.floor(p.x), y = Math.floor(p.y), b = g.bodyAt(p.x, p.y), seen = b && this.view.seen(b) ? b : undefined;
      if (id) {
        if (this.aim?.aim === 'spot') { o.area = { ...centre(x, y), r: 4 }; o.good = this.canCast(this.aim, x, y); if (!o.good) tip = ['Out of range or behind a wall']; }
        else if (seen && (this.aim || seen.team !== 'party')) { o.ring = seen.id; const a = this.aim ?? mainAttack(s, id, seen.id), w = a && ((a.aim === 'foe' || a.aim === 'darts') === (seen.team !== 'party')) ? this.preview(id, a, seen.id) : null;
          if (a && w) { o.path = w.path; o.good = !w.provokes.length; tip = [make('b', {}, `${a.label} → ${seen.name}`), ...(w.chance !== null ? [make('p', {}, `${Math.round(w.chance * 100)}% to hit, about ${Math.round(w.damage!)} damage`)] : []), ...w.notes.map(n => make('p', { className: n[0] === '+' ? 'good' : 'bad' }, n)), ...(w.cost ? [make('p', {}, `Walks ${w.cost} ft first`)] : []), ...(w.provokes.length ? [make('p', { className: 'bad' }, `${w.provokes.map(i => g.name(i)).join(', ')} may strike as you leave`)] : [])]; }
          else if (a) tip = [make('b', {}, seen.name), 'Out of reach']; else tip = [make('b', {}, seen.name), `${seen.hp} of ${seen.maxHp} hit points. ${seen.conds.join(', ')}`]; }
        else if (!this.aim) { const r = this.steps(id).find(r => r.at.x === x && r.at.y === y); if (r) { o.path = r.path; o.good = !r.provokes.length; tip = [`${r.cost} ft`, ...(r.provokes.length ? [make('p', { className: 'bad' }, `${r.provokes.map(i => g.name(i)).join(', ')} may strike as you leave`)] : [])]; } }
      } else if (seen && g.fighting) { o.ring = seen.id; tip = [make('b', {}, seen.name), `${seen.hp} of ${seen.maxHp} hit points. ${seen.conds.join(', ')}`]; }
      if (!g.fighting) document.body.style.cursor = seen || g.world.personAt(p.x, p.y) || g.thingAt(x, y) ? 'pointer' : ''; else document.body.style.cursor = this.aim ? 'crosshair' : '';
    }
    if (!this.fixed) { const t = $('#tip'); t.hidden = !tip; if (tip) { t.replaceChildren(...tip); this.place(); } }
  }
  private squaresFor: unknown = null; private squareMap = new Map<string, boolean>();
  private squares(id: string) { if (this.squaresFor !== this.game.state) { this.squaresFor = this.game.state; this.squareMap = new Map(this.steps(id).map(r => [`${r.at.x},${r.at.y}`, !r.provokes.length])); } return this.squareMap; }
  /** Squares this hero can walk to, leaving out what the party has never seen. */
  private steps(id: string) { const w = this.game.story.map.w, known = this.view.lighting.known; return reach(this.game.state, id).filter(r => known[r.at.y * w + r.at.x]); }
  /** Asks the rules whether a spell could land here, without casting it. */
  private canCast(a: Action, x: number, y: number) { const key = `${a.key}${x},${y}`; if (this.spot.state !== this.game.state || this.spot.key !== key) this.spot = { state: this.game.state, key, ok: apply(this.game.state, a.make([], { x, y })).ok }; return this.spot.ok; }
  private spot: { state: unknown; key: string; ok: boolean } = { state: null, key: '', ok: true };
  private previewFor: { state: unknown; key: string; plan: Plan | null } = { state: null, key: '', plan: null };
  private preview(id: string, a: Action, to: string) { const key = `${id}${a.key}${to}`; if (this.previewFor.state !== this.game.state || this.previewFor.key !== key) this.previewFor = { state: this.game.state, key, plan: plan(this.game.state, id, a, to) }; return this.previewFor.plan; }

  // ---- Pages ----
  open(p: Page) { if (this.game.scene || this.talk.isOpen) return; if (this.page === p) return this.close(); this.page = p; this.cancel(); this.bagPick = null; this.tip(null); this.sound.play('page'); this.render(); }
  close() { this.page = null; $('#cover').hidden = true; this.shown.delete('#card'); }
  private render() {
    if (!this.page) return; const card = $('#card'); card.className = this.page === 'bag' || this.page === 'map' ? 'wide' : ''; this.shown.delete('#card'); $('#cover').hidden = false;
    const body = this[`${this.page}Page` as const](), closable = this.page !== 'lost'; card.replaceChildren(...body, ...(closable ? [make('div', { className: 'row' }, button('Close', () => this.close(), { cls: 'right', title: 'Close (Esc)' }))] : [])); (card.querySelector('input:not([type=range]):not([type=checkbox])') as HTMLInputElement | null)?.focus();
  }
  private journalPage() { const g = this.game; return [make('h2', {}, 'Journal'), make('h3', {}, 'To do'), make('ul', {}, ...g.goals().map(t => make('li', {}, t))), make('h3', {}, 'What you know'), g.notes.length ? make('ul', {}, ...g.notes.map(t => make('li', {}, t))) : make('p', {}, 'Nothing yet.')]; }
  private bagPage() {
    const g = this.game, s = g.state, quiet = !g.fighting, pick = this.bagPick;
    return [make('h2', {}, 'Heroes and bags'), make('p', {}, `Gold: ${g.gold}. ${g.stash.length ? `Found: ${g.stash.join('; ')}.` : ''}`), ...(pick ? [make('div', { className: 'row' }, make('b', {}, `Give the ${itemName(pick.item).toLowerCase()} to:`), ...g.party.filter(b => b.id !== pick.from && !b.dead).map(b => button(b.name, () => { g.edit(pick.from, c => { c.inventory[pick.item]--; }); g.edit(b.id, c => { c.inventory[pick.item] = (c.inventory[pick.item] ?? 0) + 1; }); this.bagPick = null; this.render(); })), button('Never mind', () => { this.bagPick = null; this.render(); }))] : []),
      ...g.party.map(b => { const c = s.creatures[b.id], have = Object.entries(c.inventory).filter(([k, n]) => n > 0 && k in items);
        return make('div', { className: 'hero' }, face(b.face, 'big'), make('div', {}, make('b', {}, `${b.name}, level ${c.level}`), make('p', { className: 'dim', style: 'margin:3px 0' }, `Hit points ${c.hp}/${c.maxHp}. Armour class ${armour(c)}. Speed ${speed(c)} ft. Experience ${c.xp}. Hit dice ${c.hd}/${c.maxHd}.${c.maxSlots ? ` Spell slots ${c.slots}/${c.maxSlots}.` : ''}`), make('p', { className: 'dim', style: 'margin:3px 0' }, Object.entries(c.scores).map(([k, n]) => `${k.toUpperCase()} ${n} (${signed(Math.floor((n - 10) / 2))})`).join('  ')),
          make('p', { style: 'margin:3px 0' }, `Weapons: ${Object.values(c.attacks).map(w => w.name).join(', ')}.${Object.keys(c.spells).length ? ` Spells: ${Object.keys(c.spells).map(k => SPELL_NAMES[k] ?? pretty(k)).join(', ')}.` : ''}`),
          b.conds.length ? make('p', { style: 'margin:3px 0' }, b.conds.join(', ')) : '', make('div', { className: 'row' }, ...have.flatMap(([k, n]) => [make('span', {}, `${itemName(k)} × ${n}`), ...(quiet && !b.down ? [button('Use', () => { const a = actionsFor(g.state, b.id).find(a => a.key === k); if (!a) return; g.world.setLeader(g.party.indexOf(b)); this.close(); this.choose(a); }), button('Give', () => { this.bagPick = { from: b.id, item: k }; this.render(); })] : [])])))); })];
  }
  private mapPage() {
    const g = this.game, m = g.story.map, L = g.room, here = levelOf(m, L ?? ''), up = here === 'up', cells = m.rooms.map((r, i) => ({ r, x: i % m.w, y: Math.floor(i / m.w) })).filter(c => c.r && levelOf(m, c.r) === here), x0 = Math.min(...cells.map(c => c.x)), y0 = Math.min(...cells.map(c => c.y)), w = Math.max(...cells.map(c => c.x)) - x0 + 1, h = Math.max(...cells.map(c => c.y)) - y0 + 1, k = Math.floor(Math.min(820 / w, (innerHeight - 220) / h, 30));
    const c = make('canvas', { width: w * k + 8, height: h * k + 8 }), q = c.getContext('2d')!; q.translate(4, 4); const known = (x: number, y: number) => !!this.view.lighting.known[y * m.w + x];
    for (const p of cells) if (known(p.x, p.y)) { q.fillStyle = p.r === L ? '#5a5870' : '#3c3c50'; q.fillRect((p.x - x0) * k, (p.y - y0) * k, k, k); q.strokeStyle = '#4e4e64'; q.strokeRect((p.x - x0) * k + 0.5, (p.y - y0) * k + 0.5, k, k); }
    q.lineWidth = 3; for (const [key, e] of Object.entries(m.board.edges!)) { const [d, at] = key.split(':'), [x, y] = at.split(',').map(Number), a = d === 'h' ? [x, y - 1] : [x - 1, y]; if (!known(x, y) && !known(a[0], a[1])) continue; if (x < x0 || y < y0 || x > x0 + w || y > y0 + h) continue; q.strokeStyle = e.kind === 'door' ? '#c8925a' : e.kind === 'rail' ? '#7a5a3a' : '#b9bccb'; q.beginPath(); q.moveTo((x - x0) * k, (y - y0) * k); q.lineTo((x - x0 + (d === 'h' ? 1 : 0)) * k, (y - y0 + (d === 'v' ? 1 : 0)) * k); q.stroke(); }
    q.textAlign = 'center'; q.font = `600 ${Math.max(11, k * 0.5)}px "Trebuchet MS", sans-serif`; for (const [r, name] of Object.entries(m.names)) { const mine = cells.filter(c => c.r === r && known(c.x, c.y)); if (!mine.length) continue; const x = mine.reduce((n, c) => n + c.x + 0.5, 0) / mine.length, y = mine.reduce((n, c) => n + c.y + 0.5, 0) / mine.length; q.lineWidth = 4; q.strokeStyle = '#12121c'; q.strokeText(name, (x - x0) * k, (y - y0) * k); q.fillStyle = '#ece6d8'; q.fillText(name, (x - x0) * k, (y - y0) * k); }
    for (const b of g.party) { q.fillStyle = b === g.leader ? '#ffd678' : '#8fd98a'; q.beginPath(); q.arc((b.x - x0) * k, (b.y - y0) * k, k * 0.22, 0, 7); q.fill(); }
    return [make('h2', {}, here.startsWith('place:') ? m.names[here.slice(6)] : g.story.words.levels[up ? 0 : 1]), c, make('p', { className: 'dim' }, 'One square is 5 feet. Brown lines are doors.')];
  }
  private restPage() { const g = this.game, go = (long: boolean) => { const why = g.rest(long); this.close(); if (why) this.toast(why); }; const no = g.fighting ? 'Not during a fight' : g.story.danger();
    return [make('h2', {}, 'Rest'), ...(no ? [make('p', { className: 'tale' }, `${no}.`)] : [make('div', { className: 'choices' }, button('Short rest', () => go(false), { hint: `An hour. Heroes spend hit dice to heal, and ${g.the('wizard')} gets a spell slot back once a day. The unconscious wake up.` }), button('Long rest', () => go(true), { hint: 'Eight hours, once a day. Everyone is healed, and all spells return.' }))])]; }
  private helpPage() { const row = (k: string, t: string) => make('tr', {}, make('td', { style: 'white-space:nowrap' }, ...k.split(' ').map(x => make('kbd', {}, x))), make('td', {}, t));
    return [make('h2', {}, 'How to play'), make('p', {}, 'Click the floor to walk, and click people or things to use them. Things you can use glint now and then. In a fight, click a blue square to move and an enemy to attack. Hold the pointer over anything first to see your chances. On a touch screen, press and hold an action to read about it. The green dot is your action, the orange dot your bonus action.'), make('p', {}, 'You can also type what you do in the box at the bottom left. The Dungeon Master decides what happens, and asks for a roll if it could fail. It may also push back. Then you can argue: a good point changes its mind, or earns you a roll.'), make('p', {}, 'When the picture turns grey, the Dungeon Master is holding the world to work out something big. Esc carries on without it. To give orders as the owner of the game, type /admin and anything at all, such as /admin make it rain frogs. That is always done, and /undo takes it back.'),
      make('table', {}, row('W A S D', 'Walk, or move the camera while it is free. The arrow keys do the same'), row('+ −', 'Zoom. The mouse wheel and pinching work too'), row('F', 'Free the camera, or make it follow the party again. Dragging the picture also frees it'), row('E', 'Use or talk to what is nearest'), row('1 2 3 4', 'Pick a hero. In a fight, 1 to 9 pick an action'), row('Space', 'End your turn, or skip the narration'), row('X', 'Attack somebody who isn\'t an enemy'), row('C', 'Sneak'), row('G', 'Keep the party together, or leave the others waiting'), row('L', 'Name everything you can use'), row('J I M R', 'Journal, bags, map, rest'), row('Enter', 'Tell the Dungeon Master what you do'), row('B', 'Report a problem or an idea'), row('`', 'Admin commands. You have full authority there')) ]; }
  private adminPage() { const log = make('pre', {}, this.adminLines.slice(-24).join('\n') || 'You can change anything here, and undo takes it back. Type a wish in your own words, or type help to see the short commands.'), box = make('input', { maxLength: 300, placeholder: 'heal all   or   put two giant rats in here', ariaLabel: 'Admin command', style: 'flex:1' }), form = make('form', { className: 'row' }, box, make('button', { type: 'submit' }, 'Do it'));
    form.onsubmit = e => { e.preventDefault(); const t = box.value.trim(); if (t) { box.value = ''; void this.wishFor(t); } }; return [make('h2', {}, 'Admin'), log, form]; }
  private menuPage() {
    const g = this.game, o = this.options, slide = (label: string, k: 'effects' | 'music' | 'voices') => { const i = make('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(o[k]) }); i.oninput = () => { o[k] = Number(i.value); this.apply(); }; i.onchange = () => k === 'voices' ? this.sound.phrase('warm', 9) : this.sound.play('good'); return make('label', {}, i, label); }, tick = (label: string, k: 'autoReact' | 'narrate' | 'barks' | 'labels' | 'holds') => { const i = make('input', { type: 'checkbox', checked: o[k] }); i.onchange = () => { o[k] = i.checked; this.apply(); }; return make('label', {}, i, label); };
    const busy = g.over ? '' : g.acting || (g.fighting && !g.mine) ? 'You can save on a hero\'s turn.' : '';
    const slot = (k: string, name: string) => { const s = readSave(k); return make('div', { className: 'row' }, make('span', { style: 'min-width:260px' }, `${name}: ${s ? `${s.place}, ${new Date(s.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'empty'}`), ...(k !== 'auto' ? [button('Save', () => { this.toast(write(k, g.serialize(this.where())) ? 'Saved' : 'The browser had no room to save'); this.render(); }, { disabled: !!busy })] : []), button('Load', () => { if (s) this.load(s); }, { disabled: !s })); };
    return [make('h2', {}, 'Menu'), make('h3', {}, 'Saved games'), slot('auto', 'Automatic'), slot('1', 'Slot 1'), slot('2', 'Slot 2'), slot('3', 'Slot 3'), busy ? make('small', {}, busy) : '', make('h3', {}, 'Settings'), slide('Sound effects', 'effects'), slide('Music', 'music'), slide('Voices', 'voices'),
      make('div', { className: 'row' }, 'Fight speed', ...([1, 1.7, 3] as const).map((n, i) => button(['Normal', 'Fast', 'Very fast'][i], () => { o.pace = n; this.apply(); this.render(); }, { cls: o.pace === n ? 'main' : '' }))),
      tick('Strike automatically when an enemy moves away', 'autoReact'), tick('Let the Dungeon Master watch, describe big moments and direct people', 'narrate'), tick('Let the Dungeon Master stop the world when something wild happens', 'holds'), tick('People talk to themselves', 'barks'), tick('Always name everything you can use (L)', 'labels'), make('div', { className: 'row' }, button('Report a problem or idea', () => this.report()), button('Admin commands', () => { this.page = 'admin'; this.render(); }), button('Back to the title screen', () => { this.close(); this.quit(); }))];
  }
  load(s: Save) { this.talk.forget(); this.told = []; $('#told').hidden = true; this.close(); this.game.restore(s); this.game.options.auto.clear(); this.view.reload(); this.shown.clear(); this.seenLog = this.game.log.length; }
  private lostPage() { const g = this.game, auto = readSave('auto'); return [make('h2', {}, 'The party has fallen'), make('p', { className: 'tale' }, String(g.flags.lostWords ?? g.story.words.lost)), make('div', { className: 'choices' }, ...(g.canRetry ? [button('Try again', () => { this.close(); g.tryAgain(); this.told = []; this.view.reload(); this.shown.clear(); }, { hint: 'From just before things went wrong' })] : auto ? [button('Load the last save', () => this.load(auto))] : []), button('Back to the title screen', () => { this.close(); this.quit(); }))]; }
  private endPage() { const g = this.game, alive = g.party.filter(b => !b.dead); return [make('h2', {}, g.story.words.won[0]), make('p', { className: 'tale' }, String(g.flags.wonWords ?? g.story.words.won[1])),
    make('ul', {}, make('li', {}, `Gold earned: ${g.gold}`), ...g.stash.map(t => make('li', {}, `Found: ${t}`)), ...alive.map(b => make('li', {}, `${b.name}: level ${g.state.creatures[b.id].level}, ${g.state.creatures[b.id].xp} experience`)), ...g.party.filter(b => b.dead).map(b => make('li', {}, `Remembered: ${g.the(b.id)}`))), make('div', { className: 'choices' }, button('Stay a while', () => this.close(), { hint: 'Everywhere stays open' }), button('Back to the title screen', () => { this.close(); this.quit(); }))]; }
}
void condition; void current; void icon;
