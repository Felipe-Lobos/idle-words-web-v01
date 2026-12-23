# Diseño de Idle Words

## Lectura de diseño

Reading this as: juego idle de vocabulario con colección de cartas para gente que aprende en ratos cortos en móvil y escritorio, con un lenguaje visual de papel cálido, tinta y cartas coleccionables, dial **ENERGY 2 / RHYTHM 2 / MOTION 2**.

- **ENERGY 2 (equilibrado)**: la interfaz saluda con calidez, no a gritos. Un solo punto focal por pantalla, la carta de pregunta. El resto acompaña.
- **RHYTHM 2 (constante con pausas)**: el panel de pregunta vive siempre arriba y no se desmonta al cambiar de pestaña. En escritorio (≥960 px) un rail lateral fijo reúne marca, chispas, idioma, pestañas y Ajustes; en móvil una cabecera fina pegajosa y una barra inferior fija dejan el contenido a ancho completo. Lista y Álbumes son índice + detalle (dos columnas en escritorio; hoja inferior o vista completa en móvil); Tienda resume y lista filas compactas.
- **MOTION 2 (transiciones breves)**: el movimiento existe para confirmar una acción (acierto, fallo, cambio de pestaña, apertura de hojas, carta dorada al ganarla). Sin bucles infinitos.

## Por qué cada decisión

- **Paleta**: papel cálido y tinta marrón en claro, carbón cálido en oscuro, con un único acento ámbar que representa las chispas. El ámbar aparece en la acción principal, el foco y la moneda, no en todos los elementos. Los colores semánticos (verde acierto, rojo fallo, oro dorada, ocre polvo) existen porque el juego comunica estados con ellos.
- **Tipografía**: Georgia para títulos y la palabra protagonista, por su carácter de libro y carta impresa; `system-ui` para controles y textos de interfaz, por legibilidad y porque no añade peticiones de red ni retrasa la primera pintura.
- **Radios**: `12px` para controles y marcos de carta, `16px` para superficies y filas, `20–24px` para paneles y hojas, `999px` solo para fichas pequeñas de estado como el nivel, la medalla o el estado de la carta.
- **Superficie plana**: el rail y la cabecera se separan con líneas finas, sin caja ni sombra. La pregunta es la tarjeta protagonista; las filas de Lista, las portadas de Álbum, el detalle de carta, las filas de Tienda y los bloques de Ajustes usan superficies y bordes discretos. Las hojas móviles y los diálogos sí proyectan sombra porque flotan sobre la página.
- **Retroalimentación**: tras responder, el foco es el propio panel, que se tiñe y cambia su borde en verde o rojo según el resultado, con el símbolo y el título como señal. Permanece visible hasta que el jugador pulsa «Siguiente»; no hay temporizador ni cierre automático.
- **Motivo de identidad**: el nombre «Idle Words» en Georgia abre el rail de escritorio y la cabecera móvil; el marco de carta por nivel (gris, bronce, plata, dorado) y el glifo ✨ como símbolo de las chispas. Los emojis Fluent son el arte de las palabras y los álbumes, no decoración del chrome.
- **Iconos**: solo cuando aportan significado. El altavoz de sonido y el sol/luna de tema son SVG trazados en código (`src/ui/icons.ts`), con nombre accesible. Ajustes es un botón de texto; los botones de escuchar usan texto («Escuchar» / «Listen»).
- **Movimiento**: transiciones de estado de 100 a 350 ms; las hojas móviles entran en 240 ms. La carta dorada brilla una sola vez al aparecer; no hay animaciones en bucle. Todo respeta `prefers-reduced-motion`.
- **Tema**: el sistema decide el tema inicial y Ajustes → Sonido y tema alterna claro/oscuro; la elección se guarda y el color de la barra del navegador acompaña al tema activo. Ambos modos comparten los mismos tokens y contrastes.
- **Accesibilidad**: texto con contraste AA o superior en ambos temas, objetivos táctiles de al menos 44×44 px, foco visible y devuelto al control de origen al cerrar hojas o Ajustes, navegación por teclado en pestañas, hojas y diálogos, cierre con Escape y estados vacíos y de error con texto útil.
- **Móvil**: el rail se convierte en cabecera pegajosa de ~56 px (marca, chispas, idioma y Ajustes) y una barra inferior fija de pestañas, respetando las áreas seguras. El detalle de carta y Ajustes son hojas inferiores con asa de cierre; el detalle de álbum ocupa toda la pantalla con cabecera pegajosa y scroll interno. Los controles mantienen objetivos táctiles de al menos 44×44 px.

## Diales en una línea

`Dial: ENERGY 2 / RHYTHM 2 / MOTION 2`
