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

export class Funk {
  /** ids: Reihenfolge der Bewegungen. merk: { lies, setz }. uebernimm(q): die echte Hand steht so. neu(): Anzeige auffrischen. */
  constructor({ ids, merk, uebernimm, neu }) {
    Object.assign(this, { ids, merk, uebernimm, neu }); this.zustand = 'aus'; this.grund = ''; this.info = {}; this.netze = null; this.wlan = ''; this.ms = null; this.empfang = 0; this.hand = '';
    this.ws = null; this.lauf = 0; this.nr = 0; this.zeiten = new Map(); this.letzte = ''; this.zuletzt = 0; this.frei = false; this.abgleich = false;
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
    if (i.fassung !== 1 || i.anzahl !== this.ids.length) { this.info = i; return this._setz('aus', 'fassung'); }
    const ws = await this._oeffne(VON_SELBST.test(a) ? a : i.ip || a); if (ich !== this.lauf) return ws.close();
    this.ws = ws; this.merk.setz('adresse', a); this.merk.setz('verbunden', true); this._vorstellung(i); this.frei = false; this.abgleich = true; this.zeiten.clear(); this.letzte = ''; this.ms = null; this.gehoert = performance.now();
    ws.onmessage = e => { if (ws === this.ws) this._lies(e.data); }; ws.onclose = () => { if (ws === this.ws) this._verloren(); }; this._setz('an');
  }
  _vorstellung(i) { this.info = i; if (i.ip) this.merk.setz('heimadresse', i.ip); }
  async _verloren() {
    this.ws = null; const ich = ++this.lauf; this._setz('weg');
    for (let n = 0; n < 12; n++) { await schlaf(n ? 1500 : 300); if (ich !== this.lauf) return; try { await this._einmal(ich, '', 5000); return; } catch { /* weiter versuchen */ } if (ich !== this.lauf) return; }
    this._setz('aus', 'weg');
  }
  trenne() { this.lauf++; this.merk.setz('verbunden', false); const w = this.ws; this.ws = null; if (w) { try { w.send('S'); } catch { /* schon zu */ } w.close(); } this.wlan = ''; this.netze = null; this._setz('aus'); }

  _lies(t) {
    let m; try { m = JSON.parse(t); } catch { return; } this.gehoert = performance.now();
    if (m.geraet) { this._vorstellung(m); if (m.heim && this.wlan === 'versucht') this.wlan = 'ok'; return this.neu(); }
    if (m.netze) { this.netze = m.netze; this.wlan = m.netze.length ? '' : 'leer'; return this.neu(); }
    if (m.wlan) { this.wlan = m.wlan; if (m.wlan === 'vergessen') { this.info = { ...this.info, heim: '', ip: '' }; this.merk.setz('heimadresse', ''); } return this.neu(); }
    if (!Array.isArray(m.q) || m.q.length !== this.ids.length) return;
    const z = this.zeiten.get(m.nr); if (z) { const d = performance.now() - z; this.ms = this.ms === null ? d : this.ms * 0.8 + d * 0.2; for (const n of this.zeiten.keys()) if (n <= m.nr) this.zeiten.delete(n); }
    this.empfang = m.e; const anders = this.hand !== m.z; this.hand = m.z;
    // Nach dem Verbinden, einem Stopp oder einer Luecke gilt, was die echte Hand meldet. Erst danach folgt sie wieder.
    if (document.hidden) return;                                         // App liegt im Hintergrund: die Hand haelt von allein und wartet
    if (this.abgleich && m.z !== 'folgt' || m.z === 'verloren') {
      this.abgleich = false; this.uebernimm(Object.fromEntries(this.ids.map((i, k) => [i, m.q[k] / 10])));
      if (m.z !== 'gestoppt') { this.frei = true; this._schick('L'); }
    }
    if (anders) this.neu();
  }
  _schick(t) { if (this.ws?.readyState === 1) this.ws.send(t); }

  /** In jedem Bild aufrufen. Schickt hoechstens 20-mal je Sekunde, ohne Aenderung alle 0,3 s ein Lebenszeichen. */
  takt(t, q) {
    if (!this.an) return;
    if (t - this.gehoert > 3000) { const w = this.ws; this.ws = null; w?.close(); return this._verloren(); }          // Handy ist aus dem WLAN: der Browser merkt es erst viel spaeter
    if (!this.frei || t - this.zuletzt < 50) return;
    const s = this.ids.map(i => Math.round(q[i] * 10)).join(' '); if (s === this.letzte && t - this.zuletzt < 300) return;
    if (this.ws.bufferedAmount > 2000) return;                          // Funk kommt nicht nach: lieber die naechste, neuere Stellung schicken
    this.letzte = s; this.zuletzt = t; this.zeiten.set(++this.nr, t); this._schick(`Q ${this.nr} ${s}`);
  }
  stopp() { if (!this.an) return; this.frei = false; this.abgleich = true; this._schick('S'); }
  /** Der Nutzer will wieder eine Bewegung. Erst wenn App und echte Hand gleich stehen: sonst wuerde die Hand ohne Aufpasser quer hinfahren. */
  los() { if (this.an && !this.frei && !this.abgleich) { this.frei = true; this._schick('L'); } }
  sucheNetze() { this.netze = null; this.wlan = 'sucht'; this._schick('N'); this.neu(); }
  insHeim(name, pass) { this.wlan = 'versucht'; this._schick(`W\t${name}\t${pass}`); this.neu(); }
  vergiss() { this._schick('V'); }
}
