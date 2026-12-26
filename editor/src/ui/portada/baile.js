/** Cómo se mueve el xilófono: al tocarlo, con la melodía y al irse a su sitio en la cabecera. */
import { nota } from './sonido';
export const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const laminas = (caja) => [...caja.querySelectorAll('b')];
const baquetas = (caja) => [...caja.querySelectorAll('.baqueta')];
/** Un vaivén que se va apagando, como una lámina colgada de dos cuerdas. */
const vaiven = (n = 26, vueltas = 3.5) => Array.from({ length: n + 1 }, (_, k) => {
    const x = k / n;
    return k === n ? 0 : Math.sin(x * vueltas * 2 * Math.PI) * Math.exp(-4.2 * x);
});
const VAIVEN = vaiven();
function tiembla(b, grados, delay) {
    b.animate(VAIVEN.map((v) => ({ rotate: `${v * grados}deg` })), { duration: 900, delay });
}
/** Se hunde, se balancea, su nombre da un brinco y las de al lado se enteran. */
function sacude(caja, i, delay = 0, lado = 1) {
    if (quieto())
        return;
    const todas = laminas(caja);
    const b = todas[i];
    if (!b)
        return;
    tiembla(b, 2.6 * lado, delay);
    b.animate([{ scale: '1 1' }, { scale: '1.09 .972', offset: 0.12 }, { scale: '.965 1.012', offset: 0.36 }, { scale: '1.018 .996', offset: 0.62 }, { scale: '1 1' }], { duration: 520, delay, easing: 'ease-out' });
    b.querySelector('span')?.animate([
        { translate: '0 0', rotate: '0deg', scale: '1', easing: 'cubic-bezier(.2,.7,.4,1)' },
        { translate: '0 -52%', rotate: `${-16 * lado}deg`, scale: '1.22', offset: 0.3, easing: 'cubic-bezier(.6,0,.8,.4)' },
        { translate: '0 0', rotate: `${5 * lado}deg`, scale: '1.12 .86', offset: 0.62, easing: 'ease-out' },
        { translate: '0 -9%', rotate: '0deg', scale: '1', offset: 0.8 },
        { translate: '0 0', rotate: '0deg', scale: '1' },
    ], { duration: 620, delay });
    for (const [d, cuanto] of [[1, 0.9], [2, 0.35]])
        for (const k of [i - d, i + d])
            if (todas[k])
                tiembla(todas[k], cuanto * lado * (d % 2 ? -1 : 1), delay + d * 45);
}
/** Un toque de quien mira. `x` e `y`, dentro de la lámina. */
export function toca(caja, i, x, y) {
    nota(i);
    const b = laminas(caja)[i];
    sacude(caja, i, 0, x < b.offsetWidth / 2 ? -1 : 1);
    const m = baquetas(caja)[0];
    if (!m || quieto())
        return;
    const sitio = `${b.offsetLeft + x}px ${b.offsetTop + y}px`;
    for (const a of m.getAnimations({ subtree: true }))
        a.cancel();
    m.animate([{ translate: sitio, opacity: 1 }, { translate: sitio, opacity: 1, offset: 0.6 }, { translate: sitio, opacity: 0 }], { duration: 560 });
    m.firstElementChild?.animate([{ rotate: '0deg', scale: '1' }, { rotate: '15deg', scale: '1.12', offset: 0.28 }, { rotate: '7deg', scale: '1.05', offset: 0.6 }, { rotate: '11deg', scale: '1.08' }], { duration: 560, easing: 'ease-out' });
}
/** Do Mi Sol Do', Sol, y las dos baquetas a la vez: lámina, cuándo y con qué mano. */
const MELODIA = [[0, 0, 0], [2, 115, 1], [4, 230, 0], [7, 345, 1], [4, 520, 0], [2, 700, 0], [7, 700, 1]];
const TOTAL = 960;
/** Toca la melodía de entrar. Devuelve cuánto dura. */
export function melodia(caja, suena) {
    if (suena)
        for (const [i, en] of MELODIA)
            nota(i, en, en === 700 ? 0.85 : 1);
    if (quieto())
        return 0;
    const todas = laminas(caja);
    MELODIA.forEach(([i, en, mano]) => sacude(caja, i, en, mano ? 1 : -1));
    baquetas(caja).forEach((m, mano) => {
        const suyas = MELODIA.filter((x) => x[2] === mano);
        const donde = (i) => `${todas[i].offsetLeft + todas[i].offsetWidth / 2}px ${todas[i].offsetTop + todas[i].offsetHeight * (mano ? 0.6 : 0.68)}px`;
        const va = [{ translate: donde(suyas[0][0]), opacity: suyas[0][1] ? 0 : 1, offset: 0 }];
        const alza = [];
        suyas.forEach(([i, en], k) => {
            va.push({ translate: donde(i), opacity: 1, offset: en / TOTAL, easing: 'cubic-bezier(.4,0,.5,1)' });
            alza.push({ rotate: '0deg', scale: '1', offset: en / TOTAL, easing: 'cubic-bezier(.1,.7,.4,1)' });
            const luego = suyas[k + 1]?.[1] ?? TOTAL;
            alza.push({ rotate: '20deg', scale: '1.15', offset: (en + (luego - en) * 0.5) / TOTAL, easing: 'cubic-bezier(.6,0,.9,.5)' });
        });
        const fin = donde(suyas[suyas.length - 1][0]);
        va.push({ translate: fin, opacity: 1, offset: 0.84 }, { translate: fin, opacity: 0, offset: 1 });
        m.animate(va, TOTAL);
        m.firstElementChild?.animate(alza, TOTAL);
    });
    return TOTAL - 60;
}
/** Mientras el cantoral no está, una ola tranquila. */
export function espera(caja) {
    if (quieto())
        return () => { };
    const olas = laminas(caja).map((b, k) => b.animate([{ translate: '0 0' }, { translate: '0 -1.6vh' }, { translate: '0 0' }], { duration: 1300, delay: k * 90, iterations: Number.POSITIVE_INFINITY, easing: 'ease-in-out' }));
    return () => laminas(caja).forEach((b, k) => {
        const desde = getComputedStyle(b).translate;
        olas[k].cancel();
        b.animate([{ translate: desde }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
    });
}
/** El xilófono encoge hasta ser el logotipo de la cabecera; si no lo hay, se va por arriba. Debajo ya está el editor. */
export async function irse(caja, papel) {
    if (quieto())
        return;
    const logo = document.querySelector('.marca-casa svg');
    const sitios = logo ? [...logo.querySelectorAll('rect')].map((r) => r.getBoundingClientRect()) : [];
    const todas = laminas(caja);
    const easing = 'cubic-bezier(.55,-.14,.18,1)';
    const fijo = { fill: 'both', easing };
    const vuelos = [];
    for (const x of caja.querySelectorAll('u, span, .liston'))
        x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
    if (sitios.length === todas.length) {
        const [ox, oy] = [caja.offsetLeft, caja.offsetTop];
        // La inclinación se deshace a la vez, y así cada lámina acaba donde le toca.
        vuelos.push(caja.animate([{ transform: getComputedStyle(caja).transform }, { transform: 'none' }], { ...fijo, duration: 720 }));
        todas.forEach((b, k) => {
            const r = sitios[k];
            const x = r.left + r.width / 2 - ox - b.offsetLeft - b.offsetWidth / 2;
            const y = r.top + r.height / 2 - oy - b.offsetTop - b.offsetHeight / 2;
            vuelos.push(b.animate([{ transform: 'none' }, { transform: `translate(${x}px, ${y}px) scale(${r.width / b.offsetWidth}, ${r.height / b.offsetHeight})` }], { ...fijo, duration: 720, delay: k * 24 }));
        });
        logo?.animate([{ opacity: 0 }, { opacity: 0 }], 720 + 7 * 24);
    }
    else
        todas.forEach((b, k) => vuelos.push(b.animate([{ transform: 'none' }, { transform: 'translateY(-125vh)' }], { ...fijo, duration: 700, delay: k * 30 })));
    papel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 160, fill: 'both', easing: 'ease-in-out' });
    await Promise.all(vuelos.map((v) => v.finished)).catch(() => { });
}
