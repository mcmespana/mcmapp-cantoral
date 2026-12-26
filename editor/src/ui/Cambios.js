import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Un cambio de un archivo, contado para una persona: qué es, dónde está y qué líneas tocan. */
import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { leerDatos } from '../motor/cancion';
import { diferencias } from '../motor/diferencias';
import { leerPack } from '../motor/repertorios';
export const nombreDe = (p) => {
    if (p.path.endsWith('.cho'))
        return leerDatos(p.despues ?? p.antes ?? '').title?.[0] ?? p.path.split('/').pop() ?? '';
    if (p.path.startsWith('packs/')) {
        if (p.path === 'packs/eventos.json')
            return 'Eventos y ediciones';
        try {
            return `Repertorio «${JSON.parse(p.despues ?? p.antes ?? '{}').title}»`;
        }
        catch {
            return p.path;
        }
    }
    return { 'songs/tags.json': 'Catálogo de etiquetas', 'songs/indice.json': 'Categorías', 'scripts/admin/import-ignored.json': 'Archivadas al traer' }[p.path] ?? p.path;
};
const sitio = (path) => {
    const m = /^songs\/([A-Z](?:\+\d+)?)\.[^/]*\/(\d+)?/.exec(path);
    return m ? `${m[1]}${m[2] ? ` ${Number(m[2])}` : ''}` : '';
};
export const tipoDe = (p) => (p.de ? 'movida' : p.antes === null ? 'nueva' : p.despues === null ? 'borrada' : 'cambiada');
export const QUE = { nueva: 'Nueva', borrada: 'Se borra', cambiada: 'Cambia', movida: 'Cambia de sitio' };
const donde = (p) => (p.de ? `De ${sitio(p.de)} a ${sitio(p.path)}` : `${QUE[tipoDe(p)]}${sitio(p.path) ? ` en ${sitio(p.path)}` : ''}`);
/** Un repertorio se lee como lista de canciones, no como archivo. */
function leible(path, texto) {
    const pack = texto && /^packs\/(.+)\.json$/.exec(path);
    if (!pack || pack[1] === 'eventos')
        return texto ?? '';
    const r = leerPack(pack[1], texto);
    return [
        `Nombre: ${r.title}`, r.date && `Día: ${r.date}`, r.start && `Empieza: ${r.start}`, r.place && `Sitio: ${r.place}`, `Duración: ${r.targetMinutes} min`, r.notes && `Notas: ${r.notes}`,
        ...r.items.map((i) => i.tipo === 'pausa' ? `${i.title || 'Pausa'}, ${i.minutes} min` : [i.title, i.off && 'no se canta', i.key, i.capo !== undefined && `cejilla ${i.capo}`, i.duration, i.notes].filter(Boolean).join(', ')),
    ].filter(Boolean).join('\n');
}
/** `quien` va detrás de lo que cambia; `antes`, delante de todo. */
export function LineaCambio({ p, nota, quien, malo, abierto = false, antes, botones, children }) {
    const [ver, setVer] = useState(abierto);
    const dif = useMemo(() => (ver ? diferencias(leible(p.path, p.antes), leible(p.path, p.despues)) : []), [ver, p]);
    const soloSitio = !!p.de && p.antes === p.despues;
    return (_jsxs("li", { className: malo ? 'choque' : '', children: [_jsxs("div", { className: "cambio", children: [antes, _jsxs("button", { type: "button", className: "cambio-abre", "aria-expanded": ver, disabled: soloSitio, onClick: () => setVer(!ver), children: [_jsx(ChevronRight, { size: 17, className: ver ? 'gira' : '', style: soloSitio ? { visibility: 'hidden' } : undefined }), _jsxs("span", { className: "tit", children: [nombreDe(p), _jsxs("small", { children: [nota ?? donde(p), quien && `. ${quien}`] })] })] }), botones] }), children, ver && _jsx("pre", { className: "dif", children: dif.map((l, i) => _jsx("div", { className: l.tipo, children: l.tipo === 'corte' ? '…' : l.texto || ' ' }, i)) })] }));
}
