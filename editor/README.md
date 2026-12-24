# Editor nuevo del cantoral (en pruebas)

Una web para editar las canciones: los acordes sobre la letra, el ChordPro y la hoja que se ve en las apps, a la vez.
**De momento no guarda nada**: los cambios se quedan en el navegador de quien prueba. El gestor de verdad sigue siendo `scripts/admin/`.

```bash
npm install
npm run dev        # prepara los datos desde ../songs y arranca
npm test           # incluye comprobaciones con todas las canciones (necesita python3)
npm run lint
npm run build
```

- `src/motor/`: ChordPro sin interfaz. Todo lo que cambia una canción devuelve cambios mínimos `{from, to, insert}`, y lo que no se toca queda byte a byte igual.
- `src/estado.ts`: la canción abierta. Hay un solo documento y un solo historial de deshacer para todas las vistas.
- `src/ui/`: las vistas. La hoja se pinta con `mcm-sheet.js`, el mismo código que usan las apps; `scripts/datos.mjs` lo copia de `scripts/admin/static/`.
- `src/motor/app.ts` repite en TypeScript lo que `crear_songs_json.py` y `packs.py` quitan antes de publicar. Un test comprueba que dan lo mismo.
