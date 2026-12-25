/** De dónde salió la canción: lo que se pegó, la foto o el PDF. Para comparar. */
import { useState } from 'react';
import { recordar } from '../almacen';
import type { Original } from '../motor/traer';
import { Pestanas } from './piezas';

export const foto = (uid: string) => (uid.startsWith('/') ? uid : `/api/upload/${uid}`);

export function VerOriginal({ o }: { o: Original }) {
  const fotos = o.fotos ?? [];
  const [ver, setVer] = useState(fotos.length ? 'f0' : 'texto');
  const [grande, setGrande] = useState(false);
  const i = Number(ver.slice(1));
  return (
    <div className="original">
      {fotos.length + (o.texto ? 1 : 0) > 1 && <div className="barra-panel"><Pestanas nombre="Original" valor={ver} cambiar={setVer} opciones={[...fotos.map((_, k): [string, string] => [`f${k}`, fotos.length > 1 ? `Página ${k + 1}` : 'Papel']), ...(o.texto ? [['texto', 'Texto'] as [string, string]] : [])]} /></div>}
      {ver === 'texto' ? <pre>{o.texto}</pre>
        : /\.pdf$|\/pdf\//.test(fotos[i]) ? <iframe src={foto(fotos[i])} title="El original" />
          : <div className="original-foto"><img src={foto(fotos[i])} alt="El papel original" className={grande ? 'grande' : ''} onClick={() => setGrande(!grande)} /></div>}
    </div>
  );
}
export const Originales = ({ slug }: { slug: string }) => <VerOriginal key={slug} o={recordar<Original>(`original:${slug}`, {})} />;
