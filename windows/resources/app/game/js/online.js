// Online rooms for the installed game: no account and no server of our own.
// Two games that use the same code find each other through public meeting servers (Nostr relays), which only
// pass on an encrypted hello. The race itself then runs straight between the two computers (WebRTC). When a
// network blocks that, it goes through a public forwarding server (TURN), which cannot read it.
import { Link } from './net.js';
const APP = 'sata-rush-1';
const RELAYS = ['relay.primal.net', 'relay.snort.social', 'relay.nostr.net', 'nostr.data.haus', 'relay.mostro.network', 'nostr.overmind.lol', 'bucket.coracle.social'].map(h => 'wss://' + h);
const TURN = 'staticauth.openrelay.metered.ca'; // run by Metered for open use, with this published key
async function turn() {
  const e = new TextEncoder(), username = String(Math.floor(Date.now() / 1000) + 86400), key = await crypto.subtle.importKey('raw', e.encode('openrelayprojectsecret'), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const credential = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, e.encode(username)))));
  return [{ urls: [`turn:${TURN}:80`, `turn:${TURN}:443`, `turn:${TURN}:443?transport=tcp`, `turns:${TURN}:443?transport=tcp`], username, credential }];
}
const wait = ms => new Promise(r => setTimeout(r, ms));

class OnlineLink extends Link {
  constructor(room, self, host) {
    super(); this.room = room; this.self = self; this.host = host; this.born = Date.now(); this.slow = ''; this.n = 0; this.far = new Map();
    this.act = room.makeAction('state');
    this.act.onMessage((p, { peerId }) => { if (p && typeof p === 'object') { this.at(peerId).slow = p; this.told(peerId); } });
    room.onPeerJoin(({ peerId }) => { this.at(peerId); if (this.slow) this.act.send(JSON.parse(this.slow), { target: peerId }).catch(() => {}); });
    room.onPeerLeave(({ peerId }) => { this.far.get(peerId)?.fast?.close(); this.far.delete(peerId); this.gone(peerId); });
    room.onError(e => { if (e.code === 'peer-connect-failed') this.blocked = true; });
    this.bye = () => room.leave(); addEventListener('pagehide', this.bye);
  }
  at(id) { // what is known of another game, and the quick channel for car positions: a late position is dropped, never waited for
    let f = this.far.get(id); if (f) return f; this.far.set(id, f = { slow: null, car: {}, n: -1 });
    try { const c = f.fast = this.room.getPeers()[id].connection.createDataChannel('car', { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 });
      c.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch { return; } if (!d || !(d.n > f.n)) return; f.n = d.n; f.car = { car: d.car, q: d.q, on: d.on }; this.told(id); }; } catch (e) { console.warn('quick channel', e); }
    return f;
  }
  told(id) {
    const f = this.far.get(id), p = f?.slow; if (!p || p.v !== 1) return;
    if (!!p.host === this.host) { if (this.host && !this.peer && p.born < this.born) this.on.clash?.(); return; } // someone else already holds this code
    if (!this.host && p.seat && p.seat !== this.self) return this.on.full?.();
    if (this.host && !this.peer) this.set({ seat: id }); this.heard(id, { ...p, ...f.car });
  }
  gone(id) { const was = this.peer?.id === id; super.gone(id); if (was && this.host) { this.set({ seat: null }); for (const o of [...this.far.keys()]) this.told(o); } }
  send({ car, q, on, ...rest }) {
    const s = JSON.stringify({ ...rest, born: this.born }); if (s !== this.slow) { this.slow = s; this.act.send(JSON.parse(s)).catch(() => {}); }
    const c = car && this.peer && this.far.get(this.peer.id)?.fast; if (c?.readyState === 'open' && c.bufferedAmount < 20000) c.send(JSON.stringify({ n: ++this.n, car, q, on }));
  }
  close() { this.closed = true; removeEventListener('pagehide', this.bye); leaving = this.room.leave().catch(() => {}); }
}
let leaving = null, visits = 0;
export async function openOnline(code, host) {
  await leaving; const { joinRoom, getRelaySockets } = await import(`../vendor/trystero/trystero.js?${++visits}`); // a fresh copy each time, so that coming back to a room is a new visitor, not a half-remembered one
  const room = joinRoom({ appId: APP, password: 'race-' + code, relayConfig: { urls: RELAYS }, turnConfig: await turn() }, code);
  const up = () => Object.values(getRelaySockets()).filter(s => s?.readyState === 1).length; // one meeting server is enough, a few are safer
  for (let t = 0; t < 12000 && up() < (t < 3000 ? 3 : 1); t += 150) await wait(150);
  if (!up()) { leaving = room.leave().catch(() => {}); throw new Error('Could not get online. Check your internet connection and try again'); }
  return new OnlineLink(room, (await room.getSelf()).peerId, host);
}
