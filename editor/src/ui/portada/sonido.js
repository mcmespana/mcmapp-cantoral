/** Un xilófono de madera, hecho aquí: no hay ningún audio que bajar. */
/** Semitonos desde el primer Do. */
const ALTURA = [0, 2, 4, 5, 7, 9, 11, 12];
let ctx = null;
let salida = null;
let golpe = null;
/** El navegador solo deja sonar si empieza en una pulsación: se llama en ella, aunque suene luego. */
export function despertar() {
    try {
        if (!ctx) {
            ctx = new AudioContext();
            const tope = ctx.createDynamicsCompressor();
            tope.threshold.value = -12;
            tope.connect(ctx.destination);
            salida = tope;
            // El toque seco de la baqueta: un soplo de ruido que se apaga enseguida.
            golpe = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.012), ctx.sampleRate);
            const x = golpe.getChannelData(0);
            for (let i = 0; i < x.length; i++)
                x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3;
        }
        if (ctx.state !== 'running')
            void ctx.resume();
    }
    catch { /* Sin sonido se entra igual. */ }
    return ctx;
}
/** La lámina `i` dentro de `en` milisegundos. */
export function nota(i, en = 0, fuerza = 1) {
    const c = despertar();
    if (!c || !salida)
        return;
    const t = c.currentTime + 0.005 + en / 1000;
    const f = 440 * 2 ** ((72 + ALTURA[i] - 69) / 12);
    const lado = c.createStereoPanner();
    lado.pan.value = -0.3 + i * 0.085;
    lado.connect(salida);
    // Las láminas se afinan con el tercer armónico; el sexto es el brillo del golpe. Las graves duran más.
    for (const [por, nivel, dura] of [[1, 0.42, 0.75 - i * 0.045], [3, 0.13, 0.2], [6.1, 0.05, 0.06]]) {
        const o = c.createOscillator();
        const g = c.createGain();
        o.frequency.setValueAtTime(f * por * 1.02, t);
        o.frequency.exponentialRampToValueAtTime(f * por, t + 0.025);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(nivel * fuerza, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dura);
        o.connect(g).connect(lado);
        o.start(t);
        o.stop(t + dura + 0.02);
    }
    const s = c.createBufferSource();
    const g = c.createGain();
    s.buffer = golpe;
    g.gain.value = 0.16 * fuerza;
    s.connect(g).connect(lado);
    s.start(t);
}
