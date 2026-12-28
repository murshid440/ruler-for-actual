import { gateway } from './app.mjs'
import { settings } from './config.mjs'
process.umask(0o077)
const cfg = settings(process.env)
const server=await gateway(cfg)
await server.listen({host:cfg.host,port:cfg.port})
console.log('Ruler gateway ready: '+(cfg.demo?'local sample data':'private passkey access')+'.')
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await server.close()})
