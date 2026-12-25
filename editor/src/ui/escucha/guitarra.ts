/** La guitarra que toca lo escrito. Qué toca y cuándo sale de `motor/guitarra.ts`. */
import { cuerda, digitar, type Guion, rasgueos } from '../../motor/guitarra';
import { dejarTurno, tomarTurno } from './turno';

let ctx: AudioContext | null = null;
let caja: AudioNode | null = null;
const cuerdas = new Map<number, AudioBuffer>();

function encender(): AudioContext {
  if (!ctx || !caja) {
    ctx = new AudioContext();
    // La caja de resonancia: algo más de cuerpo abajo y sin el filo de arriba.
    const filtro = (type: BiquadFilterType, hz: number, q: number, db: number) => {
      const f = (ctx as AudioContext).createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      f.gain.value = db;
      return f;
    };
    const tope = ctx.createDynamicsCompressor();
    tope.threshold.value = -14;
    tope.ratio.value = 4;
    const cadena = [filtro('peaking', 110, 1.1, 4), filtro('peaking', 215, 1.2, 3), filtro('highshelf', 3600, 0.7, -5), tope];
    for (let k = 1; k < cadena.length; k++) cadena[k - 1].connect(cadena[k]);
    tope.connect(ctx.destination);
    caja = cadena[0];
  }
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

function sonido(c: AudioContext, midi: number): AudioBuffer {
  let b = cuerdas.get(midi);
  if (!b) {
    const x = cuerda(midi, c.sampleRate);
    b = c.createBuffer(1, x.length, c.sampleRate);
    b.copyToChannel(x, 0);
    cuerdas.set(midi, b);
  }
  return b;
}

interface Voz { fuente: AudioBufferSourceNode; nivel: GainNode; en: number }

/** Una mano sobre las seis cuerdas: volver a pulsar una apaga lo que sonaba en ella. */
class Mano {
  private voces: (Voz | null)[] = [null, null, null, null, null, null];
  private todas = new Set<Voz>();
  readonly salida: GainNode;
  constructor(private c: AudioContext) {
    this.salida = c.createGain();
    this.salida.gain.value = 0.62;
    this.salida.connect(caja as AudioNode);
  }

  private apagar(cual: number, t: number) {
    this.voces[cual]?.nivel.gain.setTargetAtTime(0, t, 0.018);
    this.voces[cual] = null;
  }

  rasgar(notas: (number | null)[], t: number, { que = 'todas', fuerza = 1, haciaArriba = false, cambia = true }: { que?: 'todas' | 'bajo' | 'agudas'; fuerza?: number; haciaArriba?: boolean; cambia?: boolean } = {}) {
    if (cambia) for (let k = 0; k < 6; k++) this.apagar(k, t);
    const suenan = notas.flatMap((n, k) => (n === null ? [] : [{ n, k }]));
    const van = que === 'bajo' ? suenan.slice(0, 1) : que === 'agudas' ? suenan.slice(-3) : suenan;
    if (haciaArriba) van.reverse();
    van.forEach(({ n, k }, orden) => {
      const en = t + orden * (cambia ? 0.017 : 0.01);
      this.apagar(k, en);
      const fuente = this.c.createBufferSource();
      const nivel = this.c.createGain();
      fuente.buffer = sonido(this.c, n);
      nivel.gain.value = fuerza;
      fuente.connect(nivel).connect(this.salida);
      fuente.start(en);
      const v = { fuente, nivel, en };
      this.voces[k] = v;
      this.todas.add(v);
      fuente.onended = () => {
        nivel.disconnect();
        this.todas.delete(v);
      };
    });
  }

  /** Quita lo que aún no ha empezado y deja morir lo demás en un suspiro. */
  soltar() {
    const t = this.c.currentTime;
    this.salida.gain.setTargetAtTime(0, t, 0.04);
    for (const v of this.todas) v.fuente.stop(v.en > t ? undefined : t + 0.3);
    setTimeout(() => this.salida.disconnect(), 400);
  }
}

let suelta: Mano | null = null;

/** Un acorde suelto, al ponerlo o al tocarlo. */
export function sonarAcorde(acorde: string, cejilla = 0) {
  const notas = digitar(acorde, cejilla);
  if (notas.every((n) => n === null)) return;
  const c = encender();
  suelta ??= new Mano(c);
  suelta.rasgar(notas, c.currentTime + 0.01);
}

export interface Tocando {
  parar: () => void;
  ritmo: (r: number) => void;
}

/** Toca desde el golpe `desde`. Avisa de cada acorde justo cuando suena, y al acabar. */
export function tocarGuion(g: Guion, { desde = 0, ritmo = 1, cejilla = 0, alCambiar, alAcabar }: {
  desde?: number; ritmo?: number; cejilla?: number; alCambiar: (golpe: number) => void; alAcabar: () => void;
}): Tocando {
  const c = encender();
  const mano = new Mano(c);
  const notas = g.golpes.map((x) => digitar(x.acorde, cejilla));
  const toques = rasgueos(g).filter((r) => r.golpe >= desde);
  let r = ritmo;
  // El reloj: en qué momento cae cada pulso. Al cambiar de velocidad se vuelve a anclar.
  let ancla = { pulso: g.golpes[desde].en, t: c.currentTime + 0.12 };
  const cuando = (pulso: number) => ancla.t + (pulso - ancla.pulso) * g.segundos / r;
  let k = 0;
  let visto = desde - 1;
  let vivo = true;

  const parar = () => {
    if (!vivo) return;
    vivo = false;
    clearInterval(reloj);
    mano.soltar();
    dejarTurno(parar);
    alAcabar();
  };
  const paso = () => {
    // Con la pestaña detrás, el navegador llama una vez por segundo: se adelanta más.
    const hasta = c.currentTime + (document.hidden ? 1.6 : 0.2);
    for (; k < toques.length && cuando(toques[k].en) < hasta; k++) {
      const x = toques[k];
      mano.rasgar(notas[x.golpe], Math.max(c.currentTime, cuando(x.en)), { ...x, cambia: x.en === g.golpes[x.golpe].en });
    }
    let ahora = visto;
    while (ahora + 1 < g.golpes.length && cuando(g.golpes[ahora + 1].en) <= c.currentTime + 0.02) ahora++;
    if (ahora !== visto) alCambiar(visto = ahora);
    if (cuando(g.pulsos) < c.currentTime) parar();
  };
  const reloj = setInterval(paso, 30);
  tomarTurno(parar);
  paso();
  return {
    parar,
    ritmo: (n) => {
      // Lo ya apuntado (dos décimas) suena como estaba; lo demás, a la nueva velocidad.
      const t = Math.max(c.currentTime, ancla.t);
      ancla = { pulso: ancla.pulso + (t - ancla.t) * r / g.segundos, t };
      r = n;
    },
  };
}
