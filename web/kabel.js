// Kabelplan: zeigt jedes Kabel einzeln, von wo nach wo es geht. Laeuft in bauen.html auf derselben 3D-Buehne. Daten: zusammenbau/kabel.py
const SORTEN = { s: ['strom', 'Strom', 'Rot ist Plus, Schwarz ist Masse. Nimm die dicke Litze (1 mm²). Stecke das Netzteil erst ein, wenn du alle Kabel geprüft hast.'],
  d: ['daten', 'Daten', 'Fertige Steckbrücken, 20 cm, mit Buchsen an beiden Enden. Die Lage der Stifte im Bild kann abweichen: Es zählt immer die Schrift auf der Platine.'],
  m: ['motoren', 'Motoren', 'Jedes Motor-Kabel bekommt eine Verlängerung mit 30 cm, sonst lässt sich der Boden nicht aufklappen. Braun ist Masse und zeigt zum Rand der Platine.'] };
const SEITE = { links: [-1, .35, -.6], rechts: [1, .35, -.6], oben: [.45, .35, 1], unten: [.6, .3, -1] }, OBEN = [.12, 1.15, .75], NAH = [.1, 1.1, .8];

export function kabelplan({ D, buehne, T, $, neu, merk, css, zwei, zuSchritt }) {
  const K = D.kabel, fertig = new Set(merk.lies('kabel', [])); let nr = 0, nah = null;
  const gruppe = g => K.map((k, i) => i).filter(i => K[i].g === g), schilder = [0, 1].map(() => { const e = neu('span', 'schild'); e.hidden = true; $('buehne').append(e); return e; });
  const punkte = k => k.p.flatMap(l => buehne.punkte(l)), ende = (k, j) => { const a = k.p.map(l => buehne.punkte(l).at(j ? -1 : 0)); return a.reduce((s, p) => s.add(p), new T.Vector3()).divideScalar(a.length); };
  const farbe = k => { const p = neu('span', 'farbe'); p.style.background = k.f.length > 1 ? `linear-gradient(90deg,${css(k.f[0])} 50%,${css(k.f[1])} 50%)` : css(k.f[0]); return p; };

  /** Schilder an beide Enden haengen und aus dem Weg schieben, wenn sie sich treffen */
  function beschrifte(k) {
    const ort = [ende(k, 0), ende(k, 1)]; schilder.forEach((e, j) => { e.textContent = k.e[j]; e.hidden = false; });
    buehne.marken = [() => {
      const w = $('bild').clientWidth, h = $('bild').clientHeight, q = ort.map(p => buehne.aufSchirm(p)), hoch = q[0][1] <= q[1][1] ? 0 : 1, lage = [], kopf = $('kopf'), kx = kopf.offsetLeft + kopf.offsetWidth, ky = kopf.offsetTop + kopf.offsetHeight + 4, kn = $('knoepfe'), nx = kn.offsetLeft, ny = kn.offsetTop + kn.offsetHeight + 4, oben = (l, b) => Math.max(4, l < kx ? ky : 4, l + b > nx ? ny : 4);
      schilder.forEach((e, j) => { const b = e.offsetWidth, [x, y, z] = q[j], drin = z < 1 && x > -20 && x < w + 20 && y > -20 && y < h + 20; e.style.visibility = drin && (nah === null || nah === j) ? '' : 'hidden'; const l = Math.min(w - b - 6, Math.max(6, x - b / 2)); lage[j] = [l, Math.min(h - 34, Math.max(oben(l, b), y + (j === hoch ? -42 : 14)))]; if (j === hoch && lage[j][1] > y - 34) { lage[j][0] = Math.min(w - b - 6, Math.max(6, x + 24)); lage[j][1] = Math.max(oben(lage[j][0], b), lage[j][1]); } });
      const [o, u] = hoch ? [1, 0] : [0, 1], breit = j => schilder[j].offsetWidth; if (lage[o][0] < lage[u][0] + breit(u) + 4 && lage[u][0] < lage[o][0] + breit(o) + 4 && lage[u][1] < lage[o][1] + 32) { lage[u][1] = lage[o][1] + 32; if (lage[u][1] > h - 34) { lage[u][1] = h - 34; lage[o][1] = h - 66; } }
      schilder.forEach((e, j) => { e.style.transform = `translate(${lage[j][0]}px,${lage[j][1]}px)`; });
    }];
  }
  /** Kamera: ganzes Kabel oder ein Ende von nahem */
  function schau(sofort) {
    const k = K[nr], motor = k.m && D.motoren[k.m - 1].seite; buehne.wurzel.updateMatrixWorld(); const kugel = new T.Sphere();
    if (nah === null) new T.Box3().setFromPoints(punkte(k)).getBoundingSphere(kugel); else kugel.set(ende(k, nah), 26);
    kugel.applyMatrix4(buehne.tisch.matrixWorld); buehne.fahre(kugel, k.g !== 'm' ? OBEN : nah === 1 ? NAH : SEITE[motor] ?? [.35, 1.1, -.8], sofort, nah === null ? 48 : 20);
    $('nochmal').hidden = nah === null; $('nochmal').textContent = 'Ganzes Kabel'; document.querySelectorAll('#enden button').forEach((b, j) => b.setAttribute('aria-pressed', nah === j)); buehne.neu = true;
  }
  function zeige(n, sofort) {
    nr = n; nah = null; const k = K[n], g = gruppe(k.g), [voll, glas, arm] = D.kabelteile, hell = k.teil ?? -1; merk.setz('kabelwo', k.id);
    buehne.zeigePlan(hell < 0 || voll.includes(hell) ? voll : [...voll, hell], (k.g === 'm' ? [...glas, ...arm] : glas).filter(i => i !== hell), hell); buehne.zeigeKabel(g, n); beschrifte(k); schau(sofort);
    $('titel').textContent = k.g === 'm' ? k.von : k.n; $('wo').textContent = `${SORTEN[k.g][1]}, ${g.indexOf(n) + 1} von ${g.length}`; document.title = $('titel').textContent + ' – Kabelplan'; $('sagt').textContent = '';
    document.querySelectorAll('#sorte button').forEach(b => b.setAttribute('aria-pressed', b.dataset.g === k.g));
    $('enden').replaceChildren(...[['von', k.von], ['nach', k.nach]].map(([a, t], j) => { const b = neu('button'); b.append(neu('span', '', a), neu('b', '', t)); b.setAttribute('aria-pressed', false); b.setAttribute('aria-label', `${a} ${t}, von nahem zeigen`); b.onclick = () => { nah = nah === j ? null : j; schau(); }; return b; }));
    const zeilen = k.g === 'm' ? [['bewegt', k.n], ['Weg', k.w], ['Länge', `${k.l} cm (55 cm sind da)`], ['Steckstelle', k.o]] : k.g === 's' && k.l ? [[k.t?.[0].startsWith('Nimm') ? 'Weg' : 'Abschneiden', `${k.l} cm`]] : [];
    $('kdaten').hidden = !zeilen.length; $('kdaten').replaceChildren(...zeilen.flatMap(([a, b]) => [neu('dt', '', a), neu('dd', '', b)])); $('khinweis').replaceChildren(...(k.t ?? []).map(t => neu('p', '', t)));
    liste(); $('zurueck').disabled = g[0] === n; const da = fertig.has(k.id); $('weiter').textContent = da ? 'Nächstes Kabel' : 'Fertig, weiter'; $('inhalt').scrollTop = 0;
  }
  const rolle = j => { const n = $('knummern'), b = n.children[j]; n.scrollLeft = b.offsetLeft - n.clientWidth / 2 + 24; };
  function liste() {
    const g = K[nr].g, l = gruppe(g), [, name, info] = SORTEN[g]; $('kinfo').textContent = info; $('kstand').textContent = `${l.filter(i => fertig.has(K[i].id)).length} von ${l.length} angeschlossen`;
    $('kloesch').hidden = !l.some(i => fertig.has(K[i].id)); $('knummern').hidden = g !== 'm'; $('kliste').hidden = g === 'm'; $('kalle').textContent = g === 'm' ? 'Alle Motor-Kabel' : `Alle ${name}-Kabel`;
    if (g === 'm') return $('knummern').replaceChildren(...l.map(i => { const b = neu('button', fertig.has(K[i].id) ? 'ok' : '', zwei(K[i].m)); b.setAttribute('aria-pressed', i === nr); b.setAttribute('aria-label', K[i].von + (b.className ? ', angeschlossen' : '')); b.onclick = () => { zeige(i); $('knummern').children[l.indexOf(i)].focus({ preventScroll: true }); }; return b; })), rolle(l.indexOf(nr));
    $('kliste').replaceChildren(...l.map(i => { const k = K[i], e = neu('li'), b = neu('button'), h = neu('i', '', fertig.has(k.id) ? '✓' : ''); if (h.textContent) h.setAttribute('aria-label', 'angeschlossen'); b.append(farbe(k), neu('span', '', `${k.von} → ${k.nach}`), h); if (i === nr) b.setAttribute('aria-current', 'true'); b.onclick = () => zeige(i); e.append(b); return e; }));
  }
  for (const [g, [, name]] of Object.entries(SORTEN)) { const b = neu('button', '', name); b.dataset.g = g; b.onclick = () => zeige(erste(g)); $('sorte').append(b); }
  const erste = g => gruppe(g).find(i => !fertig.has(K[i].id)) ?? gruppe(g)[0];

  const plan = {
    offen: false,
    /** was: 'strom', 'daten', 'motoren', eine Kabel-Kennung wie 'm05' oder leer (= wo man zuletzt war) */
    auf(was, sofort) {
      const g = Object.keys(SORTEN).find(x => SORTEN[x][0] === was), i = K.findIndex(k => k.id === (was || merk.lies('kabelwo'))); plan.offen = true;
      $('plan').hidden = $('schritt').hidden = true; $('kabel').hidden = false; $('uebersicht').setAttribute('aria-pressed', false); $('roentgen').hidden = true; $('kabelzu').hidden = false; zeige(g ? erste(g) : i < 0 ? 0 : i, sofort);
    },
    zu() { plan.offen = false; $('kabel').hidden = true; $('roentgen').hidden = false; $('kabelzu').hidden = true; $('nochmal').textContent = 'Nochmal'; schilder.forEach(e => { e.hidden = true; }); zuSchritt(); },
    geh(d) { const g = gruppe(K[nr].g), i = g[g.indexOf(nr) + d]; if (i !== undefined) zeige(i); },
    zurueck() { plan.geh(-1); },
    weiter() {
      const g = K[nr].g, l = gruppe(g); fertig.add(K[nr].id); merk.setz('kabel', [...fertig]); if (l.at(-1) !== nr) return plan.geh(1);
      const n = Object.keys(SORTEN), j = n.indexOf(g); if (j < 2) return zeige(erste(n[j + 1])); zeige(nr); $('sagt').textContent = K.every(k => fertig.has(k.id)) ? 'Geschafft! Alle Kabel sind angeschlossen.' : 'Das war das letzte Motor-Kabel.';
    },
    ganz() { nah = null; schau(); },
    tippe(x, y) { const i = buehne.tippeKabel(x, y, gruppe(K[nr].g)); if (i === null) return false; if (i !== nr) zeige(i); return true; },
    get nr() { return nr; }, K, fertig
  };
  $('kabelzu').onclick = () => plan.zu(); $('kloesch').onclick = () => { for (const i of gruppe(K[nr].g)) fertig.delete(K[i].id); merk.setz('kabel', [...fertig]); zeige(nr); };
  return plan;
}
