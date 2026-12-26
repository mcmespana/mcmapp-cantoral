/** Lo que hace la entrada, sin nada de cómo se ve. */
import { useEffect, useRef, useState } from 'react';
import { apuntar, pedir } from '../../almacen';
import { useRuta } from '../../navegar';
import { despertar } from './sonido';
import { entrar, estrenar, FALLOS_GOOGLE, pasar, ultimoUsuario } from '../../sesion';
export function usePortada(sesion) {
    const { sitio, resto } = useRuta();
    const codigo = sitio === 'invitacion' ? resto : '';
    const [invitado, setInvitado] = useState(null);
    const [usuario, setUsuario] = useState(ultimoUsuario);
    const [clave, setClave] = useState('');
    const [va, setVa] = useState('');
    const [dicho, setDicho] = useState(() => FALLOS_GOOGLE[new URLSearchParams(location.search).get('fallo') ?? ''] ?? '');
    const quien = useRef(null);
    const con = useRef(null);
    useEffect(() => {
        if (!codigo || sesion.prueba)
            return;
        pedir(`/api/acceso/invitacion?c=${encodeURIComponent(codigo)}`).then((r) => { setInvitado(r); setUsuario(r.usuario); }, (e) => setDicho(e.message));
    }, [codigo, sesion.prueba]);
    // En el móvil no se abre el teclado sin pedirlo: taparía media portada.
    useEffect(() => { if (matchMedia('(pointer: fine)').matches)
        (usuario ? con : quien).current?.focus(); }, [invitado]);
    const dentro = (yo) => {
        if (yo)
            apuntar('usuario', yo.usuario);
        setVa('bien');
        if (new URLSearchParams(location.search).get('ir') === '/' && yo) {
            location.href = '/';
            return;
        }
        if (location.search || codigo)
            history.replaceState(null, '', location.pathname + (codigo ? '' : location.hash));
        if (codigo)
            dispatchEvent(new HashChangeEvent('hashchange'));
        pasar(yo);
    };
    const manda = (e) => {
        e.preventDefault();
        if (va === 'mirando' || va === 'bien')
            return;
        despertar();
        if (sesion.prueba)
            return dentro(null);
        if (!usuario.trim())
            return quien.current?.focus();
        if (!clave)
            return con.current?.focus();
        setVa('mirando');
        setDicho('');
        (codigo && invitado ? estrenar(codigo, clave) : entrar(usuario, clave)).then(dentro, (x) => {
            setVa('mal');
            setDicho(x.message);
            con.current?.select();
            setTimeout(() => setVa((v) => (v === 'mal' ? '' : v)), 700);
        });
    };
    const google = `/api/acceso/google/ir?${new URLSearchParams({ ...(codigo && invitado ? { c: codigo } : {}), ...(new URLSearchParams(location.search).get('ir') === '/' ? { ir: '/' } : {}) })}`;
    const escribe = (v) => { setClave(v); if (!codigo || invitado)
        setDicho(''); };
    return { invitado, usuario, setUsuario, clave, escribe, va, dicho, quien, con, manda, google };
}
