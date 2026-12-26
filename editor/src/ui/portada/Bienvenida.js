import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Quien entra con el usuario de todos puede crearse el suyo. O no, y sigue. */
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apuntar } from '../../almacen';
import { recordarDestino } from '../../navegar';
import { ahoraNo, crearElMio, pasar, usuarioDe } from '../../sesion';
import { despertar } from './sonido';
export function Bienvenida({ sesion }) {
    const [nombre, setNombre] = useState('');
    const [clave, setClave] = useState('');
    const [ver, setVer] = useState(false);
    const [va, setVa] = useState('');
    const [dicho, setDicho] = useState('');
    const uno = useRef(null);
    const dos = useRef(null);
    const usuario = usuarioDe(nombre);
    useEffect(() => { if (matchMedia('(pointer: fine)').matches)
        uno.current?.focus(); }, []);
    const manda = (e) => {
        e.preventDefault();
        if (va === 'mirando' || va === 'bien')
            return;
        if (usuario.length < 2)
            return uno.current?.focus();
        if (clave.length < 8) {
            setDicho('La contraseña, de ocho letras o más.');
            return dos.current?.focus();
        }
        despertar();
        setVa('mirando');
        setDicho('');
        crearElMio(nombre.trim(), clave).then((yo) => { apuntar('usuario', yo.usuario); setVa('bien'); pasar(yo); }, (x) => {
            setVa('mal');
            setDicho(x.message);
            setTimeout(() => setVa((v) => (v === 'mal' ? '' : v)), 700);
        });
    };
    return (_jsxs("form", { className: "pf bienvenida", onSubmit: manda, "data-va": va, children: [_jsx("h1", { children: "\u00BFC\u00F3mo te llamas?" }), _jsx("p", { className: "pf-nota", children: "Crea tu usuario y se sabr\u00E1 qu\u00E9 has hecho t\u00FA. La pr\u00F3xima vez entras con \u00E9l." }), _jsxs("label", { children: [_jsx("span", { children: "Tu nombre corto" }), _jsx("input", { ref: uno, type: "text", name: "username", value: nombre, maxLength: 30, onChange: (x) => { setNombre(x.target.value); setDicho(''); }, autoComplete: "username", autoCorrect: "off", spellCheck: false, enterKeyHint: "next" }), usuario.length > 1 && usuario !== nombre && _jsxs("small", { children: ["Entrar\u00E1s como ", _jsx("b", { children: usuario })] })] }), _jsxs("div", { className: "pf-clave", children: [_jsxs("label", { children: [_jsx("span", { children: "Una contrase\u00F1a, de ocho letras o m\u00E1s" }), _jsx("input", { ref: dos, type: ver ? 'text' : 'password', name: "password", "aria-describedby": "pf-dicho", value: clave, onChange: (x) => { setClave(x.target.value); setDicho(''); }, autoComplete: "new-password", autoCapitalize: "none", spellCheck: false, enterKeyHint: "go" })] }), _jsx("button", { type: "button", "aria-label": "Ver la contrase\u00F1a", "aria-pressed": ver, onClick: () => { setVer(!ver); dos.current?.focus(); }, children: ver ? _jsx(EyeOff, { size: 20 }) : _jsx(Eye, { size: 20 }) })] }), _jsx("p", { id: "pf-dicho", role: "alert", children: dicho }), _jsx("button", { type: "submit", className: "pf-entra", "aria-busy": va === 'mirando', children: va === 'mirando' ? 'Creándolo…' : 'Crear y entrar' }), sesion.google && _jsx("a", { href: `/api/acceso/google/ir?${new URLSearchParams({ nombre: nombre.trim() })}`, onClick: recordarDestino, children: "Mejor con mi cuenta de Google" }), _jsxs("button", { type: "button", className: "pf-luego", onClick: () => { despertar(); ahoraNo(); }, children: ["Ahora no, seguir como ", sesion.yo?.nombre] })] }));
}
