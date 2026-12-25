/** Escribir una partitura: con el teclado, en ABC o desde un MusicXML. Se ve y se oye. */
import { Delete, FileUp, Play, Square, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { pedir } from '../almacen';
import { mesa, useMesa } from '../estado';
import { clasificar, dato } from '../motor/cancion';
import {
  alGuardar, barra, cargarAbcjs, EJEMPLOS, etiquetaDe, hayMusica, INSTRUMENTOS, instrumentoDe, leerPartituras, normalizar, ponerPartitura, quitarPartitura, quitarUltima, revisarTono, type Sitio, SITIOS, suena, tocar, tonoAbc, transportarAbc,
} from '../motor/partituras';
import { avisar, avisarFallo, useAjuste } from '../navegar';
import { Dialogo } from './piezas';

const FIGURAS: [number, string][] = [[1 / 16, 'Semicorchea'], [1 / 8, 'Corchea'], [1 / 4, 'Negra'], [3 / 8, 'Con puntillo'], [1 / 2, 'Blanca'], [1, 'Redonda']];
const NOMBRES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];

let audio: AudioContext | null = null;
const contexto = () => {
  audio ??= new AudioContext();
  void audio.resume();
  return audio;
};
function nota(ctx: AudioContext, midi: number, on: number, dura: number, vol = 0.25) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  g.gain.setValueAtTime(0, on);
  g.gain.linearRampToValueAtTime(vol, on + 0.015);
  g.gain.setValueAtTime(vol, on + dura * 0.7);
  g.gain.linearRampToValueAtTime(0, on + dura);
  o.connect(g).connect(ctx.destination);
  o.start(on);
  o.stop(on + dura + 0.02);
  return o;
}

interface Parte {
  id: string;
  name: string;
  measures: number;
  transpose?: number;
}

export function Partitura({ cual, linea, cerrar }: { cual: number | null; linea: number; cerrar: () => void }) {
  const { texto } = useMesa();
  const vieja = cual === null ? null : (leerPartituras(texto)[cual] ?? null);
  const tono = dato(texto, 'key');
  const cejilla = Number.parseInt(dato(texto, 'capo'), 10) || 0;
  const [inst, setInst] = useState(vieja?.instrumento || 'Violín');
  const [sitio, setSitio] = useState<Sitio>(vieja ? 'igual' : linea > 0 && clasificar(texto.split('\n')).slice(0, linea).some((t) => t.tipo === 'letra') ? 'puente' : 'intro');
  const [nombre, setNombre] = useState(vieja && !SITIOS.some(([, n]) => n === vieja.sitio) ? vieja.sitio : '');
  const [verso, setVerso] = useState(linea);
  const [abc, setAbc] = useState(vieja?.abc ?? `X:1\nM:4/4\nL:1/8\nK:${tonoAbc(tono)}\n`);
  const [figura, setFigura] = useState(1 / 4);
  const [octava, setOctava] = useState(0);
  const [sonando, setSonando] = useState(false);
  const [transporte, setTransporte] = useState(0);
  const [lento, setLento] = useAjuste('lento', false);
  const [suenaYa, setSuenaYa] = useState(false);
  const [xml, setXml] = useState<{ file: File; partes: Parte[]; parte: string; de: number; a: number } | null>(null);
  const [fallo, setFallo] = useState('');
  const papel = useRef<HTMLDivElement>(null);
  const nodos = useRef<OscillatorNode[]>([]);
  const reloj = useRef(0);
  const archivo = useRef<HTMLInputElement>(null);

  const versos = useMemo(() => {
    const l = texto.split('\n');
    return clasificar(l).flatMap((t, i) => (t.tipo === 'letra' ? [[i, l[i].replace(/\[[^\]]*\]|<\/?[iub]>/g, '').trim().slice(0, 60)] as const] : []));
  }, [texto]);

  useEffect(() => {
    let vale = true;
    void cargarAbcjs().then((A) => {
      if (!vale || !papel.current) return;
      const w = papel.current.clientWidth;
      A.renderAbc(papel.current, hayMusica(abc) ? normalizar(abc, tono) : 'X:1\nK:C\n', { responsive: 'resize', staffwidth: Math.max(300, w - 40), wrap: { minSpacing: 1.8, maxSpacing: 2.7, preferredMeasuresPerLine: w < 480 ? 2 : w < 800 ? 3 : 4 }, add_classes: true });
    });
    return () => { vale = false; };
  }, [abc, tono]);

  const parar = () => {
    for (const o of nodos.current) {
      try {
        o.stop();
      } catch { /* ya había acabado */ }
    }
    nodos.current = [];
    clearTimeout(reloj.current);
    setSuenaYa(false);
  };
  useEffect(() => parar, []);
  const escuchar = async () => {
    if (suenaYa) return parar();
    const ctx = contexto();
    const A = await cargarAbcjs();
    const t = normalizar(abc, tono);
    const tune = A.renderAbc(document.createElement('div'), t)[0] as unknown as { setUpAudio: (o: object) => { tempo?: number; tracks?: { cmd: string; pitch?: number; start: number; duration: number }[][] } };
    const a = tune?.setUpAudio(/^Q:/m.test(t) ? {} : { qpm: 90 });
    const redonda = (240 / (a?.tempo || 90)) * (lento ? 1.6 : 1);
    const t0 = ctx.currentTime + 0.08;
    let fin = 0;
    nodos.current = (a?.tracks ?? []).flat().flatMap((e) => {
      if (e.cmd !== 'note' || e.pitch === undefined) return [];
      const d = Math.max(0.06, e.duration * redonda * 0.92);
      fin = Math.max(fin, e.start * redonda + d);
      return [nota(ctx, e.pitch, t0 + e.start * redonda, d)];
    });
    if (!nodos.current.length) return;
    setSuenaYa(true);
    reloj.current = window.setTimeout(parar, fin * 1000 + 250);
  };

  const importar = async (file: File, pide?: { parte: string; de: number; a: number }) => {
    const fd = new FormData();
    fd.append('file', file);
    if (pide) for (const [k, v] of [['part', pide.parte], ['first', String(pide.de)], ['last', String(pide.a)]]) fd.append(k, v);
    try {
      const r = await pedir<{ parts: Parte[]; part: string; first: number; last: number; abc: string }>('/api/abc/musicxml', fd);
      const p = r.parts.find((x) => x.id === r.part);
      setXml({ file, partes: r.parts, parte: r.part, de: r.first, a: r.last });
      setAbc(r.abc);
      setFallo('');
      if (p && (!pide || pide.parte !== xml?.parte)) setInst(instrumentoDe(p.name));
      setTransporte(p?.transpose ?? 0);
      setSonando(suena(r.abc, tono, cejilla, p?.transpose ?? 0));
    } catch (e) {
      setFallo((e as Error).message);
    }
  };

  const mueve = alGuardar(sonando, cejilla, transporte);
  const rev = hayMusica(abc) && !mueve ? revisarTono(abc, tono, cejilla, texto) : null;
  const mover = (n: number) => transportarAbc(abc, n).then(setAbc, avisarFallo);
  const guardar = async () => {
    if (!hayMusica(abc)) return setFallo('Todavía no hay ninguna nota.');
    try {
      const limpio = await transportarAbc(normalizar(abc, tono), mueve);
      const donde = nombre.trim() || (sitio === 'igual' ? (vieja?.sitio ?? '') : (SITIOS.find(([s]) => s === sitio)?.[1] ?? ''));
      mesa.reemplazar(ponerPartitura(mesa.texto, etiquetaDe(inst, donde), limpio.trimEnd(), sitio, verso, vieja));
      cerrar();
    } catch (e) {
      avisarFallo(e);
    }
  };
  const blancas = Array.from({ length: 24 }, (_, i) => 60 + 12 * octava + i).filter((m) => ![1, 3, 6, 8, 10].includes(m % 12));
  const tecla = (m: number) => {
    setAbc((x) => tocar(x, m, figura));
    const ctx = contexto();
    nota(ctx, m, ctx.currentTime, 0.4);
  };
  return (
    <Dialogo titulo={vieja ? 'Partitura' : 'Partitura nueva'} cerrar={cerrar} ancho={860} clase="alto" pie={<>
      {vieja && <button type="button" className="peligro" onClick={() => { mesa.reemplazar(quitarPartitura(mesa.texto, vieja)); cerrar(); avisar('Partitura quitada.', { titulo: 'Deshacer', hacer: mesa.deshacer }); }}><Trash2 size={17} />Quitar</button>}
      <span className="hueco-flex" />
      <button type="button" className="principal" onClick={guardar}>{vieja ? 'Guardar' : 'Ponerla'}</button>
    </>}>
      <div className="partitura-form">
        <div className="fila-campos">
          <label><span>Instrumento</span><input list="instrumentos" value={inst} onChange={(e) => setInst(e.target.value)} /><datalist id="instrumentos">{INSTRUMENTOS.map((i) => <option key={i} value={i} />)}</datalist></label>
          <label><span>Dónde va</span><select value={sitio} onChange={(e) => setSitio(e.target.value as Sitio)}>{vieja && <option value="igual">Donde está</option>}{SITIOS.map(([s, n, d]) => <option key={s} value={s}>{n}. {d}</option>)}</select></label>
          <label><span>Nombre</span><input value={nombre} placeholder={sitio === 'igual' ? vieja?.sitio : SITIOS.find(([s]) => s === sitio)?.[1]} onChange={(e) => setNombre(e.target.value)} /></label>
          {sitio === 'puente' && <label className="entero"><span>Antes del verso</span><select value={versos.find(([i]) => i >= verso)?.[0] ?? versos.at(-1)?.[0]} onChange={(e) => setVerso(Number(e.target.value))}>{versos.map(([i, t]) => <option key={i} value={i}>{t}</option>)}</select></label>}
        </div>
        <div className="papel" ref={papel} />
        <div className="fila-mandos">
          <button type="button" onClick={escuchar}>{suenaYa ? <Square size={17} /> : <Play size={17} />}{suenaYa ? 'Parar' : 'Escuchar'}</button>
          <button type="button" aria-pressed={lento} onClick={() => { parar(); setLento(!lento); }}>Despacio</button>
          <button type="button" onClick={() => mover(-1)}>Bajar medio tono</button><button type="button" onClick={() => mover(1)}>Subir medio tono</button>
          <button type="button" onClick={() => archivo.current?.click()}><FileUp size={17} />Traer un MusicXML</button>
          <input ref={archivo} type="file" hidden accept=".musicxml,.xml,.mxl" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importar(f); }} />
        </div>
        {xml && (
          <div className="fila-campos">
            <label><span>Parte</span><select value={xml.parte} onChange={(e) => { const p = xml.partes.find((x) => x.id === e.target.value); void importar(xml.file, { parte: e.target.value, de: 1, a: p?.measures ?? 1 }); }}>{xml.partes.map((p) => <option key={p.id} value={p.id}>{p.name || p.id}</option>)}</select></label>
            {(['de', 'a'] as const).map((k) => <label key={k}><span>{k === 'de' ? 'Del compás' : 'Al compás'}</span><input key={xml[k]} inputMode="numeric" defaultValue={xml[k]} onBlur={(e) => { const n = Number.parseInt(e.target.value, 10); if (n && n !== xml[k]) void importar(xml.file, { ...xml, [k]: n }); }} /></label>)}
          </div>
        )}
        {(cejilla > 0 || transporte !== 0) && (
          <div className="fila-campos">
            {cejilla > 0 && <label><span>Está escrita en</span><select value={sonando ? 's' : 'a'} onChange={(e) => setSonando(e.target.value === 's')}><option value="a">El tono de los acordes</option><option value="s">Lo que suena con cejilla {cejilla}</option></select></label>}
            <label><span>El instrumento</span><select value={transporte} onChange={(e) => setTransporte(Number(e.target.value))}>{[...new Set([0, -2, -9, transporte])].map((n) => <option key={n} value={n}>{n === 0 ? 'Suena como se escribe' : n === -2 ? 'En Si♭ (trompeta, clarinete)' : n === -9 ? 'En Mi♭ (saxo alto)' : `Suena ${Math.abs(n)} semitonos ${n < 0 ? 'más abajo' : 'más arriba'}`}</option>)}</select></label>
          </div>
        )}
        {mueve !== 0 && <p className="nota">Al guardarla se {mueve > 0 ? 'sube' : 'baja'} {Math.abs(mueve)} {Math.abs(mueve) === 1 ? 'semitono' : 'semitonos'}, al tono de los acordes. La app la pone en lo que suena.</p>}
        {rev && !rev.bien && <p className="aviso-linea">{rev.texto}{rev.arreglo !== 0 && <button type="button" onClick={() => mover(rev.arreglo)}>Arreglarlo</button>}</p>}
        {fallo && <p className="malo-texto">{fallo}</p>}
        <div className="fila-mandos figuras">
          {FIGURAS.map(([v, n]) => <button type="button" key={n} aria-pressed={figura === v} onClick={() => setFigura(v)}>{n}</button>)}
          <button type="button" onClick={() => setAbc((x) => tocar(x, null, figura))}>Silencio</button>
          <button type="button" onClick={() => setAbc(barra)}>Barra</button>
          <button type="button" className="icono" aria-label="Quitar la última" onClick={() => setAbc(quitarUltima)}><Delete size={18} /></button>
          <span className="hueco-flex" />
          <button type="button" disabled={octava < 0} onClick={() => setOctava(octava - 1)}>Más grave</button><button type="button" disabled={octava > 0} onClick={() => setOctava(octava + 1)}>Más agudo</button>
        </div>
        <div className="piano">
          {blancas.map((m) => (
            <span key={m}><button type="button" className="blanca" onClick={() => tecla(m)}>{NOMBRES[m % 12]}</button>
              {![4, 11].includes(m % 12) && <button type="button" className="negra" aria-label={NOMBRES[(m + 1) % 12]} onClick={() => tecla(m + 1)} />}</span>
          ))}
        </div>
        <details><summary>Escribirla en ABC</summary>
          <textarea value={abc} rows={8} spellCheck={false} aria-label="ABC" onChange={(e) => setAbc(e.target.value)} />
          <div className="pildoras">{EJEMPLOS.map(([n, x]) => <button type="button" key={n} className="pildora" onClick={() => setAbc(x)}>{n}</button>)}</div>
        </details>
      </div>
    </Dialogo>
  );
}
