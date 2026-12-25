# mcmapp-cantoral
[![Canciones subidas a la app](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/generate_and_upload.yml/badge.svg)](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/generate_and_upload.yml)
[![Canciones subidas a la app](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/sincroniza-cambios-firebase.yml/badge.svg)](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/sincroniza-cambios-firebase.yml)

Las canciones del cantoral de MCM en ChordPro, el editor para llevarlas y lo que las publica en las apps.

| Carpeta | Qué hay |
| --- | --- |
| `songs/` | Las canciones, por categorías, con el índice y las etiquetas |
| `packs/` | Los repertorios |
| `peticiones/` | Lo que pide la gente |
| `editor/` | **El editor nuevo**: la web para ordenar, editar, traer y publicar |
| `scripts/` | Los programas de Python. En `scripts/admin/` está el servidor del editor y la interfaz de antes |
| `fuentes/` | Los originales de los que se traen canciones: Word, PDF, LaTeX y villancicos |
| `lanzadores/` | Para arrancar cosas con doble clic |
| `docs/` | Guías. Dónde está cada función del gestor de antes: `docs/FUNCIONES_EDITOR.md` |
| `deploy/` | Cómo está montado en el NAS |
| `api/` y `vercel.json` | La versión de prueba en Vercel, que no guarda nada |
| `archivo/` | Lo viejo que ya no se usa |

Para agentes: `AGENTS.md`.

## Qué pasa al publicar

Al llegar a `main` un cambio en `songs/`, GitHub genera `songs/songs-vX.json` con `scripts/crear_songs_json.py`, lo guarda en el repositorio y lo sube a Firebase con `scripts/update_firebase.py`. Los repertorios los sube `scripts/packs.py`. Hacen falta dos secretos en GitHub: `FIREBASE_URL` y `FIREBASE_TOKEN`.

## Campos de canción en `songs-vX.json`

Cada entrada de canción puede incluir, además de los clásicos
(`title`, `filename`, `author`, `key`, `capo`, `content`), estos
campos opcionales — emitidos sólo cuando existen — que provienen de
*custom directives* MCM dentro del propio `.cho`:

| Campo JSON       | Directive en `.cho`              | Tipo                       | Descripción |
|------------------|----------------------------------|----------------------------|-------------|
| `rhythm`         | `{meta: ritmo …}`                     | string                     | Patrón rítmico ("parones+rasgueo", "balada 6/8"…). |
| `album`          | `{album: …}`                     | string                     | Álbum/disco donde aparece la versión de referencia. |
| `liturgicalTime` | `{meta: tiempo …}`                    | string                     | Tiempo litúrgico y/o fiestas (separados por ` \| `). |
| `source`         | `{meta: fuente …}`                    | string                     | Origen del chordpro (ej. `doceacordes.es - Parroquia San Bruno`). |
| `videoEmbed`     | `{meta: video URL}`                   | string                     | URL embebible del vídeo principal. |
| `youtubeLinks`   | `{meta: youtube Label \| URL}` (repetible) | `[{label, url}, …]`   | Lista ordenada de enlaces YouTube (orden = prioridad). |
| `audioLinks`     | `{meta: audio Label \| URL}` (repetible)   | `[{label, url}, …]`   | Lista ordenada de grabaciones internas (Drive, mp3…). |
| `comment`        | `{meta: comentario …}`                | string                     | Comentario libre (no se renderiza en el chordpro). |
| `tags`           | `{tag: a}` `{tag: b}`                   | `[slug, …]`                | Etiquetas libres y transversales. |
| `subcategory`    | `{x_mcm_subcategoria: clasicos}`       | string (slug)              | Subcategoría dentro de su categoría (catálogo en `songs/indice.json`). |
| `alsoIn`         | `{x_mcm_tambien_en: navidad/otras}`    | `[{category, subcategory}]`| Otras categorías donde se ve, sin duplicar el `.cho`. |
| `duration`       | `{duration: 3:30}`               | string `m:ss`              | Duración aproximada (para los packs). |

Detalle completo en `docs/CAMPOS_CANCIONES.md`. Todo lo de Navidad y los packs
de los Villancicos Solidarios, en `docs/VILLANCICOS_SOLIDARIOS.md`.

Estas directives **no se imprimen** en el cuerpo de la canción que ve
el cantor: `scripts/crear_songs_json.py` las extrae a campos propios
del JSON y las elimina del campo `content` antes de emitirlo.

Edición desde el admin local: panel **🎬 Multimedia** del editor de
canción + acción rápida (icono ➕📺 / ➕🎧) en el catálogo. Las
canciones importadas con **🎸 Importar de doceacordes.es** rellenan
estos campos automáticamente con un scraping de la página oficial.
