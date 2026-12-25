/** «¿Es esta?»: la grabación que suena, por qué se propone y las otras que podrían ser. */
import { Check, X } from 'lucide-react';
import { dato } from '../../motor/cancion';
import { aporta, deQuien, foto, type Hallazgo, motivo, type Video } from '../../motor/grabaciones';
import { escribirDuracion } from '../../motor/repertorios';
import { slug } from '../../motor/titulos';
import './grabaciones.css';

export function Proponer({ texto, video, hallada, esEsta, noEs, ver, teclas }: {
  texto: string; video: Video; hallada: Hallazgo; esEsta: (v: Video) => void; noEs: (v: Video) => void; ver: (v: Video) => void; teclas?: boolean;
}) {
  const otras = hallada.videos.filter((v) => v.id !== video.id);
  const mas = aporta(texto, video, hallada.letras);
  const porque = motivo(video, hallada.letras);
  const tambien = [mas.artist && `autor, ${mas.artist}`, mas.duration && `duración, ${mas.duration}`].filter(Boolean).join('; ');
  // Si se llama igual que la canción, basta con decir de quién es.
  const igual = slug(video.titulo) === slug(dato(texto, 'title'));
  const dura = video.segundos ? `, ${escribirDuracion(video.segundos)}` : '';
  return (
    <div className="proponer">
      <div className="cual">
        {igual ? <strong>{deQuien(video)}{dura}</strong> : <><strong>{video.titulo}</strong><small>{deQuien(video)}{dura}</small></>}
        {porque && <small className="porque"><Check size={15} />{porque}</small>}
      </div>
      <div className="decidir">
        <button type="button" className="principal" title={teclas ? 'Intro' : undefined} onClick={() => esEsta(video)}><Check size={18} />Es esta</button>
        <button type="button" title={teclas ? 'Supr' : undefined} onClick={() => noEs(video)}><X size={18} />No es</button>
      </div>
      {tambien && <small className="tambien">Pone también {tambien}</small>}
      {otras.length > 0 && (
        <ul aria-label="Otras que podrían ser">
          {otras.map((v) => (
            <li key={v.id}><button type="button" onClick={() => ver(v)}><img src={foto(v)} alt="" loading="lazy" width={80} height={45} /><span>{v.titulo}<small>{deQuien(v)}</small></span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
