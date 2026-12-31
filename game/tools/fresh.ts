/** Tells an open game that the code has changed since it was loaded. The page only shows a note: refreshing is up to the player. */
import type { Plugin } from 'vite';

/** Changes come in bursts, and a half-finished one is no good to anybody, so the note waits until it has been quiet. */ const QUIET = 45_000;
export const fresh = (): Plugin => ({
  name: 'fresh', apply: 'serve',
  configureServer(server) {
    let last = Date.now(), told = last;
    // Only what the page loads counts, not tests, tools or saved reports.
    const seen = (_: string, file: string) => { if (/\/(game\/(src|index\.html)|npc-scripts\/src|rules-engine\/src|art\/game)/.test(file.replaceAll('\\', '/'))) last = Date.now(); };
    server.watcher.on('all', (event, file) => { if (event !== 'addDir' && event !== 'unlinkDir') seen(event, file); });
    server.middlewares.use('/version', (_, res) => { if (Date.now() - last > QUIET) told = last; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify({ version: told, latest: last })); });
  },
});
