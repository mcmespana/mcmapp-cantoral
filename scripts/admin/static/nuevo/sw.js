/*
 * Lo que hace que el editor se abra sin conexión. Las reglas, para que nadie se
 * quede con nada viejo:
 *  - La página se pide siempre a la red. La copia solo sale si no contesta.
 *  - De lo guardado se sirve sin preguntar solo `assets/`, que cambia de nombre
 *    cuando cambia por dentro.
 *  - `/api/` no pasa por aquí. Las canciones para trabajar sin conexión las
 *    guarda el editor (`src/copia.ts`).
 * `__VERSION__` y `__ARCHIVOS__` los pone `vite.config.ts`.
 */
const VERSION = 'cde438d3f125';
const ARCHIVOS = ["./","assets/Ajustes-CtzDCtSC.js","assets/Atajos-C3JZEMGD.js","assets/Buzon-CD-BUG2o.js","assets/Cancion-DFEb8lBk.js","assets/Cancion-DMLOBfpx.css","assets/Coros-C302Ecak.js","assets/Corregir-eowra2yL.js","assets/Escucha-BqeoQnf6.js","assets/Etiquetas-MP96HVqw.js","assets/Eventos-B-ljXDd7.js","assets/Grabaciones-CWqVrBsV.js","assets/Historial-BSGFN-eu.js","assets/Importar-9CGl9I0s.js","assets/Originales-leZxYyok.js","assets/Partitura-CBYvsbK-.js","assets/Playlist-CCfpfLkK.js","assets/Portada-DHXoLQQK.js","assets/Portada-I75tI8er.css","assets/Publicaciones-D2RC2e7-.js","assets/Repertorio-B1DvPMhQ.js","assets/Traer-BBcqr8xT.js","assets/Villancicos-Dw5_RlnE.js","assets/abcjs-B-QY0dro.js","assets/arrow-left-BleH78Tf.js","assets/copy-Cfc6b7sL.js","assets/eye-VC-5MqOi.js","assets/file-plus-T7wUqIU9.js","assets/gabarito-latin-ext-wght-normal-C-_vgDbo.woff2","assets/gabarito-latin-wght-normal-ZpvQqcqY.woff2","assets/grabaciones-CkWHp3Ku.js","assets/grabaciones-Dzlrjk1X.js","assets/grabaciones-ZE91qqZ1.js","assets/ia-CIpvCx4g.js","assets/index-BYcwpz_7.js","assets/index-CKIsN1U2.css","assets/key-round-DQvqmGb6.js","assets/partituras-Y8IAabIO.js","assets/pause-By-qvQqA.js","assets/reproductor-B1IXL9le.css","assets/reproductor-BrwpR21a.js","assets/rotate-ccw-C1eJcbAX.js","assets/rubik-latin-400-italic-7IzSMlZL.woff2","assets/rubik-latin-400-normal-j0pmKyiQ.woff2","assets/rubik-latin-500-normal-1os41rQk.woff2","assets/rubik-latin-600-normal-7iWW07_k.woff2","assets/rubik-latin-700-normal-D-tMm-eS.woff2","assets/smartphone-CIfi6UYY.js","assets/sparkles-CPDK1AL1.js","app.webmanifest","icono.svg","iconos/anadir-96.png","iconos/apple-180.png","iconos/eventos-96.png","iconos/icono-192.png","iconos/icono-48.png","iconos/icono-512.png","iconos/recortable-192.png","iconos/recortable-512.png","iconos/revisar-96.png","iconos/silueta-512.png"];
const CAJA = `editor-${VERSION}`;
const BUZON = 'compartido';
const RAIZ = new URL('./', self.location.href);
/** Lo que se espera a la red antes de abrir con la copia. */
const PACIENCIA = 6000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CAJA).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(new URL(a, RAIZ), { cache: a.startsWith('assets/') ? 'default' : 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('editor-') && k !== CAJA) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'version') e.ports[0]?.postMessage(VERSION);
  if (e.data === 'estrenar') void self.skipWaiting();
  // La página ya es de esta versión: se cambia si no hay otra pestaña con la de antes.
  if (e.data === 'estrenar-si-sola') {
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      if (cs.filter((c) => c.url.startsWith(RAIZ.href)).length <= 1) return self.skipWaiting();
    }));
  }
});

const guardada = (que) => caches.open(CAJA).then((c) => c.match(que, { ignoreSearch: true }));

async function pagina(peticion) {
  const red = fetch(peticion);
  red.catch(() => {});
  const lenta = new Promise((r) => { setTimeout(r, PACIENCIA); });
  try {
    const r = await Promise.race([red, lenta]);
    // Una redirección o un «no» del servidor se enseñan; si está caído, la copia.
    if (r && r.status < 500) return r;
  } catch { /* sin conexión */ }
  return (await guardada(RAIZ)) ?? red;
}

async function conNombreFijo(peticion) {
  try {
    const r = await fetch(peticion);
    if (r.ok && r.type === 'basic') {
      const copia = r.clone();
      void caches.open(CAJA).then((c) => c.put(peticion, copia));
      return r;
    }
    if (r.status < 500) return r;
    return (await guardada(peticion)) ?? r;
  } catch (e) {
    const g = await guardada(peticion);
    if (g) return g;
    throw e;
  }
}

/** Lo que se comparte desde el móvil espera aquí a que el editor lo recoja. */
async function recibir(peticion) {
  try {
    const f = await peticion.formData();
    const c = await caches.open(BUZON);
    for (const k of await c.keys()) await c.delete(k);
    const archivos = f.getAll('archivos').filter((a) => typeof a !== 'string');
    await Promise.all(archivos.map((a, i) => c.put(`${RAIZ}compartido/${i}`, new Response(a, { headers: { 'Content-Type': a.type || 'application/octet-stream', 'X-Nombre': encodeURIComponent(a.name) } }))));
    const [titulo, texto, enlace] = ['titulo', 'texto', 'enlace'].map((k) => String(f.get(k) ?? '').trim());
    await c.put(`${RAIZ}compartido/texto`, Response.json({ titulo, texto, enlace }));
  } catch { /* se abre Añadir, vacío */ }
  return Response.redirect(`${RAIZ}?compartido#/traer`, 303);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.method === 'POST' && url.pathname === `${RAIZ.pathname}compartir`) return e.respondWith(recibir(request));
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') {
    if (url.pathname === RAIZ.pathname || url.pathname === `${RAIZ.pathname}index.html`) e.respondWith(pagina(request));
    return;
  }
  if (url.pathname.startsWith(`${RAIZ.pathname}assets/`)) return e.respondWith(guardada(request).then((g) => g ?? fetch(request)));
  if (/\.(js|svg|png|webmanifest)$/.test(url.pathname) && !url.pathname.endsWith('/sw.js')) e.respondWith(conNombreFijo(request));
});
