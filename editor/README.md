# Editor del cantoral

La web para llevar el cantoral entero: ordenar y editar canciones, traerlas de fuera, montar los eventos con sus repertorios y publicar, entre varios a la vez.
Sustituye a la interfaz de `scripts/admin/static`, que sigue funcionando al lado. Qué función del viejo está dónde: [`docs/FUNCIONES_EDITOR.md`](../docs/FUNCIONES_EDITOR.md).

## Cómo funciona

- El navegador tiene **todo el cantoral en memoria** (`src/almacen.ts`). Cada acción es una función pura de `src/motor/` que devuelve un `Lote`: qué ficheros quedan y cuáles se mueven. Por eso todo se puede deshacer.
- En la web, lo que se cambia se guarda solo en la base de datos y lo ven los demás en segundos (`src/almacen.ts`, `POST /api/editor/guardar`). **Publicar** elige qué sale a las apps, y va en segundo plano: cómo va se ve en `#/publicaciones`. Cómo funciona por dentro, en `docs/BASE_DE_DATOS.md`.
- En el NAS los cambios se acumulan en el navegador y **Publicar** los manda juntos a `POST /api/editor/publicar`, que hace un solo commit y lo sube.
- Las apps enlazan a una canción con `#/abrir/<categoría>/<fichero>` (cada trozo, con `encodeURIComponent`). No cambiar esa dirección: hay móviles con versiones viejas.
- El uso principal es en ordenador. A partir de 1700 px hay lista de al lado al editar, y a partir de 2100 (2K), columnas en el catálogo y los datos de la canción abiertos (final de `src/estilos.css`).
- El servidor es el mismo del gestor (`scripts/admin/server.py`); lo del editor está en `scripts/admin/editor_api.py`. Guarda en git (el NAS) o en Postgres (la nube): [`docs/BASE_DE_DATOS.md`](../docs/BASE_DE_DATOS.md). Las conversiones de Word, LaTeX, doceacordes, fotos y MusicXML son las de siempre, en Python.

```bash
npm install
# En otra terminal, el servidor en modo prueba (no guarda nada):
#   cd ../scripts/admin && CANTORAL_PRUEBA=1 python3 -c "import server; server.app.run(port=8765, threaded=True)"
npm run dev
npm test           # incluye comprobaciones con todas las canciones (necesita python3)
npm run lint
npm run nas        # compila en ../scripts/admin/static/nuevo, que es lo que sirve el NAS: va en el commit
```

⚠️ Sin `CANTORAL_PRUEBA=1`, Publicar hace commit y push de verdad.

⚠️ En `src/` no puede haber `.js` compilados junto a los `.ts`: Vite elige el `.js` y los cambios del `.ts` no llegan a la web. Por eso `tsc` no escribe nada (`noEmit`) y git los ignora.

## Instalado y sin conexión

Se instala como aplicación (`public/app.webmanifest`), y sin conexión se abre y se sigue editando.

- `sw/sw.js` guarda la página y sus trozos. La página se pide **siempre** a la red y la copia solo sale si no contesta: nadie se queda con un editor viejo. `/api/` no pasa por ahí. `vite.config.ts` le pone la lista de archivos y la versión, que sale de lo que hay dentro: un despliegue que solo cambia canciones no es una versión nueva.
- Las canciones para abrir sin conexión están en `src/copia.ts` (IndexedDB): lo último que se supo del servidor. Al volver la conexión se sigue desde ahí y se junta como siempre. Al salir de la cuenta, o si el servidor dice que la sesión no vale, se borran.
- Con una versión nueva sale un botón para actualizar; nunca se recarga solo. Lo lleva `src/instalada.ts`, igual que instalar, lo que se comparte desde el móvil (`compartir`) y los archivos `.cho` que se abren con la app.
- Los iconos salen de `scripts/iconos.mjs`. Al cambiar de verdad cómo se ve el editor, rehacer también `captura-ancha.jpg` y `captura-movil.jpg`, que salen al instalar.
- Con `npm run dev` no hay nada de esto: se prueba con `npm run build` y `npm run preview`.

## Direcciones y pestañas

Todo lo que se ve tiene su dirección: `#/sitio/lo-que-sea?filtro=esto` (`navegar.ts`). Lo que una pantalla enseña según se elige (filtros, búsqueda, qué está abierto) va en la dirección con `useEnRuta` o `ponerCon`, no en un `useState`: elegir deja un paso atrás, teclear no. `#/abrir/<categoría>/<fichero>` es el enlace fijo de las apps y no se cambia.

Con base de datos se puede tener el editor en varias pestañas: cada una guarda lo suyo aparte (`companeros.ts`, `trabajo:<pestaña>`) y se ven los cambios unas a otras. Sin ella, o proponiendo, trabaja solo la que se está mirando.

## Dónde está cada cosa

| Qué | Dónde |
| --- | --- |
| ChordPro, catálogo, repertorios, importar, imprimir (sin interfaz, con tests) | `src/motor/` |
| La canción abierta: un documento y un historial de deshacer para todas las vistas | `src/estado.ts` |
| Pantallas | `src/ui/`; el menú y las rutas en `src/App.tsx` y `src/navegar.ts` |
| Instalar, versiones y lo que llega de fuera | `src/instalada.ts`, `src/ui/Instalada.tsx`, `sw/sw.js` |
| La copia para abrir sin conexión | `src/copia.ts`; quién la usa, `src/almacen.ts` y `src/sesion.ts` |
| Colores, medidas y todas las clases | `src/estilos.css` |
| Las secciones: nombre, dibujo y color | `src/secciones.ts` |
| El color de cada categoría y de cada evento | `src/colores.ts` |
| Quién más está, juntar lo de dos personas y las propuestas | `src/companeros.ts`, `src/motor/juntar.ts`, `src/propuestas.ts` |
| Coros y sus playlists | `src/coros.ts` (lo que hay, la playlist abierta y su guardado), `src/motor/listas.ts` (leer y escribir como las apps), `src/ui/Coros.tsx` y `src/ui/Playlist.tsx`; en el servidor, `scripts/admin/coros_editor.py` |
| Ajustes de la app MCM Cantoral | `src/motor/navidad.ts` (leer, preparar para guardar, qué ve la gente hoy) y `src/ui/AppCantoral.tsx`; en el servidor, `scripts/admin/app_cantoral.py` |
| El correo del Buzón | `src/ui/Correos.tsx`; en el servidor, `scripts/admin/correo.py` |
| La portada de entrada: el sonido del xilófono en `sonido.ts` y cómo se mueve en `baile.ts` | `src/ui/portada/` |
| Escuchar mientras se corrige (YouTube y audios) | `src/ui/escucha/`; las notas de cada acorde, en `src/motor/sonido.ts` |
| Oír lo escrito con guitarra | Qué suena y cuándo, `src/motor/guitarra.ts`; el sonido, `src/ui/escucha/guitarra.ts` |
| Poner una progresión clic a clic | `src/motor/fila.ts` y `src/ui/VistaAcordes.tsx` |
| Arreglos y comentarios encima de un verso | `src/motor/arreglos.ts` y `src/ui/VistaAcordes.tsx` |
| Los atajos: un atajo nuevo se apunta ahí y sale en la ventanita (`?`) y en Ajustes | `src/atajos.ts`; la ventanita, `src/ui/Atajos.tsx` |
| Proponer la grabación de las que no tienen | `src/grabaciones.ts`, `src/motor/grabaciones.ts` y `src/ui/Grabaciones.tsx`; las ya buscadas, en `src/grabaciones.json`; en el servidor, `scripts/admin/grabaciones.py` |

- Lo que cambia una canción devuelve cambios mínimos `{from, to, insert}`: lo que no se toca queda byte a byte igual.
- El estilo se llama «Siete notas» y es distinto al del cantoral. Los colores tienen dos trabajos: `--acento` (frambuesa) es lo que se pulsa, lo elegido y los acordes, siempre el mismo; `--c` dice dónde estás, y lo pone `tinte()` en cada sección, categoría y evento. Un acorde nunca lleva el color de su nota. La cabecera de cada sección lleva su ficha de color, el título en tinta y un tono suave de fondo: nunca una banda maciza. Los títulos van en Gabarito y todo lo demás en Rubik.
- Lo que se pulsa es redondo; lo que se rellena, las filas y las teclas de los acordes tienen esquinas. Las casillas, los desplegables y la equis de buscar son nuestros, no los del navegador: basta con usar `input`, `select` y `details` normales. Un `input` de casilla suelto dentro de `.ajuste` sale como interruptor.
- Una sola escala: letra de 13, 14, 16, 18, 22, 25, 30 o 44 px; esquinas de 6, 10, 14 o 22; espacios de 2, 4, 6, 8, 12, 16, 20, 24 o 32. Lo comprueba `src/escala.test.ts`. La letra de la canción y el móvil dibujado van aparte: sus medidas son las que hacen que cada acorde caiga en su sílaba.
- Es una herramienta para quien la usa a fondo: en ordenador lo de uso diario está a la vista y con su nombre, no en «Más» (⋯). En una canción, arriba va lo que es de la canción y abajo, con los acordes, lo que se le hace a la letra (`inicio` y `fin` de `VistaAcordes`).
- Las vistas de una canción se ponen y se quitan, y la raya entre dos (`src/ui/Tirador.tsx`) cambia su ancho; se recuerda por aparato. La primera se queda con lo que sobra. La letra va en columnas desde 1060 px de ancho, y una estrofa no se parte entre dos.
- La marca ↵ y el número de estrofa salen de la hoja de verdad, medida en un móvil que no se ve (`src/ui/enElMovil.ts`).
- Todo se hace con el teclado. Si lo que se pulsa desaparece, `src/foco.ts` lleva el foco a lo que ocupa su sitio: no hace falta hacerlo en cada pantalla. Lo que se pulsa es un `button` o un enlace, nunca un `div`.
- Un solo botón `principal` a la vista. En escritorio, lo que solo hace falta con el ratón encima no se ve el resto del tiempo.
- Al pulsar, el botón se hunde al momento y vuelve despacio (`--sale`). Los menús salen de su botón y los diálogos suben un poco. Lo que se abre con el teclado, como la paleta, no se anima. En un diálogo, `data-foco` dice dónde se empieza a escribir.
- Antes de dar por buena una pantalla: 1280×720, 1440×900 y 2560×1440, claro y oscuro, y luego iPad y móvil; y con títulos, etiquetas y nombres larguísimos.
- En el escritorio (desde 1240 px) la lista enseña la hoja al pasar por encima o con las flechas. Intro abre y `x` elige.
- La hoja se pinta con `mcm-sheet.js`, el mismo código que usan las apps. `scripts/hoja.mjs` lo copia de `scripts/admin/static/`.
- `src/motor/app.ts` repite lo que `crear_songs_json.py` y `packs.py` quitan antes de publicar. Un test comprueba que dan lo mismo.
