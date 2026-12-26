# Cantoral Admin

> Aquí están el servidor y la interfaz de antes. La nueva es [`editor/`](../../editor/README.md), servida en `/nuevo/`; qué función está dónde: [`docs/FUNCIONES_EDITOR.md`](../../docs/FUNCIONES_EDITOR.md).

Mini app local (Flask + Alpine.js, sin build step) para gestionar el cantoral
de la **Familia Consolación**.

## Arrancarlo

**Windows**: doble-click en `lanzadores/C. Admin Cantoral - WINDOWS.bat`
**Mac/Linux**: doble-click en `lanzadores/C. Admin Cantoral - MAC.command`

O a mano:
```bash
pip install flask pillow
python scripts/admin/server.py
# abre http://127.0.0.1:8765/
```

## Qué hace

### Dashboard
Contadores en vivo: cuántas canciones tienes en `/songs`, cuántas hay en el
cantoral .docx, cuántas faltan, cuántas tienen `📝 TO DO` pendiente, cuántas
son tuyas que no están en el cantoral.

### Peticiones de la gente (🙋)
Botón destacado en el Dashboard (**🙋 Consultar peticiones de la gente**) y
pestaña propia en el menú. Consulta lo que la gente envía desde la app y que el
**MCM Panel** también muestra: **solicitudes de canciones** (`songs/solicitudes`)
y **reportes de fallitos** (`songs/fallitos`) de la Realtime Database.

Al pulsar **Consultar y guardar** descarga de Firebase, lo funde con el histórico
y lo guarda en `peticiones/peticiones.json` (en la raíz del repo). Las peticiones
que desaparecen de Firebase (ya resueltas) se conservan marcadas como archivadas.
Con el botón **📦 Guardar en el repo (commit)** hace `git add/commit/push` solo de
la carpeta `peticiones/` (no toca otras ediciones `.cho` en curso).

**Variables:** no hace falta añadir nada nuevo. Reutiliza el `FIREBASE_URL` del
`.env` de la raíz que ya usan los scripts de sincronización. `FIREBASE_TOKEN` es
**opcional**: como el nodo `songs` es de lectura pública (la app lo lee sin
login), basta con la URL. Ver `peticiones/README.md`.

### Catálogo (📋)
Tabla con todas las canciones del repo. Cada fila lleva badges:
- ✅ existe en repo + en cantoral
- ➕ solo en repo (canción manual que añadiste tú)
- 📝 con TO DO pendiente de revisión

Filtros: por categoría, por TO DO, por "solo manuales", buscador.

**Orden** (desplegable de la barra o pulsando en la cabecera **#**, **Título**,
**Autor** o **Categoría**; otra vez en la misma, al revés):
- 📂 **Por categoría** (por defecto): en el orden del índice, con una fila de
  cabecera por categoría (pulsándola se filtra esa) y dentro por número.
- 🔢 **Por número**: todos los 1, luego los 2… (a igual número, por categoría).
- 🔤 **Por título** (A–Z sin mirar tildes) y 👤 **por autor** (sin autor, al
  final).

Se recuerda en el navegador. Código en `static/catalogo_orden.js`; tests:
`node scripts/admin/test_catalogo_orden.js`.

**Acciones masivas**: marca varias con su checkbox y la barra de arriba permite
poner o quitar el estado de revisión en bloque, y **mover todas a otra
categoría** de una vez. Al mover, los números se reparten sobre la marcha (sin
chocar entre ellas ni con lo que ya hay, y saltándose los reservados del
cantoral) y se hace backup de cada archivo antes de tocarlo. Una canción que ya
esté en la categoría destino se deja como está en vez de renumerarla sin motivo.

### Editor de canción

Click en cualquier título → editor con 3 pestañas + panel lateral de metadatos.

#### 🎨 Visual
La pestaña principal de trabajo. Cada letra es un `<span>` independiente
(preserva el ancho variable estilo Word) y los acordes flotan absolutamente
encima centrados sobre la letra a la que apuntan.

**Drag de acordes** — al SOLTAR:
| modificador  | comportamiento |
| ------------ | -------------- |
| (ninguno)    | snap al inicio de palabra más cercano |
| `Shift`      | snap a inicio de **sílaba** (silabeado español) |
| `Alt`        | sin snap, carácter a carácter (pixel-perfect) |

**Edición de acordes**:
- Doble-click sobre un acorde → prompt para cambiar texto (vacío = borrar).
- Click derecho → borrar con confirmación.
- `Supr` con acorde seleccionado → borrar.
- Botón **"+ Acorde"** → activa modo añadir, click en una letra para insertar.

**Edición de letra**:
- Doble-click en la letra de una línea → prompt para editar el texto entero.
  Los acordes intentan reubicarse en la misma palabra del nuevo texto.

**Selección de líneas** (gutter izquierdo `○`):
- Click en gutter → selecciona/desmarca línea.
- `Shift`+click → selección de rango.
- Líneas seleccionadas habilitan la toolbar de acciones.

**Toolbar de acciones**:
- 🟡 **Marcar estribillo** — envuelve la selección en `{soc}…{eoc}`.
- **Quitar marca** — elimina los marcadores cercanos.
- 📋 **Copiar acordes** — guarda en portapapeles el patrón de acordes de la
  selección (con su letra original para mapear por palabra).
- 📥 **Pegar acordes** — aplica el patrón a la selección actual, alineando
  por _palabra_: acorde de la palabra N origen → palabra N destino. Después
  solo hay que retocar a mano lo que haga falta.
- 🔁 **Estribillo** — repite un bloque `{soc}…{eoc}` ya existente **debajo de la
  selección** (o al final si no hay), con una blanca a cada lado.

**Deshacer / rehacer** — `Ctrl/Cmd+Z` y `Ctrl/Cmd+Shift+Z` (o `Ctrl+Y`), y los
botones ↶ ↷ de la barra. Cubre **todo** lo que se hace en el visual: mover un
acorde, editar letra, borrar o duplicar líneas, transponer, cambiar metadatos…

El enganche está en `commitParsed()`, por donde pasan todas las mutaciones, así
que una operación nueva entra en el historial sin tocar nada. Guarda contenidos
enteros (el `.cho` serializado), no diffs: son unos pocos KB por paso y el tope
son 60. Dentro de un campo de texto manda el `Ctrl+Z` del navegador — si lo
secuestrásemos no se podría deshacer lo que se está escribiendo. Lo que teclees
en el Raw deja **un** paso al salir de la pestaña, no uno por pulsación.

**Grupo «Líneas»** — trabajar con líneas enteras sin bajar al Raw. Todo actúa
sobre la selección e inserta **debajo** de ella (o al final si no hay):

| acción | atajo | qué hace |
| ------ | ----- | -------- |
| 🗑 Borrar | `Supr` / `Retroceso` | borra las líneas marcadas (confirma a partir de 3) |
| ⧉+ Duplicar | `Ctrl/Cmd+D` | duplica la selección con letra y acordes |
| ⧉ Copiar / 📌 Pegar debajo | — | copia el bloque entero (letra + acordes) y lo pega donde quieras, tantas veces como haga falta |
| ␣ Blanco | `Ctrl/Cmd+Enter` | línea en blanco de separación |
| ＋ Letra | — | línea de letra nueva, se abre para escribirla |
| 📋 Pegar texto | — | pega un bloque de texto: una línea por verso, opcionalmente envuelto en `{soc}`/`{eoc}` |
| ▲ ▼ | `Alt+↑` / `Alt+↓` | sube o baja el bloque |
| arrastrar el `○` | — | mueve la línea (o todo el bloque marcado) donde la sueltes |

**La selección respeta las líneas exactas que marcas.** Si marcas la 1 y la 5,
duplicar/copiar/mover/borrar actúan sobre esas dos y no sobre el tramo 1-5. La
excepción es **🟡 Marcar estribillo**, que por definición necesita un bloque
seguido: si la selección está salteada avisa de que marcará todo el tramo.

**Edición de letra en línea** — doble-click en una letra abre un input **en el
sitio de la línea**, con la misma fuente, y los acordes siguen flotando encima
mientras escribes (antes era un `prompt()` del navegador que tapaba la canción).
`Enter` confirma, `Esc` cancela y `Tab` salta a la siguiente línea de letra para
repasar una estrofa del tirón. Si escribes `[acordes]` entre corchetes se
parsean como acordes de verdad; si no, los que ya había se reubican en la misma
palabra del texto nuevo.

Ojo con la diferencia: **⧉ Copiar** se lleva el bloque completo (letra +
acordes) para repetirlo; **📋 Copiar patrón** se lleva sólo los acordes para
aplicarlos a *otra* letra.

Sin líneas seleccionadas, `Supr` sigue borrando el acorde marcado.

**↕ Cómoda / Compacta** — densidad del documento. La compacta quita el aire
entre líneas (~17 % menos de alto) para ver más canción de una vez; se recuerda
en `localStorage`. Es seguro: los acordes se posicionan midiendo los caracteres
ya renderizados, y el toggle vuelve a llamar a `layoutChords()`.

**Atajos de teclado**: `Ctrl/Cmd+S` guarda · `Esc` quita la selección.

#### 📝 Raw
ChordPro crudo, editable como texto plano, pero **con formato**: directivas en
gris, `{c: comentarios}` en naranja, `{soc}`/`{eoc}` en ámbar y `[acordes]` en
azul. Sincroniza con el Visual al cambiar de pestaña.

Trae **números de línea** y marca con un subrayado ondulado rojo los corchetes
que **no parecen un acorde** (`[Xyz]`, o un `[Do]`/`[Fa]` que se quedó sin
traducir en un import), con el recuento al pie. El detector es a propósito
permisivo: antes no señalar un acorde raro pero válido que pintar de rojo media
canción.

Está hecho con un `<pre>` coloreado justo detrás de un `<textarea>` de texto
transparente. Las dos capas comparten fuente, tamaño, interlineado y modo de
salto de línea — **si se toca una hay que tocar la otra**, o el cursor deja de
caer sobre la letra que se está escribiendo. Detalles que importan:

- El `<pre>` es una **rejilla de dos columnas** (nº de línea + código) y el
  textarea se coloca encima **sólo de la segunda**. El número vive en la misma
  fila que su línea, así que cuando una línea larga hace *wrap* la fila crece y
  el número sigue cuadrado. Con una columna aparte se iría desplazando.
- El borde va en el contenedor, no en cada capa: si lo llevara cada una, el
  ancho de contenido no coincidiría y el texto bailaría.
- Las directivas salen en gris pero **no** más pequeñas: un `font-size` distinto
  en la capa de color descuadraría el cursor, ya que el textarea no puede estilar
  partes de su propio texto.

#### 👁 Preview — como en la app
La canción pintada con **el mismo código que la app** (`static/mcm-sheet.js`,
la hoja de MCM Cantoral empaquetada): mismos cortes de línea, estribillos,
números de estrofa, plegado de repeticiones y columnas en iPad. Se elige el
aparato (📱 móvil 390 px, iPad horizontal o vertical, a su tamaño real y
escalado para caber), acordes sí/no, vista completa o compacta, DO RE MI / C D
E, el estilo del estribillo y el modo oscuro. Las opciones se recuerdan en el
navegador.

En **📝 Raw**, el botón «📱 Ver en el móvil» pone el móvil al lado del texto:
se escribe a la izquierda y se ve a la derecha cómo queda (se repinta al dejar
de escribir y conserva el scroll). Sale encendido de serie si la ventana es
ancha. La misma vista previa se usa al ✨ añadir canción y al importar de
doceacordes.

Como `crear_songs_json.py`, quita del cuerpo las directivas que no llegan a
la app (`/api/app-preview/config` → `cp.MEDIA_DIRECTIVES` y la marca de
acordes deducidos) y pasa aparte autor, tono y cejilla.

`static/mcm-sheet.js` es **generado** y, desde el 10/12/2026, sale de
**MCM Cantoral** (repo `mcmcantoral`, la app del coro en los Villancicos),
que lleva la hoja de MCM App más lo suyo (atril por páginas, partituras…).
Cuando cambie la hoja, en `mcmcantoral` `npm run build:sheet-bundle` (lo
escribe aquí si los dos repos están uno al lado del otro) y commitearlo.
Generarlo desde `mcmapp/mcm-app` lo dejaría sin esas mejoras. Un test de la app comprueba
que pinta byte a byte lo mismo que el WebView. Sin el fichero, la vista previa
vuelve al render sencillo de antes.

### 🎼 Partitura (pestaña del editor)

Lo que un instrumento tiene que tocar —la intro del violín, el riff de la
trompeta, un puente o la parte entera— escrito en **ABC** dentro del `.cho`
(`{start_of_abc: Violín · Intro}` … `{end_of_abc}`). La pestaña lista las que
hay, cada una pintada como pentagrama (abcjs, del CDN la primera vez), y con
**＋ Intro / Puente / Final / Toda la canción** abre el formulario:
instrumento, dónde va (en «Puente», antes de qué línea), el texto ABC con la
vista previa al lado y un **mini tutorial** plegado con ejemplos. Si falta la
cabecera (`X:`, `L:`, `K:`) se pone sola con el tono de la canción. **Sin
saber ABC**: debajo hay un **teclado de piano** (dos octavas, ± 8ª): se elige
la duración (semicorchea … redonda), se tocan las teclas y cada nota se
escribe al final del ABC con la armadura de `K:` y las alteraciones del
compás en cuenta (en Sol, el Fa♯ sale «F» y el Fa natural «=F»); también
silencio, fin de compás y ⌫. Las figuras de duración van dibujadas (SVG):
los caracteres musicales de Unicode salían como «?» en iOS. Suena un pitido
con cada tecla, y **▶ Escuchar** toca la partitura entera (en cada una de la
lista y en la vista previa del formulario; **🐢 Despacio** la toca más lenta
para aprenderla): las notas las da abcjs (`tune.setUpAudio()`) y suenan con
WebAudio, sin soundfont ni nada que descargar (`abcPlayNotes`). En Safari 17+
suena también con el móvil en silencio (`navigator.audioSession`). El editor
visual enseña el bloque tal cual y no lo toca; la vista previa «como en la
app» pone en su sitio una línea «🎼 Violín · Intro (partitura)» mientras MCM
App no las pinte (`chordpro.APP_ABC`). Código en `static/partituras.js`; tests
de lo puro: `node scripts/admin/test_partituras.js`.

Una partitura nueva empieza en 4/4 (`M:4/4`) y el teclado **pone la barra de
compás sola** al completarlo (⌫ la quita junto con su nota); con otro `M:`
cuenta con ese. Los pentagramas se reparten en **compases por línea según el
ancho** (2 en móvil, 3 en tablet, 4 en pantalla ancha, `abcWrap`), igual que
en la app: por eso importa que el ABC tenga sus barras `|` bien puestas; si un
«compás» lleva 18 corcheas, no hay por dónde partirlo y sale apelotonado.

**📥 Importar de MuseScore / Finale / Sibelius…** (botón de la lista o
«Importar MusicXML…» en el formulario): se sube el **MusicXML** que exporta
cualquier programa de partituras (`.musicxml`, `.xml` o el comprimido `.mxl`;
en MuseScore: Archivo → Exportar → MusicXML) y sale el ABC en el formulario
para revisarlo y escucharlo antes de poner. Se elige la **parte**
(instrumento; el nombre del bloque sale de ella: «Trumpet in B♭» → Trompeta) y
los **compases** (desde/hasta, ↻ Aplicar), sin volver a subir el fichero. Se
convierte: notas, silencios, puntillos, ligaduras, tresillos, alteraciones
(según la armadura y el compás), cambios de armadura y de compás, tempo,
repeticiones, dobles barras y el cifrado (`<harmony>` → `"D7/F#"`); las notas
de adorno se saltan y de varias voces se coge la primera. **MIDI no**: no lleva
compases ni alteraciones bien escritas; que lo abran en MuseScore y exporten
MusicXML. No escribe nada: `POST /api/abc/musicxml` (multipart `file` y,
opcionales, `part`, `first`, `last`, `voice`) → `{title, parts, part, first,
last, abc}`. Código en `musicxml_import.py`; tests: `python
scripts/admin/test_musicxml_import.py`.

**En qué tono se guarda** (10/12/2026): una partitura se guarda siempre en el
**tono de los acordes** (el `{key:}`, lo que pisa la guitarra, sin cejilla) y
en **nota real**. La app la sube después lo que diga el tono, la cejilla
(de serie la sigue: suena como los demás) y el instrumento de cada uno (la
trompeta en Si♭, +2). Como quien escribe suele hacerlo en lo que suena (Do con
cejilla 2 → en Re), si la canción lleva cejilla el formulario pregunta **«¿En
qué tono está escrita?»**: en el de los acordes o en lo que suena con la
cejilla. Al importar se preselecciona mirando la armadura; si no cuadra con
ninguno, el de los acordes. Una parte que transporta (`<transpose>` del
MusicXML: trompeta en Si♭, saxo…) se pasa a nota real. Al poner, se transporta
con abcjs (`ABCJS.strTranspose`: notas, armadura y cifrado). Lo puro:
`abcGuessWritten`, `abcStoreShift`, `abcKeyLabel` en `static/partituras.js`.

**Revisión de tono** (16/12/2026). Cada partitura de la pestaña dice si está
en el tono de los acordes («✓ En Sol, el tono de los acordes») o qué le pasa:
«⚠ Está en Si♭ y debería estar en Sol (parece escrita en lo que suena con la
cejilla 3). Bájala 3 semitonos», con **Arreglar** para moverla de un toque.
También reconoce la escrita para trompeta/clarinete en Si♭ (+2) o saxo alto
en Mi♭ (−3). Mira la **armadura** del `K:` (La menor = Do mayor) contra los
**acordes** de la letra, que son lo que manda (la app sube la partitura lo
mismo que los acordes, más la cejilla); si el `{key:}` no cuadra con ellos,
lo avisa («corrige el {key:}»). Antes de proponer moverla mira sus **notas**:
si ya casan con los acordes, lo que está mal es solo el `K:` (se copió de un
`{key:}` equivocado) y lo dice sin proponer moverla; y si su armadura es la
del `{key:}` pero los acordes dicen otro tono, pide mirarlo en vez de
adivinar. Cada partitura lleva además **−½ tono / +½ tono** (también en el
formulario): la mueve un semitono con abcjs (notas, armadura y cifrado) y
cambia el texto de la canción, con su deshacer; se guarda al pulsar 💾.

**De todo el cantoral**: en el inicio, «🎼 partituras con el tono mal» cuenta
las que no están bien y, al pulsarlo, las lista con su aviso; cada canción
abre el editor en la pestaña 🎼 (`GET /api/abc/tonos`, `?todas=1` también
las buenas). En la terminal: `python scripts/tonos_abc.py [--todas|--json]`.
La misma revisión en tres sitios y con los mismos casos de prueba:
`scripts/tonos_abc.py` (el informe; `python scripts/test_tonos_abc.py`),
`abcToneCheck` en `static/partituras.js` (la pestaña;
`node scripts/admin/test_partituras.js`) y `utils/abcToneCheck.ts` de MCM
Cantoral (el editor y el visor de la app).

**¿En qué tono escribo la partitura?** En el de los acordes, como si no
hubiera cejilla, y en nota real. Una canción en SOL con cejilla 3 (suena en
SI♭): la partitura, en SOL. Si mañana va con cejilla 4 o con la 1, no se toca:
la app la sube lo que diga la cejilla de ese día. Y la trompeta en Si♭ suena
un tono **por debajo** de lo que lee: para que suene DO lee RE; eso también lo
pone la app (+2) a quien tiene elegida la trompeta. Si en MuseScore se
escribió en lo que suena o con la trompeta transpuesta, al importarla se
pregunta y se pasa sola; y si alguna ya está mal, la revisión lo dice.

### Etiquetas (🏷)

Etiquetas **libres y transversales** de las canciones: "viejunas", "domingo de
ramos", "infantiles"… Cruzan las categorías a propósito.

La **fuente de verdad son los `.cho`**, con `{tag: a}` `{tag: b}` en la cabecera.
`songs/tags.json` es solo el **catálogo** de presentación (nombre bonito, emoji,
alias) y es **opcional**: una etiqueta sin declarar funciona exactamente igual,
se ve con el slug capitalizado. Se declara el día que se consolida, no antes.

De ahí que todo el admin distinga dos operaciones que parecen la misma:

| | Qué toca | Reversible |
| --- | --- | --- |
| Editar nombre / emoji / alias / destacada | `songs/tags.json` | sí, trivial |
| Renombrar el **slug**, fundir «reescribiendo», borrar de todas | los `.cho` (con backup de cada uno) | por backup |

**Dónde se etiqueta** — en los cuatro sitios donde uno está de todas formas:

1. **Editor de canción → pestaña ➕ Datos extra**, arriba del todo. Chips + input
   con autocompletado sobre las etiquetas que ya existen; `Enter` acepta la
   resaltada, `↑`/`↓` navegan, `Retroceso` con el input vacío quita la última.
   Solo ofrece **crear** si de verdad no existe ninguna igual — que es lo que
   frena la degeneración del vocabulario (`viejunas`/`viejuna`/`antiguas`).
2. **Catálogo, en bloque**: marca varias canciones y usa la barra de acciones
   masivas — un picker para *poner* y otro para *quitar*, y **Aplicar
   etiquetas**. También hay filtro por etiqueta (incluidos «sin etiquetas» y
   «con alguna»), y el buscador del catálogo mira también las etiquetas.
3. **Al importar** (📥 Importar del cantoral): una fila de etiquetas **para todo
   lo que se importe**, y por canción un botón **✨ etiquetas** que propone
   etiquetas *ya existentes* según el título, la sección de destino y la letra.
   `✨ Sugerir etiquetas para las visibles` las pide todas de golpe. Nunca
   inventa vocabulario nuevo: propone y tú aceptas con un toque.
   Etiquetar mientras importas es la única forma de que las etiquetas se pongan
   de verdad — en una sesión aparte, en un editor de texto, no pasa nunca.
4. **Pestaña 🏷 Etiquetas**: la gestión del vocabulario.

**La pestaña 🏷** lista todas las etiquetas (declaradas y descubiertas) con su
uso, en qué categorías vive cada una y si está declarada. Al abrir una:

- **Nombre visible y emoji** — cambiarlos NO toca ningún `.cho`.
- **Destacada** y **orden**, para la fila de destacadas de la app.
- **Alias** — otros slugs que se colapsan sobre esta. Es la forma barata de
  arreglar un duplicado sin reescribir nada.
- **✏️ Slug…** — renombra el identificador reescribiendo los `.cho` que la usan.
  Solo hace falta si el slug está mal de verdad; para cambiar cómo se ve está el
  nombre.
- **Fundir con otra** — *como alias* (no toca ficheros, reversible) o
  *reescribiendo los `.cho`* (definitivo, deja el vocabulario limpio).
- **Zona peligrosa** — *quitar del catálogo* (la etiqueta sigue en las
  canciones, solo pierde nombre bonito y emoji) o *borrar de todas* (la quita de
  los `.cho`).
- La lista de sus canciones, con enlace directo al editor de cada una.

Al hacer push a `main`, el CI regenera `songs-vX.json` con el campo `tags` de
cada canción y publica el catálogo resuelto en `songs/tags` de Firebase. Si no
hay ninguna canción etiquetada, **la app ni siquiera enseña el botón de
etiquetas**: no aparece una puerta que no lleva a ningún sitio.

Contrato completo en `docs/CAMPOS_CANCIONES.md` §6.

### 🎄 Villancicos Solidarios
Sección propia en el menú (`static/villancicos.js` + `villancicos_api.py`), con
tres pestañas:

- **🎶 Canciones** — todo lo de Navidad agrupado por subcategoría (Villancicos
  clásicos / actuales / Versiones navideñas / Otras canciones, con sus siglas),
  las propias y las **traídas** de otras categorías (`{x_mcm_tambien_en: navidad/…}`:
  no se copian ni se mueven). Cambiar la subcategoría en la fila o en bloque,
  **➕ Traer del cantoral normal**, «Quitar de Navidad» y «＋ también en…» para
  llevar una de Navidad a otra categoría.
- **✨ Añadir villancico** (botón junto a las pestañas y tarjeta de 🎶) — las
  vías de ✨ Añadir canción (pegar letra, enlace o captura · 📷 foto o PDF ·
  escribir a mano) y ➕ En blanco, ya en Navidad, con la subcategoría que estés
  mirando y el número **del final**: en Navidad los números bajos son del
  cantoral de 2008 y del Word por importar, así que un villancico nuevo no
  ocupa «el primer hueco» sino el mayor número en uso + 1
  (`villancicos_api.end_number`; también al crear sin número desde la app).
- **Nº ✎** — en 🎶 Canciones el número de cada canción se escribe en su fila
  (Intro): libre → va ahí; ocupado → pregunta e intercambia; **0 = especiales**
  (himno y *Feliz Navidad*, las dos en el 0). Si una canción está en un número
  **apalabrado** que no es el suyo (1-18 = cantoral de 2008; 19-66 = cada
  canción del Word), sale un aviso naranja con **⤓ Llevar al final**
  (`villancicos_api.misplaced`: vale si su `{meta: fuente …}` es la del 2008 o el
  «(nº N)» del Word, o si se llama como la del Word).
  Tests: `python scripts/admin/test_villancicos_api.py`.
- **📄 Importar → 📕 Cantoral 2008** — el PDF escaneado página a página: la
  página al lado de sus canciones (índice a mano en
  `fuentes/villancicos/cantoral-2008.json`) y **✨ Leer con IA**, que manda solo
  esa página a ✨ Añadir canción y elige la canción pedida. Al crearla queda con
  su página en `{meta: fuente …}` y su subcategoría. Necesita `pypdf` (en
  `requirements.txt`: hay que reconstruir la imagen de Docker).
  **✨ En lote**: marca varias (o ☑ Marcar las numeradas) y ✨ Leer las
  marcadas: las lee el servidor con la clave de la API, una página tras otra,
  y las deja en borrador (TO DO) con número, subcategoría y página
  (`POST/GET /api/villancicos/pdf/bulk`; terminal:
  `python scripts/admin/lote_2008.py 7 10 11`). Para otro cantoral
  escaneado: `docs/IMPORTAR_CANTORAL_ESCANEADO.md`.
- **📄 Importar → 📄 Word** — las 51 canciones del Word de canciones nuevas, una
  a una: a la izquierda cómo están en el Word («como en el papel», cada acorde en
  su columna) y a la derecha cómo se verán en la app (o el ChordPro, editable).
  Número y subcategoría, **📥 Crear y revisar** (con su TO DO y la pestaña
  📄 Original) y **Siguiente que falta →**. Las que ya están en el cantoral
  normal ofrecen **↪ Tráela a Navidad**. **⟳ Traer la última versión** baja el
  Google Doc otra vez.
- **🎼 Packs** — bloques de ~1 hora: horas de inicio, tono/cejilla/notas del
  día, duración frente al objetivo, arrastrar para ordenar, pausas, y exportar a
  WhatsApp, lista impresa, **cancionero impreso en el tono del pack** y Markdown.
  Agrupados por **evento → año** (catálogo en `packs/eventos.json`; **＋ Nuevo
  evento**, **＋ edición**, **＋ pack** dentro de una edición; **📥 Desde
  playlist** crea uno con una playlist de la app por su código de 4 cifras) con su coro, lugar y
  orden; `event` se compone solo (`/api/pack-events/*`).
  Al abrir un pack se **monta** a dos columnas: el pack a la izquierda (cada fila
  con el color de su subcategoría) y **todo el repertorio** de Navidad a la
  derecha, por subcategoría, con **cuántas veces se ha cantado** cada canción en
  los packs marcados arriba (por defecto, los de la edición menos los ensayos;
  atajos Todos / Mañana / Tarde / Anteriores) más las de este. Un clic la añade
  (al final o detrás de la fila marcada). 🎯 meta de veces, barra de mezcla de
  tipos y aviso de «llevas N del mismo tipo seguidas». **📜 Otro pack al lado**
  enseña otro (por defecto el mismo del año anterior) para copiarlo o partir de él. `rehearsal` en el pack
  (🎤 Ensayo) lo saca del recuento. **📋 Listado general** (`listado: true`, la
  primera hoja del Word; en la lista va aparte como «📋 Listado y hoja»): las que ese
  año no se cantan (`off`, no se publican) se marcan con **🚫 Desactivar** en
  🎄 Canciones (`POST /api/packs/song-off`) y al montar salen plegadas al final;
  **🖨 Hoja** imprime la hoja como la del Drive.
- **📦 Subir a la nube** no sube archivos con marcas de conflicto (`<<<<<<<` /
  `>>>>>>>`, de un autostash que no casó al bajar de la nube): avisa en el estado de
  git (`conflicts` en `/api/git/status`) hasta que se arreglen a mano.

Detalles, reglas de conversión y qué revisar: `docs/VILLANCICOS_SOLIDARIOS.md`.
Tests: `python scripts/test_villancicos_docx.py`, `python scripts/test_packs.py` y
`node scripts/admin/test_pack_builder.js` (montar un pack).

En el editor de cualquier canción, **📋 Datos extra → 🗂 Dónde sale**: la
subcategoría (si su categoría tiene), «también en» otras categorías y la
duración aproximada.

### Importar del cantoral (📥)
Lista las canciones del `.docx` que aún no están en el repo. Checkboxes para
seleccionar, batch import añade `{x_mcm_revisar: TO DO: PENDIENTE REVISIÓN ACORDES}`
al principio. Aparecen marcadas con 📝 en el catálogo.

Cada fila tiene además:
- **📥 Importar** — importa sólo esa canción, tal y como viene del cantoral,
  sin tener que marcar el checkbox y subir a la barra de acciones.
- **🎸 en doceacordes (N)** — la canción está en doceacordes; conviene importarla
  de allí. Con varios candidatos abre un popover para elegir.
- **🔎 buscar en doceacordes** — aparece cuando el emparejado automático no ha
  encontrado nada. Salta a la pestaña de doceacordes buscando ese título y
  muestra un aviso; la canción que elijas hereda la sección, la posición y el
  tono que tenía en el cantoral.

#### Words sueltos (`fuentes/word/`)

Cuando llegan canciones del cantoral normal en un Word aparte (p. ej.
«Letras con acordes guitarra.docx»), basta con dejar el `.docx` en
`fuentes/word/`: sus canciones salen **en esta misma lista**, mezcladas con
las del Word grande, con la etiqueta 📄 y el nombre del Word (filtro «📄 De Words
sueltos» en el desplegable de secciones). No es otra sección: al importarlas van
a la categoría que elijas, como cualquier otra.

- Esos Words no traen secciones → en la columna **Sección** sale un desplegable
  para elegir la categoría (también en el 👁 Ver). Sin elegirla no se importa.
- «Letra y música: X» / «Letra: X» + «Música: Y» → `{artist:}`.
- La conversión es la del Word grande, pero midiendo con la fuente que el Word
  lleva incrustada (Roboto en vez de Calibri). Lógica en `scripts/docx_extra.py`
  (`python scripts/docx_extra.py list|show N`); tests en
  `scripts/test_docx_extra.py`.
- Las que ya están en el repo con el **mismo título** no salen (así pasa con «El
  amor no tiene fronteras»). Aquí no hay emparejado por trozos: «A tu modo» no
  es «Tu modo».

### Importar de doceacordes (🎸)
Catálogo completo de doceacordes.es. Se puede importar **de una en una** (botón
📥 de la fila) o **varias a la vez**:

1. Marca las canciones con su checkbox (o **Marcar las visibles**).
2. Elige una categoría en la barra de lote y pulsa **Aplicar a marcadas** —
   reparte números libres sin repetir, respetando huecos.
3. **📥 Importar N marcadas**.

Si al importar un lote hubiera números repetidos en la misma categoría se
reparten de nuevo automáticamente antes de escribir nada.

`Esc` cierra los previews (doceacordes, LaTeX y cantoral).

#### De dónde sale la canción (importante si vuelve a romperse)

En agosto de 2026 doceacordes **rehizo su web con Astro** y la ruta
`/cancion/{id}/chordpro` que usábamos **dejó de existir** (404). Su botón
«Descargar → ChordPro» tampoco vale: no es un enlace, es un `blob:` que su
JavaScript fabrica en el navegador, así que no hay nada que pedirle al servidor
(por eso la URL del blob sólo funciona una vez — es cómo funcionan los blobs, no
una defensa anti-scraping).

La solución: **todo lo que ese fichero contiene está en el HTML de la ficha.** El
cuerpo viaja en las props del componente `SongChordProViewer` y el resto (título,
autor, álbum, parroquia, vídeo) en el marcado. Comprobado contra una descarga
real de su botón: sale idéntico salvo una línea en blanco que su JS mete tras
cada `{end_of_chorus}`, y que `adapt_chordpro` normaliza igualmente.

Encima sale más barato: la ficha ya se descargaba para los metadatos, así que
ahora es **una petición en vez de dos**.

Detalles que conviene saber:

- **El tono lo deducimos nosotros.** Su `toneFrom` sólo trae la nota raíz y en
  mayúsculas, así que una canción en La menor viene como `LA`. Recuperamos el
  modo del primer acorde del cuerpo, pero sólo si su raíz coincide con la de
  `toneFrom` (si la canción no empieza en la tónica, no inventamos). Su propia
  descarga no incluye `{key}` en absoluto.
- **Se perdieron metadatos** que ya no publican: ritmo, tiempo litúrgico,
  momento, fiestas y comentario. Sobreviven autor, álbum, parroquia, vídeo
  embebido y los links de YouTube. Aparece un campo nuevo «Título original» que
  por ahora no se guarda (haría falta una directiva nueva en `chordpro.py`).
- **La cache se cura sola.** Una ficha guardada antes del rediseño se detecta
  (no tiene el visor) y se vuelve a bajar; no hay que vaciar
  `scripts/cache_doceacordes/` a mano.
- **Si vuelven a cambiar la web**, el import falla con `DoceFormatoCambiado` y un
  mensaje claro, en vez de crear un `.cho` vacío.
- **`scripts/canciones_doce_acordes.json` es la única fuente del listado.** No
  hay API pública (es un sitio estático), así que las canciones que suban a
  partir de ahora no aparecerán en la lista hasta que se regenere ese índice.

#### Traducción de acordes

Los acordes de doceacordes vienen en español con la convención
**mayúscula = mayor / minúscula = menor**: `[DO]` → `C`, `[lam]` → `Am`,
`[rem]` → `Dm`, `[fa#m]` → `F#m`.

Auditando los 175 candidatos de las canciones del cantoral que faltan (79
acordes distintos, 7.269 usos) salieron tres casos que antes no se traducían:

| caso | ejemplo | ahora |
| ---- | ------- | ----- |
| acordes ingleses en minúscula | `[c]` `[em]` `[b7]` | `C` `Em` `B7` |
| errata de caja en la nota | `[SOl7]` | `G7` |
| errata de doble corchete | `[[la]` | `A` |

Los ingleses en minúscula se resuelven poniendo la raíz en mayúscula, que es
inequívoco porque **ninguna nota española es una sola letra `a`-`g`**. Tras el
arreglo los 79 acordes traducen a nota inglesa válida, sin regresiones en los que
ya iban bien.

## Números de canción (🔢)

El botón **🔢** que hay junto a cada campo de número (filas de doceacordes,
«nueva canción», «mover de categoría») abre una rejilla del 1 al 100:

| estado | pinta | se puede elegir |
| ------ | ----- | --------------- |
| **ocupado** | tachado y gris, con el título de la canción que lo tiene | no |
| **reservado** | a rayas ámbar, con el título de la canción del cantoral | sí, avisando |
| **libre** | normal | sí |

**Reservado** quiere decir: ese número le corresponde a una canción que está en
el `.docx` del cantoral y **todavía no has importado**. Antes, una canción nueva
se metía en el primer hueco libre y le robaba el sitio; ahora el número que se
propone por defecto es el primer hueco libre **saltándose los reservados**. Si
quedan 20 canciones por integrar de una categoría, una canción nueva se va
detrás de todas ellas en lugar de colarse en medio.

Se puede elegir un número reservado a mano (a veces es lo que quieres); sólo los
ocupados están vetados, porque el archivo no se podría escribir.

Esto afecta a todos los caminos que asignan número: nueva canción a mano,
importar de doceacordes (una o en lote), importar del cantoral y mover de
categoría. La excepción sana: cuando una canción **del cantoral** reclama su
propio número (`position_hint`), ese número se le da aunque esté reservado —
justamente porque el reservado es ella.

## Vídeos de YouTube

Pega el link **como te venga**: `watch?v=`, `youtu.be/`, `shorts/`, `live/`, con
lista, con `&t=90` o `?t=1m30s`. En el `.cho` se guarda **siempre** como
`https://www.youtube.com/embed/<id>` (con `?start=` si había minuto), que es el
formato que reproduce la app móvil. En el editor, en cambio, siempre se muestra
y se abre como link normal de YouTube — que es el que uno reconoce, copia y
pega.

La conversión vive en `scripts/chordpro.py` (`to_youtube_embed` /
`to_youtube_watch`) con un espejo en `static/app.js` para la interfaz: **si se
cambia el criterio en un lado, hay que cambiarlo en el otro**. Lo que no es de
YouTube (Vimeo, un mp3, un Drive) se deja intacto.

### Reordenar (🔀)
Elige categoría y **escribe el número** en la casilla de cada canción (si es un
hueco va ahí; si lo tiene otra, se intercambian) o arrastra filas; "Aplicar
nuevo orden" renombra los archivos `01.xxx.cho`, `02.yyy.cho`… con backup previo
de la carpeta entera.

- **El 0 es para las especiales** (en Navidad, el himno y *Feliz Navidad*) y
  puede haber varias: salen en un bloque ⭐ aparte, no se arrastran; se ponen o
  se quitan escribiendo 0 / otro número. `/api/category/slots` las devuelve en
  `zero` y `/api/reorder` acepta `zero: [filename, …]` (si no viene, las del 0
  se quedan en el 0: así sigue valiendo `/api/app/category/reorder`). Antes las
  del 0 no entraban en la lista y en Navidad «Aplicar» fallaba con «Faltan
  archivos».
- Los **números repetidos** salen al final («repetido: era el 19») para darles uno.
- Con muchos huecos (Navidad tiene ~45 apalabrados) se ocultan solos; «Ocultar
  huecos» los vuelve a enseñar.
- Para una canción suelta, `POST /api/song/renumber` `{path, number, swap?}`:
  `number` de 0 a 999 o `"end"` (al final de la categoría). Si el número ya lo
  tiene otra, `409` con `occupied` (quién) y, con `swap: true`, se intercambian.
  Es lo que usa la columna Nº de 🎄 Villancicos.

### ✨ Añadir canción
La forma de meter una canción que te pasan **como venga**. Botón verde arriba del
todo en el Dashboard y primera entrada del menú. Pegas el texto y a la derecha (o
debajo, en el móvil) sale ya convertida, mientras escribes:

- **Formatos**: acordes en la línea de encima (Ultimate Guitar, LaCuerda, un
  Word…), ChordPro, o la letra sola. Se detecta solo; si se equivoca, el
  desplegable «Formato» lo fuerza.
- **Acordes** en español o inglés: `DO`, `Sol 7`, `sim`, `fa#m`, `RE-LA`,
  `Cadd9`… todo sale en inglés. Una palabra que no sea acorde basta para que la
  línea cuente como letra, así que «Si la vida…» o «A mi Dios» no se confunden.
- **Metadatos**: título (con o sin número delante, «58. HURACÁN»), cejilla
  («Cejilla 5º traste», «Capo 2», o «C/2» pegado al título), «Autor: …»,
  «Tono: …». Si no hay tono, se toma el primer acorde. Todo se puede corregir en
  el formulario antes de crear.
- **Estribillos**: por la etiqueta («Estribillo:», «Coro»), porque el mismo bloque
  se repite, o porque va en MAYÚSCULAS (aunque esté pegado a la estrofa de antes).
  Un **«Estribillo» suelto** (o «Estribillo x2») se sustituye por el estribillo
  **escrito entero**: la canción queda tal cual se canta.
- **Acordes deducidos** 👁: una estrofa sin acordes los toma, **sílaba a sílaba**,
  de otra del mismo tipo (estrofa de estrofa, estribillo de estribillo) que tenga
  el mismo número de versos (±1) y casi todos con acordes. Un verso que no cuadra
  en largo se queda sin acordes en vez de amontonarlos, y una estrofa sin
  plantilla razonable se queda como está. Un estribillo repetido con el mismo
  texto se copia sin más y no se marca: no hay nada inventado.
- **Avisos**: debajo del formulario sale qué se ha deducido, qué acordes no se
  reconocen, si hay versos sin acordes en una estrofa que sí los tiene…
- **¿Ya existe?** Si hay una canción con ese título en el repo sale un aviso con
  enlace, y si está en **doceacordes** también (útil cuando pegas letra sola: allí
  puede estar con acordes).

**Crear y abrir editor** (o `Ctrl/Cmd+Enter`) escribe el `.cho` (con su `TO DO`) y lo abre. La categoría se recuerda para la siguiente. Las
estrofas deducidas salen ahí con un aviso ámbar y los acordes en ámbar; cuando la
revisas, **✓ Dar por buena** quita la marca (o «Dar todas por buenas» arriba).

La marca es la línea `{x_acordes_deducidos: de «…»}` justo antes de la estrofa.
Es **solo del admin**: `strip_media` la quita al generar el JSON, así que la app
no la ve nunca. Si la canción se edita desde la app, la marca se pierde (se da por
revisada).

Toda la conversión vive en `scripts/admin/song_import.py`, es determinista y no
cuesta nada. Tests: `python scripts/admin/test_song_import.py`, con cuatro
canciones reales en `fixtures_import/`.

#### 📷 Desde una foto o un PDF
Con la IA activada, **📷 Foto o PDF** (o arrastrar el archivo a la caja, o
pegar una captura con `Ctrl+V`, o **📋 Pegar** con una imagen copiada) lee la
página con Claude. Vale una foto del móvil, una captura o un PDF; hasta 6 a la
vez si la canción ocupa varias páginas (van en orden).

- Claude **transcribe** lo que pone el papel, no lo «mejora»: cada acorde
  **anclado a la sílaba** sobre la que está escrito (`[Sol]Feliz Navi[Do]dad`),
  no por columnas, así que da igual que la letra sea proporcional, esté
  centrada o vaya a dos columnas. Junta los versos que la columna partió,
  pasa las MAYÚSCULAS a minúsculas normales (§4.6 de
  `docs/CAMPOS_CANCIONES.md`), quita la numeración a mano y deja las notas
  («se repite dos veces») como `{c: …}`.
- Las estrofas que en la hoja vuelven sin acordes se transcriben **sin
  acordes**: luego el conversor de siempre las rellena con la marca 👁, igual
  que con un texto pegado. Un «Estribillo» suelto se escribe entero.
- «c/2» escrito a mano junto al título es **cejilla 2**. Si en la página asoma
  otra canción cortada, no se añade (y se dice). Si hay **varias canciones
  enteras**, se elige cuál; las demás esperan en ✨ (una hora) para no volver a
  leer la foto.
- Lo leído entra en la **caja** como ChordPro, con los acordes tal y como
  venían (Sol, Do…): se puede retocar ahí y el resto es el camino de siempre.
  Arriba del resultado salen las **🔎 dudas** de la lectura (acorde ilegible,
  sílaba dudosa…): es lo primero que hay que mirar. El botón de la miniatura
  enseña la **foto en lugar del texto**, para compararla con el resultado.
- Lo leído no se vuelve a corregir solo con 🤖 (ya lo ha hecho la IA); el botón
  sigue ahí por si se quiere.
- La foto se reduce en el propio navegador antes de subirla (≤ 2576 px, lo que
  aprovecha el modelo) y se guarda en el servidor, en `scripts/admin/.uploads/`
  (fuera de git, 60 días), para verla en **📄 Original** del editor.

Código: `song_reader.py` (las instrucciones a Claude, el JSON que devuelve y
cómo se monta el ChordPro); tests en `test_song_reader.py`, con una página real
de cantoral en `fixtures_read/`.

#### 🔗 Desde un enlace
Pegar un enlace solo en la caja lo trae:

| enlace | qué pasa |
| --- | --- |
| **LaCuerda**, **Ultimate Guitar**, o cualquier web con la canción en un `<pre>` (Cifra Club, blogs…) | la canción sale del HTML con sus acordes encima, título, autor, tono y cejilla, y va a la caja como si la pegaras. Sin IA y gratis. |
| **Google Docs** compartido | su texto, a la caja. |
| **Foto o PDF** (directo, de **Google Drive** o de **Dropbox**) | lo lee la IA, como una foto subida. |
| **doceacordes** | se abre en 🎸 Importar de doceacordes, que ya lo hace bien. |
| cualquier otra web | la IA busca la canción en el texto de la página; sin IA, el texto a la caja para que dejes solo la canción. |

Drive y Docs tienen que estar compartidos como «Cualquier persona con el
enlace». Algunas webs no dejan que el servidor traiga la página (sale un 403):
entonces, copiar y pegar o una captura. Por seguridad solo se traen direcciones
públicas: nada de la red de casa ni del propio NAS. Código en `web_import.py`;
tests (sin red) en `test_web_import.py`.

#### 🤖 Corrección con IA
Con la IA activada, en cuanto dejas de pegar/escribir (1 s), Claude compara el
texto original con el resultado y **lo corrige solo**: recoloca acordes, añade
los que se perdieron, marca estribillos, arregla versos partidos… y además
propone **autor, tono, cejilla y categoría** si faltan. Arriba del formulario
sale una franja morada con el resumen en una frase y el nº de cambios:

- **↶ Deshacer todo** / **↷ Rehacer** de un toque.
- **Ver cambios**: la lista, cada uno con su motivo en 2-6 palabras, la línea
  antes (tachada) y después, y su propio **↶** para deshacer solo ese.

Cómo está hecho para que sea seguro aunque se aplique solo:

- Claude no reescribe la canción: devuelve cambios **línea a línea**
  (`find` → `replace`). Un cambio cuya línea no existe en el `.cho` se descarta
  (no se puede inventar nada fuera de lo que hay) y se aplica a **todas** las
  copias de esa línea (un arreglo en el estribillo vale para todas sus repeticiones).
- La marca 👁 de estrofa deducida **no la puede quitar**: eso lo decides tú.
- Los datos (autor, tono…) solo se rellenan si no los has tocado tú.
- Si cambias el texto mientras corrige, la respuesta vieja se tira.

**En el editor** hay también un botón **🤖 Corregir** (arriba, junto a Guardar)
para cualquier canción, recién creada o de las de siempre. Si la creaste con ✨
en este navegador, la compara con el texto pegado; si no, solo busca errores
evidentes del propio ChordPro. Sale la misma franja con deshacer todo / uno a
uno, y queda además como un paso de **Ctrl+Z**. No guarda: guardas tú.

**📄 Original**: al crear con ✨, el texto pegado se queda guardado en el
navegador (60 días) y el editor enseña una pestaña **📄 Original** para
compararlo mientras revisas. Si salió de una foto o un PDF, la pestaña la
enseña también (desde el servidor, 60 días).

#### ⚙️ Ajustes (Otros → Ajustes)
- **Modelo**: la lista se pide en directo a la API de Anthropic (Models API),
  así que los modelos nuevos aparecen solos, los más recientes arriba. Los que
  no sirven (sin salida JSON estructurada) salen desactivados. «Por defecto» es
  `sonnet`: el último Sonnet que tenga la cuenta (`opus`, lo mismo con Opus). La
  API no tiene un nombre que siga al último, así que se busca en esa lista.
- **Esfuerzo**: de bajo a máximo. *Alto* es el recomendado. Si el modelo elegido
  no admite el nivel, no se manda y listo.
- **Corregir automáticamente al pegar**: si lo quitas, sale un botón
  **🤖 Corregir con IA** en su lugar.

Se guarda en el servidor, en `scripts/admin/.admin-settings.json` (fuera de git),
y manda sobre las variables de entorno. La **clave** no va ahí nunca:

| variable de entorno | |
| --- | --- |
| `ANTHROPIC_API_KEY` | la clave. También se puede poner en Ajustes del editor nuevo. Sin ella la IA sale desactivada. Ver [deploy/ugreen-nas](../../deploy/ugreen-nas/README.md#revisión-con-ia). |
| *(paquete `anthropic`)* | va en `requirements.txt`. Si hay clave pero falta el paquete (imagen de Docker sin reconstruir), ⚙️ Ajustes lo dice y la IA sale desactivada hasta reconstruir. |
| `CANTORAL_AI_MODEL` / `CANTORAL_AI_EFFORT` | opcionales: valores por defecto si no se ha elegido nada en Ajustes. |

Código en `scripts/admin/ai_review.py`; tests (con un cliente falso, sin llamar
a la API) en `test_ai_review.py`.

### Nueva canción a mano (➕)
Botón en el dashboard. Modos:
- **En blanco** — crea el .cho solo con cabecera y TO DO. Editas con el visual.
- **Pegar ChordPro** — pegas el texto ya en formato `{title:...}\n[C]Letra...`.

Para pegar cualquier otra cosa (acordes encima, letra sola…) está ✨ Añadir canción.

## Desde el móvil

Por debajo de 820 px de ancho (todo el CSS está en un único `@media` al final de
`static/style.css`):

- El lateral pasa a **cajón**: se abre con **☰** arriba a la izquierda y se
  cierra solo al elegir una sección (o tocando fuera, o con `Esc`). El ☰ lleva
  un **punto naranja** cuando hay cambios sin subir, porque el botón de la nube
  queda escondido dentro del cajón.
- Las tablas hacen **scroll lateral propio** en vez de romper la página. En el
  catálogo se ocultan autor, categoría y enlaces.
- Los modales y el editor ocupan **toda la pantalla**; en el editor la canción va
  arriba y los metadatos debajo, con un solo scroll.
- Todos los campos a **16 px**: con menos, iOS hace zoom al enfocarlos y no lo
  deshace. En el Raw se suben las dos capas a la vez para que el cursor cuadre.

**Acordes con el dedo.** El arrastre de acordes y de líneas (asa `○`) usa
*pointer events*, así que funciona igual con ratón que con el dedo. La zona de
toque de cada acorde es más grande que el dibujo. Como en táctil no hay doble
click fiable, **tocar un acorde que ya está seleccionado abre su edición**. Sin
teclado no hay `Shift`/`Alt`, así que el arrastre táctil siempre ajusta a sílaba.

## 📱 API para la app

El editor de canciones de la app (solo para quien administra el cantoral) habla
con este servidor por `/api/app/*`: guarda el `.cho`, hace commit y push en el
momento, sin esperar al sync de `songs/ediciones`. Es lo único del admin que no
va con sesión (`acceso.py`).

### Quién entra

La app no guarda ningún secreto. Manda el **ID token de Firebase** de quien ha
iniciado sesión (`Authorization: Bearer <token>`) y el servidor comprueba que
esa cuenta es administradora: `users/<uid>/isAdmin = true` en la Realtime
Database.

Se hace sin dependencias ni service account: del token solo se lee el `uid`
(sin fiarse de él) y se le pregunta a Firebase por `users/<uid>/isAdmin` **con
el propio token** (`?auth=`). Firebase valida la firma y la caducidad; si el
token es falso contesta 401, y si es bueno pero la cuenta no es admin, el valor
no es `true`. Un «sí» se recuerda 5 minutos (por el hash del token; el token no
se guarda ni se escribe en ningún log).

| respuesta | qué ha pasado |
| --- | --- |
| `401` «Falta la sesión…» / «Sesión no válida» | no hay token, no es un token o Firebase lo rechaza (caducado, de otro proyecto…) |
| `403` «Tu cuenta no es administradora del cantoral» | el token vale, pero `isAdmin` no es `true` |
| `503` | al servidor le falta `FIREBASE_URL` |
| `502` | no se ha podido hablar con Firebase |

Todos los errores son JSON `{error: "…"}`. Solo estas rutas llevan **CORS**
(`Access-Control-Allow-Origin: *`; la app también corre como web desde otro
origen) y contestan al preflight `OPTIONS` con un 204 sin pedir token. El resto
del admin sigue exactamente igual, con su sesión.

Esto se apoya en las reglas de la base de datos: cada usuario tiene que poder
**leer** su `users/<uid>/isAdmin` con su token y **no** poder escribirlo.

### Rutas

| ruta | qué hace |
| --- | --- |
| `GET /api/app/status` | `{ok, ai, user: {email, name}, categories: [{letter, title, key}]}`. `ai` dice si se pueden leer fotos; `key` es la clave de la categoría en Firebase (`ofertorio`) y `letter` la de su carpeta (`E`). |
| `POST /api/app/song/save` | Guarda una canción editada. El cuerpo es una **edición** como las de `songs/ediciones` (`filename`, `category`, `titleOld`/`titleNew`, `contentOld`/`contentNew`, `…Old`/`…New`) y se aplica con la **misma función** que el sync (`apply_edition` de `sincronizaCambiosDeFirebase.py`): el `.cho` queda igual por los dos caminos. Responde `{ok, path, filename, unchanged, committed, pushed, warning?}`. |
| `POST /api/app/song/convert` | `{text, format?}` → ChordPro. Lo mismo que la vista previa de ✨ Añadir canción (`format`, `meta`, `cho`, `notes`, `stats`, `duplicate`), sin las candidatas de doceacordes. |
| `POST /api/app/song/read` | Fotos o PDF (`multipart`, campo `files`) → canciones leídas con la IA, como en ✨. Cada canción trae además `cho`, `meta` y `warnings`: ya convertida, lista para el editor. Sin IA configurada, `503`. |
| `POST /api/app/song/new` | `{category, title, artist?, key?, capo?, number?, content}` (`content` en ChordPro; `category`, clave de Firebase o letra). Mismas reglas que ✨ Añadir canción: lleva su `TO DO` y el primer número libre. Responde `{ok, path, filename, committed, pushed, warning?}`. |
| `POST /api/app/song/fetch-url` | `{url}` → `{source, title, cho, meta, notes}`. Un enlace de **doceacordes** (`doceacordes.es/cancion/<id>`) se convierte con su conversor, sin IA; una web con formato conocido, con el de ✨; lo demás (foto, PDF, web cualquiera), con la IA. |
| `GET /api/app/job/<id>` | Estado de un trabajo largo: `{status: pending\|done\|error, result?, error?, code?}`. `song/read?async=1` y `song/fetch-url` con `{async: true}` responden `202 {job}` al momento: leer con la IA pasa a menudo del minuto, y en el iPhone una petición se corta a los 60 s. El estado se guarda en `.uploads/jobs/` (los dos workers de gunicorn lo ven) y se borra a la hora. **En Vercel no hay `job`**: la misma petición contesta `200` con espacios mientras trabaja y, al final, ese mismo `{status, result?, error?, code?}`. |
| `POST /api/app/category/reorder` | `{category, order: [filename, …]}` con todas las canciones de la categoría en el orden nuevo (las del nº 0, las especiales, pueden quedarse fuera: siguen en el 0). Renumera los `.cho` (como arrastrar en el admin), commit de la carpeta y push. Responde `{ok, category, new_order, committed, pushed, warning?}`. |

Detalles de `save` y `new`:

- **Conflicto** (`save`): si el `.cho` ha cambiado desde que la app leyó la
  canción (`contentOld` no coincide), `409 {error, conflict: true}` y no se toca
  nada. Con `force: true` en el cuerpo se guarda igualmente. Repetir la misma
  edición (se perdió la respuesta) no es conflicto: responde `unchanged: true`.
- `404` si la canción o la categoría no existen; `409` en `new` si ya hay un
  archivo con ese número y título; `413` si el texto no es de una canción.
- **Backup** del original en `songs-backup-edits/`, como cualquier edición.
- **Git**: `git add` y commit **solo de ese archivo** (`app: edita «Título»
  (correo)` / `app: nueva «Título» (correo)`) y push. Si el push se rechaza
  porque alguien subió antes, `pull --rebase --autostash` y reintento, igual
  que ☁️ Subir (comparten código).
- **Que falle git no es un error para la app**: la canción ya está guardada en
  el servidor. Responde `ok: true` con `committed`/`pushed` a `false` según
  dónde se quedó y un `warning`; el siguiente ☁️ Subir se la lleva.
- Escribir y commitear va de uno en uno; como gunicorn lleva dos procesos, un
  `index.lock` ocupado se reintenta una vez.

Hace falta `FIREBASE_URL` (la URL de la Realtime Database, la misma de 🙋
Peticiones; no es un secreto). En el NAS: [deploy/ugreen-nas](../../deploy/ugreen-nas/README.md#editor-de-canciones-desde-la-app).

Código al final de `server.py` («API para la app»); tests, sin red y con un git
falso, en `python scripts/admin/test_app_api.py`.

## Guardado y publicación

La app guarda directamente en los archivos `.cho`. Cuando termines de editar,
en la terminal:

```bash
git add songs/
git commit -m "..."
git push
```

Un GitHub Action regenera `songs-vX.json` y lo sube a Firebase automáticamente.
No necesitas regenerar el JSON tú.

El indicador del topbar muestra el estado: `Sin cambios` / `● Sin guardar` /
`Guardando…` / `✓ Guardado · haz commit cuando termines`.

## TO DO marker

Línea exacta añadida a las canciones recién importadas o creadas:
`{x_mcm_revisar: TO DO: PENDIENTE REVISIÓN ACORDES}`.

La regex de detección es `\bTO\s+DO\b` (espacio entre TO y DO, así nunca
confunde con la palabra española "todo"). Cuando termines de revisar una,
pulsa **"✓ Revisada"** en el editor y se elimina la línea.

## Backups

Cada edición / borrado / reordenación deja una copia en
`songs-backup-edits/<timestamp>/`. La carpeta crece — borra contenido antiguo
de vez en cuando.

## Quién entra (`acceso.py`)

- **Del servidor**: los de `CANTORAL_ADMIN_USERS`, siempre administradores. Sin ellos ni otros usuarios, el servidor está abierto (uso local).
- **De la web**: se crean en el editor nuevo, Ajustes → Usuarios. Van en `.usuarios.json` (fuera de git, contraseñas con scrypt). `CANTORAL_USUARIOS` cambia dónde.
- **Roles**: `admin` lleva además usuarios, clave de la IA y Google; `editor`, todo lo demás.
- **Usuario para repartir** (`comun`): uno solo, que pone un administrador. Siempre `colaborador`, sin correo, y no cambia su contraseña. Quien entra con él puede crearse el suyo (`POST /api/acceso/mio`, o Google), que empieza de `colaborador`; como mucho 30 al día.
- **Invitaciones**: enlace de un solo uso, 7 días. Quien lo abre pone su contraseña o entra con Google.
- **Google**: hace falta un cliente OAuth de tipo web, con la dirección de vuelta que enseña Ajustes. Solo entran correos dados de alta, o quien viene del usuario para repartir. Quien ya tiene cuenta la vincula en Ajustes, Tu cuenta.
- La sesión dura 60 días y se corta al quitar el acceso o cambiar la contraseña. Tests: `python -m pytest scripts/admin/test_acceso.py`.

## Coros, ajustes de MCM Cantoral y avisos de las apps

Solo con base de datos (`docs/BASE_DE_DATOS.md`): `coros.py` y `coros_editor.py`, `app_cantoral.py`, y `POST /api/avisos` en `server.py`. En local, sin `FIREBASE_URL`, pon `COROS_COPIA=no`: si no, espera a un Firebase que no está.

## La grabación de cada canción (`grabaciones.py`)

- Con la letra se busca en LRCLIB (abierto, sin clave) quién la canta y cuánto dura, y con eso el vídeo en YouTube. Un vídeo es `seguro` cuando lo es del artista y se llama igual; el resto hay que oírlo.
- **Clave de YouTube**: gratuita, de Google (YouTube Data API v3), 100 búsquedas al día. Se pone en Ajustes → Configuración del sistema o en `CANTORAL_YOUTUBE_KEY`. Sin ella solo sale lo de `editor/src/grabaciones.json`, buscado a mano el 25/12/2026. Las que ese día YouTube no dejaba ver dentro de otra página (error 150) no van como seguras.
- Lo que contesta YouTube se guarda 30 días como mucho, que es lo que permiten sus condiciones. Va en `.grabaciones.json` (fuera de git) o en la base de datos.
- Tests: `python scripts/admin/test_grabaciones.py`.

## Rendimiento (por qué va rápido y qué no tocar)

La app iba muy lenta y se arreglaron cuatro cosas. Si vuelve a ir lenta,
mirar aquí primero:

| Qué | Antes | Ahora |
| --- | ----- | ----- |
| `/api/catalog` (se recarga tras cada import) | ~16 s | ~80 ms |
| Abrir el editor tras importar | esperaba al catálogo entero | ~240 ms |
| Dashboard con datos al abrir la app | ~16 s | ~0,5 s |
| Preview de una canción de doceacordes | ~2,3 s | ~1,5 s, o instantáneo si ya se pasó el ratón por la fila |
| Importar 6 canciones de golpe | ~14 s | ~3 s |

1. **`text_width_px()` está memoizado** (`scripts/docx2chordpro.py`). Mide el
   ancho del texto carácter a carácter con Pillow para colocar los acordes;
   eran 110.000 llamadas por conversión del docx y se comía 15 de los 16
   segundos. El espacio de claves es diminuto (pares carácter/tamaño), así que
   el `lru_cache` lo resuelve. **No quitarlo.**
2. **`convert_docx_song()` cachea la conversión** por canción, y se invalida
   cuando cambia el mtime del `.docx`.
3. **El índice de doceacordes tiene índice invertido por token**, así que el
   matching difuso sólo puntúa las canciones que comparten alguna palabra en
   vez de recorrer las 1.700.
4. **Las descargas van en paralelo**: el `.cho` y el HTML de una canción a la
   vez, y en un import en lote se calientan todas antes de escribir. Además
   `/api/doce/prefetch` deja en cache la canción cuando pasas el ratón por su
   fila, y al arrancar el servidor se precalientan las cachés caras en un hilo
   aparte.
5. **Importar no espera al catálogo completo.** `/api/catalog/rows?paths=…`
   devuelve las filas nuevas ya enriquecidas (mismo código que `/api/catalog`,
   ver `enrich_repo_song`), el front las mete en el catálogo que ya tiene en
   pantalla y abre el editor; la recarga completa se lanza **en segundo plano**
   para cuadrar el resto de contadores. Los contadores que dependen de esas
   listas se recalculan en el parcheo, y está verificado que coinciden con lo que
   devuelve la recarga.

Los ficheros `.cho` generados son **idénticos** byte a byte a los de antes
(verificado sobre las 225 canciones del docx): todo esto es cacheo y
paralelismo, no se ha cambiado ninguna heurística de acordes.

## Limitaciones conocidas

- 9 canciones del docx (~4%) tienen el cuerpo dentro de un text box de Word
  (drawing element). El parser las marca con warning y no genera acordes;
  hay que crearlas con "Nueva canción a mano".
- El matching difuso de títulos entre repo y docx puede equivocarse con
  variantes (ej. "Hijos" vs "Hijas").
- No hay autenticación. **No exponer fuera de localhost**.
