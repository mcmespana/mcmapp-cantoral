/**
 * Quién empieza, tiene un solo o cierra, dentro de `{arr:}`: «Intro: trompeta, piano».
 * Son las palabras que reconoce MCM Cantoral (`utils/songLeads.ts`), que con ellas avisa a cada músico.
 */
export const PAPELES = [['Intro', 'Empieza'], ['Solo', 'Solo de'], ['Outro', 'Cierra']];
export const MUSICOS = ['guitarra', 'piano', 'trompeta', 'flauta', 'saxo', 'violín', 'chelo', 'bajo', 'batería', 'cajón'];
export function leerPapel(texto) {
    const m = /^\s*(intro|solo|outro)\s*:?\s*(.*)$/i.exec(texto);
    if (!m)
        return { papel: '', musicos: [], resto: texto.trim() };
    return { papel: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), musicos: m[2].split(/\s*(?:,|\sy\s|\+)\s*/).filter(Boolean), resto: '' };
}
const escribir = (papel, musicos, resto = '') => `${papel}: ${musicos.join(', ') || resto}`.trim();
export function ponerPapel(texto, papel) {
    const v = leerPapel(texto);
    // Pulsar el que ya está lo quita y deja lo escrito.
    return v.papel === papel ? v.musicos.join(', ') : escribir(papel, v.musicos, v.resto);
}
/** Sin papel elegido, lo normal es que empiece. */
export function ponerMusico(texto, quien) {
    const v = leerPapel(texto);
    return escribir(v.papel || 'Intro', v.musicos.includes(quien) ? v.musicos.filter((x) => x !== quien) : [...v.musicos, quien]);
}
