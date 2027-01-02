// The index of everything there is to look at, and the map browser. Started by ./pages.sh, or npm run pages in game/.
// It needs neither the game nor the model, and it can run next to both. It only reads.
import { createServer } from 'vite'
import { connect } from 'node:net'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url)),art=resolve(root,'../art'),port=Number(process.env.PARABLE_PAGES??5198),web=Number(process.env.PARABLE_WEB??5199)
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.md':'text/plain; charset=utf-8','.png':'image/png','.gif':'image/gif','.svg':'image/svg+xml'}

/** Links and folders of your own, in game/local/pages.json, which Git ignores: { links: [{ title, about, url }], folders: { name: "/path" } }. Each folder is served under /more/name/. */
function own(){
  try{return JSON.parse(readFileSync(process.env.PARABLE_PAGES_LIST??join(root,'local/pages.json'),'utf8'))}
  catch(e){if(e.code!=='ENOENT')console.error('game/local/pages.json could not be read:',e.message);return {}}
}
/** A file inside a folder, or nothing. Links that lead out of the folder are not followed. */
function within(folder,path){
  try{
    const home=realpathSync(folder),file=realpathSync(join(home,decodeURIComponent(path)))
    return file.startsWith(home+sep)&&!file.slice(home.length).includes(sep+'.')&&types[extname(file)]&&statSync(file).isFile()?file:null
  }catch{return null}
}
/** The pictures drawn since the game's own sheets were made. */
function pictures(...folders){
  const list={}
  for(const folder of folders){
    const dir=join(art,folder)
    if(existsSync(dir))for(const f of readdirSync(dir))if(/^[a-z0-9_]{1,80}\.png$/.test(f)){
      const {mtimeMs,size}=statSync(join(dir,f))
      if(size)list[f.slice(0,-4)]={file:join(dir,f),stamp:Math.round(mtimeMs),source:folder}
    }
  }
  return list
}
const listens=port=>new Promise(done=>{
  const s=connect({port,host:'127.0.0.1'}),end=yes=>{s.destroy();done(yes)}
  s.setTimeout(400,()=>end(false)).on('connect',()=>end(true)).on('error',()=>end(false))
})
async function answer(url){
  const json=data=>({type:types['.json'],data:JSON.stringify(data)}),file=path=>path&&{type:types[extname(path)],data:readFileSync(path)}
  if(url==='/links')return json({links:own().links??[]})
  if(url==='/running')return json({game:await listens(web),address:`http://localhost:${web}`})
  if(url==='/pictures')return json(Object.fromEntries(Object.entries(pictures('wanted')).map(([k,p])=>[k,p.stamp])))
  if(url==='/tools/art-review/catalog')return json(Object.entries(pictures('objects/out','wanted')).map(([key,{stamp,source}])=>({key,stamp,source})))
  const drawn=/^\/(play\/art|tools\/art-review)\/([a-z0-9_]+)\.png$/.exec(url)
  if(drawn)return file(pictures(...(drawn[1]==='play/art'?['wanted']:['objects/out','wanted']))[drawn[2]]?.file)
  const more=/^\/more\/([\w-]+)\/(.+)$/.exec(url),folders=own().folders??{}
  if(more)return Object.hasOwn(folders,more[1])?file(within(folders[more[1]],more[2])):null
  if(url.startsWith('/shots/'))return file(within(art,url.slice(7)))
}
const pages={name:'pages',configureServer(server){
  server.middlewares.use(async(req,res,next)=>{
    const url=req.url.split('?')[0],mine=/^\/(links|running|pictures|play\/|more\/|shots\/|tools\/art-review\/(catalog$|[a-z0-9_]+\.png$))/.test(url)
    if(url==='/'){req.url='/pages/index.html';return next()}
    if(!mine)return next()
    const reply=(status,type,data)=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});res.end(data)}
    try{const a=await answer(url);if(a)reply(200,a.type,a.data);else reply(404,'text/plain','There is nothing here')}
    catch(e){console.error(e);reply(500,'text/plain','That did not work')}
  })
}}
const server=await createServer({
  root,configFile:false,base:'/',cacheDir:'node_modules/.vite-pages',plugins:[pages],optimizeDeps:{noDiscovery:true},logLevel:'warn',
  // Maps are read again with every refresh. Nothing reloads by itself.
  server:{host:'127.0.0.1',port,strictPort:true,hmr:false,fs:{allow:['..'],deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/local/**','**/*.pdf']}}
})
try{await server.listen()}catch(e){console.error(/in use/.test(e.message)?`Port ${port} is taken. The pages may be open already: http://localhost:${port}`:e.message);process.exit(1)}
console.log(`http://localhost:${port}`)
