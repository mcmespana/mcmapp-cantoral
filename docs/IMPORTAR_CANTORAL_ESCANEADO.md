# Importar un cantoral escaneado (PDF) con IA, en lote

Receta para pasar al repo un cantoral **en papel o en PDF escaneado** (sin
texto que copiar) leyéndolo con Claude, de golpe y sin gastar la cuota de
Claude Code. Se hizo para el cantoral de Villancicos Solidarios de 2008
(`docs/VILLANCICOS_SOLIDARIOS.md` §2.2) y está pensada para repetirla con el
próximo.

> Si el cantoral es un **Word** o tiene texto copiable, esto no hace falta: va
> por `docx_extra.py` («📥 Importar del cantoral») o por el conversor de
> `villancicos_docx.py`. Esto es para cuando solo hay imágenes.

## 1. Qué hay ya hecho (y qué es del 2008)

| Pieza | Dónde | ¿Genérica? |
|---|---|---|
| Leer una página (foto o PDF) con Claude, pidiendo **solo** unas canciones | `song_reader.read_files(..., only=[títulos])` | ✅ |
| Lo leído → `.cho` (acordes en español → inglés, estribillos, versos sin acordes deducidos 👁) | `song_import.import_text` | ✅ |
| Crear el `.cho` en borrador (TO DO), con número y subcategoría | `server._create_song` | ✅ |
| Emparejar lo que lee la IA con lo pedido (título, o primer verso entre paréntesis) | `villancicos_api.pair_read_songs` / `title_score` | ✅ |
| Saber si una canción del índice ya está en el repo: por su `{fuente:}` con la página (aunque la IA cambiara el título) y si no por título, estricto | `villancicos_api.pair_page_songs` + `match_2008` | ✅ (el nombre es histórico) |
| **El lote**: página a página, un reintento, estado por canción, crear y poner `{fuente:}` | `villancicos_api.read_2008_batch(..., category_key, source, file_label)` | ✅ con parámetros |
| Índice a mano del PDF (qué canciones hay en cada página) | `scripts/villancicos/cantoral-2008.json` | 📄 formato reutilizable, contenido del 2008 |
| Rutas del admin `/api/villancicos/pdf/index`, `/page/<n>`, `/bulk` | `villancicos_api.register` | ❌ fijas al 2008 y a Navidad |
| Pantalla 📕 con casillas, «✨ Leer las marcadas» y progreso | `static/villancicos.js` + `index.html` | ❌ dentro de 🎄 Villancicos |
| Terminal | `scripts/admin/lote_2008.py` | ❌ plantilla para copiar |
| Números 1–18 «apalabrados» para el papel | `villancicos_api.owners` / `end_number` | ❌ solo Navidad |

Test que demuestra que el lote vale para otra categoría y otra fuente:
`test_lote_vale_para_otro_cantoral_escaneado` en
`scripts/admin/test_villancicos_api.py`.

## 2. Receta para un cantoral nuevo

1. **El PDF** en una carpeta de `scripts/` (p. ej. `scripts/pascua-1999/`). Da
   igual que pese: se manda a Claude **página a página** (`pypdf`).
2. **El índice a mano**, mismo formato que `cantoral-2008.json`:
   ```json
   {
     "_comment": "Qué es, de dónde sale y qué significa cada campo.",
     "file": "Cantoral Pascua 1999.pdf",
     "pages": [
       {"page": 1, "songs": [], "note": "Portada"},
       {"page": 2, "songs": [
         {"title": "Resucitó", "n": 1, "sub": ""},
         {"title": "Aleluya (Cantad al Señor un cántico nuevo)"},
         {"title": "Resucitó", "repeat": true}]}
     ]
   }
   ```
   - `title`: el impreso. Si es genérico o se repite («Navidad», «Aleluya»),
     pon **entre paréntesis el primer verso**: la IA lo usa para no confundirla
     con su vecina y el emparejador lo busca en la letra.
   - `n`: el número del papel, **solo si se sabe** (si está ocupado, va al final
     y lo avisa). `sub`: subcategoría sugerida, si la categoría tiene.
   - `repeat: true`: la misma canción otra vez en el PDF (no se vuelve a leer).
   - Hacerlo es mirar el PDF una vez; vale la pena: con él se sabe qué falta,
     se lee solo lo pedido y nada se crea dos veces.
3. **Dónde van y con qué número**: la categoría (`category_key` de
   `songs/indice.json`) y si los números del papel deben quedar reservados
   (como el 1–18 en Navidad: `villancicos_api.owners`) o basta el primer hueco.
4. **La fuente**: un texto con la página, p. ej.
   `"Cantoral Pascua 1999 (p. {page})"`. Así se sabe qué está importado y se
   puede volver al papel desde cualquier canción.
5. **Lanzarlo**:
   - Rápido (terminal): copiar `scripts/admin/lote_2008.py`, cambiar el índice
     y llamar a `read_2008_batch(server, wanted, page_pdf, category_key=…,
     source=…, file_label=…)`. Primero `--prueba`, luego 3-4 canciones,
     revisarlas, y después el resto.
   - Bien (admin): ver §3. Recordatorio de `AGENTS.md`: **si solo se puede usar
     desde la terminal, está a medias**.
6. **Revisar** en el admin: cada una sale con su TO DO; en el editor, la
   pestaña 📄 Original trae lo que leyó la IA y sus ❓ dudas. `python
   scripts/revisar_cho.py` y `arreglar_cho.py` para lo mecánico. Quitar el TO DO
   al darla por buena.

## 3. Pendiente para el próximo: sacarlo de 🎄 Villancicos

Para no copiar y pegar la pantalla 📕, el siguiente paso natural es:

- Un **registro de cantorales escaneados**: un JSON por cantoral (el índice de
  arriba) con además `"category"`, `"source"` y `"label"`, en
  `scripts/escaneados/*.json`.
- Rutas genéricas `/api/scan/<slug>/index`, `/page/<n>` y `/bulk`, que son las
  de `villancicos_api.register` (§ «El cantoral de 2008») con el slug en vez
  del 2008 fijo. Las del 2008 pueden quedar como alias.
- La pantalla 📕 como una vista propia («📕 Cantorales escaneados», con un
  selector de cantoral) reutilizando `villPdf*` / `villBulk*` de
  `static/villancicos.js`.
- `lote_2008.py` → `lote_escaneado.py <slug> [números…]`.

## 4. Lo aprendido (por qué está hecho así)

- **En el servidor, con la clave de la API del admin** (`ANTHROPIC_API_KEY`, el
  modelo y el esfuerzo de ⚙️ Ajustes), no desde Claude Code: se paga en la
  cuenta de la API y no gasta la cuota de la sesión.
- **Una petición por página y pidiendo solo las que hacen falta**
  (`sr.only_hint`). Leer la página entera para quedarse con una era más lento
  y caro, y abrir varias a la vez desde el navegador hacía que la IA se
  liara. Si en una página hay dos marcadas, van en la misma petición.
- **De una en una, con un reintento**: un fallo (página ilegible, la API caída)
  marca esas canciones con ⚠️ y el lote sigue con las demás.
- **Emparejar títulos con cuidado**: en un cantoral los títulos cortos se
  parecen mucho («Navidad», «Mi Navidad», «Es Navidad», «Ya es Navidad»). Un
  parecido de 0,82 (lo que usan los packs) daba por importadas canciones que
  no lo estaban. Ahora: igual, o parecido **solo si los dos títulos tienen 3
  palabras o más**; un primer verso entre paréntesis vale si sale en la letra.
- **Todo en borrador**: nada llega a la app hasta que una persona lo revisa
  (TO DO + `{fuente:}` con la página).
- **El número del papel**, si está libre; si no, al final y con aviso (nunca
  pisa otra).
- **El estado del lote va en un fichero** (`scripts/admin/.lote-2008.json`,
  fuera de git), no en memoria: en el NAS el admin corre con **2 workers de
  gunicorn** y cada «¿cómo va?» puede caer en un worker distinto del que está
  leyendo. Si el admin se reinicia a mitad, lo ya creado queda en el repo y a
  los 15 min sin noticias el lote se da por cortado; se relanza lo que falte
  (las creadas ya salen como ✅ y no se repiten). El 📄 Original se guarda en
  el navegador que estaba mirando el lote.
- **Tras actualizar el código hay que reiniciar el admin** (`git pull` + `docker
  restart`, ver `deploy/ugreen-nas/README.md`). Si no, el navegador ya tiene los
  botones nuevos pero el servidor no sus rutas, y sale «The method is not
  allowed for the requested URL».
- **El lector ya sabe de cantorales antiguos** (acordes a mano encima de los
  impresos, `la-` / `Sol+`, `c/2` = cejilla, corchetes del margen, dos
  columnas). Si el próximo tiene otras manías, se añaden al `SYSTEM` de
  `song_reader.py` **con su test** en `test_song_reader.py`.
- **Tests sin red**: cliente de Claude falso que devuelve el JSON de cada
  página. En los fixtures, letras tradicionales o inventadas, no con derechos.
