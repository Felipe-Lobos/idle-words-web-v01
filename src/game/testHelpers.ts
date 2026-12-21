import { LEARNING_LANGUAGE_IDS } from '../data/languages';
import { createInitialState, grantConcept } from './state';
import type { GameState, LanguageId, Progress } from './types';

/** Instante base fijo en hora local: 5 de enero de 2026, 09:00. */
export const T0 = new Date(2026, 0, 5, 9, 0, 0, 0).getTime();
export const SEC = 1_000;
export const MIN = 60_000;
export const DAY = 86_400_000;

export function makeState(now = T0): GameState {
  return createInitialState(now);
}

/** Desbloquea una carta en un idioma concreto. */
export function ownIn(
  state: GameState,
  conceptId: string,
  language: LanguageId,
  now = state.lastUpdate,
): void {
  grantConcept(state, conceptId, now, language);
}

/** Desbloquea una carta en todos los idiomas (útil salvo en pruebas de desbloqueo por idioma). */
export function own(state: GameState, conceptId: string, now = state.lastUpdate): void {
  for (const language of LEARNING_LANGUAGE_IDS) {
    grantConcept(state, conceptId, now, language);
  }
}

export function ownMany(state: GameState, conceptIds: readonly string[], now = state.lastUpdate): void {
  for (const id of conceptIds) {
    own(state, id, now);
  }
}

export function setCard(
  state: GameState,
  conceptId: string,
  patch: Partial<Progress>,
  language: LanguageId = state.activeLanguage,
): Progress {
  const progress = state.progress[conceptId]![language]!;
  Object.assign(progress, patch);
  return progress;
}

export function progressOf(
  state: GameState,
  conceptId: string,
  language: LanguageId = state.activeLanguage,
): Progress {
  return state.progress[conceptId]![language]!;
}
