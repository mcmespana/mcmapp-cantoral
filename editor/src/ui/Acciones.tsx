/** Lo que se hace con una o varias canciones: lo usan el catálogo y el editor. */
import { ArrowRightLeft, CalendarHeart, ListMusic, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { almacen, recordar, useAlmacen } from '../almacen';
import { colorEvento } from '../colores';
import { reservas } from '../fuentes';
import {
  borrar, type Estado, ESTADOS, etiquetar, etiquetas, type Fila, moverACategoria, NAVIDAD, numeroLibre, ponerEstado, ponerSub, sugerirTags, tambienEn, usados,
} from '../motor/catalogo';
import { Buscador, claveItem, ediciones, guardarPack, temaDe } from '../motor/repertorios';
import { avisar, hacer, ir } from '../navegar';
import { LetraColor } from './Categorias';
import { cuantas, ElegirEtiquetas, Menu, Opcion } from './piezas';

export function MenuEstado({ filas, clase, boton }: { filas: Fila[]; clase?: string; boton: React.ReactNode }) {
  const todas = filas.every((f) => f.estado === filas[0]?.estado) ? filas[0]?.estado : null;
  return (
    <Menu boton={boton} clase={clase} etiqueta="Estado">
      {(cerrar) => (Object.keys(ESTADOS) as Estado[]).map((e) => (
        <Opcion key={e} elegida={todas === e} icono={<i className={`punto-estado e-${e || 'lista'}`} />} onClick={() => { cerrar(); hacer(ponerEstado(almacen.cat, filas.map((f) => f.path), e)); }}
          nota={{ '': 'Se canta tal cual', revisar: 'Falta repasarla entera', acordes: 'La letra está bien' }[e]}>{ESTADOS[e]}</Opcion>
      ))}
    </Menu>
  );
}

export function PanelEtiquetas({ paths }: { paths: string[] }) {
  const { cat } = useAlmacen();
  const todas = useMemo(() => etiquetas(cat), [cat]);
  const filas = paths.flatMap((p) => cat.porPath.get(p) ?? []);
  const alias = useMemo(() => new Map(todas.flatMap((e) => e.alias.map((a) => [a, e.slug] as const))), [todas]);
  const puestas = new Map<string, number>();
  for (const f of filas) for (const t of new Set(f.tags.map((x) => alias.get(x) ?? x))) puestas.set(t, (puestas.get(t) ?? 0) + 1);
  const una = filas.length === 1 ? filas[0] : null;
  return (
    <ElegirEtiquetas todas={todas} puestas={puestas} total={filas.length}
      sugeridas={una ? sugerirTags(todas, una.titulo, una.letra, una.texto).filter((e) => !puestas.has(e.slug)) : []}
      cambiar={(s, pon) => {
        const e = todas.find((x) => x.slug === s);
        almacen.aplicar(etiquetar(almacen.cat, paths, pon ? [s] : [], pon ? [] : [s, ...(e?.alias ?? [])]));
      }} />
  );
}

/** Elegir categoría. Para una sola, también el número. */
export function MenuMover({ filas, clase, boton }: { filas: Fila[]; clase?: string; boton?: React.ReactNode }) {
  const { cat } = useAlmacen();
  const una = filas.length === 1 ? filas[0] : null;
  return (
    <Menu boton={boton ?? <><ArrowRightLeft size={17} /><span>Mover</span></>} etiqueta="Mover a otra categoría" clase={clase} ancho={330}>
      {(cerrar) => cat.categorias.map((c) => (
        <Opcion key={c.letra} elegida={una ? una.letra === c.letra : undefined} disabled={filas.every((f) => f.letra === c.letra) && !una} icono={<LetraColor letra={c.letra} />}
          nota={una && una.letra !== c.letra ? `Sería la ${numeroLibre(cat, c.letra, reservas())}` : undefined}
          onClick={() => { cerrar(); if (una?.letra !== c.letra) hacer(moverACategoria(almacen.cat, filas.map((f) => f.path), c.letra, reservas())); }}>{c.nombre}</Opcion>
      ))}
    </Menu>
  );
}

/** Todos los números de su categoría: libres, con dueño y ocupados. */
export function MapaNumeros({ letra, actual, elegir, nueva }: { letra: string; actual: number | null; elegir: (n: number) => void; nueva?: boolean }) {
  const { cat } = useAlmacen();
  const u = usados(cat, letra);
  const r = reservas().get(letra);
  const max = Math.max(...u.keys(), ...(r?.keys() ?? []), 0) + 3;
  const [sobre, setSobre] = useState('');
  return (
    <div className="mapa">
      <div className="mapa-num" onPointerLeave={() => setSobre('')}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
          const f = u.get(n);
          const de = r?.get(n);
          const que = n === actual && !f ? 'Es el suyo' : f && nueva ? `${n} es de «${f.titulo}»: correría una` : n === actual ? 'Es el suyo' : f ? `${n} es de «${f.titulo}»: se cambiarían` : de ? `${n} está guardado para «${de}»` : `${n} está libre`;
          return <button type="button" key={n} className={n === actual ? 'este' : f ? 'usado' : de ? 'guardado' : 'libre'} aria-label={que} onPointerEnter={() => setSobre(que)} onFocus={() => setSobre(que)} onClick={() => elegir(n)}>{n}</button>;
        })}
      </div>
      <p>{sobre || 'Los claros están libres.'}</p>
    </div>
  );
}

/** Añadir a un repertorio, sin salir de donde estás. */
export function MenuRepertorio({ filas, clase, boton }: { filas: Fila[]; clase?: string; boton?: React.ReactNode }) {
  const a = useAlmacen();
  return (
    <Menu clase={clase} etiqueta="Añadir a un repertorio" ancho={320} boton={boton ?? <><ListMusic size={17} /><span>A un repertorio</span></>}>
      {(cerrar) => {
        const b = new Buscador(a.cat);
        // Primero la edición en la que se está trabajando, y detrás lo último de los demás eventos.
        const con = ediciones(a.actual).filter((e) => e.packs.length);
        const eds = [...new Map(con.map((e) => [e.eventId ?? e.clave, con.find((x) => (x.eventId ?? x.clave) === (e.eventId ?? e.clave))])).values()].flatMap((e) => e ?? []).sort((x, y) => Number(y.clave === recordar('edicion', '')) - Number(x.clave === recordar('edicion', '')));
        if (!eds.length) return <p className="nota">Todavía no hay repertorios.</p>;
        return eds.map((e) => (
          <section key={e.clave}>
            <p className="nota"><i className="punto-tipo" style={{ background: colorEvento(a.actual, e.eventId) }} /> {e.titulo}</p>
            {e.packs.map((p) => {
              const hay = new Set(p.items.flatMap((i) => (i.tipo === 'cancion' ? [claveItem(b, i)] : [])));
              const nuevas = filas.filter((f) => !hay.has(f.path));
              return (
                <Opcion key={p.slug} elegida={!nuevas.length} onClick={() => {
                  cerrar();
                  if (!nuevas.length) return ir('repertorio', p.slug);
                  hacer(guardarPack({ ...p, items: [...p.items, ...nuevas.map(temaDe)] }, `${nuevas.length === 1 ? `«${nuevas[0].titulo}»` : cuantas(nuevas.length)} en «${p.title}»`));
                }}>{p.title}</Opcion>
              );
            })}
          </section>
        ));
      }}
    </Menu>
  );
}

/** Navidad: el tipo si vive allí, o que salga también allí. */
export function MenuNavidad({ filas, clase, boton }: { filas: Fila[]; clase?: string; boton?: React.ReactNode }) {
  const { cat } = useAlmacen();
  const nav = cat.porClave.get(NAVIDAD);
  if (!nav) return null;
  const paths = filas.map((f) => f.path);
  const dentro = filas.every((f) => f.categoria === nav);
  const subs = new Set(filas.map((f) => (f.categoria === nav ? f.sub : f.tambien.find((t) => t.categoria === NAVIDAD)?.sub ?? null)));
  const sub = subs.size === 1 ? [...subs][0] : undefined;
  return (
    <Menu clase={clase} etiqueta={dentro ? 'Tipo de villancico' : 'También en Navidad'} boton={boton ?? <><CalendarHeart size={17} /><span>{dentro ? 'Tipo' : 'Navidad'}</span></>}>
      {(cerrar) => (
        <>
          {nav.subs.map((s) => <Opcion key={s.slug} elegida={sub === s.slug} icono={<i className="punto-tipo" style={{ background: s.color }} />} onClick={() => { cerrar(); hacer(ponerSub(almacen.cat, paths, s.slug)); }}>{s.titulo}</Opcion>)}
          <Opcion elegida={sub === ''} icono={<i className="punto-tipo" />} onClick={() => { cerrar(); hacer(dentro ? ponerSub(almacen.cat, paths, '') : tambienEn(almacen.cat, paths, NAVIDAD, '')); }}>Sin tipo</Opcion>
          {!dentro && sub !== null && <><hr /><Opcion onClick={() => { cerrar(); hacer(tambienEn(almacen.cat, paths, NAVIDAD, null)); }}>Quitar de Navidad</Opcion></>}
        </>
      )}
    </Menu>
  );
}

/** Borra, y quita la canción de los repertorios donde esté dejando su título. */
export function borrarCanciones(filas: Fila[]) {
  const l = borrar(almacen.cat, filas.map((f) => f.path));
  if (!hacer(l)) return;
  const refs = new Set(filas.map((f) => f.ref));
  const en = ediciones(almacen.actual).flatMap((e) => [...e.packs, ...(e.listado ? [e.listado] : [])]).filter((p) => p.items.some((i) => i.tipo === 'cancion' && i.song && refs.has(i.song)));
  if (en.length) avisar(`${l.titulo}. Sigue apuntada en ${en.length === 1 ? `«${en[0].title}»` : `${en.length} repertorios`}.`, { titulo: 'Deshacer', hacer: () => { const t = almacen.deshacer(); if (t) avisar(t); } });
}
export const BotonBorrar = ({ filas, tras }: { filas: Fila[]; tras?: () => void }) => (
  <button type="button" className="peligro" onClick={() => { borrarCanciones(filas); tras?.(); }}><Trash2 size={17} /><span>Borrar</span></button>
);
