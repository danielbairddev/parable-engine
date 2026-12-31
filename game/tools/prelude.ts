/** Builds the campaign's prelude with the dungeon master model and saves it. Needs the dev server. Run: npm run prelude (add "-- --again" to redo one that is still good). */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ScriptRunner } from '../../npc-scripts/src/node';
import { ping } from '../src/dm';
import { Game } from '../src/game';
import { Life } from '../src/life';
import { buildPrelude, fingerprint, type Prelude } from '../src/prelude';
import { mostPotentBrew } from '../src/campaign/story';

const real = globalThis.fetch; globalThis.fetch = (url, o) => real(typeof url === 'string' && url.startsWith('/') ? `http://localhost:5199${url}` : url, o);
const file = fileURLToPath(new URL('../src/campaign/prelude.json', import.meta.url)), old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Prelude : null, runner = new ScriptRunner(), g = new Game(mostPotentBrew, 7); new Life(g, runner);
if (old?.of === fingerprint(g) && !process.argv.includes('--again')) console.log(`The prelude from ${old.made} still fits the campaign. Nothing to do.`);
else if (!await ping()) { console.error('The dungeon master model can\'t be reached. Is the dev server running?'); process.exitCode = 1; }
else {
  const p = await buildPrelude(g, s => console.log(s), AbortSignal.timeout(20 * 60_000)), n = Object.keys(p.routines).length;
  // A prelude with nobody in it is worse than the old one.
  if (n < 3) { console.error(`Only ${n} routines passed, so nothing was saved.`); process.exitCode = 1; } else { writeFileSync(file, `${JSON.stringify(p, null, 1)}\n`); console.log(`Saved ${n} routines and ${p.chats.length} conversations.`); }
}
runner.dispose(); process.exit();
