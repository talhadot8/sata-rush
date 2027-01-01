// Serves the game's files, and passes car positions among the drivers of a LAN race.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), dgram = require('dgram');
const { WebSocketServer } = require('./ws.js');
const TYPES = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const PORT = 47800;

function serve(root, { lan = false } = {}) {
  return http.createServer((req, res) => {
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
    if (p === '/lan.json') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ lan })); }
    const file = path.join(root, p === '/' ? 'index.html' : p), rel = path.relative(root, file);
    if (rel.startsWith('..') || path.isAbsolute(rel) || !TYPES[path.extname(file)] || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); return res.end(); }
    fs.readFile(file, (e, b) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : b); });
  });
}
const listen = (s, port, host) => new Promise((ok, no) => { s.once('error', no); s.listen(port, host, () => { s.off('error', no); ok(s.address().port); }); });
const interfaces = () => {try{return os.networkInterfaces()}catch{return {}}};
const addresses = () => Object.entries(interfaces()).flatMap(([n, l]) => l.filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => ({ ...a, virtual: /virtual|vethernet|vmware|docker|wsl|loopback/i.test(n) }))).sort((a, b) => a.virtual - b.virtual);

let race = null;
async function host(root, name, limit = 6) {
  await stop(); const server = serve(root, { lan: true }); let port;
  try { port = await listen(server, PORT, '0.0.0.0'); } catch { port = await listen(server, 0, '0.0.0.0'); }
  const wss = new WebSocketServer({ server, path: '/race', maxPayload: 8192 }), seats = new Map(); let n = 0;
  const token=require('crypto').randomUUID();
  const capacity=Math.min(6,Math.max(1,Number(limit)|0));
  let locked=false,owner=null;
  const available=()=>owner && !locked && seats.size<capacity;
  wss.on('connection', (ws,req) => {
    ws.on('error',()=>{});
    const host=new URL(req.url,'http://local').searchParams.get('host')===token && !owner;
    if (!host && !available()) {ws.send(JSON.stringify({full:true,locked}));ws.close();return;}
    const id='p'+ ++n;
    if(host)owner=id;
    const tell=m=>{for(const [key,s] of seats)if(key!==id && s.ws.readyState===1 && s.ws.bufferedAmount<60000)s.ws.send(m)};
    const seat={ws,last:null};
    seats.set(id,seat);ws._socket?.setNoDelay(true);
    ws.send(JSON.stringify({welcome:id,capacity,now:Date.now()}));
    for(const [key,s] of seats)if(s.last)ws.send(s.last);
    ws.on('message',d=>{
      let m;try{m=JSON.parse(d)}catch{return}
      if(Number.isFinite(m?.ping)){ws.send(JSON.stringify({pong:m.ping,now:Date.now()}));return}
      if(!m?.p || m.p.v!==1)return;
      const p={...m.p,host,uid:id};
      if(host){
        if(p.race && !locked){
          const ids=p.race.ids;
          if(!Array.isArray(ids)||ids.length!==seats.size||[...seats.keys()].some(k=>!ids.includes(k))){
            ws.send('{"changed":true}');return;
          }
        }
        locked=!!p.race;
      }else{delete p.race;delete p.go;delete p.setup;delete p.startAt;delete p.q}
      seat.last=JSON.stringify({id,p});tell(seat.last);
    });
    ws.on('close',()=>{seats.delete(id);tell(JSON.stringify({gone:id}));if(host){owner=null;for(const s of seats.values())s.ws.close()}});
  });
  // Answer "is anyone hosting?" calls from other computers
  const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true }); udp.on('error', () => {}); udp.on('message', (m, from) => { if (m.toString() === 'talhas-game?' && available()) udp.send(JSON.stringify({ game: 'talhas-game', name, port }), from.port, from.address); }); udp.bind(PORT + 1);
  race = { server, wss, udp }; return { port, token, addresses: addresses().filter((a, i) => !a.virtual || i === 0).map(a => a.address).slice(0, 3) };
}
async function stop() { const r = race; if (!r) return; race = null; for (const c of r.wss.clients) c.terminate(); r.wss.close(); try { r.udp.close(); } catch {} r.server.closeAllConnections?.(); await new Promise(k => r.server.close(k)); }
function find(ms = 900) {
  return new Promise(done => {
    const s = dgram.createSocket('udp4'), found = new Map(); s.on('error', () => {}); s.on('message', (m, from) => { try { const d = JSON.parse(m); if (d.game === 'talhas-game' && Number.isInteger(d.port) && d.port > 0 && d.port < 65536) found.set(from.address, { name: String(d.name).slice(0, 14), port: d.port, address: from.address }); } catch {} });
    s.bind(0, () => { s.setBroadcast(true); const to = new Set(['255.255.255.255', '127.0.0.1']); for (const a of addresses()) { const i = a.address.split('.').map(Number), k = a.netmask.split('.').map(Number); to.add(i.map((v, j) => (v & k[j]) | (~k[j] & 255)).join('.')); } for (const t of to) s.send('talhas-game?', PORT + 1, t, () => {}); });
    setTimeout(() => { s.close(); const l = [...found.values()]; done(l.filter(h => h.address !== '127.0.0.1' || !l.some(o => o !== h && o.port === h.port))); }, ms);
  });
}
module.exports = { serve, listen, host, stop, find };
