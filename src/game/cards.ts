import { ALBUM_IDS } from '../data/albums';
import { ALL_CONCEPTS, albumConceptIds } from '../data/concepts';
import { CONFIG } from './config';
import { pickRandom, type Rng } from './rng';
import { advanceTo, grantConcept, isOwnedIn } from './state';
import type {
  AlbumId,
  ConceptId,
  FailureReason,
  GameState,
  LanguageId,
  Result,
} from './types';

export interface AlbumStats {
  total: number;
  owned: number;
}

export function albumStats(
  state: GameState,
  albumId: AlbumId,
  language: LanguageId = state.activeLanguage,
): AlbumStats {
  const ids = albumConceptIds(albumId);
  const owned = ids.filter((id) => isOwnedIn(state, id, language)).length;
  return { total: ids.length, owned };
}

/** Un álbum tiene medalla si todas sus cartas están y en nivel 3 o más. */
export function hasMedal(
  state: GameState,
  albumId: AlbumId,
  language: LanguageId = state.activeLanguage,
): boolean {
  return albumConceptIds(albumId).every((id) => {
    const progress = state.progress[id]?.[language];
    return isOwnedIn(state, id, language) && !!progress && progress.level >= 3;
  });
}

/** Una carta se puede cambiar (2 por 1) si está en nivel 0 o 1 en el idioma indicado. */
export function isExchangeEligible(
  state: GameState,
  conceptId: ConceptId,
  language: LanguageId = state.activeLanguage,
): boolean {
  const progress = state.progress[conceptId]?.[language];
  return isOwnedIn(state, conceptId, language) && !!progress && progress.level <= 1;
}

/** Elige una de las cartas de la oferta pendiente y la añade a la colección del idioma activo. */
export function pickOffer(
  state: GameState,
  conceptId: ConceptId,
  now: number,
): Result<{ conceptId: ConceptId }> {
  advanceTo(state, now);
  const language = state.activeLanguage;
  const pendingOffer = state.pendingOfferByLanguage[language];
  if (!pendingOffer || !pendingOffer.includes(conceptId)) {
    return { ok: false, reason: 'invalid' };
  }
  if (isOwnedIn(state, conceptId, language)) {
    return { ok: false, reason: 'invalid' };
  }
  grantConcept(state, conceptId, now, language);
  state.pendingOfferByLanguage[language] = null;
  state.newTodayByLanguage[language] += 1;
  return { ok: true, conceptId };
}

/**
 * Cambio 2 por 1: dos cartas propias de nivel 0 o 1 se reemplazan por una al azar
 * que no se tenga en el idioma activo. No cuenta para el límite diario. Las cartas
 * devueltas pierden su progreso solo en ese idioma.
 */
export function exchangeCards(
  state: GameState,
  conceptIds: readonly ConceptId[],
  now: number,
  rng: Rng = Math.random,
): Result<{ removed: ConceptId[]; gained: ConceptId }> {
  advanceTo(state, now);
  if (
    conceptIds.length !== 2 ||
    conceptIds[0] === conceptIds[1] ||
    !conceptIds.every((id) => isExchangeEligible(state, id))
  ) {
    return { ok: false, reason: 'invalid' };
  }
  const language = state.activeLanguage;
  const unowned = ALL_CONCEPTS.filter(
    (item) => !isOwnedIn(state, item.id, language),
  ).map((item) => item.id);
  if (unowned.length === 0) {
    return { ok: false, reason: 'not-enough-cards' };
  }

  const removed = [...conceptIds];
  const removedSet = new Set(removed);
  state.ownedByLanguage[language] = state.ownedByLanguage[language].filter(
    (id) => !removedSet.has(id),
  );
  for (const id of removed) {
    const progressByLanguage = state.progress[id];
    if (!progressByLanguage) {
      continue;
    }
    delete progressByLanguage[language];
    if (Object.keys(progressByLanguage).length === 0) {
      delete state.progress[id];
    }
  }
  const gained = pickRandom(unowned, rng);
  grantConcept(state, gained, now, language);
  state.stats.exchanges += 1;
  return { ok: true, removed, gained };
}

/** Requisitos de progreso para poder dorar una carta (nivel 5 y 2 aciertos consecutivos). */
export function isGoldenEligible(
  state: GameState,
  conceptId: ConceptId,
  language: LanguageId = state.activeLanguage,
): boolean {
  const progress = state.progress[conceptId]?.[language];
  return (
    isOwnedIn(state, conceptId, language) &&
    !!progress &&
    progress.level === 5 &&
    !progress.golden &&
    !progress.cracked &&
    progress.streakLevel5 >= CONFIG.golden.requiredStreak
  );
}

export function canBuyGolden(
  state: GameState,
  conceptId: ConceptId,
  language: LanguageId = state.activeLanguage,
): { ok: true; cost: number } | { ok: false; reason: FailureReason } {
  if (!isGoldenEligible(state, conceptId, language)) {
    return { ok: false, reason: 'not-allowed' };
  }
  if (state.sparks < CONFIG.golden.cost) {
    return { ok: false, reason: 'not-enough-sparks' };
  }
  return { ok: true, cost: CONFIG.golden.cost };
}

/** Compra la palabra dorada: sin polvo y con repaso cada 30 minutos. */
export function buyGolden(
  state: GameState,
  conceptId: ConceptId,
  now: number,
): Result<{ cost: number }> {
  advanceTo(state, now);
  const check = canBuyGolden(state, conceptId);
  if (!check.ok) {
    return check;
  }
  state.sparks -= check.cost;
  const progress = state.progress[conceptId]![state.activeLanguage]!;
  progress.golden = true;
  progress.cracked = false;
  progress.dueAt = now + CONFIG.golden.waitMs;
  return { ok: true, cost: check.cost };
}

/** Datos derivados de álbumes para la interfaz. */
export function albumOverview(state: GameState, language: LanguageId = state.activeLanguage) {
  return ALBUM_IDS.map((albumId) => ({
    albumId,
    ...albumStats(state, albumId, language),
    medal: hasMedal(state, albumId, language),
  }));
}

/** Conceptos obtenidos ordenados como en la pestaña Lista (primero los repasables y luego los que faltan menos). */
export function sortOwnedByReadiness(
  state: GameState,
  now: number,
  language: LanguageId = state.activeLanguage,
): ConceptId[] {
  return [...state.ownedByLanguage[language]].sort((a, b) => {
    const pa = state.progress[a]?.[language];
    const pb = state.progress[b]?.[language];
    if (!pa || !pb) {
      return a.localeCompare(b);
    }
    const aReady = pa.dueAt <= now;
    const bReady = pb.dueAt <= now;
    if (aReady !== bReady) {
      return aReady ? -1 : 1;
    }
    if (pa.dueAt !== pb.dueAt) {
      return pa.dueAt - pb.dueAt;
    }
    return a.localeCompare(b);
  });
}
