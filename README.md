# Parable Engine

A browser RPG prototype with a grid-based rules engine and a worker sandbox for NPC routines.

## Run a table

Run `./setup.sh`. It installs what is missing, asks once for the address of your model, starts the game and the dungeon master, and opens the page. Run it again any time: it skips what is done and joins a game that is already running. Ctrl+C stops what it started. `./setup.sh --help` lists the options, such as `--no-dm` for the game alone. `--fresh` starts an adventure from the beginning: it stops a game that is still running and puts the old save away.

Run `./pages.sh` to look around without playing. It opens an index with every map of every campaign you have, and the art. Each map shows its areas, who is there, and the dungeon master's notes, so it is full of spoilers. It needs neither the game nor the model. A campaign gets the full notes from a `guide.ts` next to its `story.ts` (the format is in `game/pages/guide.ts`); without one you still get its maps, areas, people and things. Your own links go in `game/local/pages.json`, which Git ignores.

To do the same by hand: with Node 20 or later, run `npm ci` inside each of `rules-engine/`, `npc-scripts/` and `game/`. In `game/`, run `npm run dev` and open http://127.0.0.1:5199. The host starts the public inn when no local campaign is installed. Set `PARABLE_SAMPLE=1` to choose it explicitly. Everyone connected to the same host shares one party. If you have more than one private campaign in `game/src/campaigns/`, `./setup.sh --campaign NAME` picks one. Each keeps its own save.

The game runs on its own. To add the OpenCode dungeon master, run `npm run dm:login` once to connect a provider, then `npm run dm` from a second terminal in `game/`. See the [table guide](game/TABLE.md) for the protocol, local sessions and source checkpoints.

## Run checks

Each package owns its lockfile. Run `npm ci` once in each folder.

- `game/` contains the browser prototype. Run `npm run check`.
- `rules-engine/` contains the deterministic combat referee. Run `npm run check`.
- `npc-scripts/` contains the isolated NPC routine runner. Run `npm run check`.

The game checks also build the browser client and exercise the HTTP command and event channels.

## Local material

Keep source books, licensed adventures, private campaign adaptations, art references, machine-specific configuration and saves in the ignored paths listed in `.gitignore`. Check staged files before publishing new content. The repository includes runtime sprites. Rebuilding them from the original art sheets requires those separate source files.

Rules content is based on the System Reference Document 5.1 by Wizards of the Coast LLC, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the rules package for attribution and changes.
