import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** «¿Es esta?»: la grabación que suena, por qué se propone y las otras que podrían ser. */
import { Check, X } from 'lucide-react';
import { dato } from '../../motor/cancion';
import { aporta, deQuien, foto, motivo } from '../../motor/grabaciones';
import { escribirDuracion } from '../../motor/repertorios';
import { slug } from '../../motor/titulos';
import './grabaciones.css';
export function Proponer({ texto, video, hallada, esEsta, noEs, ver, teclas }) {
    const otras = hallada.videos.filter((v) => v.id !== video.id);
    const mas = aporta(texto, video, hallada.letras);
    const porque = motivo(video, hallada.letras);
    const tambien = [mas.artist && `autor, ${mas.artist}`, mas.duration && `duración, ${mas.duration}`].filter(Boolean).join('; ');
    // Si se llama igual que la canción, basta con decir de quién es.
    const igual = slug(video.titulo) === slug(dato(texto, 'title'));
    const dura = video.segundos ? `, ${escribirDuracion(video.segundos)}` : '';
    return (_jsxs("div", { className: "proponer", children: [_jsxs("div", { className: "cual", children: [igual ? _jsxs("strong", { children: [deQuien(video), dura] }) : _jsxs(_Fragment, { children: [_jsx("strong", { children: video.titulo }), _jsxs("small", { children: [deQuien(video), dura] })] }), porque && _jsxs("small", { className: "porque", children: [_jsx(Check, { size: 15 }), porque] })] }), _jsxs("div", { className: "decidir", children: [_jsxs("button", { type: "button", className: "principal", title: teclas ? 'Intro' : undefined, onClick: () => esEsta(video), children: [_jsx(Check, { size: 18 }), "Es esta"] }), _jsxs("button", { type: "button", title: teclas ? 'Supr' : undefined, onClick: () => noEs(video), children: [_jsx(X, { size: 18 }), "No es"] })] }), tambien && _jsxs("small", { className: "tambien", children: ["Pone tambi\u00E9n ", tambien] }), otras.length > 0 && (_jsx("ul", { "aria-label": "Otras que podr\u00EDan ser", children: otras.map((v) => (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => ver(v), children: [_jsx("img", { src: foto(v), alt: "", loading: "lazy", width: 80, height: 45 }), _jsxs("span", { children: [v.titulo, _jsx("small", { children: deQuien(v) })] })] }) }, v.id))) }))] }));
}
