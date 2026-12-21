# AGENTS.md

Juego web de vocabulario (Vite + TypeScript estricto + Vitest, sin framework de UI). 100 palabras, 12 álbumes, 6 idiomas de aprendizaje (`en, fr, es, it, ja, pt`) e interfaz + significados en español o inglés (`nativeLanguage`). Estado: etapas 0, A, B, C, D, E y ampliación a 100 palabras / 6 idiomas hechas (datos + lógica pura + tests + simulación + interfaz bilingüe completa con selector de idioma nativo, Lista, Álbumes, Tienda, panel de pregunta y panel de pruebas + Fluent Emoji, TTS del navegador, sonido, animaciones y pulido). Pendiente: decisiones de producto de la especificación.

## Comandos

- `npm test` · `npm run test:watch` · `npm run typecheck` · `npm run build` (typecheck + Vite) · `npm run dev`
- `npm run simulate -- [días] [semilla] [álbum]` — jugador automático (85 % aciertos, límite 5, 10 min/día).
- No hay linter/formatter configurado; el estilo lo marca TypeScript estricto (`noUnusedLocals`, `verbatimModuleSyntax`).

## Arquitectura (respetar al añadir código)

- `src/game/` es lógica pura: **no** importa DOM, `localStorage`, `window` ni llama a `Date.now()`/`Math.random()` dentro de funciones de reglas. El tiempo entra como `now` y el azar como `Rng` (usar `mulberry32` en tests).
- `src/data/` es contenido tipado (`concepts.ts`, `albums.ts`, `languages.ts`). `src/game/types.ts` define `AlbumId`, `LanguageId` (6) y `NativeLanguageId` (`es | en`) como uniones: añadir un álbum o idioma requiere tocar también esos tipos. `Concept.meanings` y `Album.names` tienen claves `es`/`en`; `LanguageWord` admite `ttsText` (kana oculto en japonés) y `accept` (variantes ASCII). Usa los helpers `meaningOf`, `albumName`, `languageName` para mostrar contenido según `state.nativeLanguage`.
- **Todas las cifras ajustables viven en `src/game/config.ts`.** No metas números de reglas en otros módulos; los tests leerán/configurarán desde ahí.
- Despliegue: GitHub Pages vía `.github/workflows/deploy-pages.yml` al hacer push a `main`; `vite.config.ts` fija `base: '/idle-words-web-v01/'` (cámbiala si cambia el nombre del repo o hay dominio propio). El arte de `public/emoji/` se sirve con `import.meta.env.BASE_URL`.
- Flujo temporal: cada acción mutadora llama a `advanceTo(state, now)` (suma producción pasiva con tope de ausencia y hace rollover de `newTodayByLanguage` por fecha local). `getQuestion` es de solo lectura.
- Una pregunta se genera una vez con `startQuestion`/`getQuestion` y se guarda en `QuestionSession` (opciones estables, `eliminated`, `firstLetterUsed`, `retryUsed`). No regenerar opciones en cada render.
- El feedback de acierto/fallo permanece visible hasta que el jugador pulsa «Siguiente»/«Next»; no hay temporizador ni cierre automático.
- `src/game/save.ts` valida toda la forma de `GameState`. Si cambias el estado, sube `CONFIG.saveVersion` y añade migración en `loadState` (versión actual 3: v2 se migra; versiones anteriores se reinician).
- La UI vive en `src/platform/` (reloj real, storage, `theme.ts` con la preferencia claro/oscuro, `emojiProvider.ts` + `fluentEmojiAssets.ts` con imágenes en `public/emoji/`, `tts.ts` con Web Speech API, `audio.ts` con Web Audio, `features.ts` con `SHOW_TEST_PANEL`) y `src/ui/` (textos ES/EN en un único `i18n.ts`; `app.ts` orquesta y `listTab.ts`, `albumsTab.ts`, `shopTab.ts`, `questionPanel.ts`, `testPanel.ts` renderizan). No mezclar esas dependencias en `src/game/`.
- `src/ui/i18n.ts` exporta `TEXT` (reasignado por `setUiLocale(state.nativeLanguage)`, que también fija el formato de números en `format.ts`). No captures `TEXT` en constantes de nivel de módulo; léelo dentro de las funciones de render. `app.ts` llama a `setUiLocale` antes de construir nada y pasa `state.nativeLanguage` a los helpers de datos.
- Primer arranque sin guardado: `app.ts` muestra el selector de idioma nativo (Español/English) y no persiste nada hasta elegir; al elegir crea la partida con `createInitialState(now, locale)` y recarga. La cabecera tiene selector nativo (guardar + recargar) y selector de aprendizaje con los 5 idiomas distintos del nativo. `setActiveLanguage`/`setNativeLanguage` y `loadState` rechazan `activeLanguage === nativeLanguage`.
- Los emojis siempre se pintan con `renderEmoji`/`renderCardFrame` (`src/ui/card.ts`) para pasar por `EmojiProvider`; no incrustar emojis de concepto directamente en la UI. Añadir un concepto nuevo con emoji nuevo requiere su imagen en `public/emoji/` y su entrada en `fluentEmojiAssets.ts` (el test de `emojiProvider.test.ts` lo comprueba; `VITE_SYSTEM_EMOJI=1` usa el proveedor del sistema).
- La pronunciación es bajo petición (botón 🔊 en descubrir, Lista y feedback; nunca durante un ejercicio para no revelar la respuesta), llama a `speakConcept` con `ttsText ?? word` y `speechLang` de `getLanguage(activeLanguage)`. El botón de sonido de la cabecera solo controla los efectos de Web Audio.
- Las pestañas se reconstruyen por firma (`listSignature`, `albumsSignature`, `shopSignature`, `testPanelSignature`) solo cuando cambia su estructura; el tick solo actualiza valores dinámicos. Cualquier acción que gaste/gane chispas debe refrescar también la pestaña activa y el panel de pruebas.

## Reglas con matices (no obvias)

- 100 conceptos en 12 álbumes (`manana, casa, mesa, cocina, viaje, aire, ocio, bano, playa, escuela, compras, cuerpo`) con solapamientos; “Tiempo libre” tiene 5 palabras. Cada palabra existe una sola vez en `ownedByLanguage[idioma]` y su entrada de `progress` aunque pertenezca a varios álbumes. Los tests de `content.test.ts` comprueban 100 conceptos, 12 álbumes, emojis y significados únicos, 100 palabras únicas por idioma, artículos en lenguas romances, `ttsText` en japonés y solapamientos reales.
- Desbloqueo por idioma de aprendizaje: `ownedByLanguage`, `newTodayByLanguage` y `pendingOfferByLanguage` son independientes por idioma; `progress` es por concepto × idioma y solo existe donde la carta está desbloqueada. Chispas, mejoras, estadísticas, `dailyLimit` y preferencias son de cuenta. La producción pasiva suma los 6 idiomas. El idioma nativo es solo de interfaz/significados y queda excluido del selector de aprendizaje. Cada idioma tiene su propio onboarding, oferta, contador diario, precio base, medallas y cola de repaso.
- Nivel 5: alcanzarlo desde el 4 programa 1 min y deja `streakLevel5 = 0`; cada acierto estando ya en nivel 5 incrementa la racha y espera 3 / 7 / 15 min (luego 15). Dorada = 2 aciertos consecutivos **en nivel 5**; cualquier fallo reinicia la racha. Fallar una dorada quita dorada y agrieta sin bajar nivel.
- Fallo en nivel ≥ 2: primer fallo agrieta sin bajar nivel; si ya estaba agrietada, baja 1 nivel y queda “Bien”. Nivel 1 solo retrasa 20 s.
- Escritura: `normalizeAnswer(text, language)` quita el artículo inicial del idioma activo (`ARTICLES` en `review.ts`), tildes, mayúsculas, espacios extra, convierte `œ→oe` y pliega macrones japoneses; en japonés compara contra `acceptedForms` (palabra + `accept`). Reintento único con Levenshtein ≤ 1 contra la distancia mínima a las formas aceptadas si la palabra normalizada tiene ≥ 4 letras. `useFirstLetter` quita el artículo del idioma activo.
- Compras: `canBuyChoice` exige 3 candidatos sin tener en el idioma activo aunque solo se entregue 1; `newTodayByLanguage[activo] + cartasEntregadas ≤ dailyLimit` (un sobre de 3 no cabe si `newTodayIn(state) > limit − 3`); bloqueo si `pendingReviews > 10` en el idioma activo. `pickOffer` incrementa `newTodayByLanguage` del idioma activo.
- Cambio 2x1: elegibilidad por nivel 0/1 en el idioma activo; quita las dos cartas y su progreso solo en el idioma activo (el de los demás idiomas se conserva) y entrega una carta en ese idioma; no cuenta para el límite ni lo bloquea el atraso.
- Ausencia: si el hueco > 60 s, la producción de ese hueco se limita al precio base del idioma activo; el cálculo usa la tasa al inicio del hueco (`lastUpdate`).
- `advanceDebugDay` (“Pasar un día”) solo suma 24 h a `state.debug.timeOffsetMs`; la UI debe usar `gameNow(state, wallNow)` como `now`.

## Tests

- Co-localizados en `src/**/*.test.ts`; helpers de reloj/cartas en `src/game/testHelpers.ts` (`T0`, `makeState`, `own` que desbloquea en los 6 idiomas, `ownIn` para un idioma concreto, `setCard`). `src/platform/emojiProvider.test.ts` verifica que todos los conceptos tienen imagen Fluent existente.
- Usar `FakeClock`/timestamps explícitos y `mulberry32` para opciones y compras; evitar `Math.random` en tests.
- La simulación (`scripts/simulate.ts`) usa el mismo motor; referencia tras la ampliación: día 1 ≈ 8 cartas, día 8 ≈ 43 cartas y ≈1,5 ✨/s, respuestas > producción pasiva. `saveVersion` es 3: un guardado v2 se migra y uno v1 se rechaza con `version-mismatch` y reinicia la partida.

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read these installed skill files directly (use these paths even if a same-named global skill exists):
- Core filter, UI, copy, or code comments: `antislop`: `.opencode/skills/antislop/SKILL.md`
- UI / visual: `antislop-ui`: `.opencode/skills/antislop-ui/SKILL.md`
- Copy & text: `antislop-copywriting`: `.opencode/skills/antislop-copywriting/SKILL.md`
- Mobile / responsive: `antislop-layoutmobile`: `.opencode/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `antislop-code`: `.opencode/skills/antislop-code/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.
<!-- antislop:end -->
