/** Añadir canciones: pegando, con una foto, con un enlace o de las fuentes que ya tenemos. */
import { Camera, Check, FilePlus, Pencil, Sparkles, X } from 'lucide-react';
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { almacen, apuntar, pedir, recordar, useAlmacen } from '../almacen';
import { type Entrega, recoger } from '../entrega';
import { useFuentes } from '../fuentes';
import { dato } from '../motor/cancion';
import { etiquetas, sugerirTags } from '../motor/catalogo';
import { buscarDoce, letraDeWord, type DeDoce } from '../motor/fuentes';
import { aplicarCorrecciones, type RespuestaIa } from '../motor/ia';
import { claveTitulo } from '../motor/titulos';
import { type Candidata, conCabecera, conTags, type Original, type Version, yaHay } from '../motor/traer';
import { avisar, avisarFallo, enlace, ir, useAjuste, useAncho } from '../navegar';
import { cambiar, type Donde, ElegirDonde, ListaCandidatas, meter } from './Importar';
import { Hoja } from './Hoja';
import { VerOriginal } from './Originales';
import { Cabecera, cuantas, Pestanas, Vacio } from './piezas';

const FuentesNavidad = lazy(() => import('./Villancicos').then((m) => ({ default: m.FuentesNavidad })));

export const versionDoce = (d: DeDoce, mayor = false): Version => ({
  nombre: mayor ? 'doceacordes' : `doceacordes: ${d.titulo}`,
  url: d.url, repetir: 'Bajarla otra vez',
  pedir: (otraVez) => pedir<{ content: string }>(`/api/doce/preview?id=${encodeURIComponent(d.id)}&meta=1${otraVez ? '&force=1' : ''}`).then((r) => ({ texto: r.content })),
});

export function Traer({ lista }: { lista: string }) {
  const { fuentes, cotejo, fallo } = useFuentes();
  const { cat } = useAlmacen();
  const parte = ['word', 'latex', 'doce', 'navidad'].includes(lista) ? lista : 'pegar';

  const word = useMemo((): Candidata[] => {
    if (!fuentes || !cotejo) return [];
    return fuentes.word.map((w): Candidata => ({
      id: w.id, titulo: w.titulo, autor: w.autor, letra: letraDeWord(cat, w), numero: w.posicion && !w.archivo ? w.posicion : null,
      sitio: w.posicion && w.letra ? `${w.letra} ${w.posicion}` : '', grupo: w.archivo ? w.archivo.replace(/\.docx$/, '') : w.seccion || 'Sin categoría',
      versiones: [
        { nombre: 'Word', texto: w.cho },
        ...(cotejo.word.get(w.id)?.como === 'falta' ? [...fuentes.latex.filter((x) => claveTitulo(x.titulo) === claveTitulo(w.titulo)).map((x): Version => ({ nombre: 'LaTeX', texto: x.cho, original: { texto: x.original } })), ...buscarDoce(fuentes.doce, w.titulo, w.autor, 3).map((d) => versionDoce(d))] : []),
      ],
      estado: 'revisar', avisos: w.avisos, situacion: cotejo.word.get(w.id) ?? { como: 'falta' }, archivar: w.id,
    }));
  }, [fuentes, cotejo, cat]);
  const latex = useMemo((): Candidata[] => {
    if (!fuentes || !cotejo) return [];
    return fuentes.latex.map((x): Candidata => ({
      id: x.id, titulo: x.titulo, autor: '', letra: cat.porLetra.has(x.letra) ? x.letra : '', numero: null, sitio: '', grupo: cat.porLetra.get(x.letra)?.nombre ?? x.carpeta,
      versiones: [{ nombre: 'LaTeX', texto: x.cho, original: { texto: x.original } }, ...(cotejo.latex.get(x.id)?.como === 'falta' ? buscarDoce(fuentes.doce, x.titulo, '', 3).map((d) => versionDoce(d)) : [])],
      estado: 'revisar', avisos: [], situacion: cotejo.latex.get(x.id) ?? { como: 'falta' }, archivar: `latex:${x.id}`,
    }));
  }, [fuentes, cotejo, cat]);
  const [letraDoce, setLetraDoce] = useAjuste('letraDoce', '');
  const doce = useMemo((): Candidata[] => {
    if (!fuentes || !cotejo) return [];
    return fuentes.doce.map((d): Candidata => {
      const fila = cotejo.doce.get(d.id);
      return { id: `doce${d.id}`, titulo: d.titulo, autor: d.autor, letra: letraDoce, numero: null, sitio: '', grupo: '', versiones: [versionDoce(d, true)], estado: 'revisar', avisos: [], situacion: fila ? { como: 'esta', fila } : { como: 'falta' } };
    });
  }, [fuentes, cotejo, letraDoce]);

  const faltan = (cs: Candidata[]) => cs.filter((c) => c.situacion.como === 'falta').length;
  const con = (n: string, k: number) => <>{n} <small style={{ minWidth: `${n === 'doceacordes' ? 4 : 2}ch` }}>{fuentes ? k : ''}</small></>;
  const cuenta = (n: string, cs: Candidata[]) => con(n, faltan(cs));
  const navidad = cotejo ? [...cotejo.villancicos.values(), ...cotejo.c2008.values()].filter((s) => s.como === 'falta').length : 0;
  return (
    <div className="pagina">
      <Cabecera seccion="traer">
        <Pestanas nombre="De dónde" valor={parte} cambiar={(v) => ir('traer', v === 'pegar' ? '' : v)}
          opciones={[['pegar', 'Pegar o foto'], ['word', cuenta('Word', word)], ['latex', cuenta('LaTeX', latex)], ['navidad', con('Villancicos', navidad)], ['doce', cuenta('doceacordes', doce)]]} />
      </Cabecera>
      <Suspense>{parte === 'pegar' ? <Pegar letra={lista.startsWith('en-') ? lista.slice(3) : ''} />
        : fallo && !fuentes ? <Vacio titulo="No he podido abrir la lista"><p>{fallo}</p></Vacio>
          : !fuentes ? <p className="cargando">Leyendo el Word, LaTeX y doceacordes…</p>
            : parte === 'word' ? <ListaCandidatas key="word" todas={word} nombre="el Word" />
              : parte === 'navidad' ? <FuentesNavidad /> : parte === 'latex' ? <ListaCandidatas key="latex" todas={latex} nombre="LaTeX" />
                : <ListaCandidatas key={`doce${letraDoce}`} todas={doce} nombre="doceacordes" siempre
                  alVer={(cs) => { if (almacen.modo === 'servidor' && !almacen.nube) void pedir('/api/doce/prefetch', { ids: cs.map((c) => c.id.slice(4)) }).catch(() => {}); }}
                  extra={<select aria-label="A qué categoría van" className="pildora" value={letraDoce} onChange={(e) => setLetraDoce(e.target.value)}><option value="">Categoría al añadir</option>{cat.categorias.map((c) => <option key={c.letra} value={c.letra}>A {c.nombre}</option>)}</select>} />}</Suspense>
    </div>
  );
}

// ── Pegar, foto o enlace ──

interface Previa {
  cho: string;
  meta: { title: string; artist: string; key: string; capo: number };
  notes: { level: string; msg: string }[];
}
interface Leida {
  title: string;
  text: string;
  category?: string;
  doubts?: string[];
  notes?: string | string[];
}
interface Pegada {
  texto: string;
  fotos: string[];
  /** Lo que dudó la IA al leer la foto, y la categoría que propone. */
  dudas: string[];
  categoria: string;
  /** Al venir de una foto, un título que se sabe aunque no esté en el texto. */
  titulo: string;
  /** De qué correo ha salido, si es de uno. */
  correo?: Entrega['correo'];
}
const dudasDe = (s: Leida) => [...(s.doubts ?? []), ...[s.notes ?? []].flat()].filter(Boolean);
const NADA: Pegada = { texto: '', fotos: [], dudas: [], categoria: '', titulo: '' };

/** Fotos de móvil a un tamaño que se lea bien y suba rápido. */
export async function encoger(f: File): Promise<File> {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return f;
  try {
    const b = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const k = Math.min(1, 2576 / Math.max(b.width, b.height), Math.sqrt(3.7e6 / (b.width * b.height)));
    const c = document.createElement('canvas');
    c.width = Math.round(b.width * k);
    c.height = Math.round(b.height * k);
    const x = c.getContext('2d') as CanvasRenderingContext2D;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(b, 0, 0, c.width, c.height);
    const j = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    return j ? new File([j], f.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : f;
  } catch {
    return f; // El servidor sabe abrir más formatos.
  }
}
export async function leerFotos(archivos: File[], solo: string[] = [], fondo = false): Promise<{ songs: Leida[]; ignored?: string[]; uploads?: string[] }> {
  const fd = new FormData();
  for (const f of await Promise.all(archivos.map(encoger))) fd.append('files', f);
  for (const s of solo) fd.append('only', s);
  if (fondo) fd.append('fondo', '1');
  return pedir('/api/song/read', fd);
}

function Pegar({ letra }: { letra: string }) {
  const { cat } = useAlmacen();
  const { fuentes } = useFuentes();
  const estrecho = useAncho() < 900;
  const [varias, setVarias] = useState<Pegada[]>(() => recordar<Pegada[]>('pegadas', [NADA]));
  const [i, setI] = useState(0);
  const p = varias[i] ?? NADA;
  // Leer una foto tarda, y mientras se puede escribir o cambiar de canción.
  const vivas = useRef({ varias, i });
  vivas.current = { varias, i };
  const [formato, setFormato] = useState('');
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [leyendo, setLeyendo] = useState('');
  const [encima, setEncima] = useState(false);
  const [cab, setCab] = useState<{ title?: string; artist?: string }>({});
  const [d, setD] = useState<Donde>({ letra: letra || recordar('letraNueva', ''), numero: null, sub: '', estado: 'revisar' });
  const [ver, setVer] = useState<'hoja' | 'texto' | 'original'>('hoja');
  const [ia, setIa] = useState<{ base: string; r: RespuestaIa; fuera: ReadonlySet<number>; fondo: boolean } | null>(null);
  const [pensando, setPensando] = useState(false);
  const [doce, setDoce] = useState<{ de: DeDoce; texto: string } | null>(null);
  // Las fotos de cada lectura, por si hay que volver a leerlas. Al recargar se pierden.
  const leidas = useRef(new Map<string, File[]>());
  const [segunda, setSegunda] = useState<ReadonlySet<string>>(new Set());
  const archivo = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const texto = useDeferredValue(p.texto);

  const cambia = (x: Partial<Pegada>) => setVarias((vs) => vs.map((v, k) => (k === vivas.current.i ? { ...v, ...x } : v)));
  useEffect(() => { apuntar('pegadas', varias); }, [varias]);
  useEffect(() => {
    setCab({});
    setIa(null);
    setDoce(null);
    setVer('hoja');
    const c = cat.categorias.find((x) => x.titulo === p.categoria || (p.categoria && x.titulo.includes(p.categoria)));
    if (c && !letra) setD((y) => ({ ...y, letra: c.letra, numero: null }));
    // Al cambiar de canción, no con cada letra.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [i, varias.length, p.categoria]);

  useEffect(() => {
    setIa(null);
    if (!texto.trim()) return setPrevia(null);
    if (/^\s*https?:\/\/\S+\s*$/.test(texto)) return;
    let vale = true;
    const t = setTimeout(() => {
      pedir<Previa>('/api/song/import/preview', { text: texto, ...(formato ? { format: formato } : {}) }).then((r) => vale && setPrevia(r), (e: Error) => vale && avisarFallo(e));
    }, 250);
    return () => { vale = false; clearTimeout(t); };
  }, [texto, formato]);

  const entran = (r: { songs: Leida[]; ignored?: string[]; uploads?: string[] }, correo = p.correo) => {
    if (!r.songs.length) return avisar(`No he encontrado ninguna canción${r.ignored?.length ? `: ${r.ignored.join('; ')}` : ''}.`, undefined, true);
    const nuevas = r.songs.map((s): Pegada => ({ texto: s.text, titulo: s.title, categoria: s.category ?? '', fotos: r.uploads ?? [], dudas: dudasDe(s), correo }));
    const quedan = vivas.current.varias.filter((v) => v.texto.trim() && !/^\s*https?:\/\/\S+\s*$/.test(v.texto));
    setVarias([...quedan, ...nuevas]);
    setI(quedan.length);
    if (nuevas.length > 1) avisar(`He leído ${cuantas(nuevas.length)}.`);
  };
  const conArchivos = async (fs: File[], correo?: Pegada['correo']) => {
    const vale = fs.filter((f) => /^image\/|pdf$/.test(f.type) || /\.(pdf|heic|jpe?g|png|webp)$/i.test(f.name));
    const textos = fs.filter((f) => /\.(cho|chopro|chordpro|crd|pro|txt|tex)$/i.test(f.name));
    if (textos.length) {
      const nuevas = await Promise.all(textos.map(async (f): Promise<Pegada> => ({ ...NADA, texto: await f.text(), correo })));
      const quedan = vivas.current.varias.filter((v) => v.texto.trim());
      setVarias([...quedan, ...nuevas]);
      setI(quedan.length);
    }
    if (!vale.length) return textos.length ? undefined : avisar('Vale una foto, un PDF o un archivo de texto.', undefined, true);
    if (!almacen.ia) return avisar('Para leer fotos hace falta la IA, y aquí no está puesta.', undefined, true);
    if (vale.length > 6) return avisar('Como mucho, seis páginas de una vez.', undefined, true);
    setLeyendo(vale.length === 1 ? 'Leyendo la foto…' : `Leyendo ${vale.length} páginas…`);
    try {
      const r = await leerFotos(vale);
      if (r.uploads?.length) leidas.current.set(r.uploads.join(), vale);
      entran(r, correo);
    } catch (e) {
      avisarFallo(e);
    } finally {
      setLeyendo('');
    }
  };
  /** La misma foto con el mejor modelo, y cambia solo esta canción. */
  const releer = async () => {
    const fotos = leidas.current.get(p.fotos.join());
    if (!fotos) return;
    const antes = p;
    const donde = i;
    const pon = (x: Pegada) => setVarias((vs) => vs.map((v, k) => (k === donde && v.fotos.join() === antes.fotos.join() ? x : v)));
    setLeyendo('Leyéndola a fondo…');
    try {
      const r = await leerFotos(fotos, [], true);
      const s = r.songs.length === 1 ? r.songs[0] : r.songs.find((x) => claveTitulo(x.title) === claveTitulo(antes.titulo));
      if (!s) return avisar('Esta vez no la he encontrado. Se queda como estaba.', undefined, true);
      setSegunda((x) => new Set(x).add(antes.fotos.join() + s.title));
      pon({ ...antes, texto: s.text, titulo: s.title, dudas: dudasDe(s) });
      avisar('Leída otra vez.', { titulo: 'Volver a la de antes', hacer: () => pon(antes) });
    } catch (e) {
      avisarFallo(e);
    } finally {
      setLeyendo('');
    }
  };
  const conEnlace = async (url: string) => {
    setLeyendo('Mirando el enlace…');
    try {
      const r = await pedir<{ kind: string; id?: string; text?: string; warn?: string; songs?: Leida[]; ignored?: string[]; uploads?: string[] }>('/api/song/fetch-url', { url });
      if (r.kind === 'doce') {
        const x = await pedir<{ content: string }>(`/api/doce/preview?id=${r.id}&meta=1`);
        cambia({ texto: x.content });
      } else if (r.kind === 'text') {
        cambia({ texto: r.text ?? '' });
        if (r.warn) avisar(r.warn);
      } else entran({ songs: r.songs ?? [], ignored: r.ignored, uploads: r.uploads });
    } catch (e) {
      avisarFallo(e);
    } finally {
      setLeyendo('');
    }
  };
  // Un correo del Buzón, o algo compartido: su texto, y si trae fotos, archivos o un enlace, lo que digan.
  const traer = () => {
    const e = recoger();
    if (!e) return;
    const quedan = vivas.current.varias.filter((v) => v.texto.trim());
    // Con un archivo que se puede leer, dos líneas de saludo no son la canción.
    const deTexto = e.archivos.some((f) => f.type === 'text/plain');
    const texto = e.archivos.length && (almacen.ia || deTexto) && e.texto.split('\n').length < 6 ? '' : e.texto;
    vivas.current = { varias: [...quedan, { ...NADA, texto, correo: e.correo }], i: quedan.length };
    setVarias(vivas.current.varias);
    setI(quedan.length);
    const url = /^\s*(https?:\/\/\S+)\s*$/.exec(texto)?.[1];
    if (e.archivos.length) void conArchivos(e.archivos, e.correo);
    else if (url) void conEnlace(url);
  };
  // Al llegar, y si ya se estaba aquí cuando se abre un archivo con la app.
  const alTraer = useRef(traer);
  alTraer.current = traer;
  useEffect(() => {
    const f = () => alTraer.current();
    f();
    addEventListener('entrega', f);
    return () => removeEventListener('entrega', f);
  }, []);
  const escribe = (t: string) => {
    cambia({ texto: t });
    const url = /^\s*(https?:\/\/\S+)\s*$/.exec(t)?.[1];
    if (url && Math.abs(t.length - p.texto.length) > 8) void conEnlace(url);
  };

  const corregido = ia ? aplicarCorrecciones(ia.base, ia.r.edits.filter((_, k) => !ia.fuera.has(k))) : (previa?.cho ?? '');
  const titulo = cab.title ?? ((dato(corregido, 'title') || p.titulo));
  const autor = cab.artist ?? dato(corregido, 'artist');
  const cho = conCabecera(doce?.texto ?? corregido, { title: titulo, artist: doce && cab.artist === undefined ? dato(doce.texto, 'artist') : autor });
  const repe = titulo ? yaHay(cat, titulo, claveTitulo) : undefined;
  const candidatas = useMemo(() => (fuentes && titulo ? buscarDoce(fuentes.doce, titulo, autor, 3) : []), [fuentes, titulo, autor]);
  const original: Original = { texto: p.texto, fotos: p.fotos };
  const listo = !!titulo.trim() && !!d.letra && !leyendo;
  const sugeridas = useMemo(() => (titulo && d.letra ? sugerirTags(etiquetas(cat), titulo, d.letra, cho, 5) : []), [titulo, d.letra, cat, cho]);
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());

  const corregir = (fondo = false) => {
    if (!previa) return;
    const base = previa.cho;
    setPensando(true);
    pedir<RespuestaIa>('/api/song/ai-correct', { cho: base, text: p.texto, notes: previa.notes.map((n) => n.msg), categories: true, fondo }).then((r) => {
      setIa({ base, r, fuera: new Set(), fondo });
      setCab((c) => ({ title: c.title ?? r.meta.title, artist: c.artist ?? r.meta.artist }));
      const c = cat.categorias.find((x) => x.titulo === r.meta.category);
      if (c && !d.letra) setD((y) => ({ ...y, letra: c.letra }));
    }, avisarFallo).finally(() => setPensando(false));
  };
  // «Corregir sola lo que pegues»: una vez por canción, cuando ya está convertida.
  const vista = useRef('');
  useEffect(() => {
    if (!almacen.ia || !previa || ia || pensando || p.texto.length < 80 || vista.current === p.texto) return;
    const t = setTimeout(() => {
      pedir<{ auto: boolean }>('/api/ai/status').then((r) => {
        if (!r.auto || vista.current === p.texto) return;
        vista.current = p.texto;
        corregir();
      }, () => {});
    }, 900);
    return () => clearTimeout(t);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [previa]);
  const anade = (abrir: boolean) => {
    apuntar('letraNueva', d.letra);
    let t = cho || conCabecera('', { title: titulo, artist: autor });
    if (tags.size) t = conTags(t, tags);
    const paths = meter([{ ...d, texto: t, empuja: d.numero !== null, original: p.texto ? original : undefined }], abrir);
    if (paths.length) acaba(abrir);
  };
  const acaba = (abrir: boolean) => {
    const quedan = varias.filter((_, k) => k !== i);
    // De un correo con varias canciones, cuando esté la última.
    const c = p.correo;
    if (c && !quedan.some((v) => v.correo?.id === c.id)) void pedir(`/api/correo/${c.uid}/hecho`, { id: c.id, hecho: true }).catch(() => {});
    // Al abrir la canción esta pantalla se va: que no vuelva lo ya añadido.
    apuntar('pegadas', quedan.length ? quedan : [NADA]);
    setVarias(quedan.length ? quedan : [NADA]);
    setI(Math.min(i, Math.max(0, quedan.length - 1)));
    setD((x) => ({ ...x, numero: null }));
    setCab({});
    setTags(new Set());
    if (!abrir) area.current?.focus();
  };

  const vistas: [typeof ver, string][] = [['hoja', 'Hoja'], ['texto', 'ChordPro']];
  if (p.fotos.length) vistas.push(['original', 'Original']);
  return (
    <div className={`traer-dos pegar${encima ? ' recibe' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) { e.preventDefault(); setEncima(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setEncima(false); }}
      onDrop={(e) => {
        setEncima(false);
        const fs = [...e.dataTransfer.files];
        const url = e.dataTransfer.getData('text/uri-list');
        if (!fs.length && !url) return;
        e.preventDefault();
        if (fs.length) void conArchivos(fs);
        else void conEnlace(url);
      }}>
      <div className="traer-lista pegar-izq">
        {varias.length > 1 && <div className="pildoras" role="group" aria-label="Canciones leídas">{varias.map((v, k) => <button type="button" key={k} className="pildora" aria-pressed={k === i} onClick={() => setI(k)}>{v.titulo || v.texto.trim().split('\n')[0].slice(0, 30) || 'Sin título'}</button>)}</div>}
        <textarea ref={area} className="pegar-texto" value={p.texto} spellCheck={false} autoFocus={!estrecho} aria-label="La canción"
          placeholder={'Pega una canción o un enlace.\n\nVale con los acordes encima de la letra, en ChordPro o la letra sola. También puedes soltar aquí una foto, un PDF o un archivo.'}
          onChange={(e) => escribe(e.target.value)}
          onPaste={(e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); void conArchivos(fs); } }} />
        <div className="fila-mandos">
          <button type="button" onClick={() => archivo.current?.click()} disabled={!!leyendo}><Camera size={18} />{leyendo || 'Foto o PDF'}</button>
          <input ref={archivo} type="file" hidden multiple accept="image/*,application/pdf,.cho,.chopro,.chordpro,.crd,.pro,.txt" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void conArchivos(fs); }} />
          {leidas.current.has(p.fotos.join()) && !segunda.has(p.fotos.join() + p.titulo) && <button type="button" disabled={!!leyendo} title="Con el mejor modelo: tarda más y cuesta el doble" onClick={() => void releer()}><Sparkles size={17} />Leerla más a fondo</button>}
          {p.texto && <select aria-label="Cómo está escrita" value={formato} onChange={(e) => setFormato(e.target.value)}><option value="">Detectar el formato</option><option value="chords_above">Acordes encima</option><option value="chordpro">ChordPro</option><option value="lyrics">Solo letra</option></select>}
          {(p.texto || varias.length > 1) && <button type="button" onClick={() => { const q = varias.filter((_, k) => k !== i); const antes = varias; setVarias(q.length ? q : [NADA]); setI(0); avisar('Quitada.', { titulo: 'Deshacer', hacer: () => setVarias(antes) }); }}><X size={17} />Quitar</button>}
        </div>
      </div>
      <article className="candidata">
        <div className="fila-campos">
          <label><span>Título</span><input value={titulo} placeholder="Cómo se llama" onChange={(e) => setCab({ ...cab, title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && listo) anade(true); }} /></label>
          <label><span>Autor</span><input value={autor} onChange={(e) => setCab({ ...cab, artist: e.target.value })} /></label>
        </div>
        {repe && <p className="aviso-linea">Ya hay una «{repe.titulo}» en {repe.categoria.nombre}.<a className="boton" href={enlace('cancion', repe.path.replace(/^songs\//, ''))}>Verla</a>{p.texto.trim() && <button type="button" disabled={!!leyendo || !cho.trim()} title="Conserva su número, sus etiquetas, sus enlaces y sus repertorios" onClick={() => { if (cambiar(repe, cho, d.estado, original)) acaba(false); }}>Cambiarla por esta</button>}</p>}
        {candidatas.length > 0 && p.texto && (
          <div className="pildoras" role="group" aria-label="Versión">
            <button type="button" className="pildora" aria-pressed={!doce} onClick={() => setDoce(null)}>La pegada</button>
            {candidatas.map((x) => <button type="button" key={x.id} className="pildora" aria-pressed={doce?.de === x} onClick={() => versionDoce(x).pedir?.().then((r) => setDoce({ de: x, texto: r.texto }), avisarFallo)}>doceacordes: {x.titulo}</button>)}
          </div>
        )}
        {[...p.dudas, ...(previa?.notes ?? []).filter((n) => n.level !== 'info').map((n) => n.msg)].length > 0 && !doce && <ul className="avisos-lista nota">{[...p.dudas, ...(previa?.notes ?? []).filter((n) => n.level !== 'info').map((n) => n.msg)].map((x) => <li key={x}>{x}</li>)}</ul>}
        {ia && !doce && (
          <details className="correcciones" open><summary>{ia.r.edits.length ? `La IA ha cambiado ${cuantas(ia.r.edits.length, 'cosa', 'cosas')}` : 'La IA no ha encontrado nada que cambiar'}</summary>
            <ul>{ia.r.edits.map((x, k) => <li key={k}><button type="button" aria-pressed={!ia.fuera.has(k)} onClick={() => { const f = new Set(ia.fuera); if (!f.delete(k)) f.add(k); setIa({ ...ia, fuera: f }); }}>{x.why}</button></li>)}</ul></details>
        )}
        {cho.trim() && p.texto.trim() ? (
          <>
            <div className="barra-panel"><Pestanas nombre="Ver" valor={ver} cambiar={setVer} opciones={vistas} />
              {almacen.ia && !doce && !ia?.fondo && <button type="button" disabled={pensando || !previa} title={ia ? 'Con el mejor modelo: tarda más y cuesta el doble' : undefined} onClick={() => corregir(!!ia)}><Sparkles size={17} />{pensando ? 'Repasando…' : ia ? 'Repasar más a fondo' : 'Corregir con IA'}</button>}</div>
            <div className="candidata-ver">{ver === 'texto' ? <pre>{cho}</pre> : ver === 'original' ? <VerOriginal o={original} /> : <Hoja texto={cho} />}</div>
          </>
        ) : !estrecho && <div className="candidata-ver vacia"><p>{leyendo || 'Aquí la verás como sale en la app. Si solo pones el título, empieza en blanco.'}</p></div>}
        <footer>
          <ElegirDonde v={d} cambiar={(x) => setD({ ...d, ...x })} />
          {sugeridas.length > 0 && <div className="pildoras" role="group" aria-label="Etiquetas que le pueden ir bien">{sugeridas.map((e) => <button type="button" key={e.slug} className="pildora" aria-pressed={tags.has(e.slug)} onClick={() => { const s = new Set(tags); if (!s.delete(e.slug)) s.add(e.slug); setTags(s); }}>{e.label}</button>)}</div>}
          <div className="fila-mandos">
            <button type="button" className="principal" disabled={!listo} onClick={() => anade(true)}>{p.texto.trim() ? <Pencil size={17} /> : <FilePlus size={17} />}{p.texto.trim() ? 'Añadir y editar' : 'Empezar en blanco'}</button>
            {p.texto.trim() && <button type="button" disabled={!listo} onClick={() => anade(false)}><Check size={18} />Añadir y seguir con otra</button>}
          </div>
        </footer>
      </article>
    </div>
  );
}
