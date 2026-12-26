export const deAudio = (a) => ({
    tocar: () => void a.play().catch(() => { }),
    parar: () => a.pause(),
    suena: () => !a.paused,
    ahora: () => a.currentTime,
    dura: () => a.duration || 0,
    ir: (s) => { a.currentTime = Math.max(0, s); },
    ritmo: (r) => { a.playbackRate = r; },
});
let api = null;
function cargarApi() {
    api ??= new Promise((bien, mal) => {
        const w = window;
        if (w.YT?.Player)
            return bien(w.YT);
        w.onYouTubeIframeAPIReady = () => w.YT && bien(w.YT);
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        s.onerror = () => {
            api = null;
            s.remove();
            mal(new Error('No se ha podido cargar YouTube. Mira la conexión.'));
        };
        document.head.append(s);
    });
    return api;
}
const NO_DEJA = 'YouTube no deja ver este vídeo aquí.';
const FALLOS = { 100: 'Este vídeo ya no está en YouTube.', 101: NO_DEJA, 150: NO_DEJA };
/** Pone el vídeo dentro de `caja`. Devuelve cómo quitarlo. */
export function abrirVideo(caja, id, desde, al) {
    let vale = true;
    let v = null;
    cargarApi().then((yt) => {
        if (!vale)
            return;
        // YouTube cambia este elemento por su marco: que no sea uno de React.
        const hueco = document.createElement('div');
        caja.replaceChildren(hueco);
        const video = new yt.Player(hueco, {
            videoId: id, host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
            playerVars: { playsinline: 1, rel: 0, start: desde, origin: location.origin },
            events: {
                onReady: () => vale && al.listo({
                    tocar: () => video.playVideo(),
                    parar: () => video.pauseVideo(),
                    suena: () => video.getPlayerState() === 1 || video.getPlayerState() === 3,
                    ahora: () => video.getCurrentTime() || 0,
                    dura: () => video.getDuration?.() || 0,
                    ir: (s) => video.seekTo(Math.max(0, s), true),
                    ritmo: (r) => video.setPlaybackRate(r),
                }),
                onStateChange: (e) => vale && al.cambia(e.data === 1 || e.data === 3),
                onError: (e) => vale && al.falla(FALLOS[e.data] ?? 'YouTube no ha podido abrir este vídeo.'),
            },
        });
        v = video;
    }, (e) => vale && al.falla(e.message));
    return () => {
        vale = false;
        v?.destroy();
        caja.replaceChildren();
    };
}
