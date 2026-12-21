# Idle Words

Juego web para aprender vocabulario (100 palabras, 12 álbumes, 6 idiomas de aprendizaje: inglés, francés, español, italiano, japonés en romaji y portugués; interfaz y significados en español o inglés) con colección de cartas, repaso espaciado y producción pasiva.

**Estado actual:** etapas 0, A, B, C, D, E y ampliación a 100 palabras / 6 idiomas completadas — base del proyecto, datos de contenido, lógica pura del juego, pruebas y simulación de economía, interfaz web bilingüe (español latinoamericano/inglés) con selector de idioma nativo, cabecera, panel de pregunta siempre visible, pestañas Lista, Álbumes y Tienda, panel de pruebas, guardado en `localStorage` (versión 3), arte 3D de Microsoft Fluent Emoji, pronunciación con la voz del navegador (kana oculto en japonés), sonido, animaciones y pulido de polvo/dorada/mejoras. Pendiente: decisiones de producto de la especificación (más gastos a largo plazo, sinónimos, plataforma/identidad visual).

## Requisitos y comandos

Requiere Node 20 o superior (probado con Node 24).

```bash
npm install
npm run dev          # servidor de desarrollo de Vite en /idle-words-web-v01/
npm test             # pruebas con Vitest (una pasada)
npm run test:watch   # pruebas en modo vigilancia
npm run typecheck    # TypeScript estricto sin emitir
npm run build        # typecheck + build estático en dist/
npm run simulate     # simulación de economía (8 días por defecto)
```

La simulación acepta argumentos: `npm run simulate -- [días] [semilla] [álbum inicial]`, por ejemplo `npm run simulate -- 8 12345 casa`.

El panel de pruebas se puede ocultar en versiones finales con `VITE_SHOW_TEST_PANEL=0`:

```bash
# bash / zsh
VITE_SHOW_TEST_PANEL=0 npm run build
# PowerShell
$env:VITE_SHOW_TEST_PANEL='0'; npm run build
```

Para usar los emojis del sistema en lugar de las imágenes Fluent Emoji:

```bash
# bash / zsh
VITE_SYSTEM_EMOJI=1 npm run dev
# PowerShell
$env:VITE_SYSTEM_EMOJI='1'; npm run dev
```

## Estructura

```
src/
  game/          Lógica pura: no usa DOM, localStorage ni Date.now() directamente
    config.ts    TODAS las cifras ajustables del juego
    types.ts     Tipos de estado, pregunta y resultados
    state.ts     Estado inicial, avance del tiempo, cambio de día, reloj de pruebas, reinicio
    economy.ts   Producción, polvo, precios, repasos pendientes, costes de mejoras
    review.ts    Cola de preguntas, ejercicios, respuestas, niveles, pistas
    shop.ts      Elegir 1 de 3, sobre, límite diario, bloqueo por atraso, mejoras
    cards.ts     Colección, cambio 2x1, dorada, medallas
    save.ts      Serializado y carga validada con versión
    rng.ts       Azar inyectable + mulberry32 determinista
    clock.ts     Clock del sistema y FakeClock
  data/          Contenido editable: concepts.ts (100 palabras), albums.ts (12), languages.ts (6 idiomas de aprendizaje + 2 nativos)
  platform/      Adaptadores de navegador
    storage.ts           localStorage tolerante a fallos
    audio.ts             sonido WebAudio sintetizado (acierto, fallo y recompensa)
    tts.ts               pronunciación con Web Speech API (voz del navegador)
    emojiProvider.ts     capa de arte: Fluent Emoji 3D local o emoji del sistema
    fluentEmojiAssets.ts mapa emoji → archivo de public/emoji/
    features.ts          interruptor SHOW_TEST_PANEL
  ui/            Interfaz (textos ES/EN centralizados en i18n.ts)
    app.ts           controlador: reloj, tick, guardado, eventos y pestañas
    questionPanel.ts panel de pregunta y feedback (todos los estados)
    listTab.ts       pestaña Lista
    albumsTab.ts     pestaña Álbumes
    shopTab.ts       pestaña Tienda
    testPanel.ts     panel de pruebas al pie
    card.ts, dom.ts, format.ts, i18n.ts, styles.css
  main.ts        Arranque: storage, reloj, sonido y createApp
public/
  emoji/         Imágenes 3D de Microsoft Fluent Emoji (MIT) usadas por la capa de arte
scripts/
  simulate.ts    Jugador automático para revisar la economía
```

`src/game/` no debe importar nada de la interfaz ni de adaptadores de navegador. `src/platform/` concentra las dependencias del navegador y `src/ui/` solo consume estado puro y esos adaptadores.

## Interfaz

- **Primer arranque:** si no hay partida guardada, una pantalla inicial permite elegir el idioma nativo (Español o English). Ese idioma fija la interfaz, los significados de las cartas y los nombres de álbumes e idiomas, y el idioma de aprendizaje inicial (inglés si el nativo es español; español si es inglés). Se puede cambiar después desde la cabecera; el cambio guarda y recarga la página.
- **Cabecera:** chispas (redondeadas hacia abajo), ritmo de producción `(+0,90/s)`, selector de idioma nativo, selector de idioma de aprendizaje (5 opciones, sin el nativo) y botón de sonido. Los números usan el formato del idioma nativo (coma decimal en español, punto en inglés). Todo se actualiza cada `CONFIG.intervals.tickMs` (250 ms).
- **Panel de pregunta:** siempre visible encima de las pestañas. Cubre inicio sin cartas (elegir álbum entre 12; cada idioma de aprendizaje tiene su propio inicio), palabra nueva, niveles 1 y 2 con opciones, niveles 3-5 escribiendo, oferta pendiente de “Elegir 1 de 3” y cuenta regresiva. Las opciones se generan una sola vez por `QuestionSession`. Las pistas (“Quitar 2” y “Primera letra”) se cobran en chispas y se deshabilitan solas al acabarse el saldo o al usarse. Tras responder hay feedback con efecto visual y sonido suave distinto para acierto y fallo (silenciable) que permanece visible hasta pulsar «Siguiente».
- **Lista:** filas ordenadas por repaso más cercano; marco de carta, nombre, nivel, estado, dificultad, producción en el idioma activo, cuenta regresiva, botón de escucha 🔊, botón de dorada (con racha `⭐ 1/2 para dorar` cuando falta un acierto) y botón de cambio 2 por 1 con barra de confirmación. Las cartas agrietadas muestran ⚠️ y las que tienen polvo muestran un velo y 🕸️ además del porcentaje de producción.
- **Álbumes:** un bloque por álbum con avance, medalla 🏅 si todas sus cartas están en nivel ≥ 3 en el idioma activo, y cuadrícula donde las cartas no obtenidas se ven como ❔. Una misma palabra aparece en todos sus álbumes.
- **Tienda:** selector de álbum (o “Cualquiera”), “Elegir 1 de 3” y “Sobre de 3 al azar” con precio, motivo visible cuando están bloqueados, contador de nuevas de hoy y cartas restantes, y mejoras de producción y de polvo con nivel, bonus actual y coste siguiente.
- **Panel de pruebas (pie):** selector de límite diario (5 o 10), “Pasar un día”, reinicio con doble confirmación y contadores de elecciones, sobres y cambios. Se puede ocultar con `VITE_SHOW_TEST_PANEL=0`.
- **Guardado:** `localStorage` con la clave `CONFIG.save.storageKey`. Se guarda al mutar, cada `CONFIG.save.autosaveMs` (5 s) y al ocultar/cerrar la página. Los guardados v2 se migran al formato v3; un guardado inválido o de una versión anterior (v1) reinicia la partida y muestra un aviso descartable.
- **Pronunciación:** botón 🔊 en la palabra nueva, en cada fila de la Lista y en el mensaje de feedback para escuchar la palabra en el idioma activo con la voz del navegador (`speechSynthesis`) y su variante (`en-US`, `fr-FR`, `es-MX`, `it-IT`, `ja-JP`, `pt-BR`). En japonés se muestra romaji con macrones (`kōhī`) pero se pronuncia el kana oculto (`ttsText`: `コーヒー`). Si el navegador no la soporta, el botón no aparece. Los botones no aparecen durante los ejercicios para no revelar la respuesta.
- **Arte:** imágenes 3D de Microsoft Fluent Emoji (MIT, ver `public/emoji/LICENSE`) a través de `EmojiProvider`; si una imagen falta o falla, se muestra el emoji de texto. `VITE_SYSTEM_EMOJI=1` fuerza el proveedor del sistema.
- **Estilo:** móvil primero, modo claro/oscuro según `prefers-color-scheme`, botones e inputs táctiles (≥ 44 px, texto ≥ 16 px), pestañas navegables con flechas/Inicio/Fin, animaciones suaves (brillo dorado, pulso de chispas, velo de polvo, mensajes) y respeto a `prefers-reduced-motion`.

## Ajustar cifras y contenido

- **Cifras del juego:** todo (premios, esperas, polvo, precios, límites, costes de mejoras, autoguardado) está en `src/game/config.ts`.
- **Palabras:** añade o edita entradas en `src/data/concepts.ts`. Cada concepto tiene `id`, `emoji`, `isAction`, `meanings.es` / `meanings.en`, álbumes y `words` para los 6 idiomas de aprendizaje con `{ word, difficulty }`. Los sustantivos en francés, español, italiano y portugués se muestran con artículo (`le lit`, `el agua`, `il libro`, `o pão`); las acciones no lo llevan. En japonés, `word` es romaji con macrones, `ttsText` guarda el kana para la voz y `accept` las variantes ASCII al escribir (`koohii`, `kohi`).
- **Álbumes:** se definen en `src/data/albums.ts` (con `names.es` / `names.en`) y su tipo `AlbumId` en `src/game/types.ts`; la pertenencia de cada palabra está en `concepts.ts` y puede incluir varios álbumes.
- **Idiomas:** `src/data/languages.ts` define los 6 idiomas de aprendizaje (`names.es` / `names.en`, `speechLang`) y los 2 nativos (`es`, `en`).
- **Textos:** todos los textos visibles están en `src/ui/i18n.ts` (`TEXT_ES` / `TEXT_EN`; `setUiLocale` cambia el diccionario activo y el formato de números).
- **Guardado:** la clave es `CONFIG.save.storageKey`. Si cambia la forma de `GameState`, sube `CONFIG.saveVersion` y añade migración en `save.ts` (hoy v2 se migra a v3 y una versión no contemplada reinicia la partida).

## Reglas y decisiones implementadas

- **Álbumes (12 escenas):** Mi mañana, Mi casa, En la mesa, En la cocina, De viaje, Al aire libre, Tiempo libre, El baño, La playa, La escuela, Las compras y El cuerpo. Hay 56 palabras nuevas y solapamientos reales entre álbumes (`agua` en cocina, viaje, baño y playa; `llave` en casa y viaje; `sol` en mañana, playa y aire…), pero cada palabra existe una sola vez por idioma y al obtenerse queda desbloqueada en todos sus álbumes en ese idioma.
- **Inicio:** elegir álbum entrega 3 cartas del álbum en el idioma activo (nivel 0, sin contar para el límite diario). Cada idioma de aprendizaje tiene su propio inicio con 3 cartas.
- **Pregunta:** la siguiente carta se elige entre las disponibles por prioridad agrietada > con polvo > nueva > resto; a igual prioridad, la de `dueAt` más antiguo. Si no hay, `countdown` con la próxima hora.
- **Niveles:** 0 descubrir → 1 elegir palabra (4 opciones) → 2 elegir emoji (4 opciones) → 3-5 escribir. Las opciones se generan una vez por `QuestionSession` (no en cada render).
- **Acierto:** chispas = premio del nivel previo × dificultad (redondeo al entero más cercano); sube un nivel (máximo 5), repara grieta y programa: nivel 2 → 10 s, 3 → 20 s, 4 → 40 s, primer nivel 5 → 1 min. En nivel 5 los aciertos consecutivos esperan 3, 7 y 15 min (luego 15 min). Alcanzar el nivel 5 desde el 4 no cuenta como acierto “en nivel 5”.
- **Fallo:** vuelve a los 20 s. Nivel 1: nada más. Nivel ≥ 2: primer fallo agrieta sin bajar nivel; si ya estaba agrietada, baja un nivel y queda sin grieta. Cualquier fallo reinicia la racha de nivel 5.
- **Dorada:** 200 ✨, solo en nivel 5 con 2 aciertos consecutivos en nivel 5; sin polvo y repaso cada 30 min. Fallar una dorada la quita y la agrieta sin bajar nivel.
- **Escritura:** ignora mayúsculas, tildes, espacios extra y el artículo inicial del idioma activo (francés `le, la, l', les`; español `el, la, los, las, un, una`; italiano `il, lo, la, l', i, gli, le`; portugués `o, a, os, as, um, uma`; inglés `the, a, an`), convierte ligaduras (`œ` = `oe`) y pliega macrones japoneses (`ō` → `o`). En japonés acepta la forma mostrada y las variantes de `accept` (p. ej. `kōhī`, `kohi`, `koohii`). Un error de una letra en palabras de 4+ letras da un reintento por pregunta comparando contra todas las formas aceptadas.
- **Pistas:** “Quitar 2” (8 ✨, niveles 1-2, una vez por pregunta) y “Primera letra” (8 ✨, niveles 3-5, una vez por pregunta, sin artículo).
- **Producción:** por carta e idioma desbloqueado: `nivel × 0,006 × dificultad × (1 + 0,25 × mejoraProducción) × factorPolvo`, sumando los 6 idiomas aunque no estén activos. Se muestran cartas de nivel 0 sin producción.
- **Polvo:** gracia de 30 s desde `dueAt` y caída lineal hasta 0,25 en 5 min; cada mejora de polvo (150/450/1350, máx. 3) duplica gracia y rampa. Las doradas no tienen polvo.
- **Ausencia:** si el hueco entre actualizaciones supera 60 s, la producción pasiva de ese hueco se limita al precio base de una palabra del idioma activo.
- **Precio base:** por idioma activo según sus cartas desbloqueadas: `max(25, round(25 × 1,08^(obtenidas − 3)))`. Sobre = `round(2,5 × precio base)`.
- **Límite diario:** por fecha local y con contador independiente por idioma; elegir 1 de 3 cuenta 1 al recoger la carta y el sobre cuenta 3 (exige que las 3 quepan en el límite). Las 3 iniciales y el cambio 2x1 no cuentan. El límite configurable (5 o 10) es de cuenta.
- **Bloqueo por atraso:** no se puede comprar si hay más de 10 repasos pendientes (nivel ≥ 1 y `dueAt ≤ ahora`) en el idioma activo.
- **Cambio 2x1:** dos cartas propias de nivel 0 o 1 en el idioma activo; se eliminan con su progreso solo en ese idioma (el progreso en otros idiomas se conserva) y llega una carta al azar de cualquier álbum en nivel 0 en el idioma activo. No cuenta para el límite diario ni lo bloquea el atraso.
- **Idiomas:** idioma nativo (`es` o `en`) para interfaz y significados; 5 idiomas de aprendizaje disponibles a la vez (los 6 menos el nativo). Chispas, mejoras, estadísticas, límite diario configurable y preferencias son compartidos de cuenta; el desbloqueo de cartas, `newToday`, oferta pendiente, precio base, niveles, polvo, grietas, dorada, medallas y esperas son por idioma de aprendizaje. La producción pasiva suma los 6 idiomas. Al cambiar el nativo, si el idioma activo coincide con el nuevo nativo se pasa al idioma por defecto. La interfaz y el TTS de español usan variante latinoamericana (`es-MX`).
- **Medallas:** un álbum la gana si todas sus cartas están obtenidas y en nivel ≥ 3 en el idioma activo.
- **“Pasar un día”:** suma 24 h al reloj efectivo (`debug.timeOffsetMs`), aplica el avance normal (tope de ausencia y reinicio diario) y regenera la pregunta con el nuevo reloj.
- **Reinicio:** `resetState` deja una partida nueva en el instante real actual (reloj de juego a 0), conserva el idioma nativo y el idioma activo si sigue siendo válido, mantiene el panel de pruebas visible y vuelve a la pestaña Lista.
- **Sonido:** tonos sintetizados con Web Audio (acierto, fallo y recompensa al comprar/dorar/canjear/mejorar); el botón de la cabecera silencia los efectos y se guarda en la partida. La pronunciación es siempre bajo petición del botón 🔊.

## Simulación de economía

Resultado de referencia con `npm run simulate` (85 % de aciertos, límite 5, 10 min activos al día, semilla 12345, álbum inicial Mi casa):

| Día | Cartas | Producción |
|---|---|---|
| 1 | 8 | 0,27 ✨/s |
| 4 | 23 | 0,83 ✨/s |
| 8 | 43 | 1,52 ✨/s |

Chispas ganadas respondiendo (5877) > producción pasiva (3967). El objetivo de referencia (~8 cartas el día 1, ~40 tras 8 días, ~1,5 ✨/s) se cumple aproximadamente; la ampliación a 100 palabras y 6 idiomas no rompe la economía.

## Despliegue en GitHub Pages

La web se publica automáticamente con GitHub Actions (`.github/workflows/deploy-pages.yml`) en cada push a `main` o al lanzarlo a mano: instala dependencias con `npm ci`, ejecuta los tests, compila con Vite y publica `dist/` como artefacto de Pages. En GitHub, Settings → Pages → Build and deployment → Source debe estar seleccionado **GitHub Actions**.

URL publicada: <https://felipe-lobos.github.io/idle-words-web-v01/>

Vite usa `base: '/idle-words-web-v01/'` en `vite.config.ts`; si cambias el nombre del repositorio o usas un dominio propio, ajusta esa base.

## Créditos de arte

Los emojis 3D de `public/emoji/` provienen de [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) y se distribuyen bajo licencia MIT (texto completo en `public/emoji/LICENSE`).

## Próximos pasos posibles

Decisiones de producto pendientes de la especificación: más gastos a largo plazo cuando sobran chispas, sinónimos, plataforma/identidad visual y migraciones de guardado si vuelve a cambiar la forma del estado.
