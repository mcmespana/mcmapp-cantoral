# Campos de una canción — ChordPro · JSON · Firebase

Documento de referencia para sincronizar la información de las canciones entre
este repositorio (fuente: ficheros `.cho`) y la **app del cantoral**.

Pensado para que un agente de IA del repo de la app sepa exactamente:

1. Qué campos lleva hoy una canción.
2. Cómo se escriben en el ChordPro (`.cho`).
3. Cómo viajan en el JSON que consume la app (`songs/data`).
4. Cómo vuelven las ediciones hechas desde la app (`songs/ediciones`).

> Convención de idioma: las **directivas ChordPro** están en español (`{meta: ritmo …}`,
> `{meta: tiempo …}`, `{meta: fuente …}`, `{meta: comentario …}`), pero las **claves JSON** están en
> inglés (`rhythm`, `liturgicalTime`, `source`, `comment`). No confundir.

> **Directivas oficiales** (desde el 24/12/2026). Los `.cho` usan ChordPro
> estándar para que sirvan en otros programas. Lo que tiene directiva oficial la
> usa (`{tag:}`, `{duration:}`, `{composer:}`, `{album:}`); los datos sueltos van
> en `{meta: nombre valor}`; lo que solo entiende el cantoral lleva `x_mcm_`, el
> prefijo que la especificación reserva para extensiones y que los demás
> programas ignoran sin avisar. **La excepción es `{arr:}`**, que se queda como
> está (decisión del 24/12/2026).
>
> | Antes (se sigue leyendo) | Ahora (lo que se escribe) |
> |---|---|
> | `{tags: a, b}` | `{tag: a}` y `{tag: b}`, una por línea |
> | `{duracion: 3:30}` | `{duration: 3:30}` |
> | `{author: Fulana}` | `{composer: Fulana}` |
> | `{ritmo: 4x4}` (y tiempo, fuente, comentario, video, youtube, audio, spotify, drive, otro) | `{meta: ritmo 4x4}` |
> | `{subcategoria: clasicos}`, `{tambien_en: himnos}` | `{x_mcm_subcategoria: clasicos}`, `{x_mcm_tambien_en: himnos}` |
> | `{comment: ♩ REVISAR ACORDES}`, `{comment: TO DO: …}` | `{x_mcm_revisar: …}` |
>
> Las apps no notan nada: el catálogo (`songs/data`) sale igual, y
> `x_mcm_revisar` les llega como el `{comment:}` de siempre. Al guardar una
> canción se escribe la forma nueva; para pasarlas todas de golpe,
> `python scripts/directivas_oficiales.py` (con `--dry-run` solo lo cuenta).

---

## 1. El flujo de datos (de un vistazo)

```
                    (admin local, Flask)              (app móvil del cantoral)
                            │                                   │
                            ▼ escribe directo                   ▼ escribe ediciones
   ┌───────────────────────────────────┐          ┌──────────────────────────────┐
   │   songs/<Categoría>/NN.titulo.cho  │          │  Firebase: songs/ediciones/   │
   │            (FUENTE DE VERDAD)       │          │     <pushId> {…New / …Old}    │
   └───────────────────────────────────┘          └──────────────────────────────┘
            │  push a main (songs/**)                          │
            ▼                                                   │ cron cada 2 días
   generate_and_upload.yml                          sincroniza-cambios-firebase.yml
   crear_songs_json.py → songs-vX.json                aplica al .cho y borra el nodo
   update_firebase.py  → Firebase songs/data                   │
            │                                                   ▼
            └──────────────►  Firebase  ◄──────────  (vuelve al .cho de arriba)
                          songs/data  (lo que lee la app)
```

**Rutas en Firebase RTDB:**

| Ruta | Quién escribe | Qué contiene |
|------|---------------|--------------|
| `songs/data` | CI (`update_firebase.py`) | El JSON completo del cantoral. **Es lo que lee la app.** |
| `songs/updatedAt` | CI | Timestamp Unix de la última publicación. |
| `songs/tags` | CI (`update_firebase.py`) | Catálogo de etiquetas resuelto (`{data, updatedAt}`). Ver §6. |
| `songs/ediciones/<pushId>` | **La app móvil** | Ediciones pendientes de sincronizar al repo. |

La **fuente de verdad** son los `.cho`. La app **lee** de `songs/data` y
**propone cambios** escribiendo en `songs/ediciones`. El repo aplica esas
ediciones a los `.cho` y regenera `songs/data`, cerrando el ciclo.

---

## 2. Tabla maestra de campos

Para cada campo: cómo se escribe en el `.cho`, su clave en el JSON (`songs/data`)
y su clave en `songs/ediciones`.

| Campo | Directiva ChordPro | Clave JSON (`songs/data`) | Clave en `ediciones` | Tipo | Notas |
|-------|--------------------|---------------------------|----------------------|------|-------|
| Título | `{title: ...}` | `title` | `titleNew` / `titleOld` | string | En JSON va prefijado con el código del fichero, p.ej. `"01. Ven a Celebrar"`. |
| Autor / artista | `{artist: ...}` (o `{composer: ...}`) | `author` | `authorNew` / `authorOld` | string | `{artist:}` tiene prioridad sobre `{composer:}`. |
| Tonalidad | `{key: ...}` | `key` | `keyNew` / `keyOld` | string | Ej. `G`, `Em`, `F#m`, `Dm`. |
| Cejilla | `{capo: ...}` | `capo` | `capoNew` / `capoOld` | int | Entero (0 si no hay). |
| Info | — | `info` | `infoNew` / `infoOld` | string | Campo libre; hoy se emite vacío en el JSON. |
| Contenido | (cuerpo del `.cho`) | `content` | `contentNew` / `contentOld` | string | ChordPro completo. Ver §4. |
| Ritmo | `{meta: ritmo …}` | `rhythm` | `rhythmNew` / `rhythmOld` | string | Ej. `4x4`, `parón + 4x4`. |
| Álbum | `{album: ...}` | `album` | `albumNew` / `albumOld` | string | Ej. `¡Alégrate!, 2004`. |
| Tiempo litúrgico | `{meta: tiempo …}` | `liturgicalTime` | `liturgicalTimeNew` / `liturgicalTimeOld` | string | Ej. `Adviento`, `Entrada`. |
| Fuente | `{meta: fuente …}` | `source` | `sourceNew` / `sourceOld` | string | Atribución de origen. |
| Vídeo embebido | `{meta: video …}` | `videoEmbed` | `videoEmbedNew` / `videoEmbedOld` | string (url) | Cualquier forma de URL de YouTube vale (`embed/`, `watch?v=`, `youtu.be/`…): la app normaliza a embed al leerla. |
| Enlaces YouTube | `{meta: youtube label \| url}` | `youtubeLinks` | `youtubeLinksNew` / `youtubeLinksOld` | array de `{label,url}` | Repetible. Ver §3. |
| Enlaces de audio | `{meta: audio label \| url}` | `audioLinks` | `audioLinksNew` / `audioLinksOld` | array de `{label,url}` | Repetible. Se **escucha** con reproductor flotante dentro de la app. Ver §3. |
| Enlaces Spotify | `{meta: spotify label \| url}` | `spotifyLinks` | `spotifyLinksNew` / `spotifyLinksOld` | array de `{label,url}` | Repetible. **Nuevo.** Abre la app/web de Spotify (sale de la app). Ver §3.1. |
| Enlaces Drive (documento) | `{meta: drive label \| url}` | `driveLinks` | `driveLinksNew` / `driveLinksOld` | array de `{label,url}` | Repetible. **Nuevo.** Documento de Drive (partitura, PDF, imagen) a pantalla completa. **No confundir** con un `{meta: audio …}` que apunte a Drive (eso es audio y se reproduce embebido). Ver §3.1. |
| Otros enlaces | `{meta: otro label \| url}` | `otherLinks` | `otherLinksNew` / `otherLinksOld` | array de `{label,url}` | Repetible. **Nuevo.** Cualquier otro enlace (p.ej. partitura en una web externa) a pantalla completa. Ver §3.1. |
| Comentario (meta) | `{meta: comentario …}` | `comment` | `commentNew` / `commentOld` | string | OJO: solo `{meta: comentario …}` (español) se extrae a metadato. |
| Etiquetas | `{tag: a}` `{tag: b}` | `tags` | `tagsNew` / `tagsOld` | array de string (slugs) | Libres y transversales. Ver §6. |
| Subcategoría | `{x_mcm_subcategoria: clasicos}` | `subcategory` | `subcategoryNew` / `subcategoryOld` | string (slug) | **Nuevo.** Un nivel dentro de la categoría (p.ej. Navidad → Villancicos clásicos). Ver §5.1. |
| También en | `{x_mcm_tambien_en: navidad/otras, himnos}` | `alsoIn` | `alsoInNew` / `alsoInOld` | array de `{category, subcategory?}` | **Nuevo.** La canción se ve además en otras categorías sin duplicar el `.cho`. Ver §5.2. |
| Duración | `{duration: 3:30}` | `duration` | `durationNew` / `durationOld` | string `"m:ss"` | **Nuevo.** Aproximada; para sumar el tiempo de un pack. Ver §5.3. |
| Contenido con marcado | `<i>…</i>`, `<u>…</u>`, `<b>…</b>` en la letra | `contentMarkup` | — | string | **Nuevo.** Solo en canciones con marcado y mientras `APP_MARKUP` esté apagado: el mismo cuerpo que `content` pero CON las etiquetas. `content` va sin ellas para que MCM App no enseñe «<i>»; MCM Cantoral, que sí las pinta, usa `contentMarkup` si viene. Ver `docs/VILLANCICOS_SOLIDARIOS.md` §4. |

### Identificación / estructura

| Campo | Clave JSON | Clave en `ediciones` | Notas |
|-------|-----------|----------------------|-------|
| Fichero | `filename` | `filename` | Nombre del `.cho`, p.ej. `01.ven_a_celebrar.cho`. |
| Categoría | (clave del objeto padre) | `category` | Ver §5. |

> **Multimedia sí se sincroniza.** Desde la ampliación del
> `scripts/sincronizaCambiosDeFirebase.py`, el repo aplica también los campos
> multimedia (`rhythm`, `album`, `liturgicalTime`, `source`, `videoEmbed`,
> `youtubeLinks`, `audioLinks`, `spotifyLinks`, `driveLinks`, `otherLinks`,
> `comment`) que la app escriba en `ediciones`.
> Reglas de aplicación (importante para la app):
>
> - El **cuerpo** (`contentNew`) viaja **sin** las directivas multimedia (igual
>   que en `songs/data`). El script las reinyecta en la cabecera del `.cho`.
> - Para cada campo multimedia: si la edición trae `<campo>New`, ese valor manda
>   (un string vacío o un array vacío **borra** la directiva); si **no** lo trae,
>   se **conserva** lo que ya hubiera en el `.cho`. Así, editar solo la letra no
>   pierde los enlaces, y editar solo un enlace no toca la letra.
> - `youtubeLinksNew` / `audioLinksNew` / `spotifyLinksNew` / `driveLinksNew` /
>   `otherLinksNew` son arrays de `{label, url}` (ver §3).

---

## 3. Convención `label | url` (youtube / audio)

Los enlaces se escriben en el `.cho` con una barra vertical separando una
etiqueta opcional de la URL:

```chordpro
{meta: youtube Versión oficial | https://www.youtube.com/watch?v=yffsxTH2DiE}
{meta: youtube https://www.youtube.com/watch?v=yffsxTH2DiE}      ← sin etiqueta
{meta: audio Pista guía | https://example.com/cancion.mp3}
```

- Se parte por el **primer** `|`.
- Si no hay `|`: `label = ""` y `url` = todo el valor.
- En el JSON se convierten en objetos:

```json
"youtubeLinks": [
  { "label": "Versión oficial", "url": "https://www.youtube.com/watch?v=yffsxTH2DiE" },
  { "label": "", "url": "https://www.youtube.com/watch?v=otroId" }
],
"audioLinks": [
  { "label": "Pista guía", "url": "https://example.com/cancion.mp3" }
]
```

Tanto `{meta: youtube …}` como `{meta: audio …}` son **repetibles** (varias líneas → varios
elementos del array).

Para `{meta: audio …}` con enlaces de Google Drive, vale el enlace de compartir tal
cual (`drive.google.com/file/d/<id>/view?usp=drive_link`): la app extrae el
ID y reproduce el audio dentro de la propia app (endpoint `/preview` de
Drive). El fichero debe estar compartido como «cualquiera con el enlace».

`{meta: video …}` es distinto: una sola URL de embed que va al campo `videoEmbed`
(string, no array).

### 3.1 Spotify / Drive (documento) / Otros — enlaces que NO son audio embebido

`{meta: spotify …}`, `{meta: drive …}` y `{meta: otro …}` usan **la misma convención `label | url`**
que `{meta: youtube …}`/`{meta: audio …}` y son igual de **repetibles**. La diferencia está
en cómo los abre la app, y por eso van en campos separados de `audioLinks` en
vez de mezclarse con él:

| Directiva | Campo JSON | Cómo lo abre la app | Ejemplo de uso |
|-----------|-----------|----------------------|-----------------|
| `{meta: audio …}` | `audioLinks` | **Reproductor flotante embebido**, dentro de la propia app (incluye audio de Drive, ver arriba). | Pista guía, versión de referencia. |
| `{meta: youtube …}` | `youtubeLinks` | Vídeo embebido (según la pantalla). | Versión oficial en YouTube. |
| `{meta: spotify …}` | `spotifyLinks` | **Sale de la app**: abre la app de Spotify (o Spotify Web si no está instalada). El usuario tiene que volver a la app del cantoral a mano — no hay reproductor embebido posible ahí. | `https://open.spotify.com/track/...` o `/album/...`. |
| `{meta: drive …}` | `driveLinks` | **Documento a pantalla completa** dentro de la app (visor, no reproductor de audio). Mismo truco que el audio de Drive: se extrae el `id` del enlace de compartir para construir el visor/preview. | Partitura o cancionero escaneado, guardado como PDF/imagen en Drive. |
| `{meta: otro …}` | `otherLinks` | **Enlace genérico a pantalla completa** dentro de la app (visor web / PDF, tal cual la URL, sin transformarla). | Partitura o recurso en una web externa que no es Drive. |

Puntos importantes para quien lo implemente en la app:

- **`spotifyLinks` es el único que sale de la app.** Los demás (`audioLinks`,
  `youtubeLinks`, `driveLinks`, `otherLinks`) se quedan dentro, aunque
  `driveLinks`/`otherLinks` lo hagan a pantalla completa en vez de en un
  reproductor flotante.
- **`driveLinks` NO es audio.** Un `{meta: audio ... drive.google.com ...}` y un
  `{meta: drive ... drive.google.com ...}` son intencionadamente cosas distintas:
  el primero se reproduce como sonido embebido, el segundo se muestra como
  documento a pantalla completa. No hay auto-detección de uno a partir del
  otro: el tipo lo decide la directiva que se use en el `.cho`.
- `otherLinks` es el cajón de sastre para «un enlace más, a pantalla
  completa» que no encaja como Spotify ni como documento de Drive.

---

## 4. El cuerpo `content` (ChordPro)

`content` contiene el ChordPro completo de la canción. Reglas que la app debe
conocer al renderizar:

### 4.1 Acordes inline
Entre corchetes, justo antes de la sílaba: `[G]`, `[D]`, `[Em]`, `[C#m]`.
La app los muestra **sobre** la letra y **sin** corchetes.

```chordpro
EL [G]SEÑOR ES MI [D]PASTOR NADA ME [Em]FALTA
```

**Acordes de paso**: con paréntesis dentro de los corchetes, `[(Em)]`, que es la
forma de ChordPro. Es un acorde como los demás: se transporta, se traduce
(«(mim)»), suena y cuenta para el tono; solo que se ve entre paréntesis. Los
paréntesis van siempre dentro y enteros: ni `([Em])` ni `[(Em]`.

### 4.2 Estribillos: `{soc}` … `{eoc}`
Marcadores estándar de inicio/fin de estribillo (*start/end of chorus*). Todo lo
que quede entre ellos se renderiza como estribillo (resaltado / sangrado).

```chordpro
{soc}
[G]Gloria a Dios en el cielo
{eoc}
```

### 4.3 Directiva de arreglo: `{arr: ...}`  ← campo nuevo
Línea **inline** dentro del contenido (no es un metadato de cabecera) que anota
un arreglo o indicación de interpretación sobre ese punto de la canción
(intro, repeticiones, solo, indicación de instrumento, etc.).

```chordpro
{soc}
[G]Cristo está [D]aquí
{eoc}
{arr: Intro: lam · SOL · DO · SOL  (x2)}
[Em]Estrofa...
```

- Texto libre tras `arr:`.
- La inserta el editor visual del admin ("✍ Añadir arreglo").
- **Permanece dentro de `content`** (no se extrae a una clave JSON aparte), así
  que la app debe reconocer las líneas `{arr: ...}` y darles un estilo propio
  (distinto de la letra y del comentario).

#### 4.3.1 Quién empieza, quién tiene solo y quién cierra

El 🎺 / 🎸 que se apuntaba junto al título en la hoja de papel. Es **de la
canción** (como un arreglo) y se escribe con un `{arr:}` normal:

```chordpro
{title: Feliz Navidad}
{arr: Intro: trompeta}          ← antes de la primera línea de letra = empieza
[D]Feliz Navi[G]dad...
{arr: Solo: guitarra}           ← solo en medio
{arr: Outro: piano, violín}     ← cierra
```

- Tipos: `Intro` (o «empieza»), `Solo` (o «punteo», «instrumental») y `Outro`
  (o «cierre», «coda»). Un `Solo` **antes** de la letra cuenta como intro.
- Instrumentos que se reconocen: guitarra, punteo, requinto, ukelele · bajo ·
  batería, cajón, percusión, pandereta · piano, teclado, órgano, sinte ·
  trompeta, flauta, saxo, clarinete, trombón, viento · violín, viola, chelo,
  cuerda. Las **voces no** («solo voces» quiere decir *sin instrumentos*).
- En el editor visual del admin, al editar un arreglo salen botones
  *Intro / Solo / Outro* + instrumento que lo escriben así.
- MCM Cantoral lo lee de aquí (`utils/songLeads.ts`) y lo pinta bajo el título
  en la Lista: quien empieza al principio de la línea y los solos y quien
  cierra al final (`🎺 SOL · C/3 … 🎸`). Cada músico puede añadir los suyos
  como apunte en su aparato, sin tocar el `.cho`.

### 4.4 Comentarios
- `{comment: ...}` — comentario/indicación visible. **Se queda en `content`.**
  Se usa también para marcadores de revisión: `{x_mcm_revisar: TO DO: PENDIENTE REVISIÓN ACORDES}`.
- `{c: ...}` — etiqueta corta de sección (`{c: Estrofa 1}`, `{c: Puente}`).
- `{meta: comentario …}` (español) — **se extrae** al campo meta `comment` y se
  **quita** de `content`. (Es la única forma que el generador trata como metadato.)

### 4.5 Qué se queda y qué se quita de `content`
Al generar el JSON (`crear_songs_json.py`), estas directivas **se eliminan** de
`content` porque pasan a ser campos propios:

`{meta: ritmo …}` · `{album:}` · `{meta: tiempo …}` · `{meta: fuente …}` · `{meta: video …}` ·
`{meta: youtube …}` · `{meta: audio …}` · `{meta: spotify …}` · `{meta: drive …}` · `{meta: otro …}` · `{meta: comentario …}` ·
`{tag: …}` · `{x_mcm_subcategoria:}` · `{x_mcm_tambien_en:}` · `{duration:}`

El resto **permanece** en `content`: `{title:}`, `{artist:}`/`{composer:}`,
`{key:}`, `{capo:}`, `{soc}`, `{eoc}`, `{arr:}`, `{comment:}`, `{c:}` y los
acordes `[X]`.

También se quita `{x_acordes_deducidos: …}`, una marca de trabajo del admin
(«esta estrofa lleva acordes deducidos de otra, revísala») que no es para la app.

**Partituras** `{start_of_abc: Instrumento · Sitio}` … `{end_of_abc}` (riffs,
intros, puentes o la parte entera de un instrumento, en ABC; se escriben en el
admin, pestaña 🎼 Partitura). Mientras MCM App no las pinte
(`chordpro.APP_ABC = False`), **se quitan de `content`** y la canción lleva el
cuerpo entero en `contentMarkup`, que solo lee MCM Cantoral (igual que el
marcado `<i>/<u>/<b>`). Ejemplo:

```
{start_of_abc: Violín · Intro}
X:1
L:1/8
K:G
B2 AG A2 GE | D4 G4 |]
{end_of_abc}
```

La etiqueta es «Instrumento · Sitio» (Intro, Puente, Final, Toda la canción o
lo que se escriba). Cuidado: una edición hecha desde MCM App (que ve `content`
sin partituras) las borraría al aplicarla; con `APP_ABC = True` deja de pasar.

---

### 4.6 Cómo pinta la app el cuerpo (y cómo escribir un `.cho` que se lea bien)

Desde octubre de 2026 la app pinta las canciones con su propia «hoja»
(`utils/songSheet.ts` en el repo `mcmapp`; detalle en
`docs/funcionalidades/HOJA_CANCION.md` de ese repo). Lo que entiende:

| En el `.cho` | En la app |
|---|---|
| Línea en blanco | Separa secciones. Un `{soc}` también abre sección aunque no lleve línea en blanco delante. |
| `{soc}` … `{eoc}` | Estribillo: raya amarilla a la izquierda, negrita y etiqueta «Estribillo» (cada cual puede elegir otro estilo en la app). **No** se fuerzan mayúsculas. |
| `{chorus}` o una línea que solo dice `ESTRIBILLO` | «Aquí va el estribillo»: en la vista completa se pinta entero; en la compacta, plegado en una línea. |
| El mismo estribillo copiado varias veces | Igual que `{chorus}`: la vista compacta pliega las repeticiones (idénticas o casi). |
| `{c: Estribillo}` / `{c: Puente}` / `{c: Intro}` | Etiqueta de la sección que empieza ahí (no una línea de comentario). |
| `{c: Estrofa 2}` o «2. » al principio de la estrofa | Número de estrofa. Sin nada, la app numera sola a partir de dos estrofas. |
| `{comment: ♩ REVISAR ACORDES}` (o «PENDIENTE», «TO DO») | Fuera de la letra: aviso «Acordes sin revisar» en la cabecera. |
| Línea de solo acordes (`[Am] [G] [C] x2`) | Línea de acordes, sin renglón de letra debajo. Se oculta al ocultar acordes. |
| `(Bis)`, `x2` en la letra | Se pintan en gris como indicación. |
| Línea larga | Si no cabe en la pantalla, se parte por frases (tras punto o coma, antes de «y»/«que», nunca tras un artículo). |

**Para que quede redonda**, al escribir o limpiar un `.cho`:

1. **Una línea por frase musical.** La app parte bien, pero no sabe dónde
   respira la melodía. Nada de estrofas enteras en un renglón.
2. **Estribillo marcado con `{soc}`/`{eoc}`** la primera vez, y luego
   `{chorus}` donde se repite (o copiado entero: las dos cosas funcionan).
3. **Sin numerar a mano**: la app numera sola. Si una canción necesita un
   número concreto, `{c: Estrofa 3}`.
4. **Intros con acordes de verdad**: `{c: Intro}` y en la línea siguiente
   `[Am] [G] [C] [G] x2`. Escritas en un comentario («Intro: lam | SOL») no
   se transportan ni cambian de notación.
5. **Estribillo en minúsculas** como el resto: la raya y la negrita ya
   dicen que es el estribillo. Mayúscula al empezar frase y en Dios, Señor,
   Jesús, María, Padre, Reino…; los pronombres (Tú, Él) como haga la propia
   canción.
6. **Notas y explicaciones** («se repite dos veces», «nota de los
   editores»), en `{c: …}`, no como letra: si no, se cantan y se numeran.
7. **Acordes siempre entre corchetes**, nunca en una línea suelta encima de
   la letra («MIM   SIM»): así se transportan y cambian de notación.

`python scripts/revisar_cho.py` lista qué canciones incumplen cada punto
(solo informa, no toca nada). `python scripts/arreglar_cho.py` arregla lo
mecánico (puntos 1–4 y las estrofas copiadas de un PDF) sin cambiar ni una
palabra ni un acorde; `--dry-run` para ver antes qué haría.

En octubre de 2026 se repasaron a mano las 258 canciones con estas reglas
(mayúsculas, estribillos sin marcar, muros de texto, notas, acordes encima
de la letra). Desde entonces `revisar_cho.py` solo avisa de «REVISAR
ACORDES», que es cosa de tocar y escuchar. Una canción sin `{soc}` no es un
fallo si nada se repite: un himno de estrofas, una oración seguida o un
canon no tienen estribillo que marcar.

## 5. Categorías

`songs/data` es un objeto cuyas claves son categorías. Cada categoría tiene
`categoryTitle` y un array `songs`. El mapeo categoría → carpeta del repo va por
la **letra inicial** del `categoryTitle` (ver `songs/indice.json`):

| Carpeta | categoryTitle (ejemplo) |
|---------|--------------------------|
| `A. Entrada` | `A. Entrada` |
| `B. Gloria` | `B. Gloria` |
| `C. Salmos` | `C. Salmos` |
| `E. Ofertorio` | `E. Ofertorio` |
| … | … |

En `songs/ediciones`, la app indica la `category` (la clave, p.ej. `ofertorio`)
y el `filename`; el sincronizador resuelve la carpeta a partir de la letra.

### 5.1 Subcategorías

Una categoría puede partirse en **subcategorías**: Navidad → Villancicos
clásicos / Villancicos actuales / Versiones navideñas / Otras canciones. Es un
nivel más **dentro** de la categoría (no es una etiqueta: una canción tiene como
mucho una subcategoría, y solo de su categoría).

**Dónde se declaran** — en `songs/indice.json`, dentro de la categoría:

```jsonc
"navidad": {
  "categoryTitle": "N. Navidad 🎄",
  "order": 14,
  "subcategories": {
    "clasicos":  { "title": "Villancicos clásicos", "short": "VC", "emoji": "⭐", "order": 1,
                   "description": "Los de toda la vida: tradicionales y populares." },
    "actuales":  { "title": "Villancicos actuales", "short": "VA", "emoji": "✨", "order": 2 },
    "versiones": { "title": "Versiones navideñas",  "short": "VN", "emoji": "🎤", "order": 3 },
    "otras":     { "title": "Otras canciones",      "short": "OC", "emoji": "🎶", "order": 4 }
  },
  "songs": []
}
```

- La **clave** (`clasicos`) es el identificador estable (slug). El `title` es lo
  que se ve; cambiarlo no toca ningún `.cho`.
- `short` son unas **siglas** cortas (2-3 letras) para chips/insignias donde no
  cabe el título entero. `emoji`, `description` y `order` son opcionales.

**En el `.cho`**: `{x_mcm_subcategoria: clasicos}` en la cabecera (se normaliza a
slug, así que `{x_mcm_subcategoria: Clásicos}` también vale). Se **quita** del
`content`, como el resto de directivas meta.

**En `songs/data`**: cada canción lleva `"subcategory": "clasicos"` (solo si
tiene) y la categoría lleva el catálogo resuelto:

```json
"navidad": {
  "categoryTitle": "N. Navidad 🎄",
  "subcategories": {
    "clasicos": { "title": "Villancicos clásicos", "short": "VC", "emoji": "⭐", "order": 1,
                  "description": "Los de toda la vida: tradicionales y populares." }
  },
  "songs": [ { "title": "19. Hoy ha Nacido", "subcategory": "actuales", ... } ]
}
```

- `subcategories` es un **mapa por slug** (como `songs/tags`), no un array:
  Firebase se lleva mejor con objetos. El orden va en `order`.
- Una canción **sin** subcategoría en una categoría que sí tiene es válida: la
  app la pone en un grupo «Sin clasificar» (o al final).
- Una subcategoría que no está declarada funciona igual (la app usa el slug
  capitalizado); `crear_songs_json.py` avisa para que se declare o se corrija.

### 5.2 «También en» (`alsoIn`)

Una canción vive en **una** carpeta (su categoría), pero puede verse además en
otras: «Somos Consolación» es de Himnos y se canta en los Villancicos
Solidarios. En vez de duplicar el `.cho`:

```chordpro
{title: Somos Consolación}
{x_mcm_tambien_en: navidad/otras}
```

- Valor: lista separada por comas de `categoría` o `categoría/subcategoría`
  (claves de `indice.json`). Repetible: dos `{x_mcm_tambien_en:}` se acumulan; si la
  misma categoría sale dos veces, manda la última subcategoría.
- **En `songs/data`**: `"alsoIn": [{"category": "navidad", "subcategory": "otras"}]`
  en la canción, que **sigue** dentro de su categoría de siempre (`himnos`).
  La app la enseña también en la lista de Navidad → Otras canciones (con una
  marca de que «vive» en Himnos), sin contarla dos veces en búsquedas.
- Vale para los dos sentidos: traer una canción del cantoral normal a Navidad
  (`{x_mcm_tambien_en: navidad/otras}` en una de Himnos) y llevar una de Navidad a
  otra categoría (`{x_mcm_tambien_en: himnos}` en una de Navidad).

### 5.3 Duración

`{duration: 3:30}` → `"duration": "3:30"`. Siempre `m:ss` (el generador y el
admin normalizan `3'30`, `3m30s`, `210`…). Es aproximada y opcional; sirve para
que un pack (playlist) de villancicos sepa cuánto dura (ver
`docs/VILLANCICOS_SOLIDARIOS.md`).

---

## 6. Ejemplos completos

### 6.1 `.cho` con campos nuevos

```chordpro
{title: Ven a Celebrar}
{artist: Alborada}
{key: G}
{capo: 2}
{meta: ritmo 4x4}
{meta: tiempo Entrada}
{album: ¡Alégrate!, 2004}
{meta: fuente doceacordes.es}
{meta: youtube Versión oficial | https://www.youtube.com/watch?v=yffsxTH2DiE}
{meta: youtube Alternativo | https://www.youtube.com/watch?v=otroId}
{meta: audio Pista guía | https://example.com/guia.mp3}
{meta: spotify Alborada | https://open.spotify.com/track/1a2b3c4d5e}
{meta: drive Partitura | https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=drive_link}
{meta: otro Cancionero (web) | https://doceacordes.es/partituras/ven-a-celebrar.pdf}

{soc}
[G]Ven a cele[D]brar...
{eoc}
{arr: Intro: SOL · RE · DO  (x2)}
[Em]Estrofa primera...
```

### 6.2 Mismo objeto en `songs/data`

```json
{
  "title": "01. Ven a Celebrar",
  "filename": "01.ven_a_celebrar.cho",
  "author": "Alborada",
  "key": "G",
  "capo": 2,
  "info": "",
  "rhythm": "4x4",
  "liturgicalTime": "Entrada",
  "album": "¡Alégrate!, 2004",
  "source": "doceacordes.es",
  "youtubeLinks": [
    { "label": "Versión oficial", "url": "https://www.youtube.com/watch?v=yffsxTH2DiE" },
    { "label": "Alternativo", "url": "https://www.youtube.com/watch?v=otroId" }
  ],
  "audioLinks": [
    { "label": "Pista guía", "url": "https://example.com/guia.mp3" }
  ],
  "spotifyLinks": [
    { "label": "Alborada", "url": "https://open.spotify.com/track/1a2b3c4d5e" }
  ],
  "driveLinks": [
    { "label": "Partitura", "url": "https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=drive_link" }
  ],
  "otherLinks": [
    { "label": "Cancionero (web)", "url": "https://doceacordes.es/partituras/ven-a-celebrar.pdf" }
  ],
  "content": "{title: Ven a Celebrar}\n{artist: Alborada}\n{key: G}\n{capo: 2}\n\n{soc}\n[G]Ven a cele[D]brar...\n{eoc}\n{arr: Intro: SOL · RE · DO  (x2)}\n[Em]Estrofa primera...\n"
}
```

> Nota: los campos opcionales (`rhythm`, `album`, etc.) **solo aparecen si tienen
> valor** — si están vacíos, la clave no se incluye en el JSON. La app debe
> tratarlos como opcionales. Los multimedia ya **no** van dentro de `content`
> (se han extraído), pero `{arr:}` y `{comment:}` **sí** siguen ahí.

### 6.3 Edición propuesta desde la app (`songs/ediciones/<pushId>`)

```json
{
  "filename": "01.ven_a_celebrar.cho",
  "category": "entrada",
  "titleOld": "Ven a Celebrar",
  "titleNew": "Ven a Celebrar",
  "authorOld": "Alborada",
  "authorNew": "Alborada",
  "keyOld": "G",
  "keyNew": "A",
  "capoOld": 2,
  "capoNew": 0,
  "infoOld": "",
  "infoNew": "",
  "contentOld": "{title: Ven a Celebrar}\n...",
  "contentNew": "{title: Ven a Celebrar}\n...(con acordes corregidos, SIN multimedia)...",

  "rhythmOld": "4x4",
  "rhythmNew": "parón + 4x4",
  "youtubeLinksOld": [{ "label": "Oficial", "url": "https://youtu.be/abc" }],
  "youtubeLinksNew": [
    { "label": "Oficial", "url": "https://youtu.be/abc" },
    { "label": "Acústico", "url": "https://youtu.be/def" }
  ]
}
```

> Solo hace falta enviar los pares `*Old`/`*New` de los campos que cambian.
> Los que no se incluyen se conservan tal cual en el `.cho`.

Reglas del sincronizador:

- **Detección de conflicto:** antes de tocar nada, compara el cuerpo que la app
  vio (`contentOld`) con el cuerpo actual del `.cho` en el repo. Si difieren
  (alguien cambió esa canción mientras tanto), **no aplica** la edición y
  **conserva el nodo** marcándolo como conflicto, para revisarlo a mano. Por eso
  conviene mandar siempre un `contentOld` fiel a lo que la app leyó.
- Si `contentNew` ≠ `contentOld` (y no hay conflicto) → reescribe el cuerpo del
  `.cho` con `contentNew` (que **no** incluye multimedia).
- Reinyecta las directivas multimedia en la cabecera: para cada campo usa
  `*New` si la edición lo trae (vacío = borrar), o lo que ya había en el `.cho`
  si no lo trae.
- Revisa los tags `title/artist/key/capo/info`: si `*New` ≠ `*Old`,
  actualiza/inserta la directiva correspondiente.
- Tras aplicar (y solo si el push al repo tiene éxito), borra el nodo
  `songs/ediciones/<pushId>`. Las ediciones que no producen ningún cambio (ya
  aplicadas o redundantes) también se borran, para no reprocesarlas.

---

## 7. Resumen para el agente de la app

- **Leer** siempre de `songs/data` (no de los `.cho`).
- Campos garantizados en cada canción: `title`, `filename`, `author`, `key`,
  `capo`, `info`, `content`.
- Campos opcionales (pueden faltar): `rhythm`, `album`, `liturgicalTime`,
  `source`, `videoEmbed`, `youtubeLinks`, `audioLinks`, `spotifyLinks`,
  `driveLinks`, `otherLinks`, `comment`, `tags`, `subcategory`, `alsoIn`,
  `duration`.
- Una categoría puede traer `subcategories` (mapa por slug con `title`,
  `short`, `emoji`, `description`, `order`). Ver §5.1–§5.2.
- `youtubeLinks` / `audioLinks` / `spotifyLinks` / `driveLinks` / `otherLinks`
  son arrays de `{label, url}` (label puede ser `""`). Ver §3.1 para cómo debe
  abrir cada uno la app: `audioLinks` = reproductor flotante; `youtubeLinks` =
  vídeo embebido; `spotifyLinks` = **sale de la app** (abre Spotify);
  `driveLinks`/`otherLinks` = documento/enlace a **pantalla completa** dentro
  de la app.
- Al renderizar `content`: acordes `[X]` sobre la letra; estribillos entre
  `{soc}`/`{eoc}`; líneas `{arr: ...}` como anotación de arreglo; `{comment:}` y
  `{c:}` como notas.
- **Proponer cambios** escribiendo en `songs/ediciones/<pushId>` con pares
  `*Old`/`*New` + `filename` + `category`. El repo aplica
  `title/author/key/capo/info/content` **y** los multimedia (`rhythmNew`,
  `albumNew`, `liturgicalTimeNew`, `sourceNew`, `videoEmbedNew`,
  `youtubeLinksNew`, `audioLinksNew`, `spotifyLinksNew`, `driveLinksNew`,
  `otherLinksNew`, `commentNew`).
- El `contentNew` debe ir **sin** directivas multimedia (el repo las reinyecta);
  los multimedia se envían como sus campos estructurados. Solo hace falta incluir
  los campos que cambian; los demás se conservan.
```

---

## 6. Etiquetas (`{tag: …}`)

Etiquetas **libres y transversales** para las canciones: "viejunas", "domingo
de ramos", "infantiles", "animación"… Cruzan las categorías a propósito: una
etiqueta no vive dentro de una categoría, la atraviesa.

### 6.1 En el `.cho`

```chordpro
{title: Alma misionera}
{artist: Cesáreo Gabaráin}
{tag: viejunas}
{tag: animacion}
{tag: envio}
```

- Una por línea, en la cabecera junto al resto de directivas
  multimedia. La directiva se **quita** de `content` (como `{meta: ritmo …}` y compañía).
- La forma antigua con comas (`{tags: a, b}`) también se lee.
- Todo se normaliza a **slug**: `Domingo de Ramos` → `domingo-de-ramos` (sin
  acentos, minúsculas, guiones). Da igual cómo se escriba: la app **también**
  renormaliza al leer, así que un `{tag: Domingo de Ramos}` funciona.

### 6.2 El catálogo — `songs/tags.json` (opcional)

Metadatos de presentación. Vive en el repo (versionado, revisable en un diff) y
se edita a mano o desde el admin (pestaña **🏷 Etiquetas**).

```jsonc
{
  "viejunas": {
    "label": "Viejunas",          // nombre bonito con acentos y mayúsculas
    "emoji": "🕰️",                // icono del chip (opcional)
    "orden": 1,                    // orden entre destacadas
    "destacada": true,             // sale en la portada del cantoral
    "alias": ["viejuna", "antiguas"]  // slugs que se colapsan sobre esta
  },
  "domingo-de-ramos": { "label": "Domingo de Ramos", "emoji": "🌿" }
}
```

> ⚠️ **El catálogo es opcional y esa es la pieza clave.** Una etiqueta que
> aparece en un `.cho` y **no** está en `tags.json` funciona igual: la app la
> muestra con el slug capitalizado y sin emoji. Se declara el día que la
> etiqueta se consolide, no antes. Sin esto se pierde el requisito de
> "etiquetas libres para ir añadiendo como me venga bien".

**`alias` es la higiene del vocabulario**: absorbe los duplicados inevitables
(`viejuna` / `viejunas` / `antiguas`) sin reescribir un solo fichero. Una
etiqueta declarada por su cuenta nunca puede ser alias de otra.

Renombrar una etiqueta = cambiar su `label`. El **slug** es el identificador
estable y solo se toca si de verdad hace falta (el admin sabe reescribir los
`.cho` en ese caso).

### 6.3 Qué se publica en Firebase — `songs/tags`

`update_firebase.py` publica el catálogo **resuelto** en el nodo hermano de
`songs/data`, con el mismo formato `{data, updatedAt}` que espera
`useFirebaseData` en la app:

```json
{
  "updatedAt": "1755168000",
  "data": {
    "viejunas": { "label": "Viejunas", "emoji": "🕰️", "destacada": true, "count": 34 },
    "envio":    { "label": "Envio", "count": 9 }
  }
}
```

- Junta las **declaradas** con las **descubiertas** en los `.cho`, cada una con
  su `count`.
- Solo salen las que tienen **al menos una canción**: una etiqueta declarada
  pero sin usar no es descubrimiento, es ruido.
- Se publica siempre, aunque esté vacío, para que quitar la última etiqueta
  también se propague.

### 6.4 Qué hace la app con esto

Botón 🏷 en el header del cantoral (que **no aparece si no hay ninguna canción
etiquetada**), hoja con la nube de etiquetas ordenada por uso, y una pantalla
por etiqueta agrupada por categoría con refinamiento progresivo. El detalle
completo está en `docs/funcionalidades/ETIQUETAS.md` del repo `mcmapp`.

Ojo con los recuentos: la app descarta las canciones `pendiente`/`borrador`, así
que **sus recuentos pueden ser menores** que el `count` que publica el
generador. Los que se ven en la app se calculan en la app.

### 6.5 Vuelta desde la app (`songs/ediciones`)

`tagsNew` / `tagsOld` funcionan como el resto de campos multimedia: si la
edición trae `tagsNew`, ese valor manda (un array vacío **borra** la
directiva); si no lo trae, se conserva lo que hubiera en el `.cho`.
