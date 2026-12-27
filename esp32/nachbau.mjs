// Spielt den ESP32 auf dem PC: gleiche Adressen, gleiche Nachrichten, und als Gehirn dieselbe logik.h (test_logik.cpp, uebersetzt).
import http from 'node:http'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import readline from 'node:readline';
export const ERLAUBT = o => o === 'https://maxziderkopf.github.io' || /^http:\/\/localhost(:|$)/.test(o || '');

export class Nachbau {
  constructor(logik) {
    this.kern = spawn(logik, ['bruecke'], { stdio: ['pipe', 'pipe', 'inherit'] }); this.post = []; readline.createInterface({ input: this.kern.stdout }).on('line', z => { const o = JSON.parse(z); if (o.kal) { this.kal = o.kal; this.sende(o); } else if (o.us) this.us = o.us; else { this.stand = o; this.stand.e = -55; this.post.shift()?.(); } });
    this.t0 = Date.now(); this.info = { geraet: 'roboterhand', fassung: 4, anzahl: 21, motoren: 0, heim: '', ip: '' }; this.stumm = false; this.zu = false; this.log = []; this.spur = []; this.wechsel = []; this.netze = ['Mein "Netz" ü', 'Nachbar', 'Nachbar']; this.wlanGut = true; this.anfragen = 0; this.abgelehnt = 0;
    this.server = http.createServer((q, a) => {
      if (this.stumm) return; this.anfragen++; const o = q.headers.origin, k = { 'cache-control': 'no-store', 'content-type': this.fremd ? 'text/html' : 'application/json' }; if (ERLAUBT(o)) k['access-control-allow-origin'] = o;
      a.writeHead(200, k); a.end(this.fremd ? '<h1>Router</h1>' : JSON.stringify(this.info));
    });
    this.server.on('connection', s => { if (this.zu) s.destroy(); });
    this.server.on('upgrade', (q, s) => {
      if (this.stumm) return; if (q.url !== '/ws' || !ERLAUBT(q.headers.origin)) { this.abgelehnt++; return s.destroy(); }
      s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
      const alt = this.kunde; this.kunde = s; alt?.destroy(); this.sage('+'); this.sende(this.info); let b = Buffer.alloc(0);
      s.on('data', d => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let n = b[1] & 127, k = 2; if (n === 126) { if (b.length < 8) return; n = b.readUInt16BE(2); k = 4; } if (b.length < k + 4 + n) return; const m = b.subarray(k, k + 4), t = Buffer.from(b.subarray(k + 4, k + 4 + n)); for (let i = 0; i < n; i++) t[i] ^= m[i & 3]; const art = b[0] & 15; b = b.subarray(k + 4 + n); if (art === 8) return s.end(); if (art === 1 && s === this.kunde && !this.stumm) this.nimm(t.toString()); } });
      s.on('error', () => {}); s.on('close', () => { if (s === this.kunde) { this.kunde = null; this.sage('-'); } });
    });
    this.uhr = setInterval(async () => { this.sage('T'); if (++this.takt % 5) return; await this.lies(); this.spur.push([Date.now(), ...this.stand.q]); if (this.stand.z !== this.wechsel.at(-1)?.[1]) this.wechsel.push([Date.now() - this.t0, this.stand.z]); if (this.kunde) this.sende(this.stand); }, 20); this.takt = 0;
  }
  sage(m) { if (!this.aus) this.kern.stdin.write(`${Date.now() - this.t0} ${m}\n`); }
  /** 0 keine, 1 Platine A, 2 Platine B, 3 beide. */
  platinen(n) { this.info = { ...this.info, motoren: ((n & 1) + (n >> 1)) * 12 }; this.sage('P' + n); this.sende(this.info); }
  /** Den Strom-Messer dazu bauen: ab dann rechnet der Nachbau 24 Motoren mit ihrem Strom nach (strom_welt.h). */
  messer(da) { this.sage('!messer ' + +da); }
  /** Motor 1-24 geht ab jetzt nicht weiter: 1 beim Beugen, -1 beim Strecken, 0 wieder frei. */
  halte(motor, richtung) { this.sage(`!halte ${motor} ${richtung}`); }
  schalter(an) { this.sage('!schalter ' + +an); }
  last(ampere) { this.sage('!last ' + ampere); }
  async impulse() { this.sage('I'); await this.lies(); return this.us; }
  lies() { return new Promise(r => { this.post.push(r); this.sage('M'); }); }
  sende(o) { if (!this.kunde || this.stumm) return; const t = Buffer.from(JSON.stringify(o)); this.kunde.write(Buffer.concat([t.length < 126 ? Buffer.from([0x81, t.length]) : Buffer.from([0x81, 126, t.length >> 8, t.length & 255]), t])); }
  nimm(t) {
    if (!/^[QEG]/.test(t)) this.log.push(t); if (t[0] === 'E') this.richtet = t;
    if (t === 'N') return setTimeout(() => this.sende({ netze: this.netze }), 400);
    if (t === 'V') { this.info = { ...this.info, heim: '', ip: '' }; return this.sende({ wlan: 'vergessen' }); }
    if (t[0] === 'W') { this.sende({ wlan: 'versucht' }); return setTimeout(() => { if (!this.wlanGut) return this.sende({ wlan: 'fehler' }); this.info = { ...this.info, heim: t.split('\t')[1], ip: '192.168.178.40' }; this.sende(this.info); }, 400); }
    this.sage(t);
  }
  auf(port = 0) { return new Promise(r => this.server.listen(port, '127.0.0.1', () => r(this.server.address().port))); }
  ende() { this.aus = true; clearInterval(this.uhr); this.kunde?.destroy(); this.server.close(); this.kern.kill(); }
}
