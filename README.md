# Parable Engine

A browser RPG prototype with a grid-based rules engine and a worker sandbox for NPC routines.

## Run the demo

With Node 20 or later, open `game/` and run `npm ci` followed by `npm run dev`. The scene uses the checked-in sprites under `art/game/`. The sample NPC offers a conversation that works offline. Set `DM_URL` to an OpenAI-compatible local model's API base including `/v1` to enable free-form interaction.

## Run checks

Each package owns its lockfile. Run `npm ci` once in each folder.

- `game/` contains the browser prototype. Run `npm test` or `npm run build`.
- `rules-engine/` contains the deterministic combat referee. Run `npm run check`.
- `npc-scripts/` contains the isolated NPC routine runner. Run `npm run check`.

The packages can be developed and tested separately. The public defaults are `game/src/glowkindle/index.ts` for the sample conversation and `game/vite.config.mts` for the local proxy. Private local overrides take precedence in the original working tree.

## Local material

Keep source books, licensed adventures, private campaign adaptations, art references, machine-specific configuration and saves in the ignored paths listed in `.gitignore`. Check staged files before publishing new content. The repository includes runtime sprites. Rebuilding them from the original art sheets requires those separate source files.

Rules content is based on the System Reference Document 5.1 by Wizards of the Coast LLC, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the rules package for attribution and changes.
