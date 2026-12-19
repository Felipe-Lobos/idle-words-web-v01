# Diseño de Idle Words

## Lectura de diseño

Reading this as: juego idle de vocabulario con colección de cartas para gente que aprende en ratos cortos en móvil y escritorio, con un lenguaje visual de papel cálido, tinta y cartas coleccionables, dial **ENERGY 2 / RHYTHM 2 / MOTION 2**.

- **ENERGY 2 (equilibrado)**: la interfaz saluda con calidez, no a gritos. Un solo punto focal por pantalla, la carta de pregunta. El resto acompaña.
- **RHYTHM 2 (constante con pausas)**: misma estructura de juego en todas las pantallas (cabecera, panel de pregunta, pestañas) con variación real entre Lista, Álbumes y Tienda. No hay secciones de relleno.
- **MOTION 2 (transiciones breves)**: el movimiento existe para confirmar una acción (acierto, fallo, cambio de pestaña, carta dorada al ganarla). Sin bucles infinitos.

## Por qué cada decisión

- **Paleta**: papel cálido y tinta marrón en claro, carbón cálido en oscuro, con un único acento ámbar que representa las chispas. El ámbar aparece en la acción principal, el foco y la moneda, no en todos los elementos. Los colores semánticos (verde acierto, rojo fallo, oro dorada, ocre polvo) existen porque el juego comunica estados con ellos.
- **Tipografía**: Georgia para títulos y la palabra protagonista, por su carácter de libro y carta impresa; `system-ui` para controles y textos de interfaz, por legibilidad y porque no añade peticiones de red ni retrasa la primera pintura.
- **Radios**: tres pasos y una excepción. `12px` para controles, campos y marcos de carta, `16px` para tarjetas y botones de acción, `24px` para el panel de pregunta (el único foco), `999px` solo para fichas pequeñas de estado como el nivel, el precio o la medalla.
- **Superficie plana**: las pestañas son texto con un subrayado en tinta para la activa sobre una línea fina, sin caja ni sombra. Las filas de la Lista, los bloques de Álbumes y las tarjetas de mejoras son las únicas tarjetas sobre el fondo de página. El panel de pregunta sí es una tarjeta porque es el foco.
- **Retroalimentación**: tras responder, el foco es el propio panel, que se tiñe y cambia su borde en verde o rojo según el resultado, con el símbolo y el título como señal. Permanece 1,6 s si es acierto y 2,6 s si es fallo, con un botón «Siguiente» para avanzar antes cuando el jugador ya ha leído el mensaje.
- **Motivo de identidad**: el nombre «Idle Words» en Georgia abre la portada de idioma y la cabecera; el marco de carta por nivel (gris, bronce, plata, dorado) y el glifo ✨ como símbolo de las chispas. Los emojis Fluent son el arte de las palabras y los álbumes, no decoración del chrome.
- **Iconos**: solo cuando aportan significado. El altavoz de sonido es un SVG trazado en código, relevante y con nombre accesible. Los botones de escuchar usan texto ("Escuchar" / "Listen").
- **Movimiento**: transiciones de estado de 100 a 350 ms. La carta dorada brilla una sola vez al aparecer; no hay animaciones en bucle. Todo respeta `prefers-reduced-motion`.
- **Tema**: el sistema decide el tema inicial y el botón de la cabecera alterna claro/oscuro; la elección se guarda y el color de la barra del navegador acompaña al tema activo. Ambos modos comparten los mismos tokens y contrastes.
- **Accesibilidad**: texto con contraste AA o superior en ambos temas, objetivos táctiles de al menos 44×44 px, foco visible, navegación por teclado en pestañas y formularios, y estados vacíos y de error con texto útil.
- **Móvil**: la cabecera deja de ser fija en pantallas estrechas (≤600 px) para no robar altura; los controles se reorganizan en dos filas con etiquetas visibles cortas ("Interfaz", "Aprender") y objetivos táctiles de al menos 44×44 px en todo el ancho.

## Diales en una línea

`Dial: ENERGY 2 / RHYTHM 2 / MOTION 2`
