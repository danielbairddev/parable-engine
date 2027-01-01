# The table

The game runs in a Node host. Browsers show it and send what the players do. The dungeon master (DM) is an OpenCode agent that watches the event feed and sends commands. Without a DM the world carries on: people follow their day, fights use the rules, prepared lines work, and typed actions only find things that are mentioned by name.

## Start it

In `game/`:

- `npm run dev` starts the host (port 5200) and the page (http://127.0.0.1:5199). `watch.html` shows what the DM sees and does.
- `npm run dm` starts the DM in a second terminal. `npm run dm:login` connects a provider once. Settings and sessions stay in `local/`, which Git ignores. `PARABLE_MODEL=provider/model` picks a model.

With nothing set up, OpenCode may pick one of its own free hosted models, which sends the adventure to an outside service. Set a model in `local/dm-config/opencode/opencode.jsonc` or log in first.

## What the player types

| Typed | What happens |
|---|---|
| anything | An `intent` event. The DM answers |
| `/admin heal all` | A short command. Runs at once, without the DM. `/admin help` lists them |
| `/admin make it rain frogs` | An `owner` order. The DM must carry it out. It waits in the state under `owner` while no DM runs |
| `/undo` | Takes back the last admin command, or everything the DM did for the last order. Code is taken back with Git |
| `/perf` | Shows or hides the performance meter |

The ` key opens the admin page.

## Commands

`node tools/table.mjs state [keys]` prints the state. `node tools/table.mjs events [since]` follows the feed. `node tools/table.mjs send '<json>'` sends one command or a list, and prints a result for each: `{"ok":true}` or `{"ok":false,"error":{…}}`. From the repository root, use `node game/tools/table.mjs`. Large JSON can go in on standard input: `node game/tools/table.mjs send < file.json`.

Types are in `host/protocol.ts`. The ones a DM needs most:

| Command | Use |
|---|---|
| `{"op":"deed","action":{"do":"tell","text":"…"}}` | Narrate. Every deed is listed below |
| `{"op":"check","who":"rogue","stat":"stealth","dc":13,"win":[…],"lose":[…]}` | An ability check outside a fight. Answers with `ok`, `total`, `die`. `win` and `lose` are commands |
| `{"op":"object","firm":"no","text":"…"}` | Push back on what the player just typed. `warn` asks whether they are sure |
| `{"op":"hold","text":"Working out what the explosion did","seconds":60}`, `{"op":"carry"}` | Pause and continue the world, 120 seconds at most. The player can end it with Esc |
| `{"op":"done","id":3,"text":"Frogs fall for a minute."}` | Close an order from the owner |
| `{"op":"order","id":"tobin","orders":[{"do":"say","text":"Run!","loud":true},{"do":"go","to":{"x":9.5,"y":4.5},"run":true},{"do":"exit"}]}` | Steps for one person |
| `{"op":"react","reactions":[{"who":"tobin","do":"flee"}]}` | `flee`, `fight` or `cower` |
| `{"op":"spawn","id":"alba","person":{"name":"Alba","role":"a guard","look":"warden","hello":"Stop!","at":{"x":9.5,"y":4.5},"sheet":{…}}}` | Anyone, with any numbers. Without `at` they come in by the door |
| `{"op":"join","id":"alba","team":"party"}`, `{"op":"fight","battle":{…},"teams":{"alba":"party"}}` | Allies, sides and fights |
| `{"op":"rule","command":{…}}` | Any rules engine command in a fight |
| `{"op":"patch","id":"fighter","value":{"hp":5}}`, `{"op":"admin","change":{…}}` | Change a creature, or anything else in the rules state |
| `{"op":"scene","title":"…","text":"…","choices":[{"label":"…","actions":[…]}]}` | Ask the party to choose. Each choice runs commands |
| `{"op":"routine","id":"tobin","source":"…"}` | How one person spends the day. See `../npc-scripts/` |
| `{"op":"law","law":{"id":"frogs","every":2,"source":"function tick(world){…}"}}`, `{"op":"drop","id":"frogs"}` | A rule that runs by itself. It gets the state, its `memory` and the events since last time, and returns `{commands, memory}` or a list of commands |
| `{"op":"option","id":"…"}` | Pick a prepared line in the open conversation, when the player's own words come down to it. Prepared lines take the job and pay the reward |
| `{"op":"read"}`, `write`, `commit`, `revert`, `reload` | Work on the source |

To answer somebody in a conversation, use the `say` deed with the person the `intent` is `to`.

## Deeds

`{"op":"deed","action":{"do":…,"who":…,"to":…,"text":…,"n":…}}`

- `tell`: text that everyone sees or hears. `say`: who, text. `show`: who, one or two words that float above them.
- `go`: who, to a place id, a person or `"x,y"`; n 1 to run. `leave`: who. `enter`: who, a listed visitor. `feel`: who, text `afraid`, `angry` or `calm`.
- `create`: who a new id, to a look, text `Name | who they are | first words`. Looks are in `src/powers.ts`.
- `attack`: who (several with commas) turns on the heroes. `monsters`: to `rat`, `giantRat`, `centipede` or `spider`, n how many.
- `zone`: to, text `fire`, `smoke`, `water`, `frost` or `glow`, n seconds. `clear`: to, or `all`. `danger`: to, text an ability, n the difficulty. Heroes nearby save or are hurt.
- `door`: to `open` or `closed`. `note`: text for the journal. `goal`: to a short id, text; the text `done` ticks it off.
- `find`: text, something the heroes now carry. `lose`: who, text, n.
- `command`: text, one of the short admin commands.
- `build`: see below.

## Building

A `build` deed takes one of these as `form`. x and y are 5 foot squares. With `room` set they count from that room's top left corner. What items, floors and lights there are is listed at the top of `src/build.ts`.

- `{"make":"room","id","name","about","from","side","way","w","h","floor","light","lock","furniture","enter"}`: a new place. `from` is the thing, place or `"x,y"` it opens from. `side` is n, e, s, w or `""`. `way` is `door`, `gap` or `passage`. `furniture` is `[{"item","x","y"}]`. `enter` is a list of deeds for the first visit.
- `{"make":"thing","id","label","room","x","y","item","text","about","options"}`: something to use. `options` is `[{"label","stat","dc","need","win","lose","then","or"}]`.
- `{"make":"prop","item","room","x","y"}`, `{"make":"clear","room","x","y"}`, `{"make":"edge","room","x","y","side","as"}` with as `wall`, `gap` or `door`, and `{"make":"remove","id"}`.
- `{"make":"person","id","name","look","role","hello","room","x","y"}`: somebody who was already there.

## Events

Every event is `{v, seq, at, kind, data}`. Nothing is left out, and a reader that falls behind continues from its last `seq`. Common kinds: `intent` (typed by a player, with `to` in a conversation and `about` when it answers an objection), `owner`, `released` (a pause ended), `assault`, `fight`, `rules`, `room`, `move`, `speech`, `log`, `scene`, `dialogue`, `notice`, `state`, `input` and `result` (every command and how it went), `agent` (the DM's own reports). Countdowns alone never cause a `state` event.

## Changing the code

`host/`, `src/`, `rules-engine/src/` and `npc-scripts/src/` restart the host by themselves, and the game goes on from its save. Pages reconnect without a refresh. They show a notice when the page itself has a new version, and the player refreshes when it suits them. New verbs go in `host/extensions.ts`. Run `npm run check` in the packages you changed. Commit only your own files, and use `revert` if it goes wrong. Saves, sessions and the token stay in `local/`.

The campaign is in `src/campaign/`, with the heroes' first day prepared in `prelude.json`. To write a new prelude, change the routines and chats there, keep `of` equal to `fingerprint(game)` from `src/prelude.ts`, and run the life tests.
