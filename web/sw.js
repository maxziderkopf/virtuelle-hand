// Haelt die App auf dem Geraet, damit sie auch ohne Internet startet. Bei jeder Aenderung FASSUNG hier UND in app.js hochzaehlen.
const FASSUNG = 15, KERN = 'hand-' + FASSUNG, KAMERA = 'hand-mp-1.5.0', SCHRIFT = 'hand-schrift', CSS = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;800&display=swap';
const DATEIEN = ['./', 'index.html', 'app.js', 'bild.js', 'kern.js', 'kamera.js', 'funk.js', 'wege.js', 'griffe.js', 'dinge.js', 'three.module.js', 'OrbitControls.js', 'hand_daten.json', 'hand_netze.bin', 'bauen.html', 'bauen.js', 'kabel.js', 'reparatur.js', 'bau_daten.json', 'bau_netze.bin', 'manifest.webmanifest', 'bilder/symbol-192.png', 'bilder/symbol-512.png', 'bilder/symbol-rund-512.png'];

/** Schrift gleich mit holen. Klappt das nicht, nimmt der Browser eben seine eigene. */
const schrift = async () => {
  try {
    const c = await caches.open(SCHRIFT), a = await fetch(CSS); if (!a.ok) return; await c.put(CSS, a.clone());
    for (const [, u] of (await a.text()).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)) if (!await c.match(u, { ignoreVary: true })) { const d = await fetch(u); if (d.ok) await c.put(u, d); }
  } catch { /* spaeter wieder */ }
};
self.addEventListener('install', e => e.waitUntil(caches.open(KERN).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(schrift).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('hand-') && ![KERN, KAMERA, SCHRIFT].includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));

/** Erst im Vorrat schauen, sonst holen und nebenbei einlagern. Ist der Speicher voll, geht es einfach ohne Vorrat weiter. */
const ausVorrat = async (e, name, wie) => {
  const c = await caches.open(name).catch(() => null), da = await c?.match(e.request, wie).catch(() => null); if (da) return da;
  const a = await fetch(e.request); if (c && a.status === 200) e.waitUntil(c.put(e.request, a.clone()).catch(() => {})); return a;
};
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') return e.respondWith(ausVorrat(e, SCHRIFT, { ignoreVary: true }));
  if (u.origin !== location.origin || !u.href.startsWith(registration.scope)) return;           // die echte Hand im WLAN geht hier nie durch
  if (u.pathname.includes('/mp/')) return e.respondWith(ausVorrat(e, KAMERA));
  e.respondWith(caches.open(KERN).then(async c => await c.match(e.request, { ignoreSearch: true }) || fetch(e.request)));
});
