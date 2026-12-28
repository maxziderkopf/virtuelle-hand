// Bedienung: verbindet Rechenkern, 3D-Bild, Knoepfe, Regler, Kamera und Sprache.
import { Hand, GESTEN, FOLGEN, GRIFFE, FINGER_NAME, befehl, zahl } from './kern.js';
import { Bild } from './bild.js';
import { uebersetze, Glatt, Ruhig, KNOCHEN } from './kamera.js';
import { Funk, erlaubnis, sauber } from './funk.js';
const FASSUNG = 14;                                                       // bei jeder Aenderung hier UND in sw.js hochzaehlen

const $ = id => document.getElementById(id), alleKinder = (e, s) => [...e.querySelectorAll(s)];
const merk = { lies(k, sonst) { try { return JSON.parse(localStorage.getItem('hand.' + k)) ?? sonst; } catch { return sonst; } }, setz(k, w) { try { localStorage.setItem('hand.' + k, JSON.stringify(w)); } catch { /* ohne Speicher geht alles, nur nichts bleibt */ } } };
const neu = (tag, klasse, text) => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };

// ---------------------------------------------------------------- Laden mit Fortschritt
async function hole(name, art, fertig) {
  const a = await fetch('./' + name); if (!a.ok) throw new Error(name + ' ' + a.status);
  if (!a.body) return a[art]();
  const l = a.body.getReader(), t = []; let n = 0;
  for (;;) { const { done, value } = await l.read(); if (done) break; t.push(value); n += value.length; fertig(n); }
  const b = new Blob(t); return art === 'json' ? JSON.parse(await b.text()) : b.arrayBuffer();
}
let hand, bild; const GROESSE = 3.4e6;
try {
  const [d, p] = await Promise.all([hole('hand_daten.json', 'json', () => {}), hole('hand_netze.bin', 'arrayBuffer', n => { $('ladebalken').style.width = Math.min(100, n / GROESSE * 100) + '%'; })]);
  $('ladetext').textContent = 'Die Hand wird aufgebaut';
  await new Promise(r => setTimeout(r, 30));
  hand = new Hand(d, p); bild = new Bild($('bild'), d, p);
} catch (e) { $('ladetext').textContent = 'Das 3D-Bild konnte nicht starten. Bitte die Seite neu laden oder einen anderen Browser nehmen.'; $('ladebalken').parentNode.remove(); throw e; }

// ---------------------------------------------------------------- Zustand
let alt = 0, takt = 0, hinweis = 0, lahm = 0;
let tab = 'gesten', gruppe = 'Zeige', aktiv = 'offen', eigene = merk.lies('eigene', []), kamera = null;
hand.tempo = merk.lies('tempo', 60) / 100;
const sagt = (titel, text = '') => { if (titel) $('titel').textContent = titel; $('sagt').textContent = text; hinweis = 0; };      // bleibt stehen; soll der Text wieder verschwinden, danach hinweis setzen
function markiere(id) { aktiv = id; for (const b of alleKinder(document, '[data-g]')) b.classList.toggle('an', b.dataset.g === id); }

function starte(b) {
  if (b.art === 'stopp') return stopp(); if (funk.an && ['loest', 'stromlos'].includes(funk.hand)) return; if (b.art === 'griff') return greife(b.id); if (b.art === 'zu') return greifZu(); if (b.art === 'los') return lassLos();
  const weiter = b.art !== 'folge' && hand.nurArm(b.ziel);               // nur der Arm bewegt sich, die Hand haelt weiter
  kameraAus(); funk.los();
  if (b.art === 'folge') hand.folge(b.liste()); else hand.neueGeste(b.ziel);
  if (weiter) return; markiere(b.id); sagt(b.name);
}
const markiereDing = () => markiere(hand.ding ? 'ding-' + hand.ding.id : '');
function stopp() { kameraAus(); funk.stopp(); hand.stopp(); markiereDing(); sagt('Gestoppt', !funk.an ? 'Alle Motoren halten ihre Stellung.' : hand.ding ? `Die echten Motoren sind aus. Halte ${GRIFFE[hand.ding.id].wen} fest.` : 'Die echte Hand hält auch an.'); zeigeRegler(); }
$('stopp').onclick = stopp;

// ---------------------------------------------------------------- Reiter
function zeige(t) {
  tab = t; for (const b of alleKinder(document, '[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === t);
  for (const s of alleKinder(document, 'main section')) s.hidden = s.id !== t;
  document.querySelector('main').scrollTop = 0; merk.setz('tab', t);
  if (t === 'regler') { zeigeRegler(); zeigeReparatur(); } if (t === 'motoren') { motorWerte(); zeigeRichten(); }
  if (t !== 'motoren') { bild.zeigeMotor(0); richteAus(); } $('funk').setAttribute('aria-pressed', t === 'verbinden');
}
for (const b of alleKinder(document, '[data-tab]')) b.onclick = () => zeige(b.dataset.tab);

// ---------------------------------------------------------------- Gesten
function kachel(id, name, src, tu) { const b = neu('button', 'geste'); b.dataset.g = id; const i = neu('img'); i.alt = ''; if (src) i.src = src; b.append(i, neu('span', '', name)); b.onclick = tu; return b; }
for (const [id, g] of Object.entries(GESTEN)) $('feste').append(kachel(id, g.name, '', () => starte({ art: 'geste', id, ...g })));
for (const n of [1, 2, 3, 4, 5]) { const b = neu('button', 'knopf', n); b.dataset.g = 'zahl' + n; b.onclick = () => starte({ id: 'zahl' + n, name: String(n), ziel: zahl(n) }); $('zahlen').append(b); }
for (const [id, g] of Object.entries(FOLGEN)) { const b = neu('button', 'knopf', g.name); b.dataset.g = id; b.onclick = () => starte({ art: 'folge', id, ...g }); $('folgen').append(b); }

// ---------------------------------------------------------------- Greifen
const PAUSE = 55, WARNUNG = 45, echt = () => funk.an && !!funk.info.motoren;                       // Sekunden: nach 60 s schaltet der ESP32 die Motoren ab, dann fiele das Ding
const DINGE = Object.entries(GRIFFE).map(([id, g]) => { const b = kachel('ding-' + id, g.name, '', () => { if (hand.griff?.id === id && ['haelt', 'steht'].includes(hand.griff.art)) lassLos(); else greife(id); }); $('dinge').append(b); return [id, b.querySelector('span')]; });
function greife(id) {
  const g = hand.griff?.id === id ? hand.griff.art : ''; if (['kommt', 'zu', 'haelt'].includes(g)) return; if (g === 'bereit') return greifZu();
  kameraAus(); funk.los(); hand.greife(id, echt()); markiere('ding-' + id); sagt(GRIFFE[id].name); document.querySelector(`[data-g="ding-${id}"]`).scrollIntoView({ block: 'nearest' });
}
function greifZu() { if (hand.ding?.art !== 'bereit') { sagt('', 'Tippe zuerst auf ein Ding.'); hinweis = alt; return; } funk.los(); hand.zugreifen(); sagt(GRIFFE[hand.griff.id].name); }
function lassLos(warum = '') { if (!hand.ding) { sagt('', 'Die Hand hält gerade nichts.'); hinweis = alt; return; } kameraAus(); funk.los(); hand.lassLos(); markiere(''); sagt('Losgelassen', warum); if (warum) hinweis = alt + 4000; }
let griffWar = '';
/** Schreibt auf die Knoepfe, was der naechste Tipp tut, und sagt, was die Hand haelt. */
function zeigeGriff() {
  const g = hand.griff, s = g ? g.id + g.art : hand.daneben ? 'daneben' : '', w = g && GRIFFE[g.id];
  if (s !== griffWar) {
    griffWar = s; for (const [id, e] of DINGE) e.textContent = (id === g?.id && { bereit: 'Zugreifen', haelt: 'Loslassen', steht: 'Loslassen' }[g.art]) || GRIFFE[id].name;
    if (g?.art === 'bereit') sagt('', `Halte ${w.wen} hinein und tippe auf „Zugreifen“.`);
    if (g?.art === 'haelt') sagt('', `Hält ${w.wen} (${w.gewicht}\u00a0g), gerechnet bis etwa ${w.haelt}\u00a0g.`);
    if (s === 'daneben') { markiere(''); sagt('', 'Der Daumen kommt nicht hin. Tippe erst auf „Offen“.'); hinweis = alt + 3000; }
  }
  if (!g?.fest || !echt()) return;
  if (g.seit > PAUSE && g.art === 'haelt') lassLos('Die Motoren brauchen jetzt eine Pause.');
  else if (g.seit > WARNUNG && !g.gewarnt) { g.gewarnt = true; sagt('', g.art === 'haelt' ? `Nimm ${w.wen}, die Hand lässt gleich los.` : `Nimm ${w.wen}, die Motoren gehen gleich aus.`); navigator.vibrate?.(300); }
}
const lagenVon = z => { const q = Object.fromEntries(hand.ids.map(i => [i, 0])), { danach, ...r } = z; for (const [k, w] of Object.entries({ ...r, ...danach })) if (k in q) q[k] = hand.begrenzt(k, w); return hand.lagen({ ...q, dreh: 0 }); };
function zeigeEigene() {
  $('eigene').replaceChildren(...eigene.map((e, i) => {
    const w = neu('div', 'eigen'), b = kachel('eigen' + e.id, e.name, e.bild, () => starte({ id: 'eigen' + e.id, name: e.name, ziel: e.q })), x = neu('button', 'weg', '×');
    x.setAttribute('aria-label', e.name + ' löschen'); x.onclick = () => { eigene.splice(i, 1); merk.setz('eigene', eigene); zeigeEigene(); }; w.append(b, x); return w;
  }));
  $('keine').hidden = eigene.length > 0;
}
$('merken').onsubmit = ev => {
  ev.preventDefault(); const name = $('name').value.trim() || 'Stellung ' + (eigene.length + 1), q = Object.fromEntries(Object.entries(hand.q).map(([k, w]) => [k, Math.round(w * 10) / 10]));
  eigene.push({ id: Date.now(), name, q, bild: bild.miniatur(lagenVon(q)) }); merk.setz('eigene', eigene); $('name').value = ''; $('name').blur(); zeigeEigene(); sagt('', '„' + name + '“ ist gemerkt.'); hinweis = alt;
};
$('tempo').value = hand.tempo * 100;
const fuelle = e => e.style.setProperty('--p', (e.value - e.min) / (e.max - e.min) * 100 + '%');
const tempo = () => { hand.tempo = $('tempo').value / 100; $('tempowert').textContent = $('tempo').value + ' %'; fuelle($('tempo')); if (kamera) { kamera.tempo = hand.tempo; hand.tempo = 1; } merk.setz('tempo', +$('tempo').value); };
$('tempo').oninput = tempo; tempo();

// ---------------------------------------------------------------- Regler
const GRUPPEN = { D: 'Daumen', Zeige: 'Zeige', Mittel: 'Mittel', Ring: 'Ring', Klein: 'Klein', Arm: 'Arm' }, KURZ = { _g: 'Unten beugen', _v: 'Vorn beugen', _s: 'Seitlich', D_sw: 'Schwenken', D_ro: 'Rollen', D_s: 'Seitlich', D_g: 'Unten beugen', D_v: 'Spitze beugen', dreh: 'Unterarm drehen', hgb: 'Handgelenk beugen', hgs: 'Handgelenk seitlich', wo: 'Handfläche wölben' };
const idsVon = g => g === 'Arm' ? ['dreh', 'hgb', 'hgs', 'wo'] : hand.ids.filter(i => i.startsWith(g + '_'));
let schieber = {};
function vonHand(ziel) { const weiter = hand.nurArm(ziel); hand.wunsch(ziel); if (!weiter) { markiere(''); sagt('Von Hand'); } }                  // haelt die Hand etwas, darf sich nur der Arm bewegen
for (const [g, n] of Object.entries(GRUPPEN)) { const b = neu('button', '', n); b.dataset.gr = g; b.onclick = () => { gruppe = g; zeigeRegler(true); }; $('gruppen').append(b); }
function zeigeRegler(bauen) {
  if (bauen || !Object.keys(schieber).length || !(idsVon(gruppe)[0] in schieber)) {
    for (const b of alleKinder($('gruppen'), 'button')) b.classList.toggle('an', b.dataset.gr === gruppe);
    $('null').classList.remove('gemeint'); schieber = {}; $('schieber').replaceChildren(...idsVon(gruppe).map(id => {
      const b = hand.bew[id], w = neu('div', 'regler'), l = neu('label'), o = neu('output'), e = neu('input'), s = neu('small');
      Object.assign(e, { type: 'range', id: 'r_' + id, min: b.von, max: b.bis, step: 1 }); l.htmlFor = e.id;
      l.append(neu('span', '', KURZ[id] || KURZ[id.slice(-2)]), o); w.append(l, e, s);
      e.oninput = () => { kameraAus(); funk.los(); vonHand({ [id]: +e.value }); werte(id); };
      schieber[id] = { e, o, s }; return w;
    }));
  }
  for (const id in schieber) { schieber[id].e.value = hand.ziel[id]; werte(id); }
}
function werte(id) {
  const { e, o, s } = schieber[id], ist = Math.round(hand.q[id]), soll = Math.round(hand.ziel[id]); fuelle(e);
  const t = soll + (hand.bew[id].einheit === '%' ? ' %' : '°'); if (o.textContent !== t) o.textContent = t;
  const steht = Math.abs(ist - soll) > 2 && Math.abs(hand.v[id]) < 1, x = steht ? 'Hält bei ' + ist + (hand.bew[id].einheit === '%' ? ' %' : '°') + ' an' : ''; if (s.textContent !== x) s.textContent = x;
}
$('null').onclick = () => { kameraAus(); funk.los(); vonHand(Object.fromEntries(idsVon(gruppe).filter(i => !hand.ding || i !== 'wo').map(i => [i, 0]))); zeigeRegler(); };

// ---------------------------------------------------------------- Motoren
let gewaehlt = 0;
const zeilen = hand.motoren.map(m => {
  const b = neu('button', 'motor'), o = neu('output'), i = neu('i'); const wo = m.motor > 22 ? 'im Sockel' : 'im Unterarm';
  b.append(neu('b', '', m.motor), neu('span', '', m.bewegung.replace('flaeche', 'fläche').replace('woelben', 'wölben').replace(/^Klein /, 'Kleiner Finger ').replace(/^(Zeige|Mittel|Ring) /, '$1finger ')), o, i, neu('small', '', `${wo}, Platine ${m.platine}, Stecker ${m.stecker}`));
  b.onclick = () => waehle(gewaehlt === m.motor ? 0 : m.motor); $('motorliste').append(b); return { b, o, i };
});
function waehle(nr) {
  gewaehlt = nr; zeilen.forEach((z, k) => z.b.classList.toggle('an', hand.motoren[k].motor === nr)); if (nr && !bild.technikAn) technik(true); if (nr && !bild.ganz) ganz(true); bild.zeigeMotor(nr);
  if ($('richten').offen) { if (nr) richteMotor(nr); else richteAus(); }
  zeigeReparatur();
}
/** Weg zur Reparatur-Hilfe (bauen.html): unter dem gewaehlten Motor, oder oben (bei den Motoren und den Reglern) zurueck zur laufenden Reparatur */
function zeigeReparatur() {
  const laeuft = !!merk.lies('bau.rep')?.an, a = $('reparieren'), da = !self.claude && (laeuft || gewaehlt && !$('richten').offen); a.hidden = !da; if (!da) return;
  a.textContent = laeuft ? 'Zurück zur Reparatur' : `Motor ${gewaehlt} reparieren`; a.href = 'bauen.html?reparatur' + (laeuft ? '' : '=' + gewaehlt); a.classList.toggle('zurueck', laeuft); if (laeuft) $(tab === 'regler' ? 'gruppen' : 'richttext').before(a); else zeilen[gewaehlt - 1].b.after(a);
}
addEventListener('pageshow', e => { if (e.persisted) zeigeReparatur(); });
function motorWerte() { hand.motorWinkel().forEach((w, k) => { const t = Math.round(w) + '°'; if (zeilen[k].o.textContent !== t) { zeilen[k].o.textContent = t; zeilen[k].i.style.setProperty('--w', w / 180); } }); }

// ---------------------------------------------------------------- Motoren einrichten (nur mit der echten Hand)
const NORMAL = [1500, 1000, 0, 0, 1800, 0], BRAUCHT = hand.motoren.map((m, i) => {          // kleinster und groesster Winkel, den dieser Platz braucht
  let von = 180, bis = 0; const b = hand.bew[m.id], c = m.mit && hand.bew[m.mit], q = Object.fromEntries(hand.ids.map(k => [k, 0]));
  for (let u = 0; u <= 20; u++) for (let v = 0; v <= (c ? 20 : 0); v++) { q[m.id] = b.von + (b.bis - b.von) * u / 20; if (c) q[m.mit] = c.von + (c.bis - c.von) * v / 20; const w = hand.motorWinkel(q)[i]; von = Math.min(von, w); bis = Math.max(bis, w); }
  return [von, bis];
});
const grad = w => Math.round(w) + '°', enden = k => k[2] ? [180 - k[4] / 10, 180 - k[3] / 10] : [k[3] / 10, k[4] / 10];   // Enden in den Winkeln dieser Seite: Andersherum zaehlt der Motor von der anderen Seite
function richteMotor(nr) {
  kameraAus(); hand.stopp(); hand.griff = null; stelle(); markiere(''); const m = hand.motoren[nr - 1]; $('richten').offen = true; $('richten').hidden = false; zeilen[nr - 1].b.after($('richten'));
  $('rname').textContent = `Motor ${nr}: ${zeilen[nr - 1].b.querySelector('span').textContent}`; fahre(nr, m.einbau_grad); zeilen[nr - 1].b.scrollIntoView({ block: 'start' });
}
let ruht = 0;                                                            // ab dann steht der Motor an seinem neuen Winkel: Er dreht 90° je Sekunde
function fahre(nr, w) { const r = funk.richtet, z = Math.max(0, Math.min(180, w)); ruht = performance.now() + 700 + (r?.motor === nr ? Math.abs(z - r.winkel) / 90 * 1000 : 1000); funk.richte(nr, z); zeigeRichten(); }
function richteAus() { if (!$('richten').offen) return; $('richten').offen = false; $('richten').hidden = true; funk.fertig(); zeigeRichten(); zeigeReparatur(); }
function zeigeRichten() {
  const an = funk.an && !!funk.kal, offen = $('richten').offen; $('richtstart').disabled = !an; $('richtstart').textContent = offen ? 'Einrichten beenden' : 'Motoren einrichten';
  $('richttext').textContent = !an ? 'Zum Einrichten der echten Motoren zuerst unten links auf „Hand verbinden“ tippen.' : funk.hand === 'stromlos' ? 'Die Motoren haben keinen Strom. Schalte den Kippschalter am Sockel ein.' : !funk.info.motoren ? 'Der ESP32 findet noch keine Motor-Platine. Du kannst dir alles ansehen, es dreht sich aber nichts.' : offen ? 'Es dreht sich immer nur der gewählte Motor. Am besten ist sein Seil dabei noch ab.' : 'Hier stellst du jeden echten Motor einmal richtig ein.';
  if (offen && !funk.richtet) { $('richten').offen = false; $('richten').hidden = true; $('richtstart').textContent = 'Motoren einrichten'; return; }
  if (!offen) return;
  const { motor, winkel } = funk.richtet, k = funk.kal[motor - 1], [a, b] = BRAUCHT[motor - 1], [von, bis] = enden(k), passt = von <= a + 1 && bis >= b - 1, ganz = von === 0 && bis === 180;
  $('rwinkel').textContent = grad(winkel); $('rmitte').textContent = k[0] + ' µs'; $('rweg').textContent = Math.round(k[1] / 10) + ' %'; $('rum').checked = !!k[2]; for (const e of alleKinder($('richten'), '[data-w]')) e.classList.toggle('an', +e.dataset.w === winkel); $('reinbau').classList.toggle('an', winkel === hand.motoren[motor - 1].einbau_grad); $('reinbau').textContent = `Einbau-Stellung: ${grad(hand.motoren[motor - 1].einbau_grad)}`;
  $('rkraft').hidden = !/_[gv]$/.test(hand.motoren[motor - 1].id); $('rmehr').textContent = k[5] ? '+' + grad(k[5] / 10) : 'aus';
  $('rprobe').textContent = `Dieser Platz braucht ${grad(a)} bis ${grad(b)}. ` + (ganz ? 'Fahr beide Enden an. Bleibt er vorher stehen oder brummt er, geh in kleinen Schritten zurück, bis er still ist, und tippe auf das passende Ende.' : passt ? `Er schafft ${grad(von)} bis ${grad(bis)}. Das reicht.` : `Er schafft nur ${grad(von)} bis ${grad(bis)}. Das reicht hier nicht. Nimm hier einen anderen Motor und diesen für einen Platz, der weniger braucht.`); $('rprobe').dataset.gut = ganz ? '' : passt;
}
{
  const jetzt = () => funk.richtet, k = () => [...funk.kal[jetzt().motor - 1]], setz = (i, w, von, bis) => { if (!jetzt()) return; const n = k(); n[i] = Math.max(von, Math.min(bis, w(n[i]))); funk.stelleEin(jetzt().motor, n); zeigeRichten(); };
  $('richtstart').onclick = () => { if ($('richten').offen) { waehle(0); richteAus(); } else { $('richten').offen = true; waehle(gewaehlt || 1); } };
  for (const w of [0, 45, 90, 135, 180]) { const b = neu('button', 'knopf', w === 90 ? 'Mitte' : w + '°'); b.dataset.w = w; b.onclick = () => jetzt() && fahre(jetzt().motor, w); $('rfahrt').append(b); }
  for (const d of [-10, -1, 1, 10]) { const b = neu('button', 'knopf', (d < 0 ? '−' : '+') + Math.abs(d) + '°'); b.onclick = () => jetzt() && fahre(jetzt().motor, Math.round(jetzt().winkel) + d); $('rfein').append(b); }
  $('reinbau').onclick = () => jetzt() && fahre(jetzt().motor, hand.motoren[jetzt().motor - 1].einbau_grad);
  $('mminus').onclick = () => setz(0, x => x - 5, 1000, 2000); $('mplus').onclick = () => setz(0, x => x + 5, 1000, 2000); $('wminus').onclick = () => setz(1, x => x - 10, 700, 1400); $('wplus').onclick = () => setz(1, x => x + 10, 700, 1400);
  const fester = d => jetzt() && setz(5, x => x + d, 0, Math.max(0, Math.min(200, Math.floor(enden(k())[1] - BRAUCHT[jetzt().motor - 1][1]) * 10))); $('kminus').onclick = () => fester(-20); $('kplus').onclick = () => fester(20);   // nur bis zum Ende dieses Motors
  $('rum').onchange = () => setz(2, () => +$('rum').checked, 0, 1);
  const ende = oben => { if (!jetzt()) return; const n = k(), w = Math.round(jetzt().winkel * 10), x = n[2] ? 1800 - w : w; if (oben !== !!n[2]) setz(4, () => x, n[3] + 100, 1800); else setz(3, () => x, 0, n[4] - 100); }; $('runten').onclick = () => ende(false); $('roben').onclick = () => ende(true);
  $('rneu').onclick = () => { if (!jetzt()) return; funk.stelleEin(jetzt().motor, [...NORMAL]); zeigeRichten(); };
  $('rweiter').onclick = () => jetzt() && waehle(jetzt().motor % 24 + 1); $('rfertig').onclick = () => { waehle(0); richteAus(); };
}

// ---------------------------------------------------------------- Blick
const SEITEN = ['Innenseite', 'Daumenseite', 'Rücken'];
$('seite').onclick = () => { const s = SEITEN[(SEITEN.indexOf(bild.seite) + 1) % 3]; $('seite').textContent = s; bild.blick(s); };
if (self.claude) $('bauen').hidden = true;                                 // die Bau-Seite gibt es nur auf der eigenen Webseite
function ganz(an) { $('ganz').setAttribute('aria-pressed', an); bild.blick(bild.seite, an); }
$('ganz').onclick = () => ganz(!bild.ganz);
function technik(an) { $('technik').setAttribute('aria-pressed', an); bild.zeigeTechnik(an); stelle(); }
$('technik').onclick = () => technik(!bild.technikAn);

// ---------------------------------------------------------------- Kamera
// Die Hand-Erkennung (MediaPipe Tasks Vision 1.5.0 von Google, Lizenz Apache 2.0, unveraendert) liegt als eigene Dateien in mp/. Sie wuerde jede Minute Nutzungszahlen an Google melden: hier gesperrt.
const holen = self.fetch.bind(self);
self.fetch = (u, o) => /^https:\/\/([\w-]+\.)*(googleapis|gstatic)\.com\//.test(String(u?.url ?? u)) ? Promise.resolve(new Response('')) : holen(u, o);
const PAKET = './mp/', kamText = t => { $('kamtext').textContent = t; }, KAMTEXT = $('kamtext').textContent;
let erkenner = null, wunsch = 0;                                         // erkenner bleibt geladen, wunsch zaehlt Start/Stopp

async function ladeErkenner(fertig) {
  if (erkenner) return erkenner;
  const [mp, modell] = await Promise.all([import(PAKET + 'vision_bundle.mjs'), hole('mp/hand_landmarker.task', 'arrayBuffer', n => fertig(Math.min(99, Math.round(n / 78191))))]);
  fertig(null);
  const satz = await mp.FilesetResolver.forVisionTasks(PAKET + 'wasm');
  const mach = delegate => mp.HandLandmarker.createFromOptions(satz, { baseOptions: { modelAssetBuffer: new Uint8Array(modell.slice(0)), delegate }, runningMode: 'VIDEO', numHands: 1 });
  try { erkenner = await mach('GPU'); } catch { erkenner = await mach('CPU'); }
  return erkenner;
}
const knopfText = t => { $('kamstart').textContent = t; };
function kameraAus() {
  if ($('kamstart').textContent !== 'Kamera starten') kamText(KAMTEXT);
  wunsch++; knopfText('Kamera starten'); $('video').hidden = true; if (!kamera) return;
  const k = kamera; kamera = null; hand.tempo = k.tempo; k.strom.getTracks().forEach(t => t.stop()); $('film').srcObject = null; hand.stopp(); hand.liveArt = null;
}
$('kamstart').onclick = async () => {
  if (kamera || $('kamstart').textContent !== 'Kamera starten') return kameraAus();
  if (!navigator.mediaDevices?.getUserMedia) return kamText('Hier gibt es keine Kamera. Öffne den Link in Chrome auf dem Handy.');
  const ich = ++wunsch, hinten = $('hinten').checked; let strom = null;
  try {
    knopfText('Abbrechen'); kamText('Kamera wird geöffnet …');
    strom = await navigator.mediaDevices.getUserMedia({ video: { facingMode: hinten ? 'environment' : 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    if (ich !== wunsch) throw { name: 'Abbruch' };
    const film = $('film'); film.srcObject = strom; $('video').hidden = false; $('video').classList.toggle('spiegel', !hinten); await film.play();
    await ladeErkenner(n => ich === wunsch && kamText(n === null ? 'Die Erkennung startet. Beim ersten Mal dauert das etwas.' : `Die Hand-Erkennung wird geladen: ${n} %`));
    if (ich !== wunsch) throw { name: 'Abbruch' };
    kamera = { strom, glatt: new Glatt(), ruhig: new Ruhig(), zuletzt: 0, da: null, bilder: 0, tempo: hand.tempo }; hand.tempo = 1;                  // beim Nachmachen volles Tempo
    funk.los(); knopfText('Kamera ausschalten'); kamText(KAMTEXT); markiere(''); sagt('Kamera', 'Zeig deine Hand.'); kameraBild();
  } catch (e) {
    strom?.getTracks().forEach(t => t.stop()); if (ich !== wunsch) return; $('video').hidden = true; knopfText('Kamera starten');
    kamText(e.name === 'NotAllowedError' ? self.claude ? 'Die Kamera ist hier nicht erlaubt. Hast du sie gerade freigegeben? Dann lädt die Seite neu, danach noch einmal starten. In der Claude-App geht sie nicht: Link in Chrome öffnen.' : 'Die Kamera ist für diese Seite gesperrt. Tippe oben neben der Adresse auf das Symbol, erlaube die Kamera und starte noch einmal.' : e.name === 'NotFoundError' ? 'Es wurde keine Kamera gefunden.' : e.name === 'NotReadableError' ? 'Eine andere App benutzt gerade die Kamera.' : 'Die Hand-Erkennung konnte nicht starten: ' + (e.message || e.name));
  }
};
function kameraBild() {
  const k = kamera; if (!k) return;
  const film = $('film'), t = performance.now();
  if (film.readyState >= 2 && t - k.zuletzt > 40) {
    const dt = Math.min(0.2, (t - k.zuletzt) / 1000), c = $('punkte'), x = c.getContext('2d'); k.zuletzt = t; k.bilder++;
    let e; try { e = erkenner.detectForVideo(film, t); } catch (f) { kameraAus(); erkenner = null; sagt('Kamera aus', 'Die Erkennung ist ausgefallen.'); return kamText('Die Hand-Erkennung ist ausgefallen. Starte die Kamera noch einmal oder lade die Seite neu.'); }
    const l = e.landmarks[0]; c.width = film.videoWidth; c.height = film.videoHeight;
    if (l) {
      x.lineWidth = 5; x.lineCap = 'round'; x.strokeStyle = '#ff5a36'; x.beginPath(); for (const [a, b] of KNOCHEN) { x.moveTo(l[a].x * c.width, l[a].y * c.height); x.lineTo(l[b].x * c.width, l[b].y * c.height); } x.stroke();
      const u = uebersetze(e.worldLandmarks[0], !$('links').checked, hand.d.daumen_posen, k.ruhig.art);
      if (k.ruhig.nimm(u.art, dt)) hand.live(k.glatt.nimm({ ...u.finger, ...($('mitarm').checked ? u.arm : {}) }, dt), u.daumen, u.art);
    }
    if (!!l !== k.da) { k.da = !!l; sagt('', l ? 'Macht dich nach.' : 'Ich sehe keine Hand.'); hinweis = 0; }
  }
  requestAnimationFrame(kameraBild);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) kameraAus(); });

// ---------------------------------------------------------------- Sprache
const SR = self.SpeechRecognition || self.webkitSpeechRecognition; let ohr = null;
function versteh(satz) {
  const b = befehl(satz), li = neu('li'); li.append(neu('span', '', '„' + satz + '“'), neu('b', '', b ? b.name : 'nicht verstanden')); $('verlauf').prepend(li); while ($('verlauf').children.length > 6) $('verlauf').lastChild.remove();
  if (b) starte(b); return b;
}
if (!SR) { $('hoeren').hidden = true; $('sprachtext').textContent = 'Dieser Browser kann nicht zuhören. Tippe deinen Befehl, zum Beispiel „Faust“, „drei“ oder „Nimm den Ball“.'; }
$('hoeren').onclick = () => {
  if (ohr) { ohr.stop(); return; }
  const o = ohr = new SR(); o.lang = 'de-DE'; o.interimResults = false; o.maxAlternatives = 3; o.continuous = false; $('hoeren').textContent = 'Ich höre zu …';
  o.onresult = e => { const r = [...e.results[e.results.length - 1]].map(a => a.transcript.trim()); versteh(r.find(t => befehl(t)) || r[0]); };
  o.onerror = e => { $('sprachtext').textContent = e.error === 'no-speech' ? 'Ich habe nichts gehört. Tippe auf „Sprechen“ und rede gleich los.' : e.error === 'network' ? 'Die Spracherkennung braucht Internet.' : 'Das Mikrofon ist hier nicht erlaubt. Hast du es gerade freigegeben, lädt die Seite neu. Sonst tippe den Befehl.'; };
  o.onend = () => { ohr = null; $('hoeren').textContent = 'Sprechen'; }; try { o.start(); } catch { o.onend(); }
};
$('tippen').onsubmit = ev => { ev.preventDefault(); const t = $('satz').value.trim(); if (!t) return; if (versteh(t)) $('satz').value = ''; };

// ---------------------------------------------------------------- Echte Hand (WLAN)
const AUS = {
  '': 'Die App bewegt gerade nur die virtuelle Hand. Mit dem ESP32 im selben WLAN bewegt sie auch die echte.',
  nichts: 'Ich finde die Hand nicht. Ist der ESP32 an? Ist dein Handy im WLAN „Roboterhand“ oder im selben WLAN wie die Hand? Schalte sonst kurz die mobilen Daten aus.',
  verboten: 'Chrome darf nicht auf Geräte im WLAN zugreifen. Öffne die Seite in Chrome, tippe auf das Symbol links neben der Adresse, dann auf Berechtigungen, und erlaube dort das lokale Netzwerk.',
  browser: 'Dieser Browser kann keine Geräte im WLAN ansprechen. Nimm Chrome (Fassung 142 oder neuer) auf einem Android-Handy oder am PC.',
  fassung: 'Das Programm auf dem ESP32 passt nicht zu dieser App. Lade das neue Programm auf den ESP32.',
  weg: 'Die Verbindung ist abgerissen und kam nicht wieder. Die Hand hat angehalten.',
};
const funk = new Funk({ ids: hand.ids, merk, neu: () => { zeigeFunk(); zeigeRichten(); zeigeKarte(); zeigeStrom(); }, halt: () => { kameraAus(); hand.stopp(); markiereDing(); }, uebernimm: (q, an) => {
    const hakt = !kamera && hand.phasen.length && funk.hand === 'verloren'; hand.uebernimm(q, an); if (!kamera) markiereDing(); stelle(); zeigeRegler();
    if (hakt) { sagt('Angehalten', 'Der Funk hat kurz gehakt. Tippe noch einmal.'); hinweis = alt + 4000; }
  },
  gesperrt: w => { const n = [...new Set(w.filter(Boolean).map(g => Hand.teilName(g).replace(/^d(en|ie) /, '').replace('kleinen', 'kleiner')))]; sagt('Gestoppt', `Der Aufpasser der echten Hand hat angehalten, sonst stößt etwas zusammen${n.length ? ` (${n.join(' und ')})` : ''}. Beim nächsten Tippen geht es weiter.`); hinweis = alt + 4000; } });
// Klemmt ein Finger oder stimmt etwas mit dem Strom nicht, liegt eine Karte ueber dem Bild, bis es weitergeht
const GLIED = { D: 'Daumen', Z: 'Zeigefinger', M: 'Mittelfinger', R: 'Ringfinger', K: 'kleiner Finger', w: 'Handfläche', h: 'Handgelenk', d: 'Unterarm' }, und = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' und ' + l.at(-1), ampere = x => x.toFixed(2).replace('.', ',') + '\u00a0A';
let war = '';
function zeigeKarte() {
  const z = funk.an ? funk.hand : '', k = funk.klemmer, wer = [...new Set(k.map(m => GLIED[hand.motoren[m - 1].id[0]]))], da = ['loest', 'klemmt', 'ueberlast', 'stromlos'].includes(z);
  $('karte').hidden = !da; $('kweiter').hidden = z !== 'klemmt' && z !== 'ueberlast'; $('kzeigen').hidden = z !== 'klemmt' || !k.length;
  if (da) {
    $('ktitel').textContent = z === 'loest' ? 'Ein Finger klemmt' : z === 'ueberlast' ? 'Zu viel Strom' : z === 'stromlos' ? 'Kein Strom für die Motoren' : !wer.length ? 'Etwas klemmt' : und(wer).replace(/^k/, 'K') + (wer.length > 1 ? ' klemmen' : ' klemmt');
    $('ktext').textContent = z === 'loest' ? 'Die Hand lässt ihn gerade los.' : z === 'ueberlast' ? 'Alle Motoren sind aus. Vielleicht klemmt etwas, oder ein Kabel sitzt falsch.' : z === 'stromlos' ? 'Schalte den Kippschalter am Sockel ein.' : (k.length > 1 ? `Die Motoren ${und(k)} kamen nicht weiter und haben losgelassen.` : k.length ? `Motor ${k[0]} kam nicht weiter und hat losgelassen.` : 'Die Hand hat losgelassen.') + ' Schau nach, was im Weg ist.';
    if (z !== war) sagt('Angehalten');
  } else if (z === 'gestoppt' && war === 'stromlos') sagt('Bereit', 'Der Strom ist da. Tippe auf eine Geste, dann geht es weiter.');
  war = z;
}
$('kweiter').onclick = () => { funk.los(); sagt('Weiter', 'Die Hand folgt wieder.'); hinweis = alt; };
$('kzeigen').onclick = () => { const m = funk.klemmer[0]; if (!m) return; zeige('motoren'); if (gewaehlt !== m) waehle(m); zeilen[m - 1].b.scrollIntoView({ block: 'start' }); };
function zeigeStrom() {
  const s = funk.an ? funk.strom : null, t = !funk.an || !funk.info.motoren ? '' : s === null ? 'Kein Strom-Messer gefunden. Ohne ihn merkt die Hand nicht, wenn ein Finger klemmt.' : `Alle Motoren zusammen brauchen gerade ${ampere(s)}.`; if ($('funkstrom').textContent !== t) $('funkstrom').textContent = t;
  if (!funk.richtet) return; const e = Math.max(0, (s ?? 0) - funk.ruhestrom), viel = e > 0.2 && performance.now() > ruht, r = s === null || funk.hand !== 'richtet' ? '' : viel ? `Er zieht ${ampere(e)}: Er drückt gegen etwas. Geh ein kleines Stück zurück.` : `Dieser Motor zieht gerade ${ampere(e)}.`;
  $('rstrom').hidden = !r; if ($('rstrom').textContent !== r) $('rstrom').textContent = r; $('rstrom').dataset.viel = viel;
}
let warAn = false, wach = null;
function zeigeFunk() {
  const { zustand: z, info, wlan } = funk, an = funk.an, kann = !self.claude;
  $('funk').dataset.z = z; $('funkkurz').textContent = { aus: 'Hand verbinden', sucht: 'Suche …', an: 'Verbunden', weg: 'Neuer Versuch …' }[z];
  $('funkan').textContent = an ? 'Trennen' : z === 'aus' ? 'Verbinden' : 'Abbrechen'; $('funkan').hidden = $('selbst').hidden = !kann; $('funkhilfe').hidden = z !== 'aus' || !kann;
  $('funktext').textContent = !kann ? 'In Claude geht das nicht. Öffne die App im Browser: maxziderkopf.github.io/virtuelle-hand' : z === 'aus' ? AUS[funk.grund] : z === 'sucht' ? 'Ich suche die Hand. Wenn dein Handy fragt, erlaube den Zugriff auf Geräte im lokalen Netzwerk.' : z === 'weg' ? 'Die Verbindung ist weg, die Hand hält an. Ich versuche es weiter.' : (info.motoren ? 'Verbunden.' : 'Verbunden. Der ESP32 rechnet mit, Motoren sind noch keine angeschlossen.') + (info.motoren === 12 ? ' Es antwortet nur eine der zwei Motor-Platinen.' : '') + ({ gestoppt: ' Die Hand ist gestoppt.', gesperrt: ' Der Aufpasser hat die Hand angehalten.', klemmt: ' Etwas hat geklemmt.', ueberlast: ' Es ist zu viel Strom geflossen.', stromlos: ' Die Motoren haben keinen Strom.' }[funk.hand] || '');
  $('heim').hidden = !an; $('vergessen').hidden = !info.heim;
  $('heimtext').textContent = { sucht: 'Die Hand sucht WLANs, das dauert ein paar Sekunden …', leer: 'Kein WLAN gefunden. Versuch es noch einmal.', versucht: 'Die Hand meldet sich an. Die Verbindung kann dabei kurz abreißen.', fehler: 'Das hat nicht geklappt. Stimmt das Passwort? Der ESP32 kann nur WLAN mit 2,4 GHz.', vergessen: 'Vergessen. Die Hand macht wieder ihr eigenes WLAN auf.' }[wlan] || (info.heim ? `Die Hand ist in „${info.heim}“ (Adresse ${info.ip}). Geh mit dem Handy in dasselbe WLAN, dann hast du auch wieder Internet.` : 'Ist die Hand in deinem normalen WLAN, musst du am Handy nichts mehr umstellen und hast weiter Internet.');
  if ($('heimform').netze !== funk.netze) { $('heimform').netze = funk.netze; $('ssid').replaceChildren(...[...new Set(funk.netze)].map(n => { const o = neu('option', '', n); o.value = n; return o; })); }
  $('heimform').hidden = !an || !funk.netze?.length || wlan === 'versucht' || wlan === 'ok';
  if (an !== warAn) { warAn = an; if (an) sagt('Verbunden', 'Die App zeigt jetzt die Stellung der echten Hand.'); else if (z === 'weg') sagt('Unterbrochen', 'Die echte Hand hält an.'); else sagt('Getrennt', 'Die echte Hand hält an.'); hinweis = alt; bleibWach(an); }
}
async function bleibWach(an) { try { if (an) wach = await navigator.wakeLock?.request('screen'); else { await wach?.release(); wach = null; } } catch { /* dann geht der Bildschirm eben aus */ } }
$('funk').onclick = () => zeige(tab === 'verbinden' ? 'gesten' : 'verbinden');
$('funkan').onclick = () => funk.zustand === 'aus' ? funk.verbinde() : funk.trenne();
$('adressform').onsubmit = ev => { ev.preventDefault(); const a = sauber($('adresse').value); if (!a) return; if (funk.zustand !== 'aus') funk.trenne(); funk.verbinde(a); };
$('netzesuchen').onclick = () => funk.sucheNetze(); $('vergessen').onclick = () => funk.vergiss();
$('heimform').onsubmit = ev => { ev.preventDefault(); const p = $('wpass').value; if (p && p.length < 8) { $('heimtext').textContent = 'Ein WLAN-Passwort hat mindestens 8 Zeichen.'; return; } $('wpass').value = ''; funk.insHeim($('ssid').value, p); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && funk.an) bleibWach(true); });

// ---------------------------------------------------------------- Als App (PWA)
let frage = null; const alsApp = matchMedia('(display-mode: standalone)').matches, geladen = performance.now(), KAMERA_DATEIEN = ['vision_bundle.mjs', 'hand_landmarker.task', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm'].map(f => './mp/' + f);
function zeigeApp(fertig) {
  $('einladung').hidden = !frage; $('einbauen2').hidden = !frage;
  $('apptext').textContent = fertig || alsApp ? 'Die App ist installiert und läuft auch ohne Internet.' : self.claude ? '' : frage ? 'Dann liegt sie wie jede andere App auf deinem Startbildschirm und läuft auch ohne Internet.' : 'So wird daraus eine App: Tippe in Chrome oben rechts auf die drei Punkte, dann auf „Zum Startbildschirm hinzufügen“ und „Installieren“.';
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); frage = e; zeigeApp(); });
addEventListener('appinstalled', () => { frage = null; zeigeApp(true); vorrat(); });
$('einbauen').onclick = $('einbauen2').onclick = async () => { const f = frage; if (!f) return; f.prompt(); await f.userChoice; frage = null; zeigeApp(); };
/** Holt die Kamera-Erkennung im Voraus, damit sie auch ohne Internet geht (im WLAN der Hand gibt es keins). */
async function vorrat() {
  const text = t => { $('vorrat').textContent = `Fassung ${FASSUNG}. ` + t; }; text(''); if (!self.caches || !navigator.serviceWorker?.controller) return;
  try {
    const fehlt = []; for (const f of KAMERA_DATEIEN) if (!await caches.match(f)) fehlt.push(f);
    if (fehlt.length) { const n = navigator.connection; if (n?.saveData || n?.type === 'cellular') return text('Die Kamera braucht beim ersten Mal noch Internet.'); text('Die Kamera-Erkennung wird für unterwegs geladen (22 MB) …'); for (const f of fehlt) { const a = await holen(f); if (!a.ok) throw 0; await a.blob(); for (let i = 0; !await caches.match(f); i++) { if (i > 20) throw 0; await new Promise(r => setTimeout(r, 200)); } } }        // eingelagert wird nebenbei, also nachsehen
    text('Auch die Kamera geht ohne Internet.');
  } catch { text('Die Kamera braucht noch Internet.'); }
}
zeigeApp(); $('vorrat').textContent = `Fassung ${FASSUNG}.`;
if (!self.claude && navigator.serviceWorker) {
  const hatte = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hatte && performance.now() - geladen < 20000 && !kamera && funk.zustand === 'aus') location.reload(); else if (alsApp) vorrat(); });       // neue Fassung gleich zeigen, aber nie mitten in der Arbeit
  navigator.serviceWorker.register('./sw.js').then(() => { if (alsApp && hatte) vorrat(); }).catch(() => { /* dann laeuft sie nur mit Internet */ });
}

// ---------------------------------------------------------------- Uhr
function stelle() { bild.stelle(hand.lagen(hand.sicht()), hand.motorWinkel(), hand.motoren); bild.ding(hand.griff); }
function schritt(t) {
  const dt = Math.min(0.1, (t - alt) / 1000 || 0); alt = t;
  let rest = dt, vor = false; while (rest > 1e-4) { const s = Math.min(rest, 1 / 60); vor = hand.schritt(s) || vor; rest -= s; }
  funk.takt(t, hand.q, ['zu', 'haelt', 'steht'].includes(hand.griff?.art)); zeigeGriff();
  if (vor) { stelle(); lahm = dt > 0.05 ? lahm + 1 : Math.max(0, lahm - 1); if (lahm > 25) { lahm = -1e9; bild.sparsam(); } }        // langsames Handy: weniger Pixel und Schatten
  const sperre = new Set(hand.ids.some(k => Math.abs(hand.ziel[k] - hand.q[k]) > 3) ? Object.values(hand.gesperrt) : []); bild.melde(sperre);
  if (sperre.size && !hand.phasen.length && !kamera) { const g = [...sperre][0]; sagt('', 'Berührt ' + Hand.teilName(g) + ', darum geht es hier nicht weiter.'); hinweis = t; } else if (hinweis && t - hinweis > 1800) { $('sagt').textContent = ''; hinweis = 0; }
  if (takt % 20 === 0) zeigeStrom();
  if (++takt % 6 === 0) { if (tab === 'motoren' && vor) motorWerte(); if (tab === 'regler') for (const id in schieber) { const s = schieber[id]; if (document.activeElement !== s.e || hand.phasen.length) s.e.value = hand.ziel[id]; werte(id); } }
  bild.zeichne(dt);
}
self.HandApp = { hand, bild, schritt, versteh, zeige, funk, vorrat, kamera: () => kamera };                 // fuer Tests: ?still haelt die Uhr an
const lauf = t => { schritt(t); requestAnimationFrame(lauf); };

// ---------------------------------------------------------------- Start
stelle(); new ResizeObserver(() => { bild.groesse(); bild.zeichne(0); }).observe($('buehne')); bild.groesse();
zeigeEigene(); markiere('offen'); zeigeRegler(true); zeigeFunk();
if (!self.claude && merk.lies('verbunden', false)) erlaubnis().then(e => { if (e === 'granted') funk.verbinde(); });                 // letztes Mal verbunden und erlaubt: von allein
const start = d => {
  const p = new URLSearchParams(location.search), u = p.get('tab'), m = +p.get('motor'); if (u) history.replaceState(null, '', location.pathname);                    // aus der Bauanleitung: ./?tab=verbinden, aus der Reparatur-Hilfe: ./?tab=motoren&motor=5 oder ./?tab=regler&motor=5 (mit &gerade: Knopf „Diese Gruppe gerade stellen“)
  const t = d?.tab || u || merk.lies('tab', 'gesten'); zeige($(t) ? t : 'gesten'); if (d?.q) { hand.setzeStellung(d.q, true); stelle(); if (d.titel) sagt(d.titel); markiere(d.aktiv ?? ''); }
  zeigeReparatur(); if (!(m >= 1 && m <= 24)) return;
  if (u === 'motoren') { waehle(m); zeilen[m - 1].b.scrollIntoView({ block: 'center' }); }
  if (u === 'regler') { const { id } = hand.motoren[m - 1]; gruppe = Object.keys(GRUPPEN).find(g => idsVon(g).includes(id)); zeigeRegler(true); const w = p.has('gerade') ? $('null') : schieber[id].e.parentElement; w.classList.add('gemeint'); w.scrollIntoView({ block: 'nearest' }); }
};
self.claude?.hot?.snapshot?.(() => ({ tab, q: hand.q, titel: $('titel').textContent, aktiv }));
if (self.claude?.hot?.ready) self.claude.hot.ready(start); else start(self.claude?.hot?.data);
$('laden').remove(); if (!/still/.test(location.search)) requestAnimationFrame(lauf);
const kleine = [...Object.entries(GESTEN).map(([id, g]) => [id, lagenVon(g.ziel)]), ...Object.entries(GRIFFE).map(([id, g]) => ['ding-' + id, lagenVon(g.zu), 240, id])];
(function male(i) { if (i >= kleine.length) return; const [id, ...wie] = kleine[i]; document.querySelector(`[data-g="${id}"] img`).src = bild.miniatur(...wie); setTimeout(male, 0, i + 1); })(0);
