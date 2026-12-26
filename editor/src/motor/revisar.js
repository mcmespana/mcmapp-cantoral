/** «Lista para cantar»: lo que conviene mirar antes de dar por buena la canción. */
import { aIngles, dePaso, esAcorde, esNota } from './acordes';
import { borrarLineas, clasificar, inicios } from './cancion';
const NOMBRE = { estribillo: 'estribillo', estrofa: 'estrofa', puente: 'puente' };
const CIERRE = { estribillo: '{eoc}', estrofa: '{end_of_verse}', puente: '{end_of_bridge}' };
export function revisar(texto) {
    const lineas = texto.split('\n');
    const tipos = clasificar(lineas);
    const at = inicios(lineas);
    const avisos = [];
    const add = (linea, a) => {
        const { de = 0, a: hasta = lineas[linea].length, ...resto } = a;
        avisos.push({ linea, from: at[linea] + de, to: at[linea] + hasta, ...resto });
    };
    let abierta = null;
    const sinCerrar = (o, hastaLinea) => {
        let fin = hastaLinea;
        while (fin > o.linea && tipos[fin].tipo === 'blanco')
            fin--;
        const p = at[fin] + lineas[fin].length;
        add(o.linea, {
            grave: true,
            texto: `Este ${NOMBRE[o.seccion]} no se cierra`,
            arreglo: { titulo: 'Cerrarlo', cambios: [{ from: p, to: p, insert: `\n${CIERRE[o.seccion]}` }] },
        });
    };
    tipos.forEach((t, i) => {
        const raw = lineas[i];
        if (t.tipo === 'abre') {
            if (abierta)
                sinCerrar(abierta, i - 1);
            abierta = { seccion: t.seccion, linea: i };
        }
        else if (t.tipo === 'cierra') {
            if (!abierta)
                add(i, { grave: true, texto: `Cierra un ${NOMBRE[t.seccion]} que no se ha abierto` });
            else if (abierta.seccion !== t.seccion)
                add(i, { grave: true, texto: `Cierra un ${NOMBRE[t.seccion]}, pero lo abierto es un ${NOMBRE[abierta.seccion]}` });
            abierta = null;
        }
        else if (t.tipo === 'letra') {
            let resto = raw;
            for (const m of raw.matchAll(/\[([^\][]*)\]/g)) {
                resto = resto.replace(m[0], ' '.repeat(m[0].length));
                if (esNota(m[1]) || esAcorde(m[1]))
                    continue;
                const otro = aIngles(m[1]);
                add(i, {
                    grave: true,
                    de: m.index,
                    a: m.index + m[0].length,
                    texto: m[1].trim() ? `«${m[1]}» no parece un acorde` : 'Acorde vacío',
                    arreglo: otro !== m[1] && esAcorde(otro)
                        ? { titulo: `Poner ${otro}`, cambios: [{ from: at[i] + m.index + 1, to: at[i] + m.index + 1 + m[1].length, insert: otro }] }
                        : undefined,
                });
            }
            const suelto = /[[\]{}]/.exec(resto);
            if (suelto)
                add(i, { grave: true, de: suelto.index, a: suelto.index + 1, texto: `«${suelto[0]}» sin pareja` });
            const largo = raw.replace(/\[[^\]]*\]|<\/?[iub]>/gi, '').trim().length;
            if (largo > 70)
                add(i, { grave: false, texto: `Verso largo (${largo} letras): mejor uno por frase` });
            if (/^\s*estribillo\s*$/i.test(raw))
                add(i, {
                    grave: false,
                    texto: 'Se cantaría la palabra «estribillo»',
                    arreglo: { titulo: 'Repetir el estribillo', cambios: [{ from: at[i], to: at[i] + raw.length, insert: '{chorus}' }] },
                });
        }
        else if (t.tipo === 'deducido') {
            add(i, { grave: false, texto: `Acordes deducidos${t.de ? ` de ${t.de}` : ''}: míralos`, arreglo: { titulo: 'Están bien', cambios: borrarLineas(texto, { desde: i, hasta: i }) } });
        }
        else if (t.tipo === 'otra' && raw.trimStart().startsWith('{') && !raw.includes('}')) {
            add(i, { grave: true, texto: 'Llave «{» sin cerrar' });
        }
        else if (t.tipo === 'dato' && t.nombre === 'x_mcm_revisar') {
            add(i, { grave: false, texto: `Pendiente: ${t.valor.replace(/^TO DO:\s*/i, '').toLowerCase()}` });
        }
        else if (t.tipo === 'dato' && t.nombre === 'key' && t.valor && (!esAcorde(t.valor) || dePaso(t.valor) !== null)) {
            add(i, { grave: true, texto: `«${t.valor}» no es un tono` });
        }
    });
    if (abierta)
        sinCerrar(abierta, lineas.length - 1);
    const hay = (n) => tipos.some((t) => t.tipo === 'dato' && t.nombre === n && t.valor);
    if (!hay('title') && !hay('t'))
        add(0, { grave: true, texto: 'Falta el título' });
    if (!hay('key') && /\[\(?[A-G]/.test(texto))
        add(0, { grave: false, texto: 'Falta el tono' });
    return avisos.sort((x, y) => x.from - y.from);
}
