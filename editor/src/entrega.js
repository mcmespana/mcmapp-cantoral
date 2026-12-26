let espera = null;
export const dejar = (e) => {
    espera = e;
    dispatchEvent(new Event('entrega'));
};
export function recoger() {
    const e = espera;
    espera = null;
    return e;
}
