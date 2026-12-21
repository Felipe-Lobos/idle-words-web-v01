import { isAlbumId } from '../data/albums';
import { isConceptId } from '../data/concepts';
import {
  isLanguageId,
  isNativeLanguageId,
  LEARNING_LANGUAGE_IDS,
} from '../data/languages';
import { CONFIG } from './config';
import { createInitialState } from './state';
import type { ConceptId, GameState, LanguageId, Progress } from './types';

export type LoadStatus = 'loaded' | 'empty' | 'invalid' | 'version-mismatch';

export interface LoadResult {
  state: GameState;
  status: LoadStatus;
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function hasAllLanguageKeys(record: Record<string, unknown>): boolean {
  return (
    Object.keys(record).length === LEARNING_LANGUAGE_IDS.length &&
    LEARNING_LANGUAGE_IDS.every((language) =>
      Object.prototype.hasOwnProperty.call(record, language),
    )
  );
}

function isValidProgress(value: unknown): value is Progress {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.level === 'number' &&
    Number.isInteger(value.level) &&
    value.level >= 0 &&
    value.level <= CONFIG.question.maxLevel &&
    isFiniteNumber(value.dueAt) &&
    typeof value.cracked === 'boolean' &&
    typeof value.golden === 'boolean' &&
    isNonNegativeInteger(value.streakLevel5)
  );
}

function isValidOffer(value: unknown, owned: ReadonlySet<ConceptId>): value is ConceptId[] {
  if (!Array.isArray(value) || value.length !== CONFIG.shop.offerSize) {
    return false;
  }
  const seen = new Set<ConceptId>();
  for (const conceptId of value) {
    if (!isConceptId(conceptId) || owned.has(conceptId) || seen.has(conceptId)) {
      return false;
    }
    seen.add(conceptId);
  }
  return true;
}

function isValidState(value: unknown): value is GameState {
  if (!isRecord(value)) {
    return false;
  }
  if (value.version !== CONFIG.saveVersion) {
    return false;
  }
  if (!isFiniteNumber(value.sparks) || value.sparks < 0) {
    return false;
  }
  if (!isNativeLanguageId(value.nativeLanguage)) {
    return false;
  }
  if (!isLanguageId(value.activeLanguage) || value.activeLanguage === value.nativeLanguage) {
    return false;
  }
  if (value.dailyLimit !== 5 && value.dailyLimit !== 10) {
    return false;
  }
  if (typeof value.dayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.dayKey)) {
    return false;
  }

  if (
    !isRecord(value.newTodayByLanguage) ||
    !hasAllLanguageKeys(value.newTodayByLanguage)
  ) {
    return false;
  }
  for (const language of LEARNING_LANGUAGE_IDS) {
    if (!isNonNegativeInteger(value.newTodayByLanguage[language])) {
      return false;
    }
  }

  if (!isRecord(value.ownedByLanguage) || !hasAllLanguageKeys(value.ownedByLanguage)) {
    return false;
  }
  const ownedSets = new Map<LanguageId, Set<ConceptId>>();
  for (const language of LEARNING_LANGUAGE_IDS) {
    const list = value.ownedByLanguage[language];
    if (!Array.isArray(list)) {
      return false;
    }
    const owned = new Set<ConceptId>();
    for (const conceptId of list) {
      if (!isConceptId(conceptId) || owned.has(conceptId)) {
        return false;
      }
      owned.add(conceptId);
    }
    ownedSets.set(language, owned);
  }

  if (!isRecord(value.progress)) {
    return false;
  }
  const progress = value.progress;
  for (const [conceptId, byLanguage] of Object.entries(progress)) {
    if (!isConceptId(conceptId) || !isRecord(byLanguage)) {
      return false;
    }
    let languageEntries = 0;
    for (const [languageKey, entry] of Object.entries(byLanguage)) {
      if (!isLanguageId(languageKey) || !isValidProgress(entry)) {
        return false;
      }
      if (!ownedSets.get(languageKey)!.has(conceptId)) {
        return false;
      }
      languageEntries += 1;
    }
    if (languageEntries === 0) {
      return false;
    }
  }
  for (const language of LEARNING_LANGUAGE_IDS) {
    for (const conceptId of ownedSets.get(language)!) {
      const byLanguage = progress[conceptId];
      if (!isRecord(byLanguage) || !isValidProgress(byLanguage[language])) {
        return false;
      }
    }
  }

  if (!(value.shopAlbum === 'any' || isAlbumId(value.shopAlbum))) {
    return false;
  }

  if (
    !isRecord(value.pendingOfferByLanguage) ||
    !hasAllLanguageKeys(value.pendingOfferByLanguage)
  ) {
    return false;
  }
  for (const language of LEARNING_LANGUAGE_IDS) {
    const offer = value.pendingOfferByLanguage[language];
    if (offer !== null && !isValidOffer(offer, ownedSets.get(language)!)) {
      return false;
    }
  }

  if (!isRecord(value.upgrades)) {
    return false;
  }
  const { production, dust } = value.upgrades;
  if (
    !isNonNegativeInteger(production) ||
    production > CONFIG.upgrades.production.costs.length ||
    !isNonNegativeInteger(dust) ||
    dust > CONFIG.upgrades.dust.costs.length
  ) {
    return false;
  }

  if (!isFiniteNumber(value.lastUpdate)) {
    return false;
  }
  if (!isRecord(value.stats)) {
    return false;
  }
  if (
    !isNonNegativeInteger(value.stats.choices) ||
    !isNonNegativeInteger(value.stats.packs) ||
    !isNonNegativeInteger(value.stats.exchanges)
  ) {
    return false;
  }
  if (!isRecord(value.settings) || typeof value.settings.sound !== 'boolean') {
    return false;
  }
  if (!isRecord(value.debug) || !isFiniteNumber(value.debug.timeOffsetMs)) {
    return false;
  }
  return true;
}

/**
 * Migra un guardado v2 (una sola colección y un solo límite diario) al formato v3:
 * las cartas pasan a todos los idiomas de aprendizaje y la oferta/contador diarios
 * pasan al idioma activo.
 */
function migrateV2(parsed: Record<string, unknown>): Record<string, unknown> | null {
  if (parsed.version !== 2) {
    return null;
  }
  if (!Array.isArray(parsed.owned)) {
    return null;
  }
  if (!isLanguageId(parsed.activeLanguage)) {
    return null;
  }
  if (!isNonNegativeInteger(parsed.newToday)) {
    return null;
  }
  if (parsed.pendingOffer !== null && !Array.isArray(parsed.pendingOffer)) {
    return null;
  }

  const ownedByLanguage = {} as Record<LanguageId, unknown>;
  const newTodayByLanguage = {} as Record<LanguageId, number>;
  const pendingOfferByLanguage = {} as Record<LanguageId, unknown>;
  for (const language of LEARNING_LANGUAGE_IDS) {
    ownedByLanguage[language] = [...parsed.owned];
    newTodayByLanguage[language] = 0;
    pendingOfferByLanguage[language] = null;
  }
  const activeLanguage = parsed.activeLanguage;
  newTodayByLanguage[activeLanguage] = parsed.newToday;
  pendingOfferByLanguage[activeLanguage] =
    parsed.pendingOffer === null ? null : [...parsed.pendingOffer];

  return {
    version: CONFIG.saveVersion,
    sparks: parsed.sparks,
    nativeLanguage: parsed.nativeLanguage,
    activeLanguage: parsed.activeLanguage,
    dailyLimit: parsed.dailyLimit,
    newTodayByLanguage,
    dayKey: parsed.dayKey,
    ownedByLanguage,
    progress: parsed.progress,
    shopAlbum: parsed.shopAlbum,
    pendingOfferByLanguage,
    upgrades: parsed.upgrades,
    lastUpdate: parsed.lastUpdate,
    stats: parsed.stats,
    settings: parsed.settings,
    debug: parsed.debug,
  };
}

/**
 * Carga una partida guardada. Nunca lanza: ante datos vacíos, corruptos o de
 * otra versión devuelve un estado inicial nuevo e informa del motivo.
 * Los guardados v2 se migran al formato actual; versiones anteriores se reinician.
 */
export function loadState(raw: string | null, now: number): LoadResult {
  if (raw === null || raw === '') {
    return { state: createInitialState(now), status: 'empty' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { state: createInitialState(now), status: 'invalid' };
  }
  if (!isRecord(parsed)) {
    return { state: createInitialState(now), status: 'invalid' };
  }
  let candidate: unknown = parsed;
  if (parsed.version === 2) {
    const migrated = migrateV2(parsed);
    if (migrated === null) {
      return { state: createInitialState(now), status: 'invalid' };
    }
    candidate = migrated;
  } else if (typeof parsed.version === 'number' && parsed.version !== CONFIG.saveVersion) {
    return { state: createInitialState(now), status: 'version-mismatch' };
  }
  if (!isValidState(candidate)) {
    return { state: createInitialState(now), status: 'invalid' };
  }
  return { state: candidate, status: 'loaded' };
}
