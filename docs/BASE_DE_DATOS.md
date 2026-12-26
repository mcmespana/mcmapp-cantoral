# El editor en la nube

Con `DATABASE_URL`, el editor de Vercel guarda en Postgres (Neon). Sin ella, en producción de Vercel sale el modo prueba, y en el NAS se guarda en git como siempre.

```
Editor ── se guarda solo ──► Postgres ◄── guardan ── MCM App 2.8 y Cantoral 1.2
                                │  ├── /api/catalogo ──► las leen
                                │  └── coros y playlists ◄──► Firebase ◄──► versiones anteriores
                                └── Publicar ──► GitHub Actions ──► repositorio ──► Firebase ──► versiones anteriores
```

## Qué se guarda

Está en `scripts/admin/esquema/`; las migraciones se aplican solas, en orden y una vez.

| Tabla | Qué |
| --- | --- |
| `archivos` | Lo que hay ahora: canciones, repertorios, etiquetas y categorías, con su ruta de siempre |
| `canciones` | Una vista de `archivos` para mirar solo las canciones: categoría, número, título, autor, tono y texto |
| `versiones`, `publicaciones` | Todo lo que ha habido, quién y cuándo |
| `borradores`, `mesa` | Lo que está cambiado y sin publicar, de todos, y quién lo ha tocado |
| `envios` | Cada publicación y por dónde va: guardada, GitHub avisado, en GitHub, en las apps |
| `documentos` | Usuarios, ajustes de la IA, correo (la clave y los textos de lo recibido), avisos, propuestas, grabaciones encontradas, el último Word de villancicos y lo que va leyendo la IA del cantoral de 2008 |
| `coros_docs`, `coros_versiones` | Los coros, sus playlists, lo que han cantado, las playlists sueltas y los ajustes de MCM Cantoral, y cómo estaban antes |
| `presencia` | Quién está dentro y en qué canción |

La contraseña de cada usuario se guarda como huella. La clave de Claude, la de GitHub, la de YouTube y la de Resend están en `documentos`: quien tenga la conexión a la base las puede leer.

Cada canción se guarda entera, en ChordPro, y eso es lo que manda. Se pensó (26/12/2026) en repartirla en columnas y se descartó: el editor, las apps, el NAS y GitHub hablan el mismo formato, y habría que traducir en cada paso sin ganar nada.

## Lo que leen las apps

`scripts/admin/catalogo.py`. Desde MCM App 2.8 y MCM Cantoral 1.2, las apps leen de aquí y solo van a Firebase si esto no contesta. Es público, como el repositorio, y solo lleva lo publicado.

- `GET /api/catalogo`: el índice (1 KB). La huella de cada categoría, de las etiquetas y de los repertorios.
- `GET /api/catalogo/<huella>.json`: ese trozo. No cambia nunca, así que cada aparato lo baja una vez.

Los datos tienen la misma forma que `songs/data`, `songs/tags/data` y `songs/packs/data`, que salen de las mismas funciones. Contesta la red de Vercel y casi nunca se despierta a Neon: al publicar se llama a `renueva()`.

El índice se queda una hora en la red de Vercel y se borra de ella al publicar (`api/purga.js`, que solo puede ser Node). Así Python arranca unas pocas veces al día aunque pregunten miles de móviles: el cupo de CPU es de 4 horas al mes para **todos** los proyectos del equipo. Si el borrado no contesta, el índice vuelve a caducar cada minuto, solo hasta que vuelva a ir.

**Cómo se enteran las apps.** No preguntan cada rato. Al publicar, después de borrar el índice, `renueva()` apunta la última versión en Firebase, en `songs/version` (por ejemplo `"345"`). Las apps abiertas escuchan ese dato y piden `/api/catalogo?foto=345`; además miran al abrirse y al deslizar la lista. Si no se puede apuntar, se enteran al volver a abrirse. Cuando se desplieguen las reglas de Firebase, `songs/version` necesita su regla de escritura o `FIREBASE_TOKEN` en Vercel.

**Las apps comparan huellas, no fechas, y no hacen caso de los campos que no conozcan**: se puede añadir, pero no quitar ni cambiar lo que hay.

## Lo que guardan las apps

La API es la de siempre, `/api/app/*`. Con base de datos, cada petición trabaja en una carpeta de usar y tirar con el cantoral publicado y al acabar publica lo que haya cambiado (`scripts/admin/taller.py`), sin pasar por la mesa. Lo que alguien tenga a medias en esas canciones lo junta su navegador, igual que cuando llega algo de GitHub.

## Coros y playlists

`scripts/admin/coros.py` para las apps (`/api/coros`, `/api/listas`) y `coros_editor.py` para la sección Coros (`/api/editor/coros`). Cada cosa es un documento con la misma ruta y la misma forma que en Firebase: `choirs/<coro>`, `choirs/<coro>/playlists/<código>`, `choirs/<coro>/log/<día>-<código>` y `playlistShares/<código>`.

**Los dos sitios dicen siempre lo mismo.** Lo que se guarda aquí se escribe en Firebase en la misma llamada. Y antes de leer o de guardar algo se mira cómo está allí, por si lo ha cambiado una versión anterior:

- Solo ha cambiado allí: entra aquí. Solo ha cambiado aquí: sale para allí.
- Han cambiado los dos: se queda lo más nuevo y lo otro va al historial, de donde se puede recuperar.
- Firebase no contesta: se guarda aquí, queda pendiente (`huella` distinta de `en_firebase`) y se copia en cuanto vuelva.
- Firebase aparece vacío entero: no se borra nada aquí.

Los borrados cuentan como un cambio más. Se escribe con `if-match`, así que si una app cambia lo mismo en ese instante no se le pisa: se vuelve a mirar.

Cada día, Vercel llama a `/api/coros/barrido` (`crons`, en `vercel.json`): repasa todo, copia lo que quedara pendiente y pone su nombre de ahora a las canciones que hayan cambiado de número, que las apps anteriores no saben encontrar.

- Las playlists de un coro no caducan: llevan `expiresAt` en el año 2100, porque las apps anteriores borran la que ven caducada. Las sueltas duran seis meses desde el último cambio.
- El directo no pasa por aquí: `choirs/<coro>/live` y `choirSessions` siguen en Firebase, y `live` no se toca nunca.
- Para machacar una playlist de otra persona, la app pide la contraseña de siempre. La comprueba ella: aquí no se mira, como tampoco la miraba Firebase.

## Los ajustes de MCM Cantoral

En Ajustes → App MCM Cantoral, solo administradores (`scripts/admin/app_cantoral.py`, `/api/editor/app`).

- **Modo Navidad y revisión de las tiendas**: `songs/cantoralConfig`, con el mismo camino de ida y vuelta que los coros. La app los lee del índice del catálogo (`cantoralConfig`, en `/api/catalogo`), y las versiones anteriores a la 1.2, de Firebase. Vale el `updatedAt` mayor.
- **Contraseñas para editar desde la app**: solo están en Firebase (`_config/cantoral`), porque las comprueba allí una función.

## Avisos y sugerencias

`POST /api/avisos {ruta, datos}`, sin usuario: lo que manda la gente desde las apps entra directo en el Buzón, con una copia en Firebase (`songs/fallitos`, `songs/solicitudes`). La clave la pone el móvil, así que el mismo aviso por los dos caminos sale una vez. Al abrir el Buzón se recoge también lo que dejan en Firebase las versiones anteriores.

Si Firebase dejara de aceptar escrituras sin clave (las reglas, con `legacyPanelWrites` apagado), hace falta `FIREBASE_TOKEN` en Vercel: solo se usa cuando contesta 401 o 403.

## Cuándo se podrá quitar Firebase

Cuando nadie tenga una versión anterior a MCM App 2.8 y MCM Cantoral 1.2. Los móviles con MCM App apuntan la suya en `pushTokens/<aparato>/appVersion`; de MCM Cantoral, en las tiendas. Se valora en septiembre de 2027. Entonces sobran la subida a Firebase del workflow, `songs/{data,tags,packs}` y la copia de los coros: con `COROS_COPIA=no` en Vercel deja de mirar y de escribir allí, y las apps nuevas dejan de usarlo de respaldo sin publicar otra versión. El directo se queda en Firebase.

## Editar entre varios

Todo va por `scripts/admin/mesa.py`. Cada navegador dice de qué versión parte (`foto`, lo publicado, y `rev`, lo de a medias). Si no es la última, el servidor no guarda: le manda solo lo nuevo, el navegador lo junta con lo suyo y vuelve a probar. Quien junta es siempre el navegador (`editor/src/motor/juntar.ts`), y si dos han cambiado la misma línea se pregunta. Cada navegador mira lo de los demás cada 2,5 segundos, o cada 5 si está solo.

Un colaborador no comparte mesa: lo suyo se queda en su navegador hasta que lo propone.

## Publicar

Publicar pasa lo elegido a `archivos` en una sola transacción, apunta el envío y avisa a GitHub en ese momento. Necesita una clave de GitHub, que se pega en Ajustes, Configuración del sistema (o la variable `CANTORAL_GITHUB_TOKEN`): *fine-grained*, solo para este repositorio y solo con permiso de *Actions* para escribir. Sin ella lo publicado queda guardado y sale cuando se ponga, o con el siguiente cambio en `main`.

Publicaciones enseña cada envío y deja reintentarlo. Si GitHub no dice nada en diez minutos, sale como parado.

## El puente

`.github/workflows/editor.yml` corre `scripts/puente_editor.py` cuando el editor lo avisa y con cada cambio en `main`. Lleva al repositorio lo publicado en el editor y al editor lo que haya cambiado en el repositorio; en la misma ejecución genera el catálogo, lo sube a Firebase y le dice al editor cómo ha ido. Se identifica con el carné que GitHub da a cada ejecución (OIDC), así que no hay ninguna clave que guardar. **Solo funciona desde `main`.** Mientras el editor esté en modo prueba no hace nada, y no da error.

Si los dos han cambiado la misma canción, gana el editor y lo del repositorio queda en «Versiones anteriores».

## Ponerlo en marcha, una vez

1. En Vercel, proyecto `cantoral-editor`, *Storage*, crear una base Neon y conectarla. Pone `DATABASE_URL`.
2. En las variables del proyecto, `CANTORAL_ADMIN_USERS` (`puente:<contraseña larga>`, marcada como sensible) y `FIREBASE_URL`. Volver a desplegar.
3. Llenarla con el cantoral y su historial:
   `EDITOR_CLAVE=puente:<contraseña> python scripts/estrenar_base.py https://cantoraladmin.movimientoconsolacion.com`
   Necesita los paquetes de `scripts/admin/requirements.txt`.
4. Entrar con ese usuario y dar de alta a las personas en Ajustes, Quién entra.
5. Tener esta rama en `main`, para que corra el puente.

Hecho el 25/12/2026. Neon trae también Neon Auth (Better Auth), que el editor **no usa**: su registro con correo está cerrado y sus claves de Google son compartidas y solo para pruebas. La entrada es la de `scripts/admin/acceso.py`.

Mientras el NAS y la nube convivan, se publica en uno de los dos: lo del NAS llega a la nube por el repositorio.

## Probarlo aquí

```bash
PRUEBA_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/prueba pytest scripts/admin/test_base.py scripts/admin/test_mesa.py scripts/admin/test_catalogo.py scripts/admin/test_coros.py scripts/admin/test_coros_editor.py scripts/admin/test_app_cantoral.py scripts/admin/test_avisos.py   # la vacía entera
```
