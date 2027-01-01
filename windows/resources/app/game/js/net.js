// Two players. The same small "shared state" idea runs over three carriers:
//  - online, straight between two installed games (online.js, a room per code)
//  - on the claude.ai page both players have open (a named room per race code)
//  - LAN, through the computer that hosts the race (the desktop app)
const num = (v, d = 0) => typeof v === 'number' && isFinite(v) ? v : d;
export const cleanName = s => String(s ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 14) || 'Player';

export class Link {
  constructor() { this.me = {}; this.peer = null; this.t = 0; this.dirty = false; this.on = {}; }
  set(patch) { Object.assign(this.me, patch); this.dirty = true; }
  tick(dt) { this.t += dt; if (this.dirty && this.t > .045) { this.t = 0; this.dirty = false; this.send(this.me); } }
  heard(id, p) { // first other player wins the seat
    if (!p || typeof p !== 'object' || p.v !== 1) return; if (this.peer && this.peer.id !== id) return;
    const fresh = !this.peer; if (!fresh && this.peer.p === p) return; this.peer = { id, p, at: performance.now() }; if (fresh) this.on.join?.(p); this.on.state?.(p);
  }
  gone(id) { if (this.peer?.id === id) { this.peer = null; this.on.leave?.(); } }
}
class RoomLink extends Link {
  constructor(room, host, code) { super(); this.room = room; this.host = host; this.me.code = code; const mine = p => p.presence?.v === 1 && p.presence.code === code;
    this.off = room.onPeers(({ peers, left }) => { for (const p of left) this.gone(p.peer); for (const p of peers) if (!mine(p)) this.gone(p.peer); const self = peers.find(p => p.sameTab)?.peer;
      for (const p of peers) { if (p.sameTab || p.kind !== 'viewer' || !mine(p) || !!p.presence.host === this.host) continue; if (!this.host && p.presence.seat && p.presence.seat !== self) { this.on.full?.(); continue; } if (this.host && !this.peer) this.set({ seat: p.peer }); this.heard(p.peer, p.presence); } }, e => this.on.lost?.(e.message)); }
  send(s) { this.room.presence({ ...s }).catch(() => {}); }
  gone(id) { super.gone(id); if (this.host && !this.peer) this.set({ seat: null }); }
  close() { this.off?.(); if (this.room.leave) this.room.leave().catch(() => {}); else this.room.presence({ v: 0, seat: null, race: null, go: null, fin: null }).catch(() => {}); }
}
class LanLink extends Link {
  constructor(ws,host){
    super();this.ws=ws;this.host=host;this.peers=new Map();this.offset=0;this.rtt=Infinity;
    this.ready=new Promise((ok,no)=>{
      const timeout=setTimeout(()=>{this.close();no(new Error('LAN host did not answer'))},5000);
      ws.onmessage=e=>{
        let d;try{d=JSON.parse(e.data)}catch{return}
        if(d.full){clearTimeout(timeout);no(new Error(d.locked?'Race already in progress':'This LAN room is full'));return}
        if(d.welcome){
          clearTimeout(timeout);this.uid=d.welcome;this.capacity=d.capacity;this.offset=d.now-Date.now();
          ok(this);this.ping();return;
        }
        if(d.pong){const rtt=Date.now()-d.pong;if(rtt<this.rtt){this.rtt=rtt;this.offset=d.now-d.pong-rtt/2}return}
        if(d.changed){this.on.changed?.();return}
        if(d.gone){this.peers.delete(d.gone);this.on.leave?.(d.gone);return}
        if(d.id && d.p?.v===1){
          this.peers.set(d.id,d.p);this.on.state?.(d.p);
        }
      };
      ws.onclose=()=>{clearTimeout(timeout);no(new Error('LAN host disconnected'));if(!this.closed)this.on.lost?.('LAN host disconnected')};
    });
  }
  ping(){if(this.ws.readyState===1)this.ws.send(JSON.stringify({ping:Date.now()}))}
  now(){return Date.now()+this.offset}
  send(s){if(this.ws.readyState===1&&this.ws.bufferedAmount<60000)this.ws.send(JSON.stringify({p:s}))}
  flush(){this.send(this.me);this.dirty=false}
  close(){this.closed=true;this.ws.close()}
}
const socket = url => new Promise((ok, no) => { let w; try { w = new WebSocket(url); } catch (e) { return no(e); } const t = setTimeout(() => { w.close(); no(new Error('No answer from that computer')); }, 5000); w.onopen = () => { clearTimeout(t); ok(w); }; w.onerror = () => { clearTimeout(t); no(new Error('No answer from that computer')); }; });
export const newCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.getRandomValues(new Uint8Array(1))[0] % 24]).join('');

// Which carrier can this copy of the game use? 'app' (desktop), 'guest' (browser opened from a host on the LAN), 'room' (claude.ai) or null
let kind; export function carrier() { return kind ??= (async () => { if (window.desktop) return 'app'; if (window.claude?.use) { const room = await window.claude.use('room'); if (room) { carrier.room = room; return 'room'; } return null; } try { const r = await fetch('lan.json', { cache: 'no-store' }); if (r.ok && (await r.json()).lan) return 'guest'; } catch {} return null; })(); }
export async function openRoom(code, host) {
  if (window.desktop) return (await import('./online.js')).openOnline(code, host);
  let room = carrier.room; // a room of its own when the page may open one, otherwise the page's shared room, told apart by the code
  try { room = await room.join('race-' + code.toLowerCase()); } catch (e) { if (e?.code !== 'not_permitted') throw e; }
  return new RoomLink(room, host, code); }
export async function openLan(address, host, token="") { const a = String(address).trim().replace(/^\w+:\/\//, '').replace(/\/.*$/, ''); if (!/^[\w.-]+(:\d+)?$/.test(a)) throw new Error('That address does not look right'); return new LanLink(await socket(`ws://${a.includes(':') ? a : a + ':47800'}/race${host?'?host='+encodeURIComponent(token):''}`),host).ready; }

// Car state on the wire: rounded numbers, checked on arrival.
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
export const packCar = p => [r2(p.x), r2(p.z), r3(p.yaw), r2(p.u), r2(p.v), r3(p.r), r3(p.steer), r2(Math.max(p.brake,p.handbrake||0)), r2(p.prog), r2(p.loc.lat), r2(p.wheelSpin??1)];
export const packRivals = l => l.map(r => [r2(r.prog), r2(r.lat), r2(r.u), r2(r.lv), r3(r.steer || 0), r.brake | 0]);
export const car = a => { a = Array.isArray(a) ? a : []; const n = i => num(a[i]); return { x: n(0), z: n(1), yaw: n(2), u: Math.max(-20, Math.min(110, n(3))), v: Math.max(-40, Math.min(40, n(4))), r: Math.max(-4, Math.min(4, n(5))), steer: n(6), brake: n(7), prog: n(8), lat: Math.max(-12, Math.min(12, n(9))), rearRate: Math.max(0,Math.min(1.5,num(a[10],1))) }; };
export const rivalsFrom = q => Array.isArray(q) ? q.slice(0, 5).map(a => { const n = i => num(Array.isArray(a) ? a[i] : 0); return { prog: n(0), lat: Math.max(-12, Math.min(12, n(1))), u: Math.max(0, Math.min(110, n(2))), lv: n(3), steer: n(4), brake: n(5) }; }) : [];
