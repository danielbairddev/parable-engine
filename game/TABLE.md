# The table

The game runs in a Node host. Browsers show it and send what the players do. The dungeon master (DM) is an OpenCode agent that watches the event feed and sends commands. Without a DM the world carries on: people follow their day, fights use the rules, prepared lines work, and typed actions only find things that are mentioned by name.

## Start it

`./setup.sh` in the folder above does everything below. By hand, in `game/`:

- `npm run dev` starts the host (port 5200) and the page (http://127.0.0.1:5199). `watch.html` shows what the DM sees and does.
- `npm run dm` starts the DM in a second terminal. `npm run dm:login` connects a provider once. Settings and sessions stay in `local/`, which Git ignores. `PARABLE_MODEL=provider/model` picks a model.

With nothing set up, OpenCode may pick one of its own free hosted models, which sends the adventure to an outside service. Set a model in `local/dm-config/opencode/opencode.jsonc` or log in first.

## What the player types

| Typed | What happens |
|---|---|
| anything | An `intent` event. The DM answers |
| `/admin heal all` | A short command. Runs at once, without the DM. `/admin help` lists them |
| `/admin add some guards`, `/admin teleport us to the cellar`, `/admin start a fight` | Plain words for a short command work too |
| `/admin make it rain frogs` | An `owner` order. The DM must carry it out. It waits in the state under `owner` while no DM runs |
| `/admin redraw well: older, with moss` | Asks for a better picture, also of one that was drawn before. `/admin final well` keeps the picture as it is, and `/admin pictures` lists how far they all are |
| `/undo` | Takes back the last admin command, or everything the DM did for the last order. Code is taken back with Git |
| `/perf` | Shows or hides the performance meter |

The ` key opens the admin page.

## Commands

`node tools/table.mjs state [keys]` prints the state in short, `state objects npcs` only those parts in full, and `state all` everything. `node tools/table.mjs events [since]` prints what happened up to now and stops. `node tools/table.mjs follow [since]` keeps printing and never ends, so don't wait for it. `node tools/table.mjs send '<json>'` sends one command or a list, and prints a result for each: `{"ok":true}` or `{"ok":false,"error":{…}}`. From the repository root, use `node game/tools/table.mjs`. JSON on standard input is safest, because an apostrophe ends a quoted argument: `node game/tools/table.mjs send <<'EOF'`, the JSON, then `EOF`.

Types are in `host/protocol.ts`. The ones a DM needs most:

| Command | Use |
|---|---|
| `{"op":"deed","action":{"do":"tell","text":"…"}}` | Narrate. Every deed is listed below |
| `{"op":"check","who":"rogue","stat":"stealth","dc":13,"win":[…],"lose":[…]}` | An ability check. Answers with `ok`, `total`, `die`. `win` and `lose` are commands. In a fight it is how a trick is tried: it takes the action of the hero whose turn it is, and `"text":"heaves the shelf over"` says what they do. A `"save":true`, or a check by anybody else, costs nothing |
| `{"op":"object","firm":"no","text":"…"}` | Push back on what the player just typed. `warn` asks whether they are sure |
| `{"op":"hold","text":"Working out what the explosion did","seconds":60}`, `{"op":"carry"}` | Pause and continue the world, 120 seconds at most. The player can end it with Esc |
| `{"op":"done","id":3,"text":"Frogs fall for a minute."}` | Close an order from the owner |
| `{"op":"order","id":"tobin","orders":[{"do":"say","text":"Run!","loud":true},{"do":"go","to":{"x":9.5,"y":4.5},"run":true},{"do":"exit"}]}` | Steps for one person |
| `{"op":"react","reactions":[{"who":"tobin","do":"flee"}]}` | `flee`, `fight` or `cower` |
| `{"op":"spawn","id":"alba","person":{"name":"Alba","role":"a guard","look":"warden","hello":"Stop!","at":{"x":9.5,"y":4.5},"sheet":{…}}}` | Anyone, with any numbers. Without `at` they come in by the door |
| `{"op":"join","id":"alba","team":"party"}`, `{"op":"fight","battle":{…},"teams":{"alba":"party"}}` | Allies, sides and fights |
| `{"op":"rule","command":{…}}` | Any rules engine command in a fight |
| `{"op":"patch","id":"fighter","value":{"hp":5}}`, `{"op":"admin","change":{…}}` | Change a creature, or anything else in the rules state |
| `{"op":"scene","title":"…","text":"…","choices":[{"label":"…","actions":[…]}]}` | Ask the party to choose. Each choice runs commands. In a fight it stops everybody, so it needs `"force":true`, for a real turn in the story such as an enemy who gives up |
| `{"op":"routine","id":"tobin","source":"…"}` | How one person spends the day. See `../npc-scripts/` |
| `{"op":"law","law":{"id":"frogs","every":2,"source":"function tick(world){…}"}}`, `{"op":"drop","id":"frogs"}` | A rule that runs by itself. It gets the state, its `memory` and the events since last time, and returns `{commands, memory}` or a list of commands |
| `{"op":"smash","id":"barrel@27,9"}`, `{"op":"look","id":"…"}` | The leader walks up to an object and hits it until it breaks, or takes a look. In a fight a smash is one attack by the hero whose turn it is |
| `{"op":"burn","id":"…"}`, `{"op":"douse","id":"…"}`, `{"op":"push","id":"…","to":{"x":10,"y":7}}`, `{"op":"throw","id":"…","to":{"x":12,"y":7}}` | The leader walks up and does it, if it can be done. A push is one square. In a fight each takes the action of the hero whose turn it is, and throwing at somebody is an attack |
| `{"op":"open","id":"…"}`, `close`, `{"op":"take","id":"…","item":"…"}`, `{"op":"put","id":"…","item":"…"}`, `{"op":"pour","id":"…"}`, `{"op":"drink","what":"…","who":"wizard"}` | The leader walks up, opens or closes it, and takes things out or puts something from the bag in. `take` without an item takes everything, and picks up a small thing from the floor. `pour` tips out what sloshes in it |
| `{"op":"lift","id":"…"}`, `{"op":"down","to":{"x":10,"y":7}}` | The leader picks up something too big for the bag, in both hands, and sets it down. It is set down by itself when a fight needs the hands |
| `{"op":"lay","item":"…","to":{"x":10,"y":7}}`, `{"op":"hurl","item":"…","to":{"x":12,"y":7}}` | Puts something from the bag on the floor, or throws it. A flask of oil breaks where it lands |
| `{"op":"hide","id":"…","inside":true}` | The party gets out of sight behind an object, or the leader climbs into an empty barrel or crate. Not while somebody is looking. Everybody rolls Stealth |
| `{"op":"option","id":"accept","who":"…"}` | Say a prepared line, when the player's own words come down to it. Like `go`, `act` and the command `go` for the heroes, it is turned down (`UNASKED`) while nobody at the table has said anything lately; `"force":true` is for what the story itself does to them. `who` is the person they say it to. The leader walks over first, and that person answers by themselves, so don't add a `say`. Only these lines take a job, settle a price and pay a reward: nothing you say does. `deals` in the state lists them, with what is agreed so far |
| `{"op":"read"}`, `write`, `commit`, `revert`, `reload` | Work on the source |

To answer somebody in a conversation, use the `say` deed with the person the `intent` is `to`.

## Deeds

`{"op":"deed","action":{"do":…,"who":…,"to":…,"text":…,"n":…}}`

- `tell`: text that everyone sees or hears. `say`: who, text, for residents only. What a hero says is up to the player: a line for a hero is told as your own words instead. `show`: who, one or two words that float above them.
- `go`: who, to a place id, a person or `"x,y"`; n 1 to run. For who `party` or a hero, also to a room or to something in `things`, such as a hatch. They walk there and use it, and the adventure shows what comes next by itself, so don't tell it. Only when the player said so. `leave`: who. `enter`: who, a listed visitor. `feel`: who, text `afraid`, `angry` or `calm`.
- `create`: who a new id, to a look, text `Name | who they are | first words`. Looks with a picture are warden, farmer, carter, pedlar, worker_a to worker_d, rat, giant_rat, giant_centipede and fire_spider. Any other look works too, such as `dog`: see New pictures.
- `act`: what the player wants a hero to do by the rules. who is the hero, text one of `turn.can` in the state, `attack`, `move` or `end`, and to is a foe, a friend, `nearest` or `"x,y"`. In a fight only the hero in `turn.who` can act. It works like a click: it walks into reach, rolls, and shows the result by itself. After an error, `turn.can` has what is possible.
- `attack`: who (several with commas) turns on the heroes. `monsters`: to a creature the rules know, n how many: rat, giant rat, centipede, spider, goblin, hobgoblin, bugbear, kobold, orc, bandit, thug, cultist, guard, scout, skeleton, zombie, ogre zombie, ghoul, ghast, wolf, dire wolf, boar, black, brown or polar bear, giant bat, giant weasel, mastiff, snake and more: an unknown one answers with the whole list. Somebody you `create` with such a look fights like one too. Mind what four heroes of level 1 can survive: one ghast or brown bear is plenty.
- `harm`: who (ids with commas, `foes` or `party`), text dice and a kind, such as `2d6 bludgeoning`. With to an ability and n a difficulty, a saving throw avoids it, or halves it if text says `half`. The rules do the rest: resistance, falling down, the end of the fight. Fair is about what a weapon does. `afflict`: who, text a condition such as `restrained`, `prone`, `blinded`, `frightened` or `stunned`, n for how many of their own turns, to `off` ends it. Both are for what no rule has a name for, such as a shelf that comes down on somebody.
- `zone`: to, text `fire`, `smoke`, `frost`, `glow`, or a liquid, n seconds. `clear`: to, or `all`. `danger`: to, text an ability, n the difficulty. Heroes nearby save or are hurt.
- `door`: to `open` or `closed`. `note`: text for the journal. `goal`: to a short id, text; the text `done` ticks it off.
- Players read in their log what you do with the heroes and the things around them, such as "The Dungeon Master sends the party to the well." So there is no need to explain it, and no walking them about that nobody asked for.
- `break`: to an object's id or plain words such as `barrel`. It goes to pieces at once, whatever it is, and frees its squares. `mend`: to an object, or `all`, and it is whole at once. To `hole` or `wall` a hero, who or the leader, walks to the opening in the wall and fills it in, which takes ten minutes, not in a fight, and the map keeps the wall. `build` an `edge` as `gap` opens it again.
- `drink`: who a hero, to what they drink: a potion they have, something from the bag, off the floor or out of an open barrel, or one of the `things` that holds something to drink. Plain words will do. They walk up to it, it is used up, and a potion the rules know (healing, invisibility, vitality, enlargement) works at once. In a fight it takes their action. Text says which potion an unlabelled one turns out to be. Anything else only goes down, with a `drink` event, and what it does is yours to rule.
- `burn`: to an object or a place, and it is on fire. `douse`: to an object, a place or `all`. `spill`: to an object or a place, text `water`, `ale`, `wine`, `oil`, `acid` or `blood`, n squares. Without text it is what the object holds.
- `tip`: knocks something over, and is the one to use when a brazier is kicked or a barrel is pushed over: `{"do":"tip","to":"<brazier id>","text":"36,12"}`. To an object, text a place or `"x,y"` it falls toward. A brazier throws its coals up to three squares that way and goes out, and they find oil close to that spot. A barrel empties itself.
- `move`: who an object, to a place or `"x,y"`. Only missing floor and people stop it. `throw`: who a person or hero, text an object, to a place or somebody. Whoever stands there makes a Dexterity save against n, 12 if left out, or takes a hit.
- `open`, `close`: to an object. `put`: text one or more things with commas, to an object that opens, or to a place to lay them on the floor. Anything can be put somewhere, also things the game has never heard of. `take`: to an object, text the thing. Without text it is everything.
- `mood`: n from 0 to 9, how angry people are about their things. 0 settles it, from 3 somebody warns, from 5 somebody runs for the wardens. `own`: to an object, who it belongs to: a person, `party` or `nobody`.
- `wardens`: somebody sends for them, text what the heroes did, such as `broke the best barrel`. To `off` sends them home. `quiet`: text `on`, and people do nothing by themselves about things and fires, so you play it all. `off` gives it back to them.
- `drop`: who a hero, whose hands are empty from then on. `reveal`: who finds the party where it hides.
- `find`: text, something the heroes now carry. `lose`: who, text, n.
- `command`: text, one of the short admin commands.
- `build`: see below.

## Objects

Everything that stands, lies or hangs in a room is an object: barrels, tables, windows, doors, torches, even the vats. The state lists those in the current room under `objects`, each with `id`, `name`, `material`, `ac`, `hp`, `max` and the `squares` it fills. `broken` means it lies in pieces. `fixed` says why the heroes can't break it. That doesn't stop you.

Nothing is written for one barrel in particular. Armour class comes from the material and hit points from the size, by the rules for objects. Poison and psychic damage do nothing to them. What breaks leaves pieces on its squares, which are difficult ground from then on, and opens the way. A broken torch or brazier goes dark. Attacks and damage in a fight can target an object as `obj:` and its id.

`weight` is in pounds. `holds` is what runs out when it breaks: ale from barrels, water from buckets, lamp oil from pots. `stuck` says why the heroes can't move it. `burning` means it is on fire.

Barrels, crates, chests, sacks, shelves and the like open. `inside` lists what is in them: you see it always, the heroes once it is `open`. What breaks or is thrown scatters what was in it. Small things on the floor are objects too. `carrying` in the state says which hero has what in both hands. Anything with `opens` can be searched, so decide what is in it before they look, or add it with `put` when they do. In the adventure's own rooms a container is empty unless the adventure says otherwise.

`hidden` in the state means the party is out of sight: `at` which object, `inside` or behind it, and `scores` with everybody's Stealth. Somebody who searches must beat the middle one: half the group carries the other half, as in any group check. People who walk round to where they can see find them without a roll. Wardens look around, leave when they find nobody, and come back.

People mind their things. Whoever can see or hear it notices when the heroes take, pour out, break or burn something that isn't theirs, and says so. `manners` in the state holds `anger`, what was `seen`, the `loot` they know about, what the heroes took in `secret`, what is `missed` without a culprit, and `owners` you set yourself. Anger fades by one in three minutes, and helping or putting things back lowers it. At 3 the owner warns them and won't bargain until they apologise. After that warning, 5 brings the wardens, who take money, the loot or a good excuse. Nobody minds what you do with a deed. `people` events say who saw what, and which `step` they took: `remark`, `warning`, `wardens` or `none`. When something burns, the brave fetch water or ale and the timid keep back. Somebody mops up old puddles.

In a fight, opening, taking and putting away share one free interaction a turn. The next one takes the action.

Fire and spills move in rounds of six seconds and follow the same rules for everybody. Wood, cloth and straw burn, lose 1d6 hit points a round and end as charcoal. Fire may spread to what stands right next to it, up to eight things at a time, and runs through spilled oil at once. An open flame standing in oil lights it. Water, ale and wine put it out. Flames and acid hurt whoever steps in, people walk around them, and oil and frost are slow going. Fire gives light. What lies on the floor is in `flags.zones`, each with a square, a kind and the time by the rules' clock when it is gone. A thrown or knocked over brazier or torch lights what it lands on.

A new picture works at once as something small and wooden. Give it a name, material and size of its own in `KINDS` in `src/objects.ts`.

## Building

A `build` deed takes one of these as `form`. x and y are 5 foot squares. With `room` set to a room id they count from that room's top left corner. Floors are boards, stone, tower, dirt and grass. Everything needed is on this page: there is no need to read the source first. A piano, and a dog that is already in the room:

```
[{"op":"deed","action":{"do":"build","form":{"make":"prop","item":"grand_piano","label":"Grand piano","of":"wood","size":"large","wide":2,"about":"Black, glossy and badly out of tune.","room":"","x":39,"y":15}}},
 {"op":"deed","action":{"do":"build","form":{"make":"person","id":"rex","name":"Rex","look":"dog","role":"a shaggy brown dog with one white ear","hello":"Woof!","room":"","x":35,"y":9}}}]
```

With `room` empty, x and y are the same squares as in the state. If a square is taken, the nearest free one is used.

- `{"make":"room","id","name","about","from","side","way","w","h","floor","light","lock","furniture","enter"}`: a new place. `from` is the thing, place or `"x,y"` it opens from. `side` is n, e, s, w or `""`. `way` is `door`, `gap` or `passage`. `furniture` is `[{"item","x","y"}]`, and each piece takes everything a prop takes, such as `label`, `of`, `size` and `about`. It is all there when the room is, so don't build it again as props. `enter` is a list of deeds for the first visit.
- `{"make":"thing","id","label","room","x","y","item","text","about","options"}`: something to use. `options` is `[{"label","stat","dc","need","win","lose","then","or"}]`.
- `{"make":"prop","item","room","x","y"}`, `{"make":"clear","room","x","y"}`, `{"make":"edge","room","x","y","side","as"}` with as `wall`, `gap` or `door`, and `{"make":"remove","id"}`, with the id of a thing or an object as the state lists it. A prop can have `inside`, a list of what is in it, and `"lit":true` if a fire burns in it. Furniture lands on the nearest square where people can still get past. To block the way on purpose, add `"exact":true`.
- `{"make":"person","id","name","look","role","hello","room","x","y"}`: somebody who was already there.

Items with a picture: barrel, crate, crates, sacks, kegs, shelf, bookcase, table, bench, counter, desk, chest, open_chest, well, weapon_rack, rubble_heap, wood_pile, brazier, stool, chair, pot, bucket, sack, straw, rubble, scrap, rug, blood, ash, scorch, cobweb, bottle, broken_glass, hammer, pick, dust, torch, banner, window, chains, slate, bottles, door.

## Outdoors

Towns, villages, roads and woods are places at full size. Every house is a real room behind its own door, as large as it looks. The party walks in, or finds it locked.

- `{"make":"land","id","name","kind","about","from","roads","houses","enter"}`: a whole place. `kind` is town, village, road, forest, field or hill. `from` is the road, door, thing or room it opens from. `roads` is `[{"side":"e","to":"The river road","kind":"road","about"}]`, and each one is a way on that can be written later. `houses` is `[{"name","about","lock"}]`. Streets, trees, stalls, the other houses and their furniture are there by themselves. The name decides the furniture: an inn, smithy, shop, barn, temple or mill gets what it needs. Leave out `w` and `h` for a good size.
- A house is the room `<land>_<name of the house>`, such as `mill_village_the_smithy`. Use that as `room` for the people and things in it.
- `{"make":"house","in":"mill_village","name":"The baker","about","lock","furniture"}`: gives a name and a story to one of the houses that were closed until now. So a town grows while the party lives in it. Do this when they ask for a shop, knock at a door or follow somebody home. `houses` in the state says how many are left.
- `{"make":"place","use":"mill_village","id","name","from","about","change":{"old name":"new name"}}`: drops in a finished place from the library, with its people, things and houses. `change` swaps names and words wherever they turn up. `library` in the state lists what there is. Use it when somebody is waiting, and add what belongs to this story.

A road is called `road:<land>:<side>`, and `roads` in the state lists the ones without an end. Mist lies across such a road until its place is there, and lifts by itself. An `ahead` event asks for the place at the end of a road before the party gets there. With `waiting` they stand in front of it, and `wish` is what the player hopes to find. With `spare` nobody may ever go there: it is for a quiet moment. Without an answer the library fills in by itself after a while, so nobody is ever stuck.

Every place that is written outdoors is kept in `local/library` as it was when it was built (`kept` events), ready for another adventure. The ones in `library/` come with the game.

## New pictures

**Nothing has to wait for a picture.** Any other item or look can be named, such as `grand_piano` or `dog`. It is real at once: people walk round it, and it can be hit, pushed and burnt. On the screen it is a paper stand-in with its name, and its picture is requested in `../art/wanted/list.local.json`. So describe it well: that is all the artist gets. A made-up item can also have `label`, `of` (wood, metal, stone, glass, clay, cloth or straw), `size` (tiny, small, medium or large), `wide` (1 to 3 squares), `flat` (true if people walk over it), `opens` (`lid` or `shelf`) and `about`. For a person or animal, `role` says what it looks like: `"a shaggy brown dog with one white ear"`.

A PNG saved as `../art/wanted/<name>.png` appears in the running game within seconds, without a restart or a refresh. `../art/wanted/README.md` has the rules for drawing one.

Every picture is provisional until the owner calls it final. When a player says that something looks wrong, ask for a better one: `{"op":"owner","text":"redraw well: older, with moss on the stones"}`. The old one stays until the new one is there.

## Events

Every event is `{v, seq, at, kind, data}`. Nothing is left out, and a reader that falls behind continues from its last `seq`. The news at the start of your turn is a digest of it: dice as words, and `walk` in place of every single `move`, with the rooms and the squares where somebody turned, such as `hall 2,2 > 12,2 > 12,9; cellar 12,11`, and who ended up next to them in `with`. Common kinds: `intent` (typed by a player, with `to` in a conversation and `about` when it answers an objection; `handled` when the adventure or the rules already carried it out, `why` when the rules said no, and `near` for the things that share words with it, which need not be what was meant), `owner`, `released` (a pause ended), `assault`, `fight`, `rules`, `room`, `move`, `speech`, `log`, `scene`, `dialogue`, `notice`, `object` (looked at, hit, broken, moved, thrown, mended, set on fire, put out, opened, filled, emptied or carried), `drink` (who drank what, with `of` when the rules knew the potion), `hidden` (the party hides, or `over`), `state`, `input` and `result` (every command and how it went), `agent` (the DM's own reports). Countdowns alone never cause a `state` event.

## The robot player

`npm run robot` plays the game at random without a page, a DM or a model, and reports what went wrong: crashes, orders that did nothing and said nothing, people in walls, fights that stop, and things lost by saving and loading. `npm run robot -- 40 300 1` plays 40 games of 300 moves, starting with seed 1. Add `--refused` to list the orders the game turned down. `ROBOT_START=cellar` starts in another room, and `PARABLE_SAMPLE=1` uses the small tavern. The same seed always plays the same game. It can't see the screen, so a button that is covered up still needs a person.

## Changing the code

`host/`, `src/`, `rules-engine/src/` and `npc-scripts/src/` restart the host by themselves, and the game goes on from its save. Pages reconnect without a refresh. They show a notice when the page itself has a new version, and the player refreshes when it suits them. New verbs go in `host/extensions.ts`. Run `npm run check` in the packages you changed. Commit only your own files, and use `revert` if it goes wrong. Saves, sessions and the token stay in `local/`.

The campaign is in `src/campaign/`, with the heroes' first day prepared in `prelude.json`. To write a new prelude, change the routines and chats there, keep `of` equal to `fingerprint(game)` from `src/prelude.ts`, and run the life tests.
