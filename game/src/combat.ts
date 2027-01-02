/** What a hero can do on their turn, and how to carry it out. Pure functions over the rules engine's state. */
import {
  ac, attackPreview, budget, condition, copy, cover, distance, effect, items, modifiers, reachableTiles, sees, speed, spellAttack, spellDC, clung,
  type Command, type Creature, type Point, type Route, type State,
} from '../../rules-engine/src/index';

/** foe/friend/body pick one creature, spot picks a square, darts picks three targets, now needs no target. */
export type Aim = 'foe' | 'friend' | 'body' | 'spot' | 'darts' | 'now';
export interface Action {
  key: string; label: string; icon: number; cost: 'action' | 'bonus' | 'free'; aim: Aim; tip: string;
  group: 'attack' | 'spell' | 'item' | 'move'; range: number; ok: boolean; why?: string; left?: number;
  make(targets: string[], at?: Point): Command;
}
export const SPELL_NAMES: Record<string, string> = {
  fireBolt: 'Fire Bolt', rayOfFrost: 'Ray of Frost', light: 'Light', mageHand: 'Mage Hand', magicMissile: 'Magic Missile', shield: 'Shield', sleep: 'Sleep',
  mageArmor: 'Mage Armor', sacredFlame: 'Sacred Flame', guidance: 'Guidance', cureWounds: 'Cure Wounds', healingWord: 'Healing Word', bless: 'Bless',
  guidingBolt: 'Guiding Bolt', faith: 'Shield of Faith',
};
const SPELLS: Record<string, [icon: number, tip: string]> = {
  fireBolt: [6, 'A bolt of fire. 1d10 damage on a hit.'], rayOfFrost: [7, 'A freezing beam. 1d8 cold damage, and the target is 10 ft slower until your next turn.'],
  magicMissile: [8, 'Three darts that never miss. 1d4+1 each. Pick a target for each dart.'], sleep: [9, 'Puts 5d8 hit points of creatures to sleep, weakest first. Hits friends too. Pick the middle of the area.'],
  mageArmor: [10, 'Raises the armour class of someone without armour to 13 + Dexterity for 8 hours.'], light: [11, 'Makes something shine for an hour. Bright to 20 ft.'],
  sacredFlame: [12, 'Holy fire from above. The target dodges with Dexterity or takes 1d8. Ignores cover.'], cureWounds: [13, 'A healing touch. 1d8 + 6 hit points.'],
  healingWord: [14, 'Heals from up to 60 ft away as a bonus action. 1d4 + 6 hit points.'], bless: [15, 'Up to three heroes add 1d4 to attacks and saves for a minute.'],
  guidingBolt: [32, 'A flash of light. 4d6 on a hit, and the next attack against the target has advantage.'], faith: [33, '+2 armour class for 10 minutes. Needs concentration.'],
  guidance: [35, 'Adds 1d4 to one ability check within the next minute.'], mageHand: [36, 'A floating hand that can touch things 30 ft away.'],
};
const WEAPONS: Record<string, number> = { longsword: 0, handaxe: 1, staff: 2, shortsword: 3, shortbow: 4, mace: 5 };
const ITEMS: Record<string, [string, number, string]> = {
  healing: ['Healing Potion', 24, 'Restores 2d4 + 2 hit points. Drink it, or give it to someone next to you.'], invisibility: ['Invisibility Potion', 25, 'Unseen for an hour, or until you attack or cast a spell.'],
  vitality: ['Potion of Vitality', 26, 'Cures exhaustion, disease and poison. Hit dice heal their maximum for a day.'], enlargement: ['Potion of Enlargement', 26, 'Bigger and stronger for 1d4 hours: +1d4 damage with weapons, and advantage on everything that takes Strength.'],
  torch: ['Torch', 37, 'Bright light to 20 ft for an hour.'],
};
export const itemName = (k: string) => ITEMS[k]?.[0] ?? k;

export const alive = (s: State, team: string) => Object.values(s.creatures).filter(c => c.team === team && !c.dead && c.type !== 'object');
export const dying = (c: Creature) => !c.dead && !c.hp;

export function actionsFor(s: State, id: string): Action[] {
  const c = s.creatures[id]; if (!c || c.dead) return [];
  const fight = !!s.order.length, out: Action[] = [], actor = id;
  const foes = Object.values(s.creatures).filter(t => t.team !== c.team && !t.dead && t.type !== 'object');
  const add = (a: Omit<Action, 'ok' | 'why'> & { bad?: string | false }) => {
    const { bad, ...rest } = a, spent = fight && (a.cost === 'action' ? !c.action && 'Action already used' : a.cost === 'bonus' ? !c.bonus && 'Bonus action already used' : false);
    const why = !c.hp ? 'Unconscious' : c.surprised ? 'Surprised' : bad || spent || undefined; out.push({ ...rest, ok: !why, why: why || undefined });
  };
  if (fight) {
    for (const [k, w] of Object.entries(c.attacks)) {
      const ranged = !!w.range && !w.thrown, two = !!w.versatile && !c.shield;
      add({ key: k, label: w.name, icon: WEAPONS[k] ?? 0, cost: 'action', aim: 'foe', group: 'attack', range: w.range?.[0] ?? 5, left: w.ammo ? c.inventory.arrows : w.thrown ? c.inventory[k] : undefined,
        tip: `${w.dice.n}d${two ? w.versatile : w.dice.sides} ${w.damage}. ${ranged ? `Range ${w.range![0]} ft.` : w.thrown ? 'In reach, or thrown up to 20 ft.' : 'Reach 5 ft.'}`,
        bad: w.ammo && !c.inventory.arrows && 'No arrows left',
        make: ([t]) => ({ type: 'attack', actor, target: t, attack: k, ...(w.thrown && distance(c, s.creatures[t]) > 5 ? { throw: true } : {}), ...(two ? { twoHands: true } : {}) }) });
    }
    if (effect(c, 'dual') && !c.shield && c.attacks.shortsword) add({ key: 'offhand', label: 'Second sword', icon: 3, cost: 'bonus', aim: 'foe', group: 'attack', range: 5, tip: 'Strike with the other hand. 1d6 piercing, without your Dexterity.',
      make: ([t]) => ({ type: 'attack', actor, target: t, attack: 'shortsword', offhand: true }) });
  }
  for (const [k, sp] of Object.entries(c.spells)) {
    if (sp.time === 'reaction' || k === 'mageHand') continue;
    const [icon, tip] = SPELLS[k], harm = ['attack', 'save', 'missile', 'sleep'].includes(sp.effect); if (!fight && harm) continue;
    const three = k === 'bless' ? ['fighter', 'rogue', 'cleric', 'wizard'].map(n => s.creatures[n]).filter(t => t && !t.dead && t.hp && distance(c, t) <= 30 && isFinite(cover(s, c, t))).slice(0, 3).map(t => t.id) : [];
    add({ key: k, label: SPELL_NAMES[k], icon, cost: sp.time === 'bonus' ? 'bonus' : 'action', aim: k === 'bless' ? 'now' : k === 'sleep' ? 'spot' : k === 'magicMissile' ? 'darts' : harm ? 'foe' : 'friend', group: 'spell', range: sp.range,
      tip: `${tip} ${sp.level ? 'Uses a spell slot.' : 'Cantrip.'}`, left: sp.level ? c.slots : undefined,
      bad: sp.level > c.slots ? 'No spell slots left' : fight && sp.time === 'bonus' && !!effect(c, 'leveled') ? 'Already cast a spell with a slot this turn' : fight && sp.time === 'action' && !!sp.level && !!effect(c, 'bonusSpell') ? 'Only cantrips after a bonus action spell' : false,
      make: (t, at) => ({ type: 'cast', actor, spell: k, targets: k === 'bless' ? three : k === 'sleep' ? [] : t, ...(k === 'sleep' ? { at } : {}) }) });
  }
  for (const [k, n] of Object.entries(c.inventory)) if (n > 0 && k in items) {
    const [label, icon, tip] = ITEMS[k];
    add({ key: k, label, icon, cost: 'action', aim: k === 'torch' ? 'now' : 'friend', group: 'item', range: 5, tip, left: n, make: ([t]) => ({ type: 'item', actor, item: k, target: k === 'torch' ? actor : t }) });
  }
  if (c.wind && c.hp < c.maxHp) add({ key: 'wind', label: 'Second Wind', icon: 34, cost: 'bonus', aim: 'now', group: 'move', range: 0, tip: 'Heal yourself for 1d10 + 1. Once per rest.', make: () => ({ type: 'wind', actor }) });
  const stuck = clung(s, c).filter(t => t.team === c.team).sort((a, b) => +(b === c) - +(a === c))[0];
  if (stuck) add({ key: 'detach', label: stuck === c ? 'Get it off' : 'Free a friend', icon: 22, cost: 'action', aim: 'now', group: 'move', range: 5, tip: 'Pull off whatever clings to you or to somebody beside you. What burrows under the skin has to be burnt out, with a torch for instance.', make: () => ({ type: 'detach', actor, target: stuck.id }) });
  if (fight) {
    const cunning = c.features.includes('Cunning Action') && c.bonus ? 'bonus' as const : 'action' as const;
    const plain = (key: 'dash' | 'disengage' | 'dodge' | 'hide' | 'search', label: string, icon: number, tip: string, cost: Action['cost'] = 'action', bad?: string | false) =>
      add({ key, label, icon, cost, aim: 'now', group: 'move', range: 0, tip, bad, make: () => ({ type: key, actor }) });
    if (effect(c, 'web')) add({ key: 'breakWeb', label: 'Break free', icon: 22, cost: 'action', aim: 'now', group: 'move', range: 0, tip: 'Tear the web with Strength. Friends can also attack the web.', make: () => ({ type: 'breakWeb', actor }) });
    if (condition(c, 'prone')) add({ key: 'stand', label: 'Stand up', icon: 38, cost: 'free', aim: 'now', group: 'move', range: 0, tip: 'Costs half your movement.', bad: c.moved > speed(c) / 2 && 'Not enough movement left', make: () => ({ type: 'stand', actor }) });
    plain('dash', 'Dash', 16, `Move another ${speed(c)} ft this turn.`, cunning); plain('disengage', 'Disengage', 17, 'Your movement provokes no attacks this turn.', cunning);
    plain('dodge', 'Dodge', 18, 'Attacks against you have disadvantage until your next turn.');
    plain('hide', 'Hide', 19, 'Slip out of sight. Only works where no enemy can see you, such as behind something big. Right click a barrel or a table and choose Hide behind to walk there first.', cunning);
    if (foes.some(t => t.hidden)) plain('search', 'Search', 39, 'Look for hidden enemies.');
    add({ key: 'help', label: 'Help', icon: 20, cost: 'action', aim: 'foe', group: 'move', range: 5, tip: 'Distract an enemy next to you. A friend\'s next attack against it has advantage.', make: ([t]) => ({ type: 'help', actor, target: t }) });
    add({ key: 'shove', label: 'Shove', icon: 21, cost: 'action', aim: 'foe', group: 'move', range: 5, tip: 'Knock an enemy next to you to the floor. Athletics against its Athletics or Acrobatics.', make: ([t]) => ({ type: 'shove', actor, target: t }) });
    if (alive(s, c.team).some(t => dying(t) && !t.stable)) add({ key: 'stabilize', label: 'Bind wounds', icon: 20, cost: 'action', aim: 'body', group: 'move', range: 5, tip: 'Stop a friend from dying. Medicine check, DC 10.', make: ([t]) => ({ type: 'stabilize', actor, target: t }) });
    if (alive(s, c.team).some(t => effect(t, 'sleep'))) add({ key: 'wake', label: 'Wake', icon: 20, cost: 'action', aim: 'body', group: 'move', range: 5, tip: 'Shake a friend awake.', make: ([t]) => ({ type: 'wake', actor, target: t }) });
  }
  return out;
}

/** What a hero could still do this turn that would change anything: act, only walk, or nothing. */
export function leftover(s: State, id: string): 'acts' | 'steps' | 'nothing' {
  const c = s.creatures[id], foes = Object.values(s.creatures).filter(t => t.team !== c.team && !t.dead && !t.hidden && t.type !== 'object'), hurt = alive(s, c.team).filter(t => t.hp < t.maxHp);
  const acts = actionsFor(s, id).filter(a => a.ok && a.cost !== 'free');
  // An unspent action is always good for something. A bonus action is only when there is somebody to use it on.
  if (c.action || acts.some(a => a.aim === 'now' || (a.aim === 'foe' ? foes : hurt).some(t => plan(s, id, a, t.id)))) return 'acts';
  return reach(s, id).some(r => r.path.length) || actionsFor(s, id).some(a => a.key === 'stand' && a.ok) ? 'steps' : 'nothing';
}

/** The rules speak to programs. A player gets it in plain words. */
const PLAIN: Record<string, string> = {
  'Action spent': 'Action already used', 'No action left': 'Action already used', 'No action available': 'Action already used', 'No bonus available': 'Bonus action already used', 'Object interaction already spent': 'Hands already used this turn',
  'Need an adjacent creature': 'Too far away. That only works right beside them', 'Choose an adjacent living target': 'Too far away. That only works right beside them', 'Target out of range': 'Too far away',
  'Total cover': 'Something is in the way', 'Out of range or behind total cover': 'Too far away, or something is in the way', 'Invalid sleep center': 'Too far away, or behind a wall', 'Invalid spell target': 'That spell would do nothing there', 'This spell only affects creatures': 'That spell only works on living things',
  'Target is awake': 'They are awake already', 'Target must be dying': 'They aren\'t dying', 'Cannot grapple or shove this target': 'Far too big for that', 'Cannot push there': 'There is no room to push them there', 'Already prone': 'Already on the floor', 'Cannot stand': 'Not enough movement left to stand up',
  'Blocked, occupied or beyond movement budget': 'No way to get there this turn', 'Creature cannot act': 'They can\'t do anything right now', 'Use combat actions during an encounter': 'That only helps in a fight',
  'Already cast a leveled spell': 'Already cast a spell with a slot this turn', 'Only action cantrips after a bonus spell': 'Only cantrips after a bonus action spell', 'Requires a free hand and ammunition': 'That takes a free hand, and something to shoot', 'One long rest per day': 'One long rest a day',
};
export const plainly = (why: string) => PLAIN[why] ?? why;

const moved = (s: State, id: string, at: Point): State => ({ ...s, creatures: { ...s.creatures, [id]: { ...s.creatures[id], pos: at } } });
let routesFor: State | null = null, routesId = '', routes: Route[] = [];
/** Every square this hero can still reach. Remembered until something changes. */
export function reach(s: State, id: string): Route[] {
  if (routesFor !== s || routesId !== id) { routes = s.order.length ? reachableTiles(s, id) : []; routesFor = s; routesId = id; }
  return routes;
}

export interface Plan { path: Point[]; cost: number; provokes: string[]; chance: number | null; damage: number | null; notes: string[] }
/** How to use an action on this target from here, walking into reach first if needed. */
export function plan(s: State, id: string, a: Action, target: string): Plan | null {
  const c = s.creatures[id], t = s.creatures[target]; if (!c || !t || t.dead || (t.hidden && t.team !== c.team) || !a.ok) return null;
  const from = (at: Point) => {
    const m = at === c.pos ? s : moved(s, id, at), me = m.creatures[id], far = distance(me, t);
    if (a.group === 'attack') {
      const w = c.attacks[a.key === 'offhand' ? 'shortsword' : a.key]; if (far > 5 && !w.range) return null;
      if (w.thrown && far > 20) return null;
      const cmd = a.make([target]) as Extract<Command, { type: 'attack' }>;
      const p = a.key === 'offhand' ? attackPreview({ ...m, creatures: { ...m.creatures, [id]: { ...me, action: 1 } } }, id, target, 'shortsword')
        : attackPreview(m, id, target, a.key, { ...(w.thrown && far > 5 ? { throw: true } : {}), ...(cmd.twoHands ? { twoHands: true } : {}) });
      return p && { chance: p.hitChance, damage: p.averageDamage, notes: [...p.advantages.map(n => `+ ${n}`), ...p.disadvantages.map(n => `− ${n}`), ...(p.cover ? [`− Cover (+${p.cover} AC)`] : [])] };
    }
    if (far > a.range || !isFinite(cover(m, me, t))) return null;
    if (a.key === 'sacredFlame' || a.key === 'magicMissile' || a.key === 'healingWord' || a.key === 'faith') { if (!sees(m, me, t)) return null; }
    if (a.key === 'sacredFlame') { const save = modifiers(t, 'dex', true).reduce((n, x) => n + x.value, 0); return { chance: Math.max(0, Math.min(1, (spellDC(c) - 1 - save) / 20)), damage: 4.5, notes: [] }; }
    if (a.key === 'magicMissile') return { chance: 1, damage: 3.5, notes: [] };
    const sp = c.spells[a.key];
    if (sp?.effect === 'attack') {
      const p = attackPreview(moved({ ...m, creatures: { ...m.creatures, [id]: { ...me, attacks: { x: { name: a.label, dice: sp.dice!, damage: sp.damage!, range: [sp.range, sp.range], hit: spellAttack(c) } } } } }, id, at), id, target, 'x');
      return p && { chance: p.hitChance, damage: p.averageDamage, notes: [...p.advantages.map(n => `+ ${n}`), ...p.disadvantages.map(n => `− ${n}`), ...(p.cover ? [`− Cover (+${p.cover} AC)`] : [])] };
    }
    if (a.key === 'mageArmor' && t.armor) return null;
    return { chance: null, damage: null, notes: [] };
  };
  const here = from(c.pos); if (here) return { path: [], cost: 0, provokes: [], ...here };
  if (!s.order.length) return null;
  for (const r of [...reach(s, id)].sort((x, y) => x.provokes.length - y.provokes.length || x.cost - y.cost)) {
    if (a.range <= 5 && distance(c, t, r.at) > 5) continue;
    const p = from(r.at); if (p) return { path: r.path, cost: r.cost, provokes: r.provokes, ...p };
  }
  return null;
}
/** The action a plain click on an enemy uses: the best damage from here, preferring not to walk past anyone. */
export function mainAttack(s: State, id: string, target: string): Action | null {
  const c = s.creatures[id], near = distance(c, s.creatures[target]) <= 5;
  const order = near ? ['longsword', 'shortsword', 'mace', 'staff', 'fireBolt', 'sacredFlame'] : ['longsword', 'shortbow', 'fireBolt', 'sacredFlame', 'mace', 'handaxe', 'shortsword', 'staff'];
  const list = actionsFor(s, id).filter(a => a.ok), off = list.find(a => a.key === 'offhand'); let first: Action | null = null;
  for (const k of order) { const a = list.find(x => x.key === k); if (!a) continue; first ??= a; if (plan(s, id, a, target)) return a; }
  return off && plan(s, id, off, target) ? off : first;
}
export const armour = ac, movement = (c: Creature) => budget(c), clone = copy;
