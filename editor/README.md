# Editor del cantoral

La web para llevar el cantoral entero: ordenar y editar canciones, traerlas de fuera, montar los repertorios de Navidad y publicar.
Sustituye a la interfaz de `scripts/admin/static`, que sigue funcionando al lado. Qué función del viejo está dónde: [`docs/FUNCIONES_EDITOR.md`](../docs/FUNCIONES_EDITOR.md).

## Cómo funciona

- El navegador tiene **todo el cantoral en memoria** (`src/almacen.ts`). Cada acción es una función pura de `src/motor/` que devuelve un `Lote`: qué ficheros quedan y cuáles se mueven. Por eso todo se puede deshacer.
- Los cambios se acumulan y se guardan en el navegador. **Publicar** los manda juntos a `POST /api/editor/publicar`, que hace un solo commit y lo sube.
- El servidor es el mismo del gestor (`scripts/admin/server.py`); lo del editor está en `scripts/admin/editor_api.py`. Las conversiones de Word, LaTeX, doceacordes, fotos y MusicXML son las de siempre, en Python.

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

## Dónde está cada cosa

| Qué | Dónde |
| --- | --- |
| ChordPro, catálogo, repertorios, importar, imprimir (sin interfaz, con tests) | `src/motor/` |
| La canción abierta: un documento y un historial de deshacer para todas las vistas | `src/estado.ts` |
| Pantallas | `src/ui/`; el menú y las rutas en `src/App.tsx` y `src/navegar.ts` |
| Colores, medidas y todas las clases | `src/estilos.css` |
| El color de cada categoría (la vidriera) | `src/motor/colores.ts` |
| La portada de entrada | `src/ui/portada/` |
| Escuchar mientras se corrige (YouTube y audios) | `src/ui/escucha/`; las notas de cada acorde, en `src/motor/sonido.ts` |

- Lo que cambia una canción devuelve cambios mínimos `{from, to, insert}`: lo que no se toca queda byte a byte igual.
- El editor tiene su propio estilo, distinto al del cantoral: una pared blanca con la luz de una vidriera. Cada categoría es un vidrio, y su color va en lo que lleve `data-luz` (`--luz`, `--vidrio`). Los botones y enlaces son siempre `--accion`, y los avisos `--aviso`.
- En el escritorio (desde 1240 px) la lista enseña la hoja al pasar por encima o con las flechas. Intro abre y `x` elige.
- La hoja se pinta con `mcm-sheet.js`, el mismo código que usan las apps. `scripts/hoja.mjs` lo copia de `scripts/admin/static/`.
- `src/motor/app.ts` repite lo que `crear_songs_json.py` y `packs.py` quitan antes de publicar. Un test comprueba que dan lo mismo.
