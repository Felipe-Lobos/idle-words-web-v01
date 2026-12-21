import { ALL_CONCEPTS } from '../data/concepts';
import { CONFIG } from './config';
import { basePrice, packPrice, pendingReviews, upgradeCost } from './economy';
import { sample, type Rng } from './rng';
import { advanceTo, grantConcept, isOwnedIn } from './state';
import type {
  ConceptId,
  FailureReason,
  GameState,
  Result,
  UpgradeKind,
} from './types';

/** Conceptos que el jugador aún no tiene en el idioma activo dentro del álbum elegido en la tienda (o todos). */
export function unownedInScope(state: GameState): ConceptId[] {
  const scope = state.shopAlbum;
  const language = state.activeLanguage;
  return ALL_CONCEPTS.filter(
    (item) =>
      !isOwnedIn(state, item.id, language) &&
      (scope === 'any' || item.albums.includes(scope)),
  ).map((item) => item.id);
}

function checkPurchase(
  state: GameState,
  now: number,
  price: number,
  cardsGranted: number,
  requiredCandidates: number,
): { ok: true } | { ok: false; reason: FailureReason } {
  const language = state.activeLanguage;
  if (state.pendingOfferByLanguage[language]) {
    return { ok: false, reason: 'pending-offer' };
  }
  if (state.newTodayByLanguage[language] + cardsGranted > state.dailyLimit) {
    return { ok: false, reason: 'daily-limit' };
  }
  if (pendingReviews(state, now) > CONFIG.shop.blockBacklogOver) {
    return { ok: false, reason: 'backlog' };
  }
  if (state.sparks < price) {
    return { ok: false, reason: 'not-enough-sparks' };
  }
  if (unownedInScope(state).length < requiredCandidates) {
    return { ok: false, reason: 'not-enough-cards' };
  }
  return { ok: true };
}

export function canBuyChoice(
  state: GameState,
  now: number,
  price: number = basePrice(state),
): { ok: true } | { ok: false; reason: FailureReason } {
  return checkPurchase(state, now, price, 1, CONFIG.shop.offerSize);
}

export function canBuyPack(
  state: GameState,
  now: number,
  price: number = packPrice(state),
): { ok: true } | { ok: false; reason: FailureReason } {
  return checkPurchase(state, now, price, CONFIG.shop.packSize, CONFIG.shop.packSize);
}

/** "Elegir 1 de 3": paga el precio base y deja una oferta pendiente con 3 cartas sin tener. */
export function buyChoiceOffer(
  state: GameState,
  now: number,
  rng: Rng = Math.random,
): Result<{ offer: ConceptId[]; price: number }> {
  advanceTo(state, now);
  const price = basePrice(state);
  const check = canBuyChoice(state, now, price);
  if (!check.ok) {
    return check;
  }
  const offer = sample(unownedInScope(state), CONFIG.shop.offerSize, rng);
  state.sparks -= price;
  state.pendingOfferByLanguage[state.activeLanguage] = offer;
  state.stats.choices += 1;
  return { ok: true, offer, price };
}

/** Sobre de 3 al azar: cuesta 2,5 veces el precio base y entrega 3 cartas nuevas. */
export function buyPack(
  state: GameState,
  now: number,
  rng: Rng = Math.random,
): Result<{ concepts: ConceptId[]; price: number }> {
  advanceTo(state, now);
  const price = packPrice(state);
  const check = canBuyPack(state, now, price);
  if (!check.ok) {
    return check;
  }
  const concepts = sample(unownedInScope(state), CONFIG.shop.packSize, rng);
  state.sparks -= price;
  const language = state.activeLanguage;
  for (const conceptId of concepts) {
    grantConcept(state, conceptId, now, language);
  }
  state.newTodayByLanguage[language] += concepts.length;
  state.stats.packs += 1;
  return { ok: true, concepts, price };
}

/** Compra el siguiente nivel de una mejora de producción o de polvo. */
export function buyUpgrade(
  state: GameState,
  kind: UpgradeKind,
  now: number,
): Result<{ cost: number; level: number }> {
  advanceTo(state, now);
  const currentLevel = state.upgrades[kind];
  const cost = upgradeCost(kind, currentLevel);
  if (cost === null) {
    return { ok: false, reason: 'max-level' };
  }
  if (state.sparks < cost) {
    return { ok: false, reason: 'not-enough-sparks' };
  }
  state.sparks -= cost;
  state.upgrades[kind] = currentLevel + 1;
  return { ok: true, cost, level: currentLevel + 1 };
}
