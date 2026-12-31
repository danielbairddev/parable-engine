# Grid combat rules engine

The entry point is `src/index.ts`. Import it from the browser game's TypeScript build. The simulation uses plain JSON values. A seed, the board, creatures and a command log are sufficient to replay an encounter.

## Run locally

Use the prepared Node and TypeScript environment at this folder's root. `npm run check` typechecks the project and runs Vitest. `npm test` includes 500 seeds on each of the three maps. The fixtures live in `test/maps.ts`. Scripted dice enter through the test helper in `test/helpers.ts`.

## Run one attack

```ts
import {apply, encounter, hero, monster, current} from './src/index'

const fighter = hero('fighter', {x: 0, y: 0})
const rat = monster('giantRat', 'rat', {x: 1, y: 0})
const initial = encounter([fighter, rat], {
  width: 5, height: 5, light: 'bright', tiles: {}
}, 42)

const start = apply(initial, {type: 'start', actor: fighter.id, surprised: []})
if (!start.ok) throw Error(start.reason.message)
const actor = current(start.state)!
const playersTurn = actor === fighter.id
const hit = apply(start.state, {
  type: 'attack', actor,
  target: playersTurn ? rat.id : fighter.id,
  attack: playersTurn ? 'longsword' : 'bite'
})
if (!hit.ok) throw Error(hit.reason.message)
console.log(hit.events)
```

The first actor depends on initiative. Keep the returned state after every accepted command. On refusal, read `reason.code` and `reason.message` and continue from the original state. Roll events carry die faces, keep flags, named modifiers, advantage and disadvantage sources, a total, a target and an outcome. Rolls without a DC or AC use a null target.

## Driving the game

- Place creatures on valid, distinct cells. Board coordinates start at zero. Each tile spans 5 feet. Use the top-left cell for a large creature. Sparse tile entries use keys like `"3,4"`. Set board lighting to `bright`, `dim` or `dark`. A tile can override it. Distances and route costs are in feet.
- An empty initiative order allows exploration, checks, saves and rests. Use `start` for combat. The scenario supplies the participants who are surprised. Initiative comes from the engine. Split movement by issuing multiple move commands, each with a path omitting the origin.
- On an interrupt, read `state.pending.choices`. Submit `{type:'respond', actor:choice.actor, choice:index}`. Index zero declines. The continuation is serialized in the state. Repeat until the pending choices clear. Outside a reaction, `current(state)` identifies the combatant on turn. Send `end` to advance even if they are surprised or down.
- For an offline turn, call `suggestCommand` with the pending actor or current creature. A null result means the named creature has no command to issue. Check `state.outcome` before starting the next iteration. The simulation loop in `test/fights.test.ts` exercises both sides.
- The command union in `src/model.ts` specifies each payload. Cast with a list of creature IDs. Magic Missile needs one ID for each of the three darts. Sleep uses an empty list and an area center. Shield appears as a response. For exploration checks the referee supplies the DC, circumstances and statistic. Guidance may be consumed with the guidance flag.
- Use `describe(state, id)` for a limited view. Keep the full state, pending jobs, seed, visibility-independent queries, complete event log and admin API under the game host's control. A command actor is an ID, so the host binds that ID to its caller. Only the game host should select encounter setup, surprise and adjudication inputs.
- `applyAdmin` accepts a creature replacement or deletion, a board replacement or a partial encounter patch. It trusts the supplied content. When editing placement, use valid footprints, references and turn order. The regular command entry point accepts no admin fields.
- Build a new monster by passing a `MonsterData` record to `monster`. Supported statistics, attack dice, damage, saving throw riders and web behavior are interpreted directly. Pass a unique ID and a valid location. Content catalogs are templates.

## Attribution

Rules content is based on the [System Reference Document 5.1](https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf) by Wizards of the Coast LLC, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This adaptation expresses those rules as TypeScript data and procedures for grid encounters and adds the supplied party, scenario mechanics and custom content.
