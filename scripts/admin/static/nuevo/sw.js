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
const VERSION = 'dc89605f4a45';
const ARCHIVOS = ["./","assets/Ajustes-DVSQpd-1.js","assets/Buzon-Cn0F7-gG.js","assets/Cancion-doi7FlJ1.js","assets/Cancion-iVazyls0.css","assets/Coros-B6hGJ6ag.js","assets/Corregir-UkCOLNEh.js","assets/Escucha-c4E0oxwW.js","assets/Etiquetas-a0wUpI32.js","assets/Eventos-1JjlsuTV.js","assets/Grabaciones-CvYQIKE5.js","assets/Historial-Cd_mxwoM.js","assets/Importar-J1LcvWeX.js","assets/Originales-CuG46p5p.js","assets/Partitura-SA49HNFB.js","assets/Playlist-C18raxaN.js","assets/Portada-DJFHw6se.js","assets/Portada-I75tI8er.css","assets/Publicaciones-dLOn7oa8.js","assets/Repertorio-CJR0gLe6.js","assets/Traer-DIFr4Jl4.js","assets/Villancicos-CAR05EGh.js","assets/abcjs-B1QEYikT.js","assets/arrow-down-BUL_SvW5.js","assets/arrow-left-CqOIYBN4.js","assets/copy-D5mQVRuI.js","assets/eye-Epc8lMF4.js","assets/file-plus-CoLvVIO1.js","assets/gabarito-latin-ext-wght-normal-C-_vgDbo.woff2","assets/gabarito-latin-wght-normal-ZpvQqcqY.woff2","assets/grabaciones-BH8_S0UE.js","assets/grabaciones-BOU5aT-C.js","assets/grabaciones-Dzlrjk1X.js","assets/ia-CIpvCx4g.js","assets/index-DR0aMK2u.css","assets/index-Dw69CzAg.js","assets/key-round-CkTSr7-A.js","assets/partituras-CVjjx9VK.js","assets/pause-CBO3ovPQ.js","assets/reproductor-7pMB2zaR.js","assets/reproductor-B1IXL9le.css","assets/rotate-ccw-Db9-n98h.js","assets/rubik-latin-400-italic-7IzSMlZL.woff2","assets/rubik-latin-400-normal-j0pmKyiQ.woff2","assets/rubik-latin-500-normal-1os41rQk.woff2","assets/rubik-latin-600-normal-7iWW07_k.woff2","assets/rubik-latin-700-normal-D-tMm-eS.woff2","assets/smartphone-BIZa0cYj.js","assets/sparkles-n_dOBsK6.js","app.webmanifest","icono.svg","iconos/anadir-96.png","iconos/apple-180.png","iconos/eventos-96.png","iconos/icono-192.png","iconos/icono-48.png","iconos/icono-512.png","iconos/recortable-192.png","iconos/recortable-512.png","iconos/revisar-96.png","iconos/silueta-512.png"];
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
