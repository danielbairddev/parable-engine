import { defineConfig } from 'vite'
import { fresh } from './tools/fresh'
import { feedback } from './tools/feedback'
const port=Number(process.env.PARABLE_WEB??5199)
export default defineConfig({
  base:'./',worker:{format:'es'},plugins:[fresh(),feedback(['http://localhost:'+port,'http://127.0.0.1:'+port])],
  build:{rollupOptions:{input:{game:'index.html',watch:'watch.html'}}},
  // Refreshing is up to the player, who may be in the middle of a fight. tools/fresh.ts tells them when there is something new.
  server:{host:'127.0.0.1',port,strictPort:true,hmr:false,fs:{allow:['..'],deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/local/**','**/*.pdf']},
    proxy:{'/play':'http://127.0.0.1:'+(process.env.PARABLE_PORT??5200)}}
})
