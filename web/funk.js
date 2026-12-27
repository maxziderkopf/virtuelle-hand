// Verbindung zur echten Hand (ESP32) ueber WLAN. Nachrichten: siehe esp32/roboterhand/logik.h
// Eine https-Seite darf ein http-Geraet im eigenen WLAN nur ansprechen, wenn der Nutzer es erlaubt hat (Chrome 142+). Regeln fuer fetch und WebSocket:
// https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access
const FEST = ['192.168.4.1', 'roboterhand.local'];                       // eigenes WLAN der Hand, Name im Heim-WLAN
const schlaf = ms => new Promise(r => setTimeout(r, ms));

/** 'granted', 'prompt', 'denied' oder 'prompt', wenn der Browser die Frage nicht kennt. Nie den alten Namen local-network-access abfragen (stuerzt in alten Fassungen ab). */
export async function erlaubnis() { try { return (await navigator.permissions.query({ name: 'local-network' })).state; } catch { return 'prompt'; } }
/** Kennt der Browser die Regeln fuers lokale Netz? Er liest die Angabe dann aus. Ohne sie blockt eine https-Seite jedes http-Geraet. */
export function kennt() { let ja = location.protocol !== 'https:'; try { new Request(location.href, { get targetAddressSpace() { ja = true; return undefined; } }); } catch { /* alter Browser */ } return ja; }
/** Fester Zahlenname oder .local: das darf der Browser von sich aus. Andere Namen (etwa roboterhand.fritz.box) brauchen die Angabe. */
const VON_SELBST = /^(\d+\.){3}\d+(:\d+)?$|\.local(:\d+)?$|^localhost(:\d+)?$/;
export const sauber = a => a.trim().replace(/^\w+:\/\//, '').replace(/\/.*$/, '');

/** Kuerzt einen aufgezeichneten Weg [{ ms, q: [21 Werte] }] ab der Stellung von: Es bleiben nur Punkte, die man fuer den geraden Weg dazwischen braucht. Sonst schneidet der Daumen Ecken ab. */
export function eckpunkte(von, P, genau = 0.4) {
  const A = [{ ms: 0, q: von }, ...P], zeit = []; let t = 0; for (const p of A) zeit.push(t += p.ms); const bleibt = [];
  const teile = (a, b) => {
    let max = genau, wo = 0;
    for (let i = a + 1; i < b; i++) { const u = (zeit[i] - zeit[a]) / (zeit[b] - zeit[a]); for (let k = 0; k < von.length; k++) { const d = Math.abs(A[a].q[k] + (A[b].q[k] - A[a].q[k]) * u - A[i].q[k]); if (d > max) { max = d; wo = i; } } }
    if (wo) { teile(a, wo); teile(wo, b); } else bleibt.push({ ms: Math.round(zeit[b] - zeit[a]), q: A[b].q });
  };
  if (P.length) teile(0, A.length - 1); return bleibt;
}

export class Funk {
  /** ids: Reihenfolge der Bewegungen. merk: { lies, setz }. uebernimm(q, motorenAn): die echte Hand steht so. neu(): Anzeige auffrischen. gesperrt(teile): der Aufpasser im ESP32 hat angehalten.
   *  halt(): Die Hand macht gerade etwas Eigenes (ein Finger klemmt, kein Strom, zu viel Strom), die App soll aufhoeren, sich zu bewegen. */
  constructor({ ids, merk, uebernimm, neu, gesperrt, halt }) {
    Object.assign(this, { ids, merk, uebernimm, neu, gesperrt, halt }); this.zustand = 'aus'; this.grund = ''; this.info = {}; this.netze = null; this.wlan = ''; this.ms = null; this.empfang = 0; this.hand = '';
    this.ws = null; this.lauf = 0; this.nr = 0; this.zeiten = new Map(); this.zuletzt = 0; this.frei = false; this.abgleich = false;
    this.war = null; this.weg = []; this.vorher = 0;                       // zuletzt geschickte Stellung, Weg seitdem [{ ms, q }], Zeit des letzten Bilds
    this.klemmer = []; this.strom = null; this.ruhestrom = 0; this.greift = false;                                                    // Motoren, die geklemmt haben. Strom aller Motoren in A (null: kein Strom-Messer), davon in Ruhe
    this.losSeit = 0; this.kal = null; this.richtet = null;                // Einstellungen der 24 Motoren [mitte, weg, umgekehrt, von, bis, mehr]; beim Einrichten { motor, winkel }
  }
  get an() { return this.zustand === 'an'; }
  _setz(z, grund = '') { this.zustand = z; this.grund = grund; this.neu(); }

  /** Sucht die Hand an allen bekannten Adressen gleichzeitig. Gibt die Adresse zurueck, die zuerst richtig antwortet. */
  async _suche(selbst, ms) {
    const alle = [...new Set([selbst, this.merk.lies('adresse', ''), this.merk.lies('heimadresse', ''), ...FEST].filter(Boolean))], ende = new AbortController(), uhr = setTimeout(() => ende.abort(), ms);
    try {
      return await Promise.any(alle.map(async a => {
        const r = await fetch(`http://${a}/info`, { ...(!VON_SELBST.test(a) && { targetAddressSpace: 'local' }), cache: 'no-store', signal: ende.signal }), i = await r.json();
        if (i.geraet !== 'roboterhand') throw new Error('anderes Geraet'); return { a, i };
      }));
    } finally { clearTimeout(uhr); ende.abort(); }
  }
  _oeffne(a) {
    return new Promise((gut, schlecht) => {
      const ws = new WebSocket(`ws://${a}/ws`), uhr = setTimeout(() => { ws.close(); schlecht(new Error('zu langsam')); }, 6000);
      ws.onopen = () => { clearTimeout(uhr); gut(ws); }; ws.onerror = () => { clearTimeout(uhr); schlecht(new Error('kein Kanal')); };
    });
  }
  /** Vom Knopf (dann darf Chrome fragen) oder von allein, wenn es schon erlaubt ist. */
  async verbinde(selbst = '') {
    if (this.zustand !== 'aus') return; if (!kennt()) return this._setz('aus', 'browser');
    const ich = ++this.lauf; this._setz('sucht');
    const recht = await erlaubnis(); if (ich !== this.lauf) return;
    if (recht === 'denied') return this._setz('aus', 'verboten');
    try { await this._einmal(ich, selbst, recht === 'granted' ? 7000 : 45000); } catch { if (ich === this.lauf) this._setz('aus', (await erlaubnis()) === 'denied' ? 'verboten' : 'nichts'); }
  }
  async _einmal(ich, selbst, ms) {
    const { a, i } = await this._suche(selbst, ms); if (ich !== this.lauf) return;
    if (i.fassung !== 4 || i.anzahl !== this.ids.length) { this.info = i; return this._setz('aus', 'fassung'); }
    const ws = await this._oeffne(VON_SELBST.test(a) ? a : i.ip || a); if (ich !== this.lauf) return ws.close();
    this.ws = ws; this.merk.setz('adresse', a); this.merk.setz('verbunden', true); this._vorstellung(i); this.frei = false; this.abgleich = true; this.zeiten.clear(); this.war = null; this.weg = []; this.losSeit = 0; this.richtet = null; this.kal = null; this.ms = null; this.hand = ''; this.strom = null; this.greift = false; this.gehoert = performance.now();
    ws.onmessage = e => { if (ws === this.ws) this._lies(e.data); }; ws.onclose = () => { if (ws === this.ws) this._verloren(); }; this._setz('an'); this._schick('G');
  }
  _vorstellung(i) { this.info = i; if (i.ip) this.merk.setz('heimadresse', i.ip); }
  async _verloren() {
    this.ws = null; this.richtet = null; const ich = ++this.lauf; this._setz('weg');
    for (let n = 0; n < 12; n++) { await schlaf(n ? 1500 : 300); if (ich !== this.lauf) return; try { await this._einmal(ich, '', 5000); return; } catch { /* weiter versuchen */ } if (ich !== this.lauf) return; }
    this._setz('aus', 'weg');
  }
  trenne() { this.lauf++; this.merk.setz('verbunden', false); const w = this.ws; this.ws = null; if (w) { try { w.send('S'); } catch { /* schon zu */ } w.close(); } this.wlan = ''; this.netze = null; this.richtet = null; this._setz('aus'); }

  _lies(t) {
    let m; try { m = JSON.parse(t); } catch { return; } this.gehoert = performance.now();
    if (m.geraet) { this._vorstellung(m); if (m.heim && this.wlan === 'versucht') this.wlan = 'ok'; return this.neu(); }
    if (m.netze) { this.netze = m.netze; this.wlan = m.netze.length ? '' : 'leer'; return this.neu(); }
    if (m.wlan) { this.wlan = m.wlan; if (m.wlan === 'vergessen') { this.info = { ...this.info, heim: '', ip: '' }; this.merk.setz('heimadresse', ''); } return this.neu(); }
    if (m.kal) { this.kal = m.kal; return this.neu(); }
    if (!Array.isArray(m.q) || m.q.length !== this.ids.length) return;
    const z = this.zeiten.get(m.nr); if (z) { const d = performance.now() - z; this.ms = this.ms === null ? d : this.ms * 0.8 + d * 0.2; for (const n of this.zeiten.keys()) if (n <= m.nr) this.zeiten.delete(n); }
    const messer = m.i !== undefined; this.empfang = m.e; const anders = this.hand !== m.z || messer !== (this.strom !== null); this.hand = m.z; this.klemmer = m.k || []; this.strom = messer ? m.i / 100 : null; this.ruhestrom = (m.r || 0) / 100;
    // Nach dem Verbinden, einem Stopp oder einer Luecke gilt, was die echte Hand meldet. Erst danach folgt sie wieder.
    if (this.richtet && anders) this.neu();
    if (document.hidden || this.richtet) return;                         // App liegt im Hintergrund: die Hand haelt von allein und wartet
    if (m.z === 'folgt') this.losSeit = 0; else if (this.losSeit && performance.now() - this.losSeit < 800) return;                     // das Los ist noch unterwegs
    const eigen = m.z === 'klemmt' || m.z === 'ueberlast';
    if (m.z === 'loest' || m.z === 'stromlos') {                          // ein Finger faehrt gerade zurueck, oder der Kippschalter ist aus: Bis das vorbei ist, hilft kein Los. Dann wird neu abgeglichen
      if (anders) { this.halt(); if (m.z === 'stromlos') this.uebernimm(Object.fromEntries(this.ids.map((i, k) => [i, m.q[k] / 10])), false); } this.frei = false; this.abgleich = true;
    } else if (this.abgleich ? m.z !== 'folgt' && m.z !== 'richtet' : m.z === 'verloren' || this.frei && m.z !== 'folgt') {
      if (eigen) this.halt();
      this.abgleich = false; this.war = null; this.weg = []; this.uebernimm(Object.fromEntries(this.ids.map((i, k) => [i, m.q[k] / 10])), !!m.an);
      if (m.z === 'gestoppt' || m.z === 'gesperrt' || eigen) { this.frei = false; if (m.z === 'gesperrt') this.gesperrt((m.w || '').split(' ')); } else this._los();
    }
    if (anders) this.neu();
  }
  _schick(t) { if (this.ws?.readyState === 1) this.ws.send(t); }

  /** In jedem Bild aufrufen. Schickt hoechstens 20-mal je Sekunde, ohne Aenderung alle 0,3 s ein Lebenszeichen. greift: Druecken ist gerade gewollt. */
  takt(t, q, greift = false) {
    if (!this.an) return;
    if (t - this.gehoert > 3000) { const w = this.ws; this.ws = null; w?.close(); return this._verloren(); }          // Handy ist aus dem WLAN: der Browser merkt es erst viel spaeter
    const ms = Math.min(100, t - this.vorher), L = this.ids.map(i => q[i]); this.vorher = t;
    if (this.richtet) { if (t - this.zuletzt > 250) { this.zuletzt = t; this._schick(`E ${this.richtet.motor} ${Math.round(this.richtet.winkel * 10)}`); } return; }
    if (!this.frei) return;
    if (greift !== this.greift) { this.greift = greift; this._schick('A ' + +greift); }
    if (!this.war) this.war = L;
    if (L.some((x, i) => x !== (this.weg.at(-1)?.q || this.war)[i])) this.weg.push({ ms, q: L });
    if (t - this.zuletzt < 49 || !this.weg.length && t - this.zuletzt < 300) return;
    if (this.ws.bufferedAmount > 2000) return;                          // Funk kommt nicht nach: der Weg wird gemerkt und spaeter geschickt
    this.zuletzt = t; for (const p of this.weg.length ? eckpunkte(this.war, this.weg) : [{ ms: 50, q: L }]) this._schick(`Q ${++this.nr} ${p.ms} ${p.q.map(x => Math.round(x * 10)).join(' ')}`);
    this.zeiten.set(this.nr, t); this.war = L; this.weg = [];
  }
  _los() { this.frei = true; this.greift = false; this.losSeit = performance.now(); this._schick('L'); }
  stopp() { if (!this.an) return; this.frei = false; this.richtet = null; this.losSeit = 0; this.abgleich = true; this._schick('S'); }
  /** Einrichten: nur dieser Motor bekommt ein Signal und dreht langsam auf diesen Winkel (0-180). Die Hand folgt so lange nicht. */
  richte(motor, winkel) { if (!this.an) return; this.frei = false; this.abgleich = true; this.richtet = { motor, winkel }; this.zuletzt = 0; }
  fertig() { if (!this.richtet) return; this.richtet = null; this._schick('F'); }
  stelleEin(motor, k) { this.kal[motor - 1] = k; this._schick(`K ${motor} ${k.join(' ')}`); }
  /** Der Nutzer will wieder eine Bewegung. Erst wenn App und echte Hand gleich stehen: sonst wuerde die Hand ohne Aufpasser quer hinfahren. */
  los() { if (this.an && !this.frei && !this.abgleich) { this._los(); } }
  sucheNetze() { this.netze = null; this.wlan = 'sucht'; this._schick('N'); this.neu(); }
  insHeim(name, pass) { this.wlan = 'versucht'; this._schick(`W\t${name}\t${pass}`); this.neu(); }
  vergiss() { this._schick('V'); }
}
