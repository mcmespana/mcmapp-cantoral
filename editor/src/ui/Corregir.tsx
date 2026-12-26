/** Corregir con IA: se aplica entero y se quita lo que no convenza. */
import { useEffect, useRef, useState } from 'react';
import { pedir } from '../almacen';
import { mesa, useMesa } from '../estado';
import { aplicarCorrecciones, type RespuestaIa } from '../motor/ia';
import { Sparkles, X } from 'lucide-react';

export function Corregir({ original, cerrar }: { original: string; cerrar: () => void }) {
  const { apertura } = useMesa();
  const [r, setR] = useState<RespuestaIa | null>(null);
  const [fallo, setFallo] = useState('');
  /** La segunda vuelta, con el modelo que más sabe. */
  const [aFondo, setAFondo] = useState(false);
  const [fuera, setFuera] = useState<ReadonlySet<number>>(new Set());
  const base = useRef('');
  const puesto = useRef('');
  const abierta = useRef(apertura);
  const pedirla = (fondo = false) => {
    setAFondo(fondo);
    setFallo('');
    setR(null);
    base.current = mesa.texto;
    abierta.current = mesa.apertura;
    pedir<RespuestaIa>('/api/song/ai-correct', { cho: base.current, text: original, fondo }).then((x) => {
      if (mesa.apertura !== abierta.current) return;
      if (mesa.texto !== base.current) return setFallo('Has cambiado la canción mientras la repasaba.');
      setFuera(new Set());
      setR(x);
      puesto.current = aplicarCorrecciones(base.current, x.edits);
      mesa.reemplazar(puesto.current);
    }, (e: Error) => setFallo(e.message));
  };
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => pedirla(), []);
  const alternar = (i: number) => {
    if (!r) return;
    if (mesa.texto !== puesto.current) return setFallo('Has seguido editando: deshaz con Ctrl+Z o cambia la línea a mano.');
    const f = new Set(fuera);
    if (!f.delete(i)) f.add(i);
    setFuera(f);
    puesto.current = aplicarCorrecciones(base.current, r.edits.filter((_, k) => !f.has(k)));
    mesa.reemplazar(puesto.current);
  };
  return (
    <div className="avisos ia" role="dialog" aria-label="Correcciones de la IA">
      <header><strong>{!r ? (fallo ? 'No ha podido ser' : aFondo ? 'Repasándola a fondo…' : 'Repasando la canción…') : r.edits.length ? `${r.edits.length} ${r.edits.length === 1 ? 'cambio puesto' : 'cambios puestos'}` : 'No ha encontrado nada'}</strong><button type="button" className="icono" aria-label="Cerrar" onClick={cerrar}><X size={18} /></button></header>
      {fallo && <p className="malo-texto">{fallo} {!r && <button type="button" onClick={() => pedirla(aFondo)}>Probar otra vez</button>}</p>}
      {r?.summary && <p>{r.summary}</p>}
      {r && r.edits.length > 0 && <ul>{r.edits.map((e, i) => (
        <li key={i}><button type="button" aria-pressed={!fuera.has(i)} onClick={() => alternar(i)}>
          <small>{e.why}</small>
          <pre className="dif"><div className={fuera.has(i) ? 'igual' : 'fuera'}>{e.find}</div>{!fuera.has(i) && (e.replace ? e.replace.split('\n').map((l, k) => <div key={k} className="dentro">{l || ' '}</div>) : null)}</pre>
        </button></li>
      ))}</ul>}
      {r && r.edits.length > 0 && <p className="nota">Toca un cambio para quitarlo o volver a ponerlo.</p>}
      {r && !aFondo && <div className="botones"><button type="button" title="Con el mejor modelo: tarda más y cuesta el doble" onClick={() => pedirla(true)}><Sparkles size={17} />Repasar más a fondo</button></div>}
    </div>
  );
}
