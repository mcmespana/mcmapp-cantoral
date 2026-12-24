# 🎄 Villancicos Solidarios — migración, subcategorías y packs

Guía de cómo entra en el cantoral todo lo de los Villancicos Solidarios y de
cómo se preparan los bloques («packs») del evento. El contrato de datos está en
`docs/CAMPOS_CANCIONES.md` §5; lo que tiene que hacer la app, en
`docs/PROMPT_APP_NAVIDAD.md`.

## 1. El modelo en dos frases

- Todo lo de Navidad vive en la categoría **N. Navidad**, partida en
  **subcategorías** (`{x_mcm_subcategoria: …}` en el `.cho`, catálogo en
  `songs/indice.json`):

  | slug | título | siglas | para qué |
  |------|--------|--------|----------|
  | `clasicos` | Villancicos clásicos | VC ⭐ | Tradicionales y populares de toda la vida. |
  | `actuales` | Villancicos actuales | VA ✨ | Villancicos nuevos, de grupos y cantautores de ahora. |
  | `versiones` | Versiones navideñas | VN 🎤 | Canciones de Navidad de la radio y adaptaciones de canciones conocidas. |
  | `otras` | Otras canciones | OC 🎶 | Las que se cantan en el evento sin ser de Navidad. |

  Títulos, siglas, emoji y orden se cambian en `indice.json` sin tocar ningún `.cho`.
- Una canción que ya está en el cantoral normal **no se copia**: se marca con
  `{x_mcm_tambien_en: navidad/otras}` y sale también en Navidad (y al revés: una de
  Navidad puede salir también en Himnos con `{x_mcm_tambien_en: himnos}`). Así nunca
  hay dos versiones que se desincronizan.

Todo se hace desde el admin: **🎄 Villancicos** en el menú.

## 2. Las tres fuentes y cómo se migra cada una

### 2.1 Word «Canciones nuevas» (las 19–66) → 📄 Importar del Word

`scripts/villancicos/Cantoral Villancicos Solidarios - Canciones Nuevas.docx`
(es el Google Doc exportado; **⟳ Traer la última versión** lo vuelve a bajar
pegando su enlace). El importador es `scripts/villancicos_docx.py` y está hecho
para las manías de ESE documento:

| En el Word | En el `.cho` |
|---|---|
| `19 - Hoy ha Nacido C/0` (estilo título) | `{title: Hoy ha Nacido}`, número de fichero 19, `{capo:}` si no es 0. `C/ 2 - 4` → cejilla 2 y un aviso. |
| Subtítulo gris bajo el título | `{artist:}` (las bromas tipo «Suuuuu» no, se avisan) |
| Acordes en un párrafo **a la izquierda** con espacios y letra **centrada** | Se miden las dos líneas en píxeles (Carlito = Calibri, con su negrita) cada una con su alineación, y cada acorde va a su sílaba. Comprobado contra las posiciones reales del PDF. |
| Dos columnas (tabla o sección) | En orden. Si una canción sigue arriba de la columna derecha, se pega a la suya y se avisa. |
| **Negrita** en toda la línea | Estribillo: `{soc}` … `{eoc}`, y de MAYÚSCULAS a normal (Dios, Señor, Belén… con mayúscula). |
| *Cursiva* | `<i>…</i>`: 2ª voz, eco, la parte del otro grupo. |
| <u>Subrayado</u> | `<u>…</u>`: altas / bajas. |
| Negrita en parte de una línea | `<b>…</b>` (énfasis, la respuesta del grupo…). |
| Nota pequeña / a la derecha: «**Estrofa 1**: Se añade bombo batería» | `{c: Estrofa 1}` + `{arr: Se añade bombo batería}` |
| «Toda la canción: sim SOL RE LA», «INTRO → RE MI fa#m (x2)», «Estrofa: …» | `{c: Toda la canción}` + `[Bm] [G] [D] [A]` |
| «Nota C: Todo lo que esté en cursiva tiene 2ª voz» | `{c: Nota C: …}` |
| `[CLAP]`, `[CLAP CLAP]` dentro de la letra | `[*CLAP]`: anotación encima de la letra (no es un acorde: no se transporta). Si una estrofa entera venía en un renglón, se parte tras cada `[CLAP]`. |
| `(CAMPANA)` dentro de la letra | `[*campana]` |
| `[Golpes + riff 🎸]`, `(1parte: suave)`, `🎺🎺🎺` | `{arr: …}` |
| `ESTRIBILLO` suelto / «… ESTRIBILLO» al final | `{chorus}` |
| `la-`, `si-7` · `Sol+`, `LA+` · `SOL +7` · `SIB` · `FA(rem)` · `RE/FA#` | Am, Bm7 · G, A (aquí «+» es mayor) · G G7 · Bb · F (Dm) · D/F# |

Cada canción se crea con su `{x_mcm_revisar: TO DO: PENDIENTE REVISIÓN ACORDES}`, su
`{meta: fuente Cantoral Villancicos Solidarios · Canciones nuevas (nº 19)}` (así se
sabe que ya está aunque se le cambie el título) y la pestaña **📄 Original**
del editor enseña la canción tal y como está en el Word.

**Qué mirar al revisar cada una** (lo que no puede saber una máquina):

1. Los avisos ⚠ que salen arriba (cejillas dobles, acordes raros, trozos que
   venían de la otra columna).
2. Que cada acorde caiga en su sílaba: el Word no siempre estaba bien alineado.
3. Estribillos: la negrita del Word a veces es énfasis, no estribillo
   (p. ej. en *Oh Happy Day* es la respuesta del coro).
4. Las cursivas: ¿2ª voz, eco o simplemente un pre-estribillo? Si es un
   pre-estribillo, mejor `{c: Pre-estribillo}` que cursiva.
5. Notas de broma o de ensayo («Repetimos la primera estrofa porque…»): fuera
   o a `{meta: comentario …}`.
6. La subcategoría.

**Las que ya están en el cantoral normal** (salen como «↪ Ya en Comunión»…):
si es la misma canción, **↪ Tráela a Navidad** (no se duplica). Si la del Word
es otra versión (ej. *Hallelujah* navideño, que no es el de Aleluya), créala
igualmente.

`python scripts/villancicos_docx.py list|show 19|extract --all` hace lo mismo
desde la terminal (a `scripts/staging_villancicos/`, fuera de git).

### 2.2 Cantoral de 2008 (solo PDF, las 1–18 y más) → 📕 Cantoral 2008

`scripts/villancicos/Cantoral Villancicos Solidarios 2008 - Actualizado.pdf`:
escaneado (28 páginas), con acordes a mano encima de algunas, corchetes en el
margen y notación antigua. No hace falta hacer capturas:
**🎄 Villancicos → 📄 Importar → 📕 Cantoral 2008**.

- A la izquierda, las páginas con sus canciones (índice hecho a mano en
  `scripts/villancicos/cantoral-2008.json`: título, el número del listado del
  Edificio Hucha cuando se sabe y una subcategoría sugerida) y si ya están:
  ⏳ falta, ✅ importada, ↪ ya en el cantoral normal, 🔗 traída.
- A la derecha, la página y, por canción, **✨ Leer con IA**: manda SOLO esa
  página a ✨ Añadir canción, que la lee con Claude, elige sola la canción
  pedida (una página trae 2-5) y pone la categoría Navidad y el número. Se
  revisa como siempre (las 🔎 dudas de la lectura primero) y al crear queda con
  `{meta: fuente Cantoral Villancicos Solidarios 2008 (p. 6)}` y su subcategoría.
  Solo le pide a Claude ESA canción de la página (no las vecinas): tarda
  menos y no confunde una con otra.
- **✨ En lote**: marca varias (casilla junto a cada una, o **☑ Marcar las
  numeradas** / **☑ Marcar todas las que faltan**) y **✨ Leer las marcadas**.
  Las lee el **servidor**, con la clave de la API del admin
  (`ANTHROPIC_API_KEY`) y el modelo de ⚙️ Ajustes, una página tras otra (una
  petición por página aunque traiga dos marcadas) y las crea **en borrador**
  (con el TO DO), con su número del papel (si está ocupado, al final y lo
  avisa), subcategoría y `{meta: fuente … (p. N)}`. Debajo sale cómo va cada una
  (✅ con su enlace y sus ❓ dudas · ⚠️ con el motivo); se puede cerrar el
  navegador: el lote sigue. El 📄 Original del editor lleva lo leído y las
  dudas. Lo mismo desde la terminal:
  `python scripts/admin/lote_2008.py 7 10 11` (números del papel; sin nada,
  lista las que faltan; `--pagina N`, `--todas`, `--prueba`).
  Código: `villancicos_api.read_2008_batch`; tests en
  `scripts/admin/test_villancicos_api.py`. **Para otro cantoral escaneado**,
  la receta está en `docs/IMPORTAR_CANTORAL_ESCANEADO.md`.
- Las que ya están en el cantoral normal (Alma misionera, Gratis, Himno del
  COM, Surgirá un mundo nuevo… unas 12) ofrecen **↪ Traer a Navidad**.
- Si ya está se sabe por su `{meta: fuente …}` con la página o por el título: igual,
  o parecido solo si los dos tienen 3 palabras o más
  (`villancicos_api.match_2008`). Así «Navidad (Mientras haya en la tierra un
  niño feliz)» ya no sale como *Mi Navidad*, ni «Es Navidad» como *Ya es
  Navidad*.

El lector (`scripts/admin/song_reader.py`) sabe de este cantoral: los acordes
escritos **a mano** cuentan (y si corrigen uno impreso, manda el de mano), los
corchetes del margen no son de la canción, `c/2` · `c-3` · `(c-2)` es la
cejilla, «DIME NIÑO DO C/4» es tono Do y cejilla 4, «Acordes y arreglo moderno
página B16» es una nota, y las canciones en catalán se quedan en catalán. La
notación `la-` / `si-7` (menor), `Sol+` (mayor) y `SOL +7` se entiende también
en ✨ al pegar texto.

Cuesta una llamada a Claude por página leída (unas 28 en total). Si una página
sale floja, se puede volver a leer, o hacer una captura más grande solo de esa
canción y soltarla en ✨.

### 2.3 Canciones que ya están en el cantoral normal

Pestaña **🎶 Canciones → ➕ Traer del cantoral normal**: buscas, eliges
subcategoría y **↪ Traer**. Se puede quitar igual («Quitar de Navidad»). Desde
el editor de cualquier canción, pestaña **📋 Datos extra → 🗂 Dónde sale**, se
hace lo mismo para cualquier categoría.

Del cantoral de 2008, ya están en el normal: *Somos Consolación*, *Gratis*,
*Alma misionera*, *Surgirá un mundo nuevo*… Esas se traen, no se importan.
(*Somos Consolación* se llegó a importar del Word como copia en Navidad; se
quitó y ahora se trae la de K. Himnos, que es la buena.)

### 2.4 Numeración

El número del fichero es el del cantoral de villancicos, el que la gente conoce
(«la 19»): las nuevas traen el suyo (19–66), las de 2008 van del 1 al 18 (el
importador no da esos números a otras) y **el himno y *Feliz Navidad* van las
dos en el 0**: son las especiales (abren y cierran cada pack) y el 0 se puede
compartir.

**Cambiar un número**: en 🎶 Canciones, escríbelo en la columna **Nº** y pulsa
Intro. Si está libre, la canción va ahí; si lo tiene otra, te pregunta y las
intercambia. También en 🔀 Reordenar (casilla de número o arrastrando; las del 0
salen aparte, en ⭐). Si una canción está en un número **apalabrado** que no es
el suyo (p. ej. una nueva que se coló en el 1, que es de *Dime Niño* del 2008),
sale un aviso naranja con **⤓ Llevar al final**.

**Un villancico nuevo va siempre al final.** En Navidad los números bajos no son
huecos libres (son del cantoral de 2008 y del Word por importar), así que, a
diferencia de las demás categorías (primer hueco libre), el número automático es
el mayor en uso o apalabrado **más uno** (`villancicos_api.end_number`). Vale
igual para ✨ Añadir canción, ➕ Nueva canción y el editor de la app; en el
selector 🔢 lo apalabrado sale como «reservado». Si hace falta uno concreto, se
escribe a mano.

### 2.5 Añadir un villancico que no está en ninguna fuente

**✨ Añadir villancico** (botón azul junto a las pestañas de 🎄, y la tarjeta
al principio de 🎶 Canciones) abre las mismas vías que ✨ Añadir canción, ya con
**N. Navidad**, el número del final y —si estás filtrando una subcategoría— esa
subcategoría elegida:

- **📋 Pegar letra, enlace o captura**: lee el portapapeles (una letra con
  acordes, un enlace —doceacordes, Cifra Club…— o una captura de pantalla).
- **📷 Foto o PDF**: abre el selector de archivos; lo lee la IA.
- **⌨️ Escribir o pegar a mano**: el asistente con la caja de texto, también
  admite arrastrar un archivo.
- **➕ En blanco**: ➕ Nueva canción con Navidad puesta, para rellenar en el
  editor.

La subcategoría es obligatoria en todas. Al crear, el villancico queda con su TO
DO de revisión y se abre en el editor; la lista de 🎄 se refresca sola.

## 3. Packs (playlists)

Los Villancicos Solidarios se cantan en **bloques de ~1 hora** (24 canciones,
con el himno y *Feliz Navidad* al principio y al final). Cada bloque es un pack:
`packs/<nombre>.json` en el repo (fuera de `songs/`, para no disparar el CI).

Pestaña **🎼 Packs** del admin:

- Lista de packs **agrupada por evento y año** (Evento → Edición → Repertorios): el
  año en curso primero y abierto, los anteriores plegados. Cada pack, con su
  número de orden y su duración frente al objetivo (verde / naranja si se pasa).
  **＋ pack** dentro de una edición trae ya evento, año, lugar, coro y el
  siguiente orden; **＋ edición** y **＋ Nuevo evento** amplían el catálogo.
- Editor: título, **evento** (del catálogo) y **año** (sus ediciones, con
  «＋ Nueva edición…»), lugar, **orden**, fecha, hora de inicio, objetivo en minutos y duración por defecto
  (2:30 si no se dice: caben ~24 por hora). Canciones con **la hora a la que
  empieza cada una**, tono y cejilla **de ese día** (no cambian la canción),
  duración (si la canción no tiene `{duration:}`) y notas (🎺🎻 instrumentos…).
- Ordenar arrastrando (⠿) o con ▲▼; **⏸ Pausa** para presentaciones de la hucha;
  **⭐ Himno + Feliz Navidad** pone los cuatro de los extremos.
- **Montar el pack** (al abrir uno, la lista de packs se esconde: **☰ Packs** la
  vuelve a sacar). Dos columnas:
  - **Izquierda, el pack**: cada canción con el **fondo del color de su
    subcategoría** (⭐ clásicos verde, ✨ actuales rosa, 🎤 versiones morado,
    🎶 otras naranja; se puede cambiar con `color` en `songs/indice.json` →
    `navidad.subcategories`), la hora a la que empieza, cuántas veces suena
    contando todo, tono · cejilla y duración. **✏️ Tono y notas** abre los campos
    para cambiarlos. Un clic en una fila la **marca**: lo siguiente que se añada
    va detrás de ella (y la marca baja con cada una); «＋ Lo que añadas va al
    final» la quita.
  - **Derecha, todo el repertorio** de Navidad, compacto, **por subcategoría y
    número** (aparte: himno y Feliz Navidad, y lo que está en los packs sin estar
    en Navidad). Cada una con las **veces que se ha cantado**: ⭕ 0 nunca,
    amarillo por debajo de la meta, verde si llega; ✓ si ya está en este pack.
    **Un clic la añade.** «solo las que faltan» deja solo las que no llegan.
  - Arriba, **Contar lo cantado en**: los packs de la edición (se puede elegir
    otra), marcados por defecto **todos menos los ensayos** (y menos el propio).
    Atajos: **Todos**, por la primera palabra del título (**Mañana**, **Tarde**…),
    **Anteriores** (los de `order` menor) y **Ninguno**. Lo que se toca a mano se
    recuerda por pack (en el navegador). **🎯 Que cada una suene N veces**: la
    meta (sin límites: solo colorea y cuenta las que faltan).
  - **📜 Otro pack al lado** (pestaña de la columna derecha): en vez del
    repertorio, se ve entero otro pack; por defecto **el mismo del año
    anterior** (mismo título; si no, mismo orden). Clic en una canción: se añade
    con **su tono, cejilla y notas de aquel día**; **⤵ Partir de este pack** (o
    «Añadir todas» si ya hay canciones) lo copia entero. Así un pack de 2026 se
    empieza desde el de 2025 y luego se retoca mirando el recuento.
  - **Mezcla**: barra con cuántas hay de cada tipo (sin himno ni Feliz Navidad)
    junto a la duración, y aviso «Llevas 2 ✨ actuales seguidas» justo donde se
    va a añadir.
  - **🎤 Ensayo (no cuenta)** en ⚙ Datos del pack: un ensayo no suma en el
    recuento. Sin marcar, se deduce del título («Ensayo 2»); marcado o
    desmarcado a mano se guarda como `"rehearsal": true/false` en el pack. Es
    solo del admin: **no se publica** en la app.
- **📋 Listado general y 🚫 desactivadas** (la «primera hoja» del Word del
  listado, la de todas las canciones de la edición). Es un pack más, marcado con
  `"listado": true` (⚙ Datos del pack → «📋 Listado general (la hoja)»), y
  **no cuenta** en el recuento por defecto (como los ensayos; se puede marcar a
  mano). Cada canción lleva su número del listado (`n`) y las **grises**
  —las que ese año no se cantan, pero algún día volverán— `"off": true`:
  - **Dónde se marcan: en 🎄 Canciones**, columna «En 2026» (la última edición
    de Villancicos Solidarios): **🚫 Desactivar / ↺ Activar**. Las desactivadas
    se van al final de la lista, tachadas. Por debajo es
    `POST /api/packs/song-off` (`packs.set_song_off`): toca el listado de la
    edición y, si no lo hay, lo crea con todas las de Navidad.
  - El listado **no sale como un pack más**: en 🎼 Packs va aparte, en su
    edición, como **📋 Listado y hoja** (con cuántas no se cantan). Abierto,
    cada fila tiene también **🚫 / ↺**; **↕ Por número** lo ordena y
    **＋ N de Navidad que faltan** añade las de Navidad que no están.
  - **🖨 Hoja**: la hoja a imagen del Drive (A4, dos columnas de N · Canción ·
    Tono · Pág · Cosas, cabecera negra, número en gris oscuro, **desactivadas en
    gris**, leyenda A/B y «Versión {mes año}»). Tono como en la hoja: «lam C/1».
  - Al montar cualquier pack de esa edición, la derecha saca las desactivadas
    de sus grupos y las deja **plegadas** al final («▸ 🚫 No se cantan en
    2026»: un clic las enseña), fuera de la meta («sin llegar» no las cuenta).
    Se pueden añadir igual si hace falta.
  - Las desactivadas **no se publican** (`publishable()` se salta los `off`);
    `n` sí viaja en el JSON del repo pero la app no lo usa.
  - Se importa del Word con `python scripts/packs.py importar-listado
    "<word>" --evento-id … --año 2026 --prefijo vs-2026 --solo-listado`: el gris
    se saca del **color del texto** (todo ≥ `#B0B0B0`) y la tabla se lee **por
    columnas** (izquierda y luego derecha), así queda en orden de número.
    2026: `packs/vs-2026-repertorio.json` (5 grises); 2025:
    `packs/hucha-2025-repertorio.json`.
- **📥 Desde playlist** (arriba en la lista de packs): un pack nuevo con las
  canciones de una playlist compartida en la app, por su **código de 4 cifras**
  (Firebase `playlistShares/<código>`, con `FIREBASE_URL` del `.env`). Usa los
  `items` de MCM Cantoral (tono, cejilla, notas, pausas) o, de MCM App, `songs`
  con su `transpose` pasado a tono. Cae en la edición abierta (o la del año) con
  el siguiente `order` y queda **sin guardar** para revisarlo; lo que no está en
  el repo queda como hueco para enlazar. Terminal: `python scripts/packs.py
  importar-playlist 0441 --evento-id villancicos-solidarios --año 2026 --titulo
  "Ensayo final" --fecha 2026-12-18 --ensayo` (`/api/packs/from-playlist/<código>`;
  tests en `test_packs.py` y `admin/test_villancicos_api.py`). Así salió
  `packs/ensayo-final-2026.json`.
- Exportar: **📋 WhatsApp** (texto al portapapeles), **🖨 Lista** (con horas),
  **🖨 Cancionero** (cada canción con acordes, **ya en el tono del pack**,
  pintada con la hoja de la app, una por página) y **⬇ .md**.
- Las canciones se enlazan por `categoría/slug` (el fichero sin número: no se
  rompe al renumerar). Lo que aún no está en Navidad se queda «🔗 buscar» con el
  título del listado y **se enlaza solo, por el título, en cuanto se importa**
  (solo con canciones de Navidad o traídas a Navidad: la *Hallelujah* de Aleluya
  no vale por la navideña; se sugiere pero no se enlaza).

### 3.1 Eventos, ediciones y coro

En la app los packs se ven como **repertorios de un evento**: **Evento → Edición
(año) → Repertorios**, y cada evento es de un **coro**. Eso se guarda con
estructura (no se deduce del título) en campos **opcionales** de cada pack:

| Campo | Tipo | Ejemplo |
|---|---|---|
| `eventId` | slug estable (`[a-z0-9-]+`) | `"villancicos-solidarios"` |
| `eventTitle` | texto, sin el año | `"Villancicos Solidarios"` |
| `year` | entero 2000-2100 (la edición) | `2026` |
| `place` | texto | `"Edificio Hucha"` |
| `choir` | `{"id"?, "name"}` (`name` obligatorio si viene) | `{"name": "Coro Consolación Castellón"}` |
| `order` | entero ≥ 0 (posición dentro de la edición; los packs empiezan en 1) | `1` |
| `start` | hora de inicio `HH:MM` | `"18:30"` |

- `event` (texto) **se mantiene**: lo leen MCM App y las versiones viejas de la
  app. Con `eventTitle` + `year` se **compone solo**: `"{eventTitle} {year}"` y,
  si hay lugar, `" · {place}"` (p. ej. «Villancicos Solidarios 2025 · Edificio
  Hucha»); lo que se haya escrito a mano en `event` no lo pisa. Sin esos dos
  campos, `event` queda como texto libre (packs sueltos).
- `choir.id`, si se pone, es la clave del coro en Firebase `/choirs` (la app la
  usa para enlazar con él); si no se sabe, basta `name`.
- Todo esto se **publica** tal cual en `songs/packs/data` (`publishable()`) junto
  a lo de siempre. Un pack sin los campos nuevos se publica igual que antes.

**Catálogo: `packs/eventos.json`** (no es un pack: `list_slugs()`, `load()`, el
publicador y el admin lo ignoran, y un pack no puede llamarse `eventos`):

```json
{
  "villancicos-solidarios": {
    "title": "Villancicos Solidarios",
    "choir": { "name": "Coro Consolación Castellón" },
    "editions": {
      "2025": { "place": "Edificio Hucha" },
      "2026": { "date": "2026-12-19" }
    }
  }
}
```

Cada edición puede llevar `place` y `date`. De ahí salen los valores por defecto
de un pack nuevo; lo que falta (la fecha de 2025, el lugar de 2026) se deja sin
poner: **no se inventa**. Desde el admin se amplía sin tocar el JSON:
**＋ Nuevo evento** (título y coro), **＋ edición** / «＋ Nueva edición…» (año y
lugar). Por terminal: `python scripts/packs.py list` enseña los packs; el
catálogo se edita a mano o desde el admin (API: `POST /api/pack-events`,
`POST /api/pack-events/<id>/editions`, `GET /api/pack-events/<id>/editions/<año>/new-pack`).

El slug de un pack (`packs/<slug>.json`) es su **clave en Firebase** y MCM Panel lo
nombra en `cantoralConfig.event.packs`: no se renombra sin avisar a MCM Panel.

Ya están cargados los del **Edificio Hucha 2025** sacados de
`scripts/villancicos/Listado canciones Edificio Hucha 2025.docx`: Repertorio
(con tono, página del cantoral en papel e instrumentos), Mañana 1–2, Tarde 1–4 y
cuatro packs antiguos (migrados a Villancicos Solidarios 2025, con su `order`:
Mañana 1-2, Tarde 1-4, Pack antiguo 1-4 y, el último, Repertorio). Para el año
que viene, con un listado igual:

```bash
python scripts/packs.py importar-listado "listado.docx" --evento-id villancicos-solidarios --año 2026 --prefijo "vs-2026"
```

Con `--evento-id` y `--año` rellena `eventId`, `eventTitle`, `place` y `choir`
desde `packs/eventos.json` y pone `order` según el orden del Word (el listado
general, «Repertorio», va el último); si la edición ya tiene packs, sigue a
partir del último. Sin esas opciones, `--evento "texto libre"` funciona como
antes.

`python scripts/packs.py list` y `python scripts/packs.py export <pack> [--md]`
funcionan sin el admin. Tests: `python scripts/test_packs.py` y, lo de montar un
pack en el admin, `node scripts/admin/test_pack_builder.js`.

**Cómo llegan a la app.** Al subir a `main` cualquier cambio en `packs/` (o en
las canciones), el workflow `.github/workflows/publicar-packs.yml` ejecuta
`python scripts/packs.py publish` y los deja en Firebase `songs/packs`, que es
de donde los lee MCM Cantoral (sus «Repertorios»). Cada canción va resuelta a
su categoría y su fichero de ese momento; las que todavía no están en el
cantoral salen en el bloque como un aviso «🎵 Título (aún no está en la app)»
en vez de desaparecer. Se puede lanzar a mano desde GitHub → Actions → «Publica
los packs en la app», y `python scripts/packs.py publish --dry-run` enseña qué
subiría y qué falta en cada pack.

Qué bloques ve la gente en la app y en qué orden lo decide **MCM Panel**
(«Cantoral · Navidad»); el repo solo publica los packs, nunca
`songs/cantoralConfig`.

## 4. Formato con significado en el `.cho`

| Marca | Significa | En la app |
|---|---|---|
| `<i>…</i>` | 2ª voz / eco | Cuando la app lo pinte (`APP_MARKUP`, abajo). |
| `<u>…</u>` | altas / bajas | Ídem. |
| `<b>…</b>` | énfasis dentro de una línea | Ídem. |
| `[*CLAP]` | anotación encima de la letra | Ya se ve (como un acorde). |
| `{arr: …}` | indicación de arreglo (instrumentos, dinámica) | Ya se ve, a la derecha, y se puede ocultar. |
| `{c: Estrofa 1}` / `{c: Nota C: …}` | etiqueta de sección / nota | Ya se ve. |

Las etiquetas de marcado no cruzan nunca de una línea a otra.

**Quién las ve.** MCM Cantoral las pinta ya; MCM App todavía no (enseñaría
«<i>» tal cual). Por eso `content` (que leen las dos) va sin ellas y las
canciones que las tienen llevan además `contentMarkup`, con ellas, que solo
usa MCM Cantoral. `APP_MARKUP` (en `scripts/chordpro.py`) es el interruptor
para cuando MCM App también las pinte: se pone a `True`, `content` pasa a
llevarlas y `contentMarkup` deja de hacer falta.

## 5. Lo que queda para el fork «MCM Cantoral»

Todo lo de aquí está pensado para que un fork de la app centrado en el cantoral
(o un «modo Navidad» dentro de MCM App) sea solo configuración: Navidad con sus
subcategorías y sus canciones prestadas, y los packs. Ver la Fase 2 de
`docs/PROMPT_APP_NAVIDAD.md`.
