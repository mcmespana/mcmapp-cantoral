/** Un mismo mando para los vídeos de YouTube y para los audios. */
export interface Reproductor {
  tocar(): void;
  parar(): void;
  suena(): boolean;
  ahora(): number;
  /** Lo que dura entera, o 0 si aún no se sabe. */
  dura(): number;
  ir(segundo: number): void;
  ritmo(r: number): void;
}

export const deAudio = (a: HTMLAudioElement): Reproductor => ({
  tocar: () => void a.play().catch(() => {}),
  parar: () => a.pause(),
  suena: () => !a.paused,
  ahora: () => a.currentTime,
  dura: () => a.duration || 0,
  ir: (s) => { a.currentTime = Math.max(0, s); },
  ritmo: (r) => { a.playbackRate = r; },
});

interface VideoYT {
  playVideo(): void;
  pauseVideo(): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(s: number, ya: boolean): void;
  setPlaybackRate(r: number): void;
  destroy(): void;
}
interface ApiYT {
  Player: new (el: HTMLElement, o: {
    videoId: string; host: string; width: string; height: string; playerVars: Record<string, number | string>;
    events: { onReady: () => void; onError: (e: { data: number }) => void; onStateChange: (e: { data: number }) => void };
  }) => VideoYT;
}
type Ventana = Window & { YT?: ApiYT; onYouTubeIframeAPIReady?: () => void };

let api: Promise<ApiYT> | null = null;
function cargarApi(): Promise<ApiYT> {
  api ??= new Promise<ApiYT>((bien, mal) => {
    const w = window as Ventana;
    if (w.YT?.Player) return bien(w.YT);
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
const FALLOS: Record<number, string> = { 100: 'Este vídeo ya no está en YouTube.', 101: NO_DEJA, 150: NO_DEJA };

/** Pone el vídeo dentro de `caja`. Devuelve cómo quitarlo. */
export function abrirVideo(caja: HTMLElement, id: string, desde: number, al: { listo: (r: Reproductor) => void; cambia: (suena: boolean) => void; falla: (m: string) => void }): () => void {
  let vale = true;
  let v: VideoYT | null = null;
  cargarApi().then((yt) => {
    if (!vale) return;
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
  }, (e: Error) => vale && al.falla(e.message));
  return () => {
    vale = false;
    v?.destroy();
    caja.replaceChildren();
  };
}

// ── Oír un acorde ──

let ctx: AudioContext | null = null;
export function sonar(midi: number[]) {
  if (!midi.length) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  const t = ctx.currentTime + 0.01;
  const salida = ctx.createGain();
  salida.gain.value = 0.5 / Math.sqrt(midi.length);
  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.frequency.value = 2200;
  salida.connect(filtro).connect(ctx.destination);
  midi.forEach((n, i) => {
    const c = ctx as AudioContext;
    const o = c.createOscillator();
    const g = c.createGain();
    const en = t + i * 0.022;
    o.type = 'triangle';
    o.frequency.value = 440 * 2 ** ((n - 69) / 12);
    g.gain.setValueAtTime(0, en);
    g.gain.linearRampToValueAtTime(0.6, en + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, en + 1.5);
    o.connect(g).connect(salida);
    o.start(en);
    o.stop(en + 1.6);
  });
}
