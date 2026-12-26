/**
 * Lo que recibe cada app de un `.cho`: espejo de `content_for_app` y
 * `content_markup` de `scripts/chordpro.py` (un test los compara con las 324
 * canciones). Además dice de qué línea del original sale cada una.
 */
const META = 'ritmo|album|tiempo|fuente|video|comentario|duracion|subcategoria|youtube|audio|spotify|drive|otro|tags|tambien_en|duration|tag';
const DIRECTAS = 'ritmo|album|tiempo|fuente|video|comentario|duracion|subcategoria|youtube|audio|spotify|drive|otro|tags|tambien_en|duration|tag|x_mcm_subcategoria|x_mcm_tambien_en|x_acordes_deducidos';
const FUERA = new RegExp(`^[ \\t]*\\{\\s*(?:meta\\s*:\\s*(?:${META})(?:\\s[^}]*)?|(?:${DIRECTAS})\\s*:[^}]*)\\}[ \\t]*$`, 'i');
export function paraLaApp(texto, app) {
    const cuerpo = [];
    const origen = [];
    let enAbc = false;
    texto.split('\n').forEach((raw, i) => {
        if (FUERA.test(raw))
            return;
        if (app === 'mcmapp') {
            if (enAbc) {
                if (/^\s*\{\s*(?:end_of_abc|eoa)\s*\}/i.test(raw))
                    enAbc = false;
                return;
            }
            if (/^\s*\{\s*(?:start_of_abc|soa)\b/i.test(raw)) {
                enAbc = true;
                return;
            }
        }
        let l = raw.replace(/\{\s*x_mcm_revisar\s*:\s*([^}]*?)\s*\}/gi, '{comment: $1}');
        if (app === 'mcmapp')
            l = l.replace(/<\/?[iub]>/gi, '');
        cuerpo.push(l);
        origen.push(i);
    });
    return { cuerpo: cuerpo.join('\n'), origen };
}
