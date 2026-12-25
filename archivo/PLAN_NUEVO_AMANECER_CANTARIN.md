# PLAN NUEVO AMANECER CANTARÍN: El nuevo gestor del cantoral

> **Estado: sustituido el 2026-12-24.** Se hace por otro camino (letra y acordes juntos, Neon en vez de Supabase,
> cambio de sistema más tarde). La primera entrega está en `editor/`. Este documento queda como referencia
> del gestor actual (`scripts/admin/`), que sigue en uso hasta el cambio.

---

## 1. De dónde partimos

### Lo que hay hoy

| Pieza | Tecnología | Tamaño (dic 2026) |
|---|---|---|
| Canciones | archivos `.cho` en git (`songs/<categoría>/`) | ~320 canciones |
| Repertorios | `packs/*.json` + `packs/eventos.json` | 14 archivos |
| Publicación | `crear_songs_json.py` → `songs-vX.json` → Firebase | JSON de unos cientos de KB |
| Admin: servidor | Python + Flask (`server.py`, 69 rutas) | ~3.800 líneas el `server.py`, ~11.000 en total |
| Admin: interfaz | HTML + Alpine.js, un único componente `app()` | `index.html` 4.163 + `app.js` 4.947 líneas |
| Vista previa | `mcm-sheet.js`, generado en otro repo y copiado aquí | 2.209 líneas |
| App → admin | `/api/app/*` con el token de Firebase | |

### El fallo de fondo

No es Alpine ni Python. Es que **las canciones viven en archivos de un ordenador concreto**:

- Para editar hay que abrir el `.command`/`.bat` en un equipo con el repo y git configurados.
- Hay **tres copias de la verdad**: los `.cho`, los `songs-vX.json` y Firebase.
- Hay **dos caminos para editar** (la admin local y la app a través de `/api/app`) que hay que
  mantener sincronizados (`apply_edition`).
- La interfaz ha crecido como un solo bloque: todas las pestañas comparten estado y tocar una
  puede romper otra.

### Lo bueno que hay que conservar

- **ChordPro** como formato de las canciones: estándar, legible, sin atarse a ninguna herramienta.
- **Publicar una «foto fija»** versionada (`songs-vX.json`): la app funciona sin red y lo que está a medias no se ve.
- **La IA crea borradores**, nunca publica directamente (el flujo del TO DO).
- **Los tests y los fixtures** (`fixtures_import/`, `fixtures_read/`, `test_sync.py`…): servirán para comprobar que el sistema nuevo hace lo mismo.
- **Las reglas de contenido** documentadas en `docs/CAMPOS_CANCIONES.md`, `VILLANCICOS_SOLIDARIOS.md`, etc.

---

## 2. La arquitectura propuesta

```
            ┌──────────────── Base de datos en la nube (Supabase/Postgres) ───────────┐
            │  canciones (ChordPro + metadatos) · versiones · borradores (TO DO)      │
            │  categorías · etiquetas · eventos → ediciones → repertorios             │
            │  usuarios y roles · archivos (PDFs, fotos, audios)                      │
            └───────────┬───────────────────────────────┬─────────────────────────────┘
                        │ editar                         │ «Publicar» = foto fija
              ┌─────────┴─────────┐              ┌───────┴────────┐
              │ Admin web (React) │              │ catalogo-v42   │ (CDN)
              │ alojada, sin Mac  │              │ JSON entero    │
              │ móvil o portátil  │              └───────┬────────┘
              └─────────┬─────────┘                      │ descarga y guarda
                        │                          ┌─────┴──────────────┐
            ┌───────────┴─────────────┐            │ App (Expo)         │
            │ Funciones en el servidor│            │ funciona sin red   │
            │ IA: leer PDF/foto/Word  │            │ en la parroquia    │
            │ en lote → borradores    │            └────────────────────┘
            └─────────────────────────┘
        Paquete compartido @cantoral/chordpro (TypeScript):
        parser + transporte + renderizado → lo usan la admin Y la app
        Copia de seguridad cada noche: exportar .cho a git (texto plano para siempre)
```

### 2.1 Una sola fuente de la verdad: base de datos en la nube

- **Supabase (Postgres)** como opción preferida. Los datos son relacionales (canción ↔ categoría ↔
  subcategorías ↔ «también en» ↔ etiquetas ↔ repertorios ↔ ediciones ↔ eventos), y eso con SQL
  sale natural. En una base de documentos acabas copiando datos a mano en varios sitios.
- Las canciones se guardan **como texto ChordPro** en una columna, más los metadatos en columnas
  propias para buscar y ordenar. No se trocea la letra en mil campos.
- **Historial** en una tabla de versiones (sustituye a git para el día a día): quién, cuándo, desde
  dónde (admin, app, IA, importación) y poder volver atrás.
- **Borradores**: un campo `estado` (`borrador` / `revisar` / `publicada`).
- **Roles** con seguridad en la propia base de datos (RLS): `admin`, `editor`, `lector`.
- **Archivos** (PDFs escaneados, fotos, audios, Words de origen) en el almacenamiento de Supabase.

### 2.2 La admin es una web alojada

- React + TypeScript (Vite o Next.js), alojada en Vercel o similar.
- Se abre desde cualquier dispositivo y pueden editar varias personas, cada una con su cuenta.
- Se acaban el `.command`/`.bat`, el «¿has hecho pull?» y la clave de la API en el ordenador de alguien.
- **Organizada por pantallas y componentes desde el primer día**: catálogo, editor, repertorios y
  eventos, villancicos, importar, etiquetas, publicar. Cada una con su propio estado.

### 2.3 Paquete ChordPro compartido

- `@cantoral/chordpro`: parser, transporte, reglas de revisión (lo que hoy hace `revisar_cho.py`)
  y renderizado de la hoja.
- Lo importan **la admin y la app**: la vista previa es, por construcción, lo que verá el coro.
  Se acaba lo de generar `mcm-sheet.js` en un repo y copiarlo a otro.
- Las partituras ABC y el marcado `<i>/<u>/<b>` forman parte del mismo paquete.

### 2.4 Publicar = sacar una foto fija

- El botón **«Publicar»** genera `catalogo-v42.json` (canciones publicadas + repertorios + etiquetas)
  y lo sube a una CDN o al almacenamiento.
- La app consulta la última versión, la descarga si es nueva y la guarda en el móvil:
  **funciona sin cobertura**, va rápida y no hace llamadas a la base de datos por cada canción.
- Tabla `publicaciones` con versión, fecha, quién y notas: se puede volver a una publicación anterior.
- Las 320 canciones caben de sobra en un solo archivo (1–2 MB). No hace falta descargar por partes.

### 2.5 La IA, en funciones del servidor con cola de trabajos

- Leer un cantoral escaneado, un Word o una foto es un **trabajo** que se encola: se ve el progreso
  y las canciones van apareciendo como borradores.
- La clave de la API vive solo en el servidor.
- La receta de `docs/IMPORTAR_CANTORAL_ESCANEADO.md` (índice a mano, lectura por páginas) se mantiene.
- Los importadores que ya existen en Python (Word, LaTeX, MusicXML, doceacordes, web) pueden
  seguir en Python como funciones aparte; no hace falta reescribirlos todos a TypeScript.

### 2.6 Git solo como copia de seguridad

- Exportación automática cada noche de todas las canciones a `.cho` (y repertorios a JSON) en un repo.
- Si un día desaparece la base de datos o cambiamos de proveedor, todo está en texto plano.
- Sirve también para ver diferencias de un vistazo cuando haga falta.

---

## 3. Modelo de datos (borrador)

```
categorias          id, clave ('A'), nombre ('Entrada'), orden
subcategorias       id, categoria_id, clave, nombre, orden
canciones           id (uuid), categoria_id, subcategoria_id, numero, titulo, autor, artista,
                    tono, capo, duracion, chordpro (texto), abc (texto), enlaces (jsonb),
                    estado (borrador|revisar|publicada), notas_revision,
                    creada_en, actualizada_en, actualizada_por
cancion_tambien_en  cancion_id, categoria_id, subcategoria_id
etiquetas           id, slug, nombre, descripcion
cancion_etiquetas   cancion_id, etiqueta_id
versiones_cancion   id, cancion_id, chordpro, metadatos (jsonb), autor, fecha,
                    origen (admin|app|ia|importacion), motivo
numeros_reservados  categoria_id, numero, motivo ('Cantoral 2008', 'Word villancicos'…)

eventos             id, titulo                          (hoy: packs/eventos.json)
ediciones           id, evento_id, anio, lugar, coro
repertorios         id, edicion_id, titulo, orden, inicio
repertorio_canciones repertorio_id, cancion_id, orden, notas

archivos            id, tipo (pdf|foto|audio|docx), ruta_storage, origen, subido_por
trabajos_ia         id, tipo, estado (en_cola|leyendo|hecho|error), entrada (jsonb),
                    progreso, resultado (jsonb), error, creado_por
publicaciones       version, fecha, autor, url, hash, notas
perfiles            usuario_id, nombre, rol (admin|editor|lector)
```

Las reglas que hoy están en código (número 0 para canciones especiales, los villancicos nuevos van
al final, los números reservados de 2008 o del Word…) pasan a funciones de la base de datos o del
servidor, con sus tests.

---

## 4. Alternativas que se consideraron

| Opción | A favor | En contra |
|---|---|---|
| **Base de datos en la nube** (la elegida) | Edición desde cualquier sitio, varias personas, roles, publicar al instante, relaciones fáciles | Depender de un servicio externo; hay que construir la vista de diferencias |
| **«Git como CMS» bien hecho**: `.cho` en GitHub, admin web que hace commits por la API (estilo Decap/TinaCMS), la CI genera el JSON | Gratis, texto plano, historial y revisión de cambios de serie; es la filosofía actual sin la parte de «solo en mi Mac» | Publicar tarda minutos; se pelea mal con varias personas a la vez; repertorios, eventos y archivos encajan peor |
| **Firebase (Firestore)** en vez de Supabase | La app ya lo usa (autenticación y base de datos); sincronización sin red incluida | Base de documentos: lo relacional se duplica a mano; consultas más limitadas; más difícil de exportar |
| **Ordenar la admin actual** (Flask + Alpine por componentes y blueprints) | Barato, sin riesgo, se hace poco a poco | No arregla el fondo: sigue siendo local, con tres copias de la verdad |
| **Interfaz «todo Python»** (Streamlit, NiceGUI…) | Todo en un lenguaje | Se queda corta para una interfaz tan hecha a medida; la vista previa con el renderizador de la app sería un apaño |
| **App de escritorio** (Electron/Tauri) | — | Más difícil de distribuir, sin ventaja frente a una web |

**Firebase o Supabase:** si se quiere tocar lo mínimo de la app, Firestore es la vía de menos
fricción. Si se diseña bien desde cero, Supabase encaja mejor con unos datos tan relacionales. Es la
primera decisión a cerrar antes de empezar.

---

## 5. Pros y contras del plan

✅ **A favor**
- Una sola verdad: sin sincronizaciones ni JSON copiados de un lado a otro.
- Se edita desde el móvil o cualquier ordenador, con varias personas, roles e historial.
- Admin y app comparten el código ChordPro: la vista previa nunca se desfasa.
- La app sigue funcionando sin red y solo ve lo publicado.
- Coste: con este volumen, los planes gratuitos (Supabase, Vercel) bastan de sobra.

❌ **En contra**
- Dependencia de servicios externos (lo compensa la copia nocturna a git).
- Se pierde la revisión de cambios línea a línea de serie: hay que hacer una vista de diferencias en la admin (fácil con texto).
- Hay que portar a TypeScript lo que comparten admin y app (parser, revisión, renderizado).
- La autenticación y los permisos pasan a ser responsabilidad nuestra.
- Rehacer la interfaz son unas 9.000 líneas: no es un fin de semana.

---

## 6. Plan de migración por fases

La idea es que **en ningún momento deje de funcionar el cantoral**, ni para el coro ni para quien edita.

| Fase | Qué | Cómo se comprueba |
|---|---|---|
| **0. Decidir** | Supabase o Firestore; quién edita y con qué rol; ¿el catálogo publicado es público o necesita acceso? | Decisiones apuntadas en este documento |
| **1. Datos** | Crear el esquema; script que importa todos los `.cho`, `packs/` e `indice.json`; exportación nocturna a `.cho` | Importar → exportar da **los mismos archivos** (prueba de ida y vuelta) |
| **2. Publicar** | «Publicar» desde la base de datos genera un JSON **con el mismo formato que `songs-vX.json`** y lo sube a Firebase como hoy | La app no cambia nada; comparar el JSON nuevo con el actual |
| **3. Paquete ChordPro** | `@cantoral/chordpro` en TypeScript, con los fixtures y las reglas de `test_sync.py` y `revisar_cho.py` como tests de equivalencia | Mismos resultados que el Python sobre las 320 canciones |
| **4. Admin nueva: catálogo y editor** | Login, catálogo, editor con vista previa, borradores, historial y diferencias, publicar. La admin vieja pasa a solo lectura | Se edita una canción en la nueva y aparece en la app tras publicar |
| **5. Repertorios, eventos y villancicos** | Pantallas de eventos → ediciones → repertorios; numeración de villancicos y números reservados | Los tests de `test_villancicos_api.py` y `test_packs.py`, portados |
| **6. Importar e IA** | Cola de trabajos; los importadores Python como funciones; lectura en lote de escaneados | Los tests de `song_reader`, `song_import`, `docx_extra`… sobre los mismos fixtures |
| **7. La app edita directo** | La app edita contra la base de datos con su usuario; se retira `/api/app` | Editar desde la app sin la admin encendida |
| **8. Retirar lo viejo** | Fuera `scripts/admin/`, los lanzadores y la sincronización con Firebase | Este repo queda como copia de seguridad en texto plano |

Lo más caro es la fase 4 y siguientes (la interfaz). Las fases 1 y 2 son relativamente rápidas
porque el parser ya existe, y dejan ganado lo más importante: una sola verdad.

---

## 7. Cuándo merecería la pena empezar

Señales de que ha llegado el momento:

- Más de una o dos personas necesitan editar con regularidad.
- Hace falta editar lejos del ordenador que tiene el repo (en un encuentro, en una parroquia).
- Empiezan los problemas de sincronización entre los `.cho`, Firebase y lo editado desde la app.
- La app quiere editar más cosas (repertorios, eventos) y `/api/app` se queda corto.
- Hay más coros o eventos con repertorios propios.

Mientras no pase nada de esto, lo sensato es seguir con el Cantoral Admin y, como mucho, ordenarlo
por dentro (componentes por pestaña y blueprints de Flask).

---

## 8. Preguntas abiertas

- ¿Supabase o Firestore? (ver §4)
- ¿Las letras publicadas pueden estar en una URL pública, o hace falta que solo las descarguen usuarios con sesión? (derechos de autor)
- ¿Hay dos apps leyendo (MCM App y MCM Cantoral)? ¿Leen la misma foto fija o cada una la suya?
- ¿Qué importadores se usan de verdad y merece la pena mantener?
- ¿Quién mantiene la infraestructura (cuentas, dominios, claves) si la persona que lo montó no está?
