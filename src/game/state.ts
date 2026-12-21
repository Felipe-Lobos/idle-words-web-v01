import { isAlbumId } from '../data/albums';
import {
  defaultLearningLanguage,
  isLanguageId,
  isNativeLanguageId,
  LEARNING_LANGUAGE_IDS,
} from '../data/languages';
import { CONFIG } from './config';
import { basePrice, productionPerSecond } from './economy';
import type {
  ConceptId,
  DailyLimit,
  GameState,
  LanguageId,
  NativeLanguageId,
  Progress,
  ShopAlbumId,
} from './types';

const DAY_MS = CONFIG.time.msPerDay;

function emptyByLanguage<T>(create: () => T): Record<LanguageId, T> {
  const record = {} as Record<LanguageId, T>;
  for (const language of LEARNING_LANGUAGE_IDS) {
    record[language] = create();
  }
  return record;
}

/** Fecha local en formato YYYY-MM-DD para el reinicio del límite diario. */
export function localDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createInitialState(
  now: number,
  nativeLanguage: NativeLanguageId = CONFIG.initial.nativeLanguage,
): GameState {
  return {
    version: CONFIG.saveVersion,
    sparks: 0,
    nativeLanguage,
    activeLanguage: defaultLearningLanguage(nativeLanguage),
    dailyLimit: CONFIG.initial.dailyLimit,
    newTodayByLanguage: emptyByLanguage(() => 0),
    dayKey: localDayKey(now),
    ownedByLanguage: emptyByLanguage<ConceptId[]>(() => []),
    progress: {},
    shopAlbum: CONFIG.initial.shopAlbum,
    pendingOfferByLanguage: emptyByLanguage<ConceptId[] | null>(() => null),
    upgrades: { production: 0, dust: 0 },
    lastUpdate: now,
    stats: { choices: 0, packs: 0, exchanges: 0 },
    settings: { sound: CONFIG.initial.soundOn },
    debug: { timeOffsetMs: 0 },
  };
}

/** Cartas desbloqueadas en un idioma (por defecto, el activo). */
export function ownedIn(
  state: GameState,
  language: LanguageId = state.activeLanguage,
): ConceptId[] {
  return state.ownedByLanguage[language];
}

export function isOwnedIn(
  state: GameState,
  conceptId: ConceptId,
  language: LanguageId = state.activeLanguage,
): boolean {
  return state.ownedByLanguage[language].includes(conceptId);
}

/** Oferta pendiente en un idioma (por defecto, el activo). */
export function pendingOfferIn(
  state: GameState,
  language: LanguageId = state.activeLanguage,
): ConceptId[] | null {
  return state.pendingOfferByLanguage[language];
}

/** Cartas nuevas obtenidas hoy en un idioma (por defecto, el activo). */
export function newTodayIn(
  state: GameState,
  language: LanguageId = state.activeLanguage,
): number {
  return state.newTodayByLanguage[language];
}

function rolloverDay(state: GameState, now: number): void {
  const today = localDayKey(now);
  if (state.dayKey !== today) {
    state.dayKey = today;
    for (const language of LEARNING_LANGUAGE_IDS) {
      state.newTodayByLanguage[language] = 0;
    }
  }
}

/**
 * Avanza el estado hasta `now`: suma producción pasiva y aplica el cambio de día.
 * Si el hueco supera CONFIG.absence.maxGapMs, lo ganado se limita al precio base de una palabra.
 */
export function advanceTo(state: GameState, now: number): { passiveGained: number } {
  if (now <= state.lastUpdate) {
    return { passiveGained: 0 };
  }
  const elapsedMs = now - state.lastUpdate;
  const rate = productionPerSecond(state, state.lastUpdate);
  let passiveGained = rate * (elapsedMs / 1000);
  if (elapsedMs > CONFIG.absence.maxGapMs) {
    passiveGained = Math.min(passiveGained, basePrice(state));
  }
  state.sparks += passiveGained;
  rolloverDay(state, now);
  state.lastUpdate = now;
  return { passiveGained };
}

function createFreshProgress(now: number): Progress {
  return { level: 0, dueAt: now, cracked: false, golden: false, streakLevel5: 0 };
}

/** Añade una carta a la colección de un idioma (nivel 0 en ese idioma). Devuelve false si ya la tenía. */
export function grantConcept(
  state: GameState,
  conceptId: ConceptId,
  now: number,
  language: LanguageId = state.activeLanguage,
): boolean {
  const owned = state.ownedByLanguage[language];
  if (owned.includes(conceptId)) {
    return false;
  }
  owned.push(conceptId);
  const progressByLanguage = state.progress[conceptId];
  if (progressByLanguage) {
    if (!progressByLanguage[language]) {
      progressByLanguage[language] = createFreshProgress(now);
    }
  } else {
    state.progress[conceptId] = { [language]: createFreshProgress(now) };
  }
  return true;
}

/** Reloj efectivo del juego: reloj real más el desfase de las herramientas de prueba. */
export function gameNow(state: GameState, wallNow: number): number {
  return wallNow + state.debug.timeOffsetMs;
}

/** Simula un día de ausencia (botón "Pasar un día") sin tocar los temporizadores reales. */
export function advanceDebugDay(state: GameState, wallNow: number): { passiveGained: number } {
  state.debug.timeOffsetMs += DAY_MS;
  return advanceTo(state, gameNow(state, wallNow));
}

export function setActiveLanguage(state: GameState, language: LanguageId): void {
  if (!isLanguageId(language)) {
    throw new Error(`Invalid language: ${String(language)}`);
  }
  if (language === state.nativeLanguage) {
    throw new Error(`Cannot learn the native language: ${language}`);
  }
  state.activeLanguage = language;
}

/** Cambia el idioma nativo y evita que el idioma activo sea el mismo. */
export function setNativeLanguage(state: GameState, nativeLanguage: NativeLanguageId): void {
  if (!isNativeLanguageId(nativeLanguage)) {
    throw new Error(`Invalid native language: ${String(nativeLanguage)}`);
  }
  state.nativeLanguage = nativeLanguage;
  if (state.activeLanguage === nativeLanguage) {
    state.activeLanguage = defaultLearningLanguage(nativeLanguage);
  }
}

export function setDailyLimit(state: GameState, limit: DailyLimit): void {
  if (!CONFIG.shop.dailyLimits.includes(limit)) {
    throw new Error(`Invalid daily limit: ${String(limit)}`);
  }
  state.dailyLimit = limit;
}

export function setShopAlbum(state: GameState, album: ShopAlbumId): void {
  if (album !== 'any' && !isAlbumId(album)) {
    throw new Error(`Invalid album: ${String(album)}`);
  }
  state.shopAlbum = album;
}

export function setSound(state: GameState, enabled: boolean): void {
  state.settings.sound = enabled;
}

/** Reinicia una partida existente en el sitio, como si se empezara de cero en `now`. */
export function resetState(state: GameState, now: number): void {
  const nativeLanguage = state.nativeLanguage;
  const activeLanguage =
    state.activeLanguage === nativeLanguage
      ? defaultLearningLanguage(nativeLanguage)
      : state.activeLanguage;
  Object.assign(state, createInitialState(now, nativeLanguage));
  state.activeLanguage = activeLanguage;
}
