// Run with node tools/art-review/server.mjs from game/. No table or save file required.
import { build } from 'vite'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { resolve, extname } from 'node:path'
import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const port = 5277
// A copy of the project kept inside the real one shows the real one's pictures.
const art = [resolve(root, '../../../../art'), resolve(root, '../art')].find(dir => existsSync(resolve(dir, 'wanted')))
const route = '/art-review/'
const bundle = await build({
  root, configFile: false, logLevel: 'error',
  build: { write: false, rollupOptions: { input: resolve(root, 'tools/art-review/index.html') } }
})
const files = new Map(bundle.output.map(file => ['/' + file.fileName, file.type === 'asset' ? file.source : file.code]))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }

// Only published PNGs from the two local art queues are visible here.
function catalog() {
  const list = {}
  for (const folder of ['objects/out', 'wanted']) {
    const dir = resolve(art, folder)
    if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue
    for (const file of readdirSync(dir, { withFileTypes: true })) {
      if (!file.isFile() || !/^[a-z0-9_]+\.png$/.test(file.name)) continue
      const path = resolve(dir, file.name)
      list[file.name.slice(0, -4)] = { path, stamp: statSync(path).mtimeMs, source: folder }
    }
  }
  return list
}
let pictures = {}
createServer((req, res) => {
  const reply = (status, type, data) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' })
    res.end(req.method === 'HEAD' ? undefined : data)
  }
  if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host) ||
    !['GET','HEAD'].includes(req.method)) return reply(403,'text/plain','Forbidden')
  const url = req.url.split('?')[0]
  try {
    if (url === route + 'catalog') {
      pictures = catalog()
      return reply(200, 'application/json', JSON.stringify(Object.entries(pictures).map(([key,{stamp,source}]) => ({key,stamp,source}))))
    }
    const match = /^\/art-review\/([a-z0-9_]+)\.png$/.exec(url)
    if (match && Object.hasOwn(pictures, match[1])) return reply(200,types['.png'],readFileSync(pictures[match[1]].path))
    const path = url === route ? '/tools/art-review/index.html' : url
    if (files.has(path) && (url === route || url.startsWith('/assets/'))) return reply(200,types[extname(path)],files.get(path))
    reply(404, 'text/plain', 'Page unavailable')
  } catch {
    reply(503, 'text/plain', 'Art is being updated. Refresh to retry.')
  }
}).listen(port,'127.0.0.1', () => console.log('http://127.0.0.1:' + port + route))
