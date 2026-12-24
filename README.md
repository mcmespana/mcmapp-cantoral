# mcmapp-cantoral
[![Canciones subidas a la app](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/generate_and_upload.yml/badge.svg)](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/generate_and_upload.yml)
[![Canciones subidas a la app](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/sincroniza-cambios-firebase.yml/badge.svg)](https://github.com/mcmespana/mcmapp-cantoral/actions/workflows/sincroniza-cambios-firebase.yml)

Incluye...
* Todas las canciones del Cantoral MCM en formato Chord Pro
* Generador del songs.json y un uploader automático a la MCM App
* Conversor de acordes en formato tabulado a formato Chord Pro
* **Cantoral Admin** (`scripts/admin/`, se lanza con `scripts/C. Admin Cantoral - MAC.command` o `- WINDOWS.bat`): lo principal del repo; importar, editar y revisar canciones. Ver `scripts/admin/README.md`
* Packs de canciones (`packs/*.json`, `scripts/packs.py`) que publica `.github/workflows/publicar-packs.yml` en Firebase `songs/packs`
* Guía para agentes: `AGENTS.md`
## Automatizaci\xC3\xB3n de songs.json

Este repositorio incluye un flujo de trabajo de GitHub Actions que genera
autom\xC3\xA1ticamente la \xC3\xBAltima versi\xC3\xB3n de `songs.json` y la publica en Firebase.
Cada vez que se hace push a la rama `main` se ejecutan las siguientes acciones:

1. Se ejecuta `scripts/crear_songs_json.py` para crear un nuevo archivo
   `songs-vX.json` en la carpeta `songs`.
2. Si se ha generado un nuevo archivo, se confirma y sube el cambio al repositorio.
3. El archivo resultante se env\xC3\xADa a la base de datos de Firebase y se
   actualiza el campo `songs/updatedAt` con la marca de tiempo actual.

Para que la publicaci\xC3\xB3n en Firebase funcione es necesario definir dos
**Secrets** en el repositorio de GitHub:

- `FIREBASE_URL`: URL base de la Realtime Database (por ejemplo
  `https://tu-proyecto.firebaseio.com`).
- `FIREBASE_TOKEN`: token con permisos de escritura en la base de datos.

Una vez configurados, cualquier push a `main` crear\xC3\xA1 la nueva versi\xC3\xB3n de
`songs.json`, la subir\xC3\xA1 al repositorio y actualizar\xC3\xA1 Firebase de forma
autom\xC3\xA1tica.

El flujo solo se ejecuta cuando se env\xC3\xADan cambios a la carpeta `songs` en la rama `main`. Cuando esto ocurre se realizan las siguientes acciones:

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
