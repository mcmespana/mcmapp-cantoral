import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** De dónde salió la canción: lo que se pegó, la foto o el PDF. Para comparar. */
import { useState } from 'react';
import { recordar } from '../almacen';
import { Pestanas } from './piezas';
export const foto = (uid) => (uid.startsWith('/') ? uid : `/api/upload/${uid}`);
export function VerOriginal({ o }) {
    const fotos = o.fotos ?? [];
    const [ver, setVer] = useState(fotos.length ? 'f0' : 'texto');
    const [grande, setGrande] = useState(false);
    const i = Number(ver.slice(1));
    return (_jsxs("div", { className: "original", children: [fotos.length + (o.texto ? 1 : 0) > 1 && _jsx("div", { className: "barra-panel", children: _jsx(Pestanas, { nombre: "Original", valor: ver, cambiar: setVer, opciones: [...fotos.map((_, k) => [`f${k}`, fotos.length > 1 ? `Página ${k + 1}` : 'Papel']), ...(o.texto ? [['texto', 'Texto']] : [])] }) }), ver === 'texto' ? _jsx("pre", { children: o.texto })
                : /\.pdf$|\/pdf\//.test(fotos[i]) ? _jsx("iframe", { src: foto(fotos[i]), title: "El original" })
                    : _jsx("div", { className: "original-foto", children: _jsx("img", { src: foto(fotos[i]), alt: "El papel original", className: grande ? 'grande' : '', onClick: () => setGrande(!grande) }) })] }));
}
export const Originales = ({ slug }) => _jsx(VerOriginal, { o: recordar(`original:${slug}`, {}) }, slug);
