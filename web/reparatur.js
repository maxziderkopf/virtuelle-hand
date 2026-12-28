// Reparatur-Hilfe: Motor tauschen, Seil ersetzen, Seile nachspannen. Laeuft in bauen.html auf derselben 3D-Buehne. Daten: zusammenbau/reparatur.py
const WER = { Daumen: 'der Daumen', Handgelenk: 'das Handgelenk', Handfläche: 'die Handfläche', 'Kleiner Finger': 'der kleine Finger' };
const NAH = 24, VON = { links: [-1, .28, .45], rechts: [1, .28, .45], oben: [.55, .3, 1], unten: [.55, .3, -1] };

export function reparaturHilfe({ D, buehne, T, $, neu, merk, css, zwei, FARBEN, ruhig, malen, zuSchritt }) {
  const { auftraege: A, schritte: S, zuege: Z, worte: W, mitte, motor: SERVO, rolle: ROLLE, daumen: [DAUMEN] } = D.rep, GLAS = D.gruppen.arm.filter(i => D.teile[i].t === undefined && !SERVO.includes(i));
  let motor = 0, a = null, n = 0, nah = null; const vek = p => new T.Vector3(...p), wer = m => { const g = D.seile.find(q => q.m === m)?.g; return WER[g] ?? (g ? 'der ' + g : 'der Unterarm'); };
  const ARM = new T.Sphere(new T.Vector3(0, 0, 226), 212);                                // so nah, dass man die Motoren im Unterarm noch mit dem Finger trifft
  const seilName = x => D.seile[x.s[0]].n, titel = x => `Motor ${zwei(x.m)}` + (x.art === 'motor' ? ' tauschen' : x.art === 'seil' ? `, Seil „${seilName(x)}“` : ' nachspannen');

  // ---------------------------------------------------------------- Was ist noch dran?
  /** Schritt s auf den Stand anwenden: abbauen nimmt weg, anbauen setzt hin, h = Teil bleibt nur verschoben haengen */
  function anwenden(s, da, wo) {
    const z = Z[s.z]; for (const q of s.ab ? [...z].reverse() : z) if (!q.schon) q.n.forEach((i, j) => {
      if (!q.h) { if (s.ab) da.delete(i); else da.add(i); wo.delete(i); return; }
      const d = Array.isArray(q.d[0]) ? q.d[j] : q.d, v = (wo.get(i) ?? [0, 0, 0]).map((x, k) => x + (s.ab ? 1 : -1) * d[k] * q.w); if (Math.hypot(...v) < .01) wo.delete(i); else wo.set(i, v);
    });
  }
  /** Stand vor Schritt k: da = Teile, wo = verschobene Teile */
  function stand(x, k) {
    const da = new Set(D.gruppen.arm), wo = new Map(); da.add(mitte[x.m - 1]);
    x.l.slice(0, k + 1).forEach((nr, j) => { const s = S[nr]; for (const [i, v] of s?.vor ?? []) { da.add(i); wo.set(i, v); } if (j < k && !s.zurueck) anwenden(s, da, wo); }); return { da, wo };
  }

  // ---------------------------------------------------------------- Ein Schritt
  function bild(s, sofort) {
    const z = Z[s.z], v = stand(a, n), wo = new Map(v.wo), ganzerWeg = !!s.seil && !z.length, anders = s.kabel !== undefined && !!s.ohne && merk.lies('ohneLoeten', false); if (!s.ab) anwenden(s, new Set(v.da), wo);       // wo = Lage, wenn alles aus diesem Schritt dran ist
    const geht = i => i !== undefined && (wo.has(i) || z.some(q => !q.schon && q.n.includes(i))), rolle = ROLLE[a.m - 1], los = geht(rolle), daumen = geht(DAUMEN), fehlt = !s.enden && a.l.slice(0, n).reduce((f, nr) => S[nr].enden ? !!S[nr].ab : f, false), straenge = [], lose = []; let bunt = 1;      // fehlt: das alte Seil ist draussen, das neue noch nicht drin
    D.seile.forEach((q, i) => {
      const seil = a.s?.includes(i), f = seil ? FARBEN[0] : q.m === a.m && !ganzerWeg ? FARBEN[bunt++] : null;
      if (daumen && q.g === 'Daumen' && !q.s) { lose.push([i, 'daumen', DAUMEN, null, 1]); return; }
      straenge.push([i, 'r', null]); if (!q.s || seil && fehlt) return; if (daumen && q.g === 'Daumen') lose.push([i, 'daumen', DAUMEN, f]); else if (los && q.m === a.m) lose.push([i, 'rolle', rolle, f]); else straenge.push([i, 's', f, !ganzerWeg]);
    });
    const neue = new Set(z.flatMap(q => q.n)); buehne.zeige({ z, ab: s.ab, wo, werk: s.werk, lose, faden: s.enden && a.s }, [...v.da].filter(i => !neue.has(i)), straenge);
    if (s.kabel !== undefined) buehne.zeigeKabel([s.kabel], s.kabel); buehne.dazu = anders ? [s.kabel] : null; buehne.auch = ganzerWeg || anders ? null : s.marken?.map(m => vek(m[1]));
    malen.roentgen(!!s.glas || anders);
    const m = s.werk ? [[s.werk[2] > 0 ? 'nach rechts drehen' : 'nach links drehen', new T.Vector3(20, 0, -44).applyMatrix4(buehne.hebel.matrix)]] : s.marken?.map(([t, p]) => [t, vek(p)]) ?? (s.glas ? [[`Motor ${zwei(a.m)}`, buehne.mitte(SERVO[a.m - 1])]] : []);
    buehne.schilde(anders ? m.slice(1) : m, () => nah, !!s.marken); schau(sofort); if (ruhig.matches) buehne.ende(); else buehne.spiele();
  }
  /** Kamera: alles Neue, der ganze Arm (Bereitlegen) oder ein Seil-Ende von nahem */
  function schau(sofort) {
    const s = S[a.l[n]], [nochmal, z] = [$('nochmal'), Z[s.z]]; buehne.wurzel.updateMatrixWorld();
    if (s.enden) { malen.roentgen(nah === null); buehne.fein(nah !== null, nah === 0); }
    if (nah !== null) { const [, p, r] = s.marken[nah]; buehne.fahre(new T.Sphere(vek(p), NAH).applyMatrix4(buehne.tisch.matrixWorld), r, sofort, 20); }
    else if (s.glas && !s.marken) buehne.fahre(ARM.clone().applyMatrix4(buehne.tisch.matrixWorld), VON[D.motoren[a.m - 1].seite] ?? VON.oben, sofort);
    else buehne.blick(s.b ?? VON.oben, sofort);
    nochmal.textContent = nah === null ? 'Nochmal' : 'Ganzes Seil'; nochmal.hidden = nah === null && !s.werk && !(s.seil && !z.length) && z.every(q => q.schon); document.querySelectorAll('#renden button').forEach((b, j) => b.setAttribute('aria-pressed', nah === j)); buehne.neu = true;
  }
  function zeige(k, sofort) {
    n = k; nah = null; const s = S[a.l[n]], z = Z[s.z], mo = D.motoren[a.m - 1], ohne = merk.lies('ohneLoeten', false); motor = a.m; merk.setz('rep', { id: a.id, n, an: true });
    for (const i of ['rep', 'info', 'nummern', 'plan']) $(i).hidden = true; $('schritt').hidden = $('fuss').hidden = false; $('seile').replaceChildren(); $('rende').hidden = false;
    $('titel').textContent = W[s.t]; $('wo').textContent = `${titel(a)}, ${n + 1}\u00a0von\u00a0${a.l.length}`; document.title = `${W[s.t]} – ${titel(a)}`; $('sagt').textContent = '';
    $('motor').hidden = !s.winkel; if (s.winkel) malen.daten([['Motor', zwei(a.m)], ['bewegt', mo.n], ['Einbau-Winkel', Math.round(mo.w) + '°']]);
    $('rsorte').hidden = !s.ohne; document.querySelectorAll('#rsorte button').forEach((b, j) => b.setAttribute('aria-pressed', !!j === ohne));
    $('renden').hidden = !s.enden; if (s.enden) $('renden').replaceChildren(...s.marken.map(([t], j) => { const b = neu('button'); b.append(neu('span', '', 'von nahem'), neu('b', '', t)); b.setAttribute('aria-pressed', false); b.onclick = () => { nah = nah === j ? null : j; schau(); if (!ruhig.matches) buehne.spiele(); }; return b; })); else $('renden').replaceChildren();
    bild(s, sofort); malen.teile(z, s.wz, s.ab ? 'Das kommt ab' : 'Das kommt dran'); malen.text((s.ohne && ohne ? s.ohne : s.x).map(i => W[i])); malen.skizze(s.bild); malen.tipp(s.ohne && ohne && s.kabel !== undefined ? '' : W[s.tipp]); malen.verweis(s.app === 'gerade' ? `regler&motor=${a.m}&gerade` : /^(motoren|regler)$/.test(s.app) ? `${s.app}&motor=${a.m}` : s.app, s.app?.startsWith('kabel'));
    $('zurueck').disabled = false; $('weiter').textContent = n === a.l.length - 1 ? 'Alles fertig' : 'Fertig, weiter'; $('inhalt').scrollTop = 0; malen.stand((n + 1) / a.l.length);
  }

  // ---------------------------------------------------------------- Auswahl
  function auswahl(sofort) {
    a = null; nah = null; const offen = merk.lies('rep'), weiter = offen && A.find(x => x.id === offen.id); for (const i of ['schritt', 'fuss', 'rsorte', 'renden', 'rende', 'nochmal', 'plan']) $(i).hidden = true; $('rep').hidden = false;
    const seile = D.seile.map((q, i) => i).filter(i => motor && D.seile[i].m === motor), id = motor ? SERVO[motor - 1] : -1;
    buehne.zeigeMotoren(SERVO, GLAS, id, seile.map((i, k) => [i, 's', FARBEN[k + 1]])); buehne.schilde(motor ? [[`Motor ${zwei(motor)}`, buehne.mitte(id)]] : []);
    buehne.wurzel.updateMatrixWorld(); buehne.fahre(ARM.clone().applyMatrix4(buehne.tisch.matrixWorld), motor ? VON[D.motoren[motor - 1].seite] ?? VON.oben : VON.rechts, sofort);
    $('titel').textContent = 'Reparieren'; $('wo').textContent = motor ? D.motoren[motor - 1].n : 'Welcher Motor macht Ärger?'; document.title = 'Reparieren – Roboterhand'; $('sagt').textContent = ''; malen.stand(0);
    $('rweiter').hidden = !weiter; if (weiter) { $('rweiter').replaceChildren(neu('b', '', 'Weitermachen'), neu('span', '', `${titel(weiter)}, Schritt ${offen.n + 1} von ${weiter.l.length}`)); $('rweiter').onclick = () => start(offen.id); }
    $('rfrage').hidden = !!motor; $('rname').hidden = $('rjobs').hidden = !motor;
    if (motor) {
      $('rname').textContent = `Motor ${zwei(motor)}: ${D.motoren[motor - 1].n}`; const w = wer(motor), W1 = w[0].toUpperCase() + w.slice(1);
      $('rjobs').replaceChildren(...A.filter(x => x.m === motor).map(x => {
        const k = neu('button'), farbe = neu('span', 'farbe'); farbe.style.background = x.art === 'motor' ? css(FARBEN[0]) : x.art === 'seil' ? css(FARBEN[1 + seile.indexOf(x.s[0])]) : 'none';
        k.append(farbe, neu('b', '', x.art === 'motor' ? 'Motor tauschen' : x.art === 'seil' ? `Seil ersetzen: ${seilName(x)}` : 'Seile nachspannen'), neu('span', 'leise', x.art === 'motor' ? 'Er brummt, zuckt oder bewegt sich nicht.' : x.art === 'seil' ? `Der Motor dreht sich, aber ${w} folgt nicht.` : `${W1} wackelt.`)); k.onclick = () => start(x.id); const l = neu('li'); l.append(k); return l;
      }));
    }
    $('rliste').replaceChildren(...D.motoren.map((m, i) => { const l = neu('li'), k = neu('button'); k.append(neu('b', '', zwei(i + 1)), neu('span', '', m.n)); if (i + 1 === motor) k.setAttribute('aria-current', 'true'); k.onclick = () => { waehle(i + 1); $('inhalt').scrollTop = 0; $('inhalt').focus({ preventScroll: true }); }; l.append(k); return l; }));
  }
  function waehle(m) { motor = m; auswahl(); }
  function start(id, sofort) { const o = merk.lies('rep'); a = A.find(x => x.id === id); zeige(o?.id === id ? Math.min(o.n, a.l.length - 1) : 0, sofort); $('inhalt').focus({ preventScroll: true }); }
  [['Mit Löten', false], ['Ohne Löten', true]].forEach(([t, w]) => { const b = neu('button', '', t); b.onclick = () => { merk.setz('ohneLoeten', w); zeige(n); }; $('rsorte').append(b); });

  const hilfe = {
    offen: false,
    /** was: 'm15' | 's12' | 'n07' (Auftrag), '15' (Motor waehlen) oder leer (= wo man zuletzt war) */
    auf(was, sofort) {
      const o = merk.lies('rep'); hilfe.offen = true; $('uebersicht').setAttribute('aria-pressed', false); $('kabel').hidden = true; hilfe.kopf();
      if (A.some(x => x.id === was)) start(was, sofort); else if (+was >= 1 && +was <= 24) { motor = +was; auswahl(sofort); } else if (o?.an && A.some(x => x.id === o.id)) start(o.id, sofort); else auswahl(sofort);
    },
    kopf() { $('roentgen').hidden = true; $('kabelzu').hidden = false; $('kabelzu').textContent = 'Zum Bauen'; },
    zu() { const o = merk.lies('rep'); if (o) merk.setz('rep', { ...o, an: false }); hilfe.offen = false; a = null; for (const i of ['rep', 'rsorte', 'renden', 'rende', 'kabelzu']) $(i).hidden = true; $('fuss').hidden = $('roentgen').hidden = false; $('nochmal').textContent = 'Nochmal'; buehne.auch = null; zuSchritt(); },
    /** nach dem Kabelplan wieder hierher */
    nochmalZeigen() { hilfe.kopf(); if (a) zeige(n); else auswahl(); },
    geh(d) { if (a && a.l[n + d] !== undefined) zeige(n + d); },
    zurueck() { if (n) zeige(n - 1); else { merk.setz('rep', null); auswahl(); } },
    weiter() { if (n < a.l.length - 1) return zeige(n + 1); const t = titel(a); merk.setz('rep', null); auswahl(); $('sagt').textContent = `Geschafft! ${t}: erledigt.`; },
    ganz() { if (nah !== null) { nah = null; schau(); } buehne.spiele(); },
    tippe(x, y) { if (a) return false; const i = buehne.tippeTeil(x, y, SERVO); if (i !== null) waehle(SERVO.indexOf(i) + 1); return true; },
    stand, A, S, Z, get lauf() { return a && { id: a.id, n }; }, get motor() { return motor; }
  };
  $('rende').onclick = () => { const o = merk.lies('rep'); merk.setz('rep', { ...o, an: false }); auswahl(); };
  return hilfe;
}
