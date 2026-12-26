import { jsx as _jsx } from "react/jsx-runtime";
import '@fontsource-variable/gabarito/wght.css';
import '@fontsource/rubik/latin-400.css';
import '@fontsource/rubik/latin-400-italic.css';
import '@fontsource/rubik/latin-500.css';
import '@fontsource/rubik/latin-600.css';
import '@fontsource/rubik/latin-700.css';
import { createRoot } from 'react-dom/client';
import { almacen } from './almacen';
import { App } from './App';
import { ponerEnMarcha, recogerCompartido } from './instalada';
import { volverAlDestino } from './navegar';
import './estilos.css';
// Con el editor abierto se ha puesto una versión nueva y sus trozos ya no están: se guarda y se recarga, una vez.
addEventListener('vite:preloadError', (e) => {
    const ya = sessionStorage.getItem('recargado');
    if (ya && Date.now() - Number(ya) < 20_000)
        return;
    e.preventDefault();
    sessionStorage.setItem('recargado', String(Date.now()));
    almacen.persistir();
    location.reload();
});
// Las letras se piden ya, mientras se abre el cantoral: si llegan luego, los títulos y los botones cambian de ancho.
for (const f of ['700 16px "Gabarito Variable"', '500 16px Rubik', '600 16px Rubik'])
    document.fonts?.load(f).catch(() => { });
volverAlDestino();
const raiz = document.getElementById('root');
void recogerCompartido().then(() => { if (raiz)
    createRoot(raiz).render(_jsx(App, {})); });
void ponerEnMarcha();
