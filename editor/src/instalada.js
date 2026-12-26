/** Lo que tiene el editor de aplicación: instalarla, enterarse de que hay otra versión y recibir archivos. */
import { useSyncExternalStore } from 'react';
import { almacen } from './almacen';
import { dejar } from './entrega';
import { ir } from './navegar';
const ventana = matchMedia('(display-mode: standalone)');
const enVentana = () => ventana.matches || navigator.standalone === true;
let estado = { sePuede: false, instalada: enVentana(), nueva: false, lista: false };
const oyentes = new Set();
function pon(x) {
    estado = { ...estado, ...x };
    for (const f of oyentes)
        f();
}
export const useInstalada = () => useSyncExternalStore((f) => {
    oyentes.add(f);
    return () => oyentes.delete(f);
}, () => estado);
// ── Instalar ──
let pide = null;
addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pide = e;
    pon({ sePuede: true });
});
addEventListener('appinstalled', () => {
    pide = null;
    pon({ sePuede: false });
});
ventana.addEventListener('change', () => pon({ instalada: enVentana() }));
/** Devuelve si ha dicho que sí. El navegador solo deja preguntarlo una vez. */
export async function instalar() {
    const p = pide;
    if (!p)
        return false;
    pide = null;
    const { outcome } = await p.prompt();
    pon({ sePuede: false });
    return outcome === 'accepted';
}
// ── Versiones ──
const MIA = document.querySelector('meta[name=version]')?.content ?? '';
const CADA = 30 * 60_000;
let registro;
let mirada = 0;
const versionDe = (sw) => new Promise((listo) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => listo(String(e.data));
    setTimeout(() => listo(''), 3000);
    sw.postMessage('version', [port2]);
});
async function comparar(sw) {
    const suya = await versionDe(sw);
    if (!suya)
        return;
    if (suya !== MIA)
        return pon({ nueva: true });
    // La página ya vino de la red con lo nuevo: lo guardado se pone al día sin decir nada.
    if (sw === registro?.waiting)
        sw.postMessage('estrenar-si-sola');
}
function mirar() {
    if (!registro || Date.now() - mirada < 5 * 60_000 || !navigator.onLine)
        return;
    mirada = Date.now();
    registro.update().catch(() => { });
}
export async function ponerEnMarcha() {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator))
        return;
    const sw = navigator.serviceWorker;
    sw.addEventListener('controllerchange', () => { if (sw.controller && !estrenando)
        void comparar(sw.controller); });
    try {
        registro = await sw.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' });
    }
    catch {
        return; // Sin https, o en una ventana privada: va como una web normal.
    }
    mirada = Date.now();
    if (registro.waiting)
        void comparar(registro.waiting);
    registro.addEventListener('updatefound', () => {
        const n = registro?.installing;
        n?.addEventListener('statechange', () => { if (n.state === 'installed' && registro?.active)
            void comparar(n); });
    });
    void sw.ready.then(() => pon({ lista: true }));
    setInterval(mirar, CADA);
    addEventListener('online', mirar);
    document.addEventListener('visibilitychange', () => { if (!document.hidden)
        mirar(); });
    // Instalada, que el navegador no la borre por falta de sitio.
    if (enVentana())
        void navigator.storage?.persist?.().catch(() => { });
}
let estrenando = false;
/** Pasa a la versión nueva. Lo que se tenga a medias sigue al recargar. */
export function actualizar() {
    if (estrenando)
        return;
    estrenando = true;
    almacen.persistir();
    almacen.guardarYa();
    const recarga = () => location.reload();
    const espera = registro?.waiting;
    if (!espera)
        return recarga();
    navigator.serviceWorker.addEventListener('controllerchange', recarga, { once: true });
    setTimeout(recarga, 3000);
    espera.postMessage('estrenar');
}
// ── Lo que llega de fuera ──
/** Lo compartido desde el móvil, que `sw.js` ha dejado guardado. */
export async function recogerCompartido() {
    if (!new URLSearchParams(location.search).has('compartido'))
        return;
    history.replaceState(null, '', location.pathname + location.hash);
    try {
        const c = await caches.open('compartido');
        let texto = '';
        const archivos = [];
        for (const k of await c.keys()) {
            const r = await c.match(k);
            if (!r)
                continue;
            if (k.url.endsWith('/texto')) {
                texto = textoCompartido(await r.json());
            }
            else {
                archivos.push(new File([await r.blob()], decodeURIComponent(r.headers.get('X-Nombre') ?? 'archivo'), { type: r.headers.get('Content-Type') ?? '' }));
            }
        }
        await caches.delete('compartido');
        if (texto || archivos.length)
            dejar({ texto, archivos });
    }
    catch { /* se abre Añadir, vacío */ }
}
/** Cada app rellena lo que quiere: el enlace suele venir dentro del texto. */
export function textoCompartido({ titulo = '', texto = '', enlace = '' }) {
    if (enlace)
        return enlace;
    const soloEnlace = /https?:\/\/\S+/.exec(texto)?.[0];
    // Un título de vídeo y su enlace no son una canción; una letra con un enlace al final, sí.
    if (soloEnlace && texto.split('\n').length < 4)
        return soloEnlace;
    return [titulo, texto].filter((x, i, l) => x && l.indexOf(x) === i && !(i === 0 && texto.startsWith(x))).join('\n\n');
}
/** Un archivo de canción abierto con el editor desde el explorador del ordenador. */
globalThis.launchQueue?.setConsumer(({ files }) => {
    if (!files.length)
        return;
    void Promise.all(files.map((f) => f.getFile())).then((archivos) => {
        dejar({ texto: '', archivos });
        ir('traer');
    }).catch(() => { });
});
