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

export function own(state: GameState, conceptId: string, now = state.lastUpdate): void {
  grantConcept(state, conceptId, now);
}

export function ownMany(state: GameState, conceptIds: readonly string[], now = state.lastUpdate): void {
  for (const id of conceptIds) {
    grantConcept(state, id, now);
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
