/** El editor como aplicación: instalarlo, trabajar sin conexión y de qué versión es. */
import { MonitorDown, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type Copia, leerCopia } from '../copia';
import { actualizar, instalar, useInstalada } from '../instalada';
import { avisar } from '../navegar';

const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
const firefox = /firefox/i.test(navigator.userAgent);

/** «hoy a las 17:20», «el 3 de enero a las 9:05». */
export function cuandoFue(ms: number, ahora = Date.now()) {
  const d = new Date(ms);
  const hora = d.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
  const ayer = new Date(ahora);
  ayer.setDate(ayer.getDate() - 1);
  const dia = d.toDateString() === new Date(ahora).toDateString() ? 'hoy' : d.toDateString() === ayer.toDateString() ? 'ayer' : `el ${d.toLocaleDateString('es', { day: 'numeric', month: 'long' })}`;
  return `${dia} a las ${hora}`;
}

export const pedirInstalar = () => void instalar().then((si) => { if (si) avisar('Instalado. Ábrelo desde su icono cuando quieras.'); }).catch(() => {});

export function Aplicacion() {
  const { sePuede, instalada, nueva, lista } = useInstalada();
  const [copia, setCopia] = useState<Copia | null>(null);
  useEffect(() => { void leerCopia().then((c) => setCopia(c ?? null)); }, []);
  const como = iOS ? <>Pulsa el botón de compartir del navegador y elige «Añadir a pantalla de inicio».</>
    : safari ? <>En el menú Archivo de Safari, elige «Añadir al Dock».</>
      : firefox ? <>Firefox no siempre deja instalar webs. Con Chrome o Edge sale un botón aquí.</>
        : <>Búscalo en el menú del navegador, como «Instalar» o «Añadir a pantalla de inicio». Si ya lo tienes instalado, ábrelo desde su icono.</>;
  return (
    <>
      <section>
        <h2>El editor como aplicación</h2>
        <p>Con su icono y en su propia ventana, sin las barras del navegador. Es el mismo editor, siempre al día.</p>
        <div className="ajuste"><span>{instalada ? 'Lo estás usando instalado' : 'Instalarlo en este aparato'}{!instalada && !sePuede && <small className="debajo">{como}</small>}</span>
          {sePuede && !instalada && <button type="button" className="principal" onClick={pedirInstalar}><MonitorDown size={17} />Instalar</button>}</div>
        {nueva && <div className="ajuste"><span>Hay una versión nueva del editor<small className="debajo">Lo que tengas a medias sigue ahí.</small></span><button type="button" onClick={actualizar}><RefreshCw size={17} />Actualizar</button></div>}
      </section>
      <section>
        <h2>Sin conexión</h2>
        <p>Puedes abrirlo y seguir corrigiendo. Lo que cambies se queda en este aparato, y al volver la conexión se junta solo con lo de los demás. Para publicar, leer fotos y las grabaciones sí hace falta conexión.</p>
        <div className="ajuste"><span>{lista && copia ? 'Preparado' : 'Todavía no está preparado'}<small className="debajo">{lista && copia ? `Canciones guardadas ${cuandoFue(copia.cuando)}. Al salir de tu cuenta se borran de aquí.` : 'Se prepara solo al rato de abrir el editor.'}</small></span></div>
      </section>
    </>
  );
}
