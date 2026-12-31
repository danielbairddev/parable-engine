/** Saves the player's reports to disk. Works while the dev server runs. Everything goes to local/feedback, which git ignores. */
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const FOLDER = fileURLToPath(new URL('../../local/feedback/', import.meta.url)), TESTS = fileURLToPath(new URL('../../local/playtests/', import.meta.url)), LIMIT = 40_000_000;
const KINDS = ['problem', 'confusing', 'idea'];
interface Report { kind: string; note: string; facts: string; log: string; screenshot: string | null; moment: unknown; details: unknown }

async function read(req: IncomingMessage) {
  const parts: Buffer[] = []; let size = 0;
  for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > LIMIT) throw new Error('too big'); parts.push(p); }
  return JSON.parse(Buffer.concat(parts).toString('utf8')) as Report;
}
const two = (n: number) => String(n).padStart(2, '0');

/** Writes one report and returns the name of its folder. */
export async function save(r: Report, folder = FOLDER, now = new Date()): Promise<string> {
  const kind = KINDS.includes(r.kind) ? r.kind : 'problem', note = String(r.note ?? '').trim().slice(0, 20_000); if (!note) throw new Error('empty');
  const short = note.split('\n')[0].slice(0, 100), slug = short.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'note';
  const base = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}-${kind}-${slug}`;
  await mkdir(folder, { recursive: true }); let name = base;
  for (let i = 2; ; i++) { try { await mkdir(folder + name); break; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; name = `${base}-${i}`; } }
  const at = `${folder}${name}/`, png = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(r.screenshot ?? '')?.[1];
  await Promise.all([
    writeFile(`${at}report.md`, `# ${kind[0].toUpperCase()}${kind.slice(1)}: ${short}\n\n${now.toString()}\n\n## What the player wrote\n\n${note}\n\n${png ? '![Screenshot](screenshot.png)\n\n' : ''}## Where they were\n\n${r.facts ?? ''}\n\n## What happened before\n\nNewest last. More in details.json, and moment.json opens this exact moment in the game.\n\n\`\`\`text\n${String(r.log ?? '').replaceAll('```', "'''")}\n\`\`\`\n`),
    writeFile(`${at}details.json`, JSON.stringify(r.details ?? null, null, 1)),
    ...(r.moment ? [writeFile(`${at}moment.json`, JSON.stringify(r.moment))] : []), ...(png ? [writeFile(`${at}screenshot.png`, Buffer.from(png, 'base64'))] : []),
  ]);
  await appendFile(`${folder}list.md`, `- [ ] ${kind}: ${short.replace(/[[\]]/g, '')} ([${name}](${name}/report.md))\n`);
  return name;
}

export const feedback = (own: string[]): Plugin => ({
  name: 'feedback', apply: 'serve',
  configureServer(server) {
    // The AI player's journal, rewritten as it plays.
    server.middlewares.use('/playtest', (req, res) => {
      const end = (code: number) => { res.statusCode = code; res.end(); }; if (req.method !== 'POST' || !own.includes(req.headers.origin ?? '') || !String(req.headers['content-type']).startsWith('application/json')) return end(403);
      read(req).then(async r => { const { name, text } = r as unknown as { name: string; text: string }; if (!/^[\d-]{10,30}$/.test(name)) throw new Error('bad name'); await mkdir(TESTS, { recursive: true }); await writeFile(`${TESTS}${name}.md`, String(text)); end(200); }).catch(() => end(400));
    });
    server.middlewares.use('/feedback', (req, res) => {
      const answer = (code: number, body: unknown) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
      // Only the game's own page may write here.
      if (req.method !== 'POST' || !own.includes(req.headers.origin ?? '') || !String(req.headers['content-type']).startsWith('application/json')) return answer(403, { error: 'not allowed' });
      read(req).then(r => save(r)).then(name => answer(200, { name }), e => answer(400, { error: String((e as Error).message) }));
    });
  },
});
