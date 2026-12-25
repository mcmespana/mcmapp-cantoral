import { ArrowUp, ExternalLink, Play, Plus, Tag, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { almacen, useAlmacen } from '../almacen';
import { mesa, useMesa } from '../estado';
import { aIngles, mostrar, type Notacion } from '../motor/acordes';
import { leerDatos, ponerDato } from '../motor/cancion';
import { etiquetar, etiquetas, type Fila, NAVIDAD, sugerirTags, tambienEn } from '../motor/catalogo';
import { adivinar, type Enlace, incrustar, leerEnlaces, type TipoEnlace, TIPOS, valorEnlace } from '../motor/enlaces';
import { Buscador, repertorios } from '../motor/repertorios';
import { avisar, enlace, hacer, useAjuste } from '../navegar';
import { MenuNavidad, PanelEtiquetas } from './Acciones';
import { Menu, Opcion } from './piezas';

const CAMPOS: [string, string, string?][] = [
  ['title', 'Título'], ['artist', 'Autor o intérprete'], ['composer', 'Compositor'], ['key', 'Tono', 'SOL, lam…'], ['capo', 'Cejilla', '0'],
  ['duration', 'Duración', '3:30'], ['ritmo', 'Ritmo', '4x4'], ['album', 'Álbum'], ['tiempo', 'Tiempo litúrgico'], ['fuente', 'Fuente'], ['comentario', 'Comentario'],
];
const CORTOS = new Set(['key', 'capo', 'duration', 'ritmo']);

export function Ficha({ fila, cerrar, flota }: { fila: Fila; cerrar: () => void; flota: boolean }) {
  const { cat, actual } = useAlmacen();
  const { texto, apertura } = useMesa();
  const datos = useMemo(() => leerDatos(texto), [texto]);
  const [notacion] = useAjuste<Notacion>('notacion', 'ES');
  const visto = (n: string) => (n === 'key' ? mostrar(datos.key?.[0] ?? '', notacion) : datos[n]?.[0] ?? '');
  const id = useId();
  const poner = (n: string, v: string[]) => mesa.cambiar(ponerDato(mesa.texto, n, v));
  useEffect(() => {
    if (!flota) return;
    const t = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target as Element).closest('.menu,dialog') && cerrar();
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, [cerrar, flota]);
  const todas = useMemo(() => etiquetas(cat), [cat]);
  const de = useMemo(() => new Map(todas.flatMap((e) => [e.slug, ...e.alias].map((s) => [s, e] as const))), [todas]);
  const sugeridas = useMemo(() => sugerirTags(todas, fila.titulo, fila.letra, fila.texto, 4).filter((e) => !fila.tags.some((t) => de.get(t) === e)), [todas, fila, de]);
  const enPacks = useMemo(() => {
    const b = new Buscador(cat);
    return repertorios(actual).filter((p) => !p.listado && p.items.some((i) => b.fila(i)?.path === fila.path));
  }, [cat, actual, fila.path]);
  const etiqueta = (s: string, pon: boolean) => almacen.aplicar(etiquetar(almacen.cat, [fila.path], pon ? [s] : [], pon ? [] : [s]));
  const nav = cat.porClave.get(NAVIDAD);
  const enNav = fila.categoria === nav ? fila.sub : fila.tambien.find((t) => t.categoria === NAVIDAD)?.sub;
  return (
    <aside className={flota ? 'ficha flota' : 'ficha'} aria-label="Datos de la canción">
      <header><h2>Datos</h2><button type="button" className="icono" aria-label="Cerrar" onClick={cerrar}><X size={20} /></button></header>
      <div className="campos">
        <div className="entero">
          <span>Etiquetas</span>
          <div className="pildoras">
            {fila.tags.map((t) => <span key={t} className="pildora puesta"><a href={enlace('etiquetas', de.get(t)?.slug ?? t)}>{de.get(t)?.emoji} {de.get(t)?.label ?? t}</a><button type="button" aria-label={`Quitar ${de.get(t)?.label ?? t}`} onClick={() => etiqueta(t, false)}><X size={14} /></button></span>)}
            <Menu clase="pildora" etiqueta="Poner etiquetas" ancho={300} boton={<><Tag size={14} />Poner</>}>{() => <PanelEtiquetas paths={[fila.path]} />}</Menu>
          </div>
          {sugeridas.length > 0 && <div className="pildoras sugeridas">{sugeridas.map((e) => <button type="button" key={e.slug} className="pildora" title="Le puede ir bien" onClick={() => etiqueta(e.slug, true)}><Plus size={14} />{e.label}</button>)}</div>}
        </div>
        {CAMPOS.map(([n, nombre, ej]) => (
          <label key={n} className={CORTOS.has(n) ? 'corto' : undefined}>
            <span>{nombre}</span>
            <input key={`${apertura}${visto(n)}`} id={`${id}${n}`} defaultValue={visto(n)} placeholder={ej}
              inputMode={n === 'capo' ? 'numeric' : undefined}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v === visto(n)) return;
                if (n === 'title' && !v) {
                  e.target.value = datos.title?.[0] ?? '';
                  return;
                }
                poner(n, [n === 'capo' ? String(Number.parseInt(v, 10) || '') : n === 'key' ? aIngles(v) : v, ...(datos[n]?.slice(1) ?? [])]);
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          </label>
        ))}
        <Enlaces datos={datos} poner={poner} />
        {nav && (
          <div className="entero">
            <span>Navidad</span>
            <MenuNavidad filas={[fila]} clase="como-campo" boton={<>{enNav === undefined ? 'No sale en Navidad' : (nav.subs.find((s) => s.slug === enNav)?.titulo ?? 'Sin tipo')}</>} />
          </div>
        )}
        <div className="entero">
          <span>También sale en</span>
          <div className="pildoras">
            {fila.tambien.filter((t) => t.categoria !== NAVIDAD).map((t) => <span key={t.categoria} className="pildora puesta">{cat.porClave.get(t.categoria)?.nombre ?? t.categoria}<button type="button" aria-label="Quitarla de ahí" onClick={() => hacer(tambienEn(almacen.cat, [fila.path], t.categoria, null))}><X size={14} /></button></span>)}
            <Menu clase="pildora" boton={<><Plus size={14} />Otra categoría</>}>
              {(cerrar) => cat.categorias.filter((c) => c !== fila.categoria && c.clave !== NAVIDAD && !fila.tambien.some((t) => t.categoria === c.clave)).map((c) => <Opcion key={c.clave} icono={<span className="letra-cat">{c.letra}</span>} onClick={() => { cerrar(); hacer(tambienEn(almacen.cat, [fila.path], c.clave, '')); }}>{c.nombre}</Opcion>)}
            </Menu>
          </div>
        </div>
        {enPacks.length > 0 && <div className="entero"><span>Está en</span><div className="pildoras">{enPacks.map((p) => <a key={p.slug} className="pildora" href={enlace('repertorio', p.slug)}>{p.title}{p.year ? ` (${p.year})` : ''}</a>)}</div></div>}
      </div>
    </aside>
  );
}

export function Enlaces({ datos, poner }: { datos: Record<string, string[]>; poner: (n: string, v: string[]) => void }) {
  const lista = leerEnlaces(datos);
  const [suena, setSuena] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  const guardar = (nuevos: Enlace[], tipos: TipoEnlace[]) => {
    for (const t of new Set(tipos)) poner(t, nuevos.filter((e) => e.tipo === t).map(valorEnlace));
  };
  const anadir = (t: string) => {
    const e = adivinar(t);
    if (!e) return false;
    if (lista.some((x) => x.url === e.url)) avisar('Ese enlace ya estaba.');
    else guardar([...lista, e], [e.tipo]);
    return true;
  };
  return (
    <div className="entero enlaces">
      <span>Vídeos y audios</span>
      {lista.map((e, i) => {
        const inc = incrustar(e);
        const cambia = (x: Partial<Enlace>) => guardar(lista.map((y, k) => (k === i ? { ...y, ...x } : y)), [e.tipo, x.tipo ?? e.tipo]);
        return (
          <div className="enlace" key={`${e.tipo}${e.url}`}>
            <div className="enlace-fila">
              {inc ? <button type="button" className="icono" aria-label={`Reproducir ${e.nombre || TIPOS[e.tipo]}`} aria-pressed={suena === e.url} onClick={() => setSuena(suena === e.url ? '' : e.url)}>{suena === e.url ? <X size={17} /> : <Play size={17} />}</button>
                : <a className="boton icono" href={e.url} target="_blank" rel="noreferrer" aria-label="Abrir"><ExternalLink size={17} /></a>}
              {e.tipo === 'video' ? <span className="tit">{TIPOS.video}</span>
                : <input key={e.nombre} defaultValue={e.nombre} placeholder="Sin nombre" aria-label="Nombre del enlace" onBlur={(x) => x.target.value !== e.nombre && cambia({ nombre: x.target.value })} onKeyDown={(x) => x.key === 'Enter' && x.currentTarget.blur()} />}
              <select aria-label="Qué es" value={e.tipo} onChange={(x) => cambia({ tipo: x.target.value as TipoEnlace })}>
                {(Object.entries(TIPOS) as [TipoEnlace, string][]).filter(([t]) => t !== 'video' || e.tipo === 'video' || !lista.some((y) => y.tipo === 'video')).map(([t, n]) => <option key={t} value={t}>{n}</option>)}
              </select>
              {lista.findIndex((y) => y.tipo === e.tipo) < i && <button type="button" className="icono" aria-label="Que salga antes" title="Que salga antes" onClick={() => guardar(lista.map((y, j) => (j === i - 1 ? e : j === i ? lista[i - 1] : y)), [e.tipo])}><ArrowUp size={17} /></button>}
              <button type="button" className="icono" aria-label="Quitar el enlace" onClick={() => guardar(lista.filter((_, k) => k !== i), [e.tipo])}><X size={17} /></button>
            </div>
            {suena === e.url && inc && (inc.tipo === 'audio' ? <audio src={inc.url} controls autoPlay /> : <iframe src={inc.url} title={e.nombre || TIPOS[e.tipo]} allow="autoplay; encrypted-media" allowFullScreen />)}
          </div>
        );
      })}
      <input ref={campo} data-foco placeholder="Pega aquí un enlace" aria-label="Añadir un enlace" inputMode="url"
        onPaste={(e) => { if (anadir(e.clipboardData.getData('text/plain'))) e.preventDefault(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && anadir(e.currentTarget.value)) e.currentTarget.value = ''; }}
        onBlur={(e) => { if (anadir(e.target.value)) e.target.value = ''; }} />
    </div>
  );
}
