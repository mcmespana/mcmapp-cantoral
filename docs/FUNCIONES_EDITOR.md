# Del gestor viejo al editor nuevo

Dónde está cada función del gestor (`scripts/admin/static/`) en el editor (`editor/`). Todo lo que se hace en el nuevo se puede deshacer y no sale a las apps hasta pulsar Publicar.

## Canciones

| En el gestor | En el editor |
| --- | --- |
| Catálogo, filtros y búsqueda | Canciones: busca por título, autor o letra. En «Filtrar», el orden: por categoría, por número todas seguidas, título o autor, y del revés. Ctrl K salta a cualquiera desde cualquier sitio |
| Cambiar número, categoría, etiquetas o estado de varias | Canciones: se eligen y salen las acciones. «Editar en fila» las pasa una tras otra |
| Reordenar y huecos de numeración | Canciones: se arrastran, o se toca el número. «Quitar todos los huecos». Para abrir uno: se elige la canción y «Hueco antes» |
| Vídeos y audios desde la lista | Canciones, columna Enlaces: pegar y listo; también el nombre, qué es y quitarlos |
| Peticiones de la gente y fallos | Buzón, con «Añadirla» y «Arreglarla» |
| Etiquetas: nombre, dibujo, alias, fundir, borrar | Etiquetas |

## Una canción

| En el gestor | En el editor |
| --- | --- |
| Visual | Acordes: se escriben, se arrastran o se mueven con el teclado sobre la letra |
| Copiar y pegar patrones de acordes | Se marcan versos y, en «Acordes», «Copiar solo los acordes» o «Poner los de arriba»; luego «Poner acordes» |
| Repetir o añadir el estribillo | «Repetir el estribillo», entre dos versos |
| Estrofa, estribillo y puente | Al marcar versos |
| Arreglos y comentarios | Al pasar el ratón por un verso, «Arreglo» o «Comentario»; con el teclado, Alt A y Alt C. Caen encima del verso. Los que más se usan se ponen con un clic |
| Modo arreglos | «Arreglos», abajo: se queda puesto y cada clic en un verso escribe uno. Eligiendo antes el texto, cada clic lo pone o lo quita |
| Chuleta de atajos | El teclado de arriba, o la tecla «?»: una ventanita que se mueve, se estira y se queda abierta |
| Raw | Texto, con el ChordPro entero |
| Preview | Hoja, con el mismo código que las apps y el tamaño de cada aparato. En «Cómo se ve»: sin acordes, compacta y el estilo del estribillo. Se ve a la vez que Acordes y ChordPro; la raya entre dos vistas se arrastra para cambiar su ancho, y doble clic la deja como estaba |
| Transportar y cejilla | En ordenador, abajo, junto a los acordes; en iPad y móvil, arriba. También en Datos |
| Partituras ABC, tono y MusicXML | «Partitura» entre dos versos; se edita en su sitio |
| Datos extra y Dónde sale | Datos |
| Copias de seguridad | «Versiones anteriores», con lo que cambió; las copias del gestor, en Ajustes |
| Corrección con IA | «Corregir con IA»: cada cambio se quita o se pone tocándolo |

## Añadir

| En el gestor | En el editor |
| --- | --- |
| Añadir canción: pegar, enlace, foto, PDF, en blanco | Añadir: se pega o se suelta lo que sea y él reconoce qué es |
| Importar del cantoral (Word) y Words sueltos | Añadir, Word: las que faltan |
| LaTeX | Añadir, LaTeX: las que faltan |
| Sobrescribir una que ya está | En Word, LaTeX, doceacordes o al pegar: «Cambiar la que hay por esta». Conserva número, etiquetas, enlaces y repertorios. «Añadirla aparte» la mete como otra |
| Etiquetas al importar varias | Se eligen y «Etiquetas»: las de todas y las que le van a cada una |
| Importar de doceacordes | Añadir, doceacordes. Si una canción está en varios sitios se comparan las versiones y se elige. «Verla en la web» y «Bajarla otra vez» |
| Ignorar una canción | «No la quiero»; se recuperan en Ajustes |

## Eventos y repertorios

| En el gestor | En el editor |
| --- | --- |
| Packs: evento, edición, orden, tono, duración, veces cantada | Eventos: cada uno con su color, sus años y sus repertorios |
| Solo Navidad | Cualquier evento. Los que no son de Navidad ofrecen todo el cantoral |
| Villancicos: tipos, traer del cantoral, número al final | Eventos, Villancicos Solidarios, pestaña Villancicos: «Traer del cantoral», y al final las que ocupan el número de otra |
| Word de canciones nuevas y cantoral de 2008, con el papel al lado | Añadir, Villancicos. El de 2008 se lee con IA, de una en una o en lote, y sigue aunque se cierre la pestaña. Las que están fuera de Navidad salen también allí o se añaden aparte |
| Actualizar el Word desde Google Docs | Añadir, Villancicos, «Actualizar el Word» |
| Desde una playlist, copiar otro, listado general, ensayo | Dentro del evento, encima de sus repertorios |
| WhatsApp, Markdown, lista, hoja y cancionero impresos | Repertorio, menú de compartir |

## Servidor

| En el gestor | En el editor |
| --- | --- |
| Subir y bajar de la nube | Se guarda solo. Publicar enseña lo que cambia, deja elegir qué sale y avisa a GitHub; en Publicaciones se ve si ya está en las apps |
| Ajustes de la IA | Ajustes, Inteligencia artificial. Ahora también la clave, y por defecto el último Sonnet que haya. «Más a fondo», al corregir y al leer una foto, lo repite con el último Opus |
| Usuarios (en un archivo del NAS) | Ajustes, Quién entra: contraseña, Google, enlace de invitación o el usuario para repartir |
| Generar songs.json | Publicaciones (en el NAS) |

## Lo que antes no había

- La letra en dos o tres columnas cuando hay sitio, y una marca ↵ donde el móvil parte el verso, con el número de cada estrofa. Las dos cosas se quitan y se ponen abajo a la derecha, con las líneas más juntas y los acordes en Do o en C.
- Coros: los de las apps, con sus playlists y lo que han cantado. Se hacen y se cambian playlists desde aquí, y llegan a los móviles en el momento.
- Lo de la app MCM Cantoral que antes estaba en MCM Panel (modo Navidad, revisión de las tiendas y contraseñas para editar): Ajustes, App MCM Cantoral.
- Se instala como aplicación, en el ordenador y en el móvil: Ajustes, Aplicación, o Ctrl+K «Instalar». En Android, una foto, un PDF o una letra se le mandan con «Compartir», y en el ordenador los `.cho` se abren con él.
- Sin conexión se abre y se sigue corrigiendo. Lo cambiado se guarda solo al volver y se junta con lo de los demás. Publicar, leer fotos y las grabaciones necesitan conexión.
- Varios a la vez: se ve quién está y en qué canción, y lo de los dos se junta solo.
- Todo tiene su dirección: cada canción, búsqueda, filtro, repertorio o candidata. Vale para volver con atrás y adelante, tener varias pestañas y mandársela a otro editor («Copiar el enlace», en Más). Si aún no ha entrado, al entrar llega ahí.
- Un usuario para repartir: quien entra con él propone cambios, y el editor le ofrece crearse el suyo con un nombre corto y una contraseña, o con Google. Se pone en Ajustes, Quién entra.
- Colaboradores: proponen cambios, y quien edita los acepta o no en el Buzón.
- Correo: lo que se manda a la dirección del cantoral sale en el Buzón y se añade con un toque. La cuenta de Google reenvía a Resend, y el editor lee de ahí; el texto se queda guardado y los adjuntos se pueden bajar durante 30 días. Se pone en Ajustes, Configuración del sistema.
- Corregir con la grabación sonando al lado, más lenta y repitiendo un trozo.
- Acordes en fila: con una sílaba elegida se escribe la progresión entera (`Sol Re Mim Do`) y cada clic pone el siguiente. Las teclas 1 a 9 cambian cuál toca y Esc la suelta.
- Editar sin abrir el ChordPro. Doble clic en la letra la escribe: Mayús+Intro parte el verso, Retroceso al principio lo junta con el de arriba, y se pueden pegar varias líneas. Con versos marcados (se arrastra por el margen; doble clic, la estrofa entera; clic en «Estribillo», esa sección): Ctrl+C, X y V, subir y bajar bloques enteros, «Escribir» para tenerlos como texto con los acordes entre corchetes, y en «Acordes», «Recolocarlos todos» o correrlos una sílaba.
- Los acordes se pueden escribir en minúscula (`em`, `am7/g`) o en castellano en cualquier sitio, también en ChordPro y al pegar: se ponen bien al salir del acorde. Lo que ya estaba escrito en la canción no cambia solo.
- Acordes de paso, `[(Em)]`: con el acorde elegido, el botón de los paréntesis o la tecla `(` los pone y los quita. También se pueden escribir: `(lam)`.
- Oír lo que se ha escrito, con guitarra, desde el verso en el que se está. Sirve también sin grabación.
- Buscar la grabación sola: Buzón, Por mirar, «Sin ninguna grabación», o al pulsar «Escuchar» en una que no tiene. Propone el vídeo, y al aceptarlo pone también quién la canta y cuánto dura si faltaba. 90 canciones vienen ya buscadas; para el resto hace falta una clave gratuita de Google en Ajustes, Grabaciones.
