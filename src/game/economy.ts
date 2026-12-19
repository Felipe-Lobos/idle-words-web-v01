import { getConcept } from '../data/concepts';
import { LEARNING_LANGUAGE_IDS } from '../data/languages';
import { CONFIG } from './config';
import type { GameState, LanguageId, Progress, UpgradeKind } from './types';

/**
 * Factor de polvo de una carta en un instante dado: 1 durante la gracia y después
 * baja linealmente hasta CONFIG.dust.minFactor al agotarse la rampa.
 * Las cartas doradas nunca tienen polvo.
 */
export function dustFactor(state: GameState, progress: Progress, now: number): number {
  if (progress.golden) {
    return 1;
  }
  const upgradeMultiplier = CONFIG.dust.upgradeDurationMultiplier ** state.upgrades.dust;
  const grace = CONFIG.dust.graceMs * upgradeMultiplier;
  const ramp = CONFIG.dust.rampMs * upgradeMultiplier;
  const elapsed = now - progress.dueAt;
  if (elapsed <= grace) {
    return 1;
  }
  const progressInRamp = Math.min(1, (elapsed - grace) / ramp);
  return 1 - (1 - CONFIG.dust.minFactor) * progressInRamp;
}

/** Producción pasiva total por segundo en el instante `now`, sumando todos los idiomas. */
export function productionPerSecond(state: GameState, now: number): number {
  const productionMultiplier =
    1 + CONFIG.production.upgradeBonusPerLevel * state.upgrades.production;
  let total = 0;

  for (const conceptId of state.owned) {
    const concept = getConcept(conceptId);
    const perConceptProgress = state.progress[conceptId];
    if (!perConceptProgress) {
      continue;
    }
    for (const language of LEARNING_LANGUAGE_IDS) {
      const progress = perConceptProgress[language];
      if (!progress || progress.level === 0) {
        continue;
      }
      const difficulty = concept.words[language].difficulty;
      const difficultyMultiplier = CONFIG.difficultyMultipliers[difficulty];
      const dust = dustFactor(state, progress, now);
      total +=
        progress.level *
        CONFIG.production.perLevelPerSecond *
        difficultyMultiplier *
        productionMultiplier *
        dust;
    }
  }

  return total;
}

/** Producción por segundo de una sola carta en un idioma (útil para la interfaz). */
export function conceptProductionPerSecond(
  state: GameState,
  conceptId: string,
  language: LanguageId,
  now: number,
): number {
  const progress = state.progress[conceptId]?.[language];
  if (!progress || progress.level === 0) {
    return 0;
  }
  const concept = getConcept(conceptId);
  const difficultyMultiplier = CONFIG.difficultyMultipliers[concept.words[language].difficulty];
  const productionMultiplier =
    1 + CONFIG.production.upgradeBonusPerLevel * state.upgrades.production;
  return (
    progress.level *
    CONFIG.production.perLevelPerSecond *
    difficultyMultiplier *
    productionMultiplier *
    dustFactor(state, progress, now)
  );
}

/** Precio base de una palabra: 25 × 1,08^(obtenidas − 3), redondeado, nunca menos de 25. */
export function basePrice(state: GameState): number {
  const ownedCount = state.owned.length;
  const raw =
    CONFIG.economy.basePrice *
    CONFIG.economy.priceGrowth ** (ownedCount - CONFIG.economy.priceBaseOwned);
  return Math.max(CONFIG.economy.minimumPrice, Math.round(raw));
}

/** Precio del sobre de 3 al azar: 2,5 veces el precio base, redondeado. */
export function packPrice(state: GameState): number {
  return Math.round(basePrice(state) * CONFIG.economy.packMultiplier);
}

/** Repasos pendientes (cartas ya descubiertas, nivel ≥ 1, con repaso vencido) en un idioma. */
export function pendingReviews(
  state: GameState,
  now: number,
  language: LanguageId = state.activeLanguage,
): number {
  let count = 0;
  for (const conceptId of state.owned) {
    const progress = state.progress[conceptId]?.[language];
    if (progress && progress.level >= 1 && progress.dueAt <= now) {
      count += 1;
    }
  }
  return count;
}

/** Coste del siguiente nivel de una mejora, o null si ya está al máximo. */
export function upgradeCost(kind: UpgradeKind, currentLevel: number): number | null {
  const costs = CONFIG.upgrades[kind].costs;
  return currentLevel < costs.length ? costs[currentLevel]! : null;
}
