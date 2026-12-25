# El editor en la nube

Con `DATABASE_URL`, el editor de Vercel guarda en Postgres (Neon). Sin ella, en producción de Vercel sale el modo prueba, y en el NAS se guarda en git como siempre.

```
Editor (Vercel) ──► Postgres ◄── cada 5 min ── GitHub Actions ──► repositorio ──► apps
```

Las apps no notan nada: siguen leyendo lo que sale del repositorio.

## Qué se guarda

Está en `scripts/admin/esquema/`; las migraciones se aplican solas, en orden y una vez.

| Tabla | Qué |
| --- | --- |
| `archivos` | Lo que hay ahora: canciones, repertorios, etiquetas y categorías, con su ruta de siempre |
| `versiones`, `publicaciones` | Todo lo que ha habido, quién y cuándo |
| `documentos` | Usuarios, ajustes de la IA, correo, avisos y propuestas |
| `presencia` | Quién está dentro y en qué canción |

La contraseña de cada usuario se guarda como huella. La clave de Claude y la contraseña del correo están en `documentos`: quien tenga la conexión a la base las puede leer.

## El puente

`.github/workflows/editor.yml` corre `scripts/puente_editor.py` cada cinco minutos y con cada cambio en `main`. Lleva al repositorio lo publicado en el editor y al editor lo que haya cambiado en el repositorio. Se identifica con el carné que GitHub da a cada ejecución (OIDC), así que no hay ninguna clave que guardar. **Solo funciona desde `main`.** Mientras el editor esté en modo prueba no hace nada, y no da error.

Si los dos han cambiado la misma canción, gana el editor y lo del repositorio queda en «Versiones anteriores».

## Ponerlo en marcha, una vez

1. En Vercel, proyecto `cantoral-editor`, *Storage*, crear una base Neon y conectarla. Pone `DATABASE_URL`.
2. En las variables del proyecto, `CANTORAL_ADMIN_USERS` (`puente:<contraseña larga>`, marcada como sensible) y `FIREBASE_URL`. Volver a desplegar.
3. Llenarla con el cantoral y su historial:
   `EDITOR_CLAVE=puente:<contraseña> python scripts/estrenar_base.py https://cantoral-editor.vercel.app`
   Necesita los paquetes de `scripts/admin/requirements.txt`.
4. Entrar con ese usuario y dar de alta a las personas en Ajustes, Quién entra.
5. Tener esta rama en `main`, para que corra el puente.

Hecho el 25/12/2026. Neon trae también Neon Auth (Better Auth), que el editor **no usa**: su registro con correo está cerrado y sus claves de Google son compartidas y solo para pruebas. La entrada es la de `scripts/admin/acceso.py`.

Mientras el NAS y la nube convivan, se publica en uno de los dos: lo del NAS llega a la nube por el repositorio.

## Probarlo aquí

```bash
PRUEBA_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/prueba pytest scripts/admin/test_base.py   # la vacía entera
```
