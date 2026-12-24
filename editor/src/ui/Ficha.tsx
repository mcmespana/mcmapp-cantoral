import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { mesa, useMesa } from '../estado';
import { leerDatos, ponerDato } from '../motor/cancion';

const CAMPOS: [string, string, string?][] = [
  ['title', 'Título'], ['artist', 'Autor o intérprete'], ['composer', 'Compositor'], ['key', 'Tono', 'G, Am, Bb…'], ['capo', 'Cejilla', '0'],
  ['duration', 'Duración', '3:30'], ['album', 'Álbum'], ['ritmo', 'Ritmo', '4x4'], ['tiempo', 'Tiempo litúrgico'], ['fuente', 'Fuente'], ['comentario', 'Comentario'],
];
const LISTAS: [string, string, string][] = [
  ['tag', 'Etiquetas', 'Una por línea'], ['video', 'Vídeo principal', 'Enlace de YouTube'], ['youtube', 'Más vídeos', 'Nombre | enlace, uno por línea'],
  ['audio', 'Audios', 'Nombre | enlace, uno por línea'], ['spotify', 'Spotify', 'Nombre | enlace, uno por línea'], ['drive', 'Documentos de Drive', 'Nombre | enlace, uno por línea'],
];

export function Ficha({ cerrar }: { cerrar: () => void }) {
  const { texto, cancion } = useMesa();
  const datos = leerDatos(texto);
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  const poner = (n: string, v: string[]) => mesa.cambiar(ponerDato(mesa.texto, n, v));
  useEffect(() => {
    caja.current?.querySelector<HTMLElement>('input')?.focus();
    const t = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, [cerrar]);
  return (
    <aside className="ficha" ref={caja} aria-label="Datos de la canción">
      <header><h2>Datos</h2><button type="button" className="icono" aria-label="Cerrar" onClick={cerrar}><X size={20} /></button></header>
      <div className="campos">
        {CAMPOS.map(([n, nombre, ej]) => (
          <label key={n} className={n === 'key' || n === 'capo' || n === 'duration' ? 'corto' : undefined}>
            <span>{nombre}</span>
            <input key={`${cancion?.path}${datos[n]?.[0] ?? ''}`} id={`${id}${n}`} defaultValue={datos[n]?.[0] ?? ''} placeholder={ej}
              inputMode={n === 'capo' ? 'numeric' : undefined}
              onBlur={(e) => poner(n, [n === 'capo' ? String(Number.parseInt(e.target.value, 10) || '') : e.target.value, ...(datos[n]?.slice(1) ?? [])])}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          </label>
        ))}
        {LISTAS.map(([n, nombre, ej]) => (
          <label key={n}>
            <span>{nombre}</span>
            <textarea key={`${cancion?.path}${datos[n]?.join() ?? ''}`} defaultValue={datos[n]?.join('\n') ?? ''} placeholder={ej} rows={Math.max(1, datos[n]?.length ?? 1)}
              onBlur={(e) => poner(n, e.target.value.split('\n'))} />
          </label>
        ))}
      </div>
    </aside>
  );
}
