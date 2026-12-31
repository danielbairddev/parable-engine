import type { IncomingMessage } from 'node:http';
import { defineConfig } from 'vite';
import { feedback } from './tools/feedback';
// The dungeon master model runs on another machine. The game asks this server, which asks the model.
const DM = process.env.DM_URL ?? 'http://127.0.0.1:1234/v1';
const { origin, pathname } = new URL(DM);
const PORT = 5199, OWN = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];

/**
 * The model server turns away web pages, so that a site you happen to visit can't use it. This server asks on its own
 * behalf, so it has to keep that promise itself: only the game's own page, and only the two calls the game makes.
 */
const allowed = (req: IncomingMessage) => {
  const from = req.headers.origin, site = req.headers['sec-fetch-site'];
  const call = `${req.method} ${req.url}`;
  return (!from || OWN.includes(from)) && (!site || site === 'same-origin') && (call === 'GET /dm/models' || call === 'POST /dm/chat/completions');
};

// The art lives next door in ../art/game, so the dev server needs to read one folder up.
export default defineConfig({
  base: './', worker: { format: 'es' }, plugins: [feedback(OWN)],
  server: {
    port: PORT, strictPort: true, fs: { allow: ['..'] },
    proxy: {
      '/dm': {
        target: origin, changeOrigin: true, rewrite: p => p.replace(/^\/dm/, pathname.replace(/\/$/, '')),
        bypass: req => allowed(req) ? undefined : false,
        configure: proxy => { proxy.on('proxyReq', out => { for (const h of ['origin', 'referer', 'cookie']) out.removeHeader(h); }); },
      },
    },
  },
});
