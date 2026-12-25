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
const VERSION = '3d72f0605658';
const ARCHIVOS = ["./","assets/Ajustes-BGqLDIeB.js","assets/Buzon-R8csx8SN.js","assets/Cancion-Cw9xNOsM.js","assets/Cancion-iVazyls0.css","assets/Corregir-DHJ8gLm_.js","assets/Escucha-Cztu_Cxj.js","assets/Etiquetas-2Rh73TRw.js","assets/Eventos-WeGqPMkC.js","assets/Grabaciones-CgYylspT.js","assets/Historial-CQuPumaC.js","assets/Importar-CORzJ5Ha.js","assets/Originales-D6SSr5k1.js","assets/Partitura-CYaozUtC.js","assets/Portada-Ch69vjvX.js","assets/Portada-I75tI8er.css","assets/Publicaciones-D_O5BQne.js","assets/Repertorio-ZnoGq5oy.js","assets/Traer-BOf5WAH4.js","assets/Villancicos-DKV6Eron.js","assets/abcjs-DVQPvieC.js","assets/arrow-left-FOLtANi6.js","assets/copy-CF94KBaw.js","assets/eye-D0D-KeqM.js","assets/file-plus-fHEc4Zx0.js","assets/gabarito-latin-ext-wght-normal-C-_vgDbo.woff2","assets/gabarito-latin-wght-normal-ZpvQqcqY.woff2","assets/grabaciones-DB0qSeoT.js","assets/grabaciones-Dzlrjk1X.js","assets/grabaciones-T-4h8sCX.js","assets/ia-CIpvCx4g.js","assets/index-CLGQ1Et4.css","assets/index-DWQ7aORG.js","assets/key-round-Du6AMfjC.js","assets/partituras-D6WlPu5m.js","assets/pause-C49M496j.js","assets/reproductor-B1IXL9le.css","assets/reproductor-CjN2fy0t.js","assets/rotate-ccw-C5qg46V_.js","assets/rubik-latin-400-italic-7IzSMlZL.woff2","assets/rubik-latin-400-normal-j0pmKyiQ.woff2","assets/rubik-latin-500-normal-1os41rQk.woff2","assets/rubik-latin-600-normal-7iWW07_k.woff2","assets/rubik-latin-700-normal-D-tMm-eS.woff2","assets/sparkles-BAoYWjda.js","app.webmanifest","icono.svg","iconos/anadir-96.png","iconos/apple-180.png","iconos/eventos-96.png","iconos/icono-192.png","iconos/icono-48.png","iconos/icono-512.png","iconos/recortable-192.png","iconos/recortable-512.png","iconos/revisar-96.png","iconos/silueta-512.png"];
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
