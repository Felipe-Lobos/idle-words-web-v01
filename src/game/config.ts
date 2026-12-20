import type { DailyLimit, Difficulty, NativeLanguageId } from './types';

/**
 * Todas las cifras ajustables del juego viven aquí.
 * Los módulos de lógica no deben contener números mágicos propios.
 */
export const CONFIG = {
  /** Versión del formato de guardado. Súbela si cambia la forma de GameState. */
  saveVersion: 2,

  save: {
    storageKey: 'idle-words.save',
    /** Guardado automático periódico mientras la app está abierta. */
    autosaveMs: 5_000,
  },

  initial: {
    nativeLanguage: 'es' as NativeLanguageId,
    dailyLimit: 5 as DailyLimit,
    soundOn: true,
    shopAlbum: 'any' as const,
    /** Cartas que recibe el jugador al elegir álbum por primera vez. */
    startingCards: 3,
  },

  time: {
    msPerDay: 86_400_000,
  },

  question: {
    /** Nivel máximo de dominio. */
    maxLevel: 5,
    /** Opciones totales (incluida la correcta) en niveles 1 y 2. */
    optionCount: 4,
    /** Opciones que elimina "Quitar 2". */
    eliminatedCount: 2,
  },

  typing: {
    /** Longitud mínima (sin artículo) para conceder el reintento de una letra. */
    minLengthForRetry: 4,
    /** Distancia de edición máxima que concede el reintento. */
    retryMaxDistance: 1,
  },

  rewards: {
    /** Chispas base según el nivel previo a responder (niveles 1 a 5). */
    byPreviousLevel: { 1: 5, 2: 8, 3: 12, 4: 12, 5: 12 } as Record<number, number>,
  },

  difficultyMultipliers: { 1: 1, 2: 1.5, 3: 2 } as Record<Difficulty, number>,

  waits: {
    /** Tras pulsar "Entendido" en una palabra nueva (pasa a nivel 1). */
    afterDiscoverMs: 3_000,
    /** Tras fallar (el nivel no cambia salvo la bajada por doble fallo). */
    afterFailMs: 20_000,
    /** Espera al alcanzar los niveles 2, 3 y 4. */
    byReachedLevel: { 2: 10_000, 3: 20_000, 4: 40_000 } as Record<number, number>,
    /** Primera vez que se alcanza el nivel 5. */
    firstLevel5Ms: 60_000,
    /** Aciertos consecutivos en nivel 5: 1.º, 2.º y 3.º. */
    level5ByStreak: { 1: 3 * 60_000, 2: 7 * 60_000, 3: 15 * 60_000 } as Record<number, number>,
    /** Aciertos posteriores en nivel 5 sin dorar. */
    level5MaxMs: 15 * 60_000,
  },

  golden: {
    cost: 200,
    /** Aciertos consecutivos en nivel 5 para poder dorar la carta. */
    requiredStreak: 2,
    /** Espera entre repasos de una carta dorada (sin polvo). */
    waitMs: 30 * 60_000,
  },

  production: {
    perLevelPerSecond: 0.006,
    /** +0,25 (25 %) por nivel de mejora de producción. */
    upgradeBonusPerLevel: 0.25,
  },

  dust: {
    graceMs: 30_000,
    rampMs: 300_000,
    minFactor: 0.25,
    /** Cada nivel de mejora duplica gracia y duración. */
    upgradeDurationMultiplier: 2,
  },

  absence: {
    /** Si el hueco supera este tiempo, la producción pasiva se limita al precio de una palabra. */
    maxGapMs: 60_000,
  },

  economy: {
    basePrice: 25,
    priceGrowth: 1.08,
    minimumPrice: 25,
    /** El exponente del precio es (cartas obtenidas - 3). */
    priceBaseOwned: 3,
    packMultiplier: 2.5,
  },

  hints: {
    eliminateCost: 8,
    firstLetterCost: 8,
  },

  upgrades: {
    production: { costs: [200, 600, 1800, 5400] as readonly number[] },
    dust: { costs: [150, 450, 1350] as readonly number[] },
  },

  shop: {
    offerSize: 3,
    packSize: 3,
    /** No se puede comprar si hay MÁS de este número de repasos pendientes. */
    blockBacklogOver: 10,
    dailyLimits: [5, 10] as readonly DailyLimit[],
  },

  intervals: {
    /** Pausa del mensaje de acierto antes de pasar a la siguiente pregunta (el jugador puede avanzar antes). */
    correctPauseMs: 1_600,
    /** Pausa del mensaje de fallo antes de pasar a la siguiente pregunta (el jugador puede avanzar antes). */
    wrongPauseMs: 2_600,
    /** Pausa mínima del mensaje si el sistema pide reducir movimiento. */
    reducedMotionPauseMs: 4_000,
    /** Frecuencia de refresco de la interfaz. */
    tickMs: 250,
  },
};
