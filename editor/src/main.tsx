import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-400-italic.css';
import '@fontsource/atkinson-hyperlegible-next/latin-600.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import '@fontsource/marcellus/latin-400.css';
import { createRoot } from 'react-dom/client';
import { almacen } from './almacen';
import { App } from './App';
import './estilos.css';

// Con el editor abierto se ha puesto una versión nueva y sus trozos ya no están: se guarda y se recarga, una vez.
addEventListener('vite:preloadError', (e) => {
  const ya = sessionStorage.getItem('recargado');
  if (ya && Date.now() - Number(ya) < 20_000) return;
  e.preventDefault();
  sessionStorage.setItem('recargado', String(Date.now()));
  almacen.persistir();
  location.reload();
});

const raiz = document.getElementById('root');
if (raiz) createRoot(raiz).render(<App />);
