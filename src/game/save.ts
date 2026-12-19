import { isAlbumId } from '../data/albums';
import { isConceptId } from '../data/concepts';
import { isLanguageId, isNativeLanguageId, LEARNING_LANGUAGE_IDS } from '../data/languages';
import { CONFIG } from './config';
import { createInitialState } from './state';
import type { ConceptId, GameState, Progress } from './types';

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
  if (!isNonNegativeInteger(value.newToday)) {
    return false;
  }
  if (typeof value.dayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.dayKey)) {
    return false;
  }
  if (!Array.isArray(value.owned)) {
    return false;
  }
  const owned = value.owned as unknown[];
  const ownedSet = new Set<ConceptId>();
  for (const conceptId of owned) {
    if (!isConceptId(conceptId) || ownedSet.has(conceptId)) {
      return false;
    }
    ownedSet.add(conceptId);
  }

  if (!isRecord(value.progress)) {
    return false;
  }
  for (const conceptId of ownedSet) {
    const byLanguage = value.progress[conceptId];
    if (!isRecord(byLanguage)) {
      return false;
    }
    for (const language of LEARNING_LANGUAGE_IDS) {
      if (!isValidProgress(byLanguage[language])) {
        return false;
      }
    }
  }

  if (!(value.shopAlbum === 'any' || isAlbumId(value.shopAlbum))) {
    return false;
  }

  if (value.pendingOffer !== null) {
    if (!Array.isArray(value.pendingOffer)) {
      return false;
    }
    const offer = value.pendingOffer as unknown[];
    if (offer.length !== CONFIG.shop.offerSize) {
      return false;
    }
    const seen = new Set<ConceptId>();
    for (const conceptId of offer) {
      if (!isConceptId(conceptId) || ownedSet.has(conceptId) || seen.has(conceptId)) {
        return false;
      }
      seen.add(conceptId);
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
 * Carga una partida guardada. Nunca lanza: ante datos vacíos, corruptos o de
 * otra versión devuelve un estado inicial nuevo e informa del motivo.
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
  if (typeof parsed.version === 'number' && parsed.version !== CONFIG.saveVersion) {
    return { state: createInitialState(now), status: 'version-mismatch' };
  }
  if (!isValidState(parsed)) {
    return { state: createInitialState(now), status: 'invalid' };
  }
  return { state: parsed, status: 'loaded' };
}
