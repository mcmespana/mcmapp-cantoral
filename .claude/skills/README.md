# Skills de diseño de Emil Kowalski

De [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT; [novedades](https://aiforui.dev/skills/changelog)), versión 2.0. Son para el
editor web (`editor/`). Son copias de verdad, no enlaces, para que funcionen en la nube y en Windows. **Asesoran: si chocan con las normas del editor
(`editor/README.md`, con el estilo «Siete notas») o con los valores de `editor/src/estilos.css`, manda este repo.**

Se llaman con `/nombre` y lo que quieras mirar, o pidiéndolo con palabras. Las marcadas con ✋ solo se lanzan si las pides tú.

| Skill                 | Para qué                                                                                                  | Ejemplo                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `emil-design-eng`     | Crear o pulir una animación o un detalle: botón, menú, diálogo, aviso…                                    | `/emil-design-eng el botón de Publicar`            |
| `improve-animations`  | Las animaciones que ya hay. Seis modos (abajo)                                                            | `/improve-animations review`                       |
| `break-ui`            | Romper una pantalla con datos del peor caso: títulos larguísimos, listas vacías, cifras enormes           | `/break-ui la lista de canciones`                  |
| `fix-layout-shift`    | Lo que se mueve cuando no debe: saltos al llegar las letras o los datos, botones que se corren al pulsar  | `/fix-layout-shift el catálogo al abrir`           |
| `mobile-native`       | Que en iPad y móvil se sienta como una app: zoom al escribir, hover pegado, muesca, toques lentos         | `/mobile-native la canción abierta`                |
| `gestures`            | Arrastrar, deslizar y hojas que siguen al dedo                                                            | `/gestures arrastrar canciones en un repertorio`   |
| `ui-research`         | Mirar cómo lo resuelven los mejores antes de construir, y una recomendación                               | `/ui-research comparar dos versiones de una letra` |
| `prototype` ✋        | Varias versiones distintas de una pieza para elegir                                                       | `/prototype la ficha de un evento`                 |
| `ask-emil` ✋         | No sabes cuál usar: te dice cuál                                                                          | `/ask-emil el menú va a tirones`                   |
| `find-me-a-prompt` ✋ | Mira el proyecto y propone hasta tres prompts de aiforui.dev que le vengan bien; lanza el que elijas      | `/find-me-a-prompt`                                |

`improve-animations` tiene seis modos: `review` (revisa un cambio y dice si pasa), `audit` (todo el editor, deja planes), `find` (qué debería
animarse), `remove` (quita lo que sobra), `interrupt` (lo que salta si lo cortas a medias) y `performance` (por qué va a tirones).

Nombres de antes (2.0, 25/12/2026): `/review-animations`, `/find-animation-opportunities`, `/remove-animations`, `/interrupt-ui` y
`/animation-performance` son modos de `/improve-animations`; `/animate` es `/emil-design-eng`.

El editor es React con CSS propio, sin Tailwind: si una skill trae clases de Tailwind o una librería nueva, lleva la idea a `estilos.css`. No hay que
instalar `animate-expo` ni `write-swift`, que son de apps nativas. Si una skill cambia algo de `editor/`, falta `npm run nas` antes del commit.

## Actualizarlas

Desde la raíz del repo:

```bash
npx skills@latest update -p -y emil-design-eng improve-animations break-ui fix-layout-shift mobile-native gestures ui-research prototype ask-emil find-me-a-prompt
```

La versión exacta queda en `skills-lock.json`. No las edites aquí: se pierde al actualizar. Para añadir otra:
`npx skills@latest add emilkowalski/skills -s <nombre> -a claude-code --copy`.
