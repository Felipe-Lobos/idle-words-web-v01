import { describe, expect, it } from 'vitest';
import { ALL_CONCEPTS, albumConceptIds } from '../data/concepts';
import { LEARNING_LANGUAGE_IDS } from '../data/languages';
import {
  albumOverview,
  albumStats,
  buyGolden,
  exchangeCards,
  hasMedal,
  isExchangeEligible,
  pickOffer,
  sortOwnedByReadiness,
} from './cards';
import { dustFactor, packPrice, pendingReviews, productionPerSecond } from './economy';
import { getQuestion, startQuestion, startWithAlbum, submitAnswer } from './review';
import { mulberry32 } from './rng';
import { buyChoiceOffer, buyPack, buyUpgrade, canBuyChoice, canBuyPack, unownedInScope } from './shop';
import { advanceTo, setActiveLanguage, setShopAlbum } from './state';
import type { GameState } from './types';
import { DAY, makeState, own, ownMany, progressOf, SEC, setCard, T0 } from './testHelpers';

function ownFirst(state: GameState, count: number): void {
  ownMany(
    state,
    ALL_CONCEPTS.slice(0, count).map((item) => item.id),
  );
}

describe('elegir 1 de 3', () => {
  it('cobra el precio base, deja 3 cartas del álbum como oferta pendiente y bloquea la pregunta', () => {
    const state = makeState();
    ownFirst(state, 3); // cama, puerta, silla
    state.sparks = 100;
    setShopAlbum(state, 'mesa'); // silla ya es nuestra

    const result = buyChoiceOffer(state, T0, mulberry32(1));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.price).toBe(25);
    expect(result.offer).toHaveLength(3);
    expect(new Set(result.offer).size).toBe(3);
    const mesaIds = albumConceptIds('mesa');
    for (const id of result.offer) {
      expect(mesaIds).toContain(id);
      expect(state.owned).not.toContain(id);
    }
    expect(state.sparks).toBe(75);
    expect(state.pendingOffer).toEqual(result.offer);
    expect(state.newToday).toBe(0);
    expect(state.stats.choices).toBe(1);

    expect(getQuestion(state, T0)).toEqual({ kind: 'offer', concepts: result.offer });
    expect(canBuyChoice(state, T0)).toEqual({ ok: false, reason: 'pending-offer' });
    expect(canBuyPack(state, T0)).toEqual({ ok: false, reason: 'pending-offer' });
  });

  it('sin álbum concreto (Cualquiera) sortea entre todas las cartas sin tener', () => {
    const state = makeState();
    ownFirst(state, 3);
    state.sparks = 100;
    expect(state.shopAlbum).toBe('any');
    const result = buyChoiceOffer(state, T0, mulberry32(5));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const id of result.offer) {
      expect(state.owned).not.toContain(id);
      expect(ALL_CONCEPTS.some((item) => item.id === id)).toBe(true);
    }
    expect(() => setShopAlbum(state, 'inventado' as never)).toThrow();
  });

  it('pickOffer añade la carta elegida (nivel 0 en los 6 idiomas) y cuenta 1 nueva hoy', () => {
    const state = makeState();
    ownFirst(state, 3);
    for (const { id } of ALL_CONCEPTS.slice(0, 3)) {
      setCard(state, id, { level: 1, dueAt: T0 + DAY });
    }
    state.sparks = 100;
    setShopAlbum(state, 'mesa');
    const bought = buyChoiceOffer(state, T0, mulberry32(2));
    if (!bought.ok) throw new Error('expected offer');
    const [first, second] = bought.offer;

    expect(pickOffer(state, 'cama', T0)).toEqual({ ok: false, reason: 'invalid' });
    expect(state.pendingOffer).toEqual(bought.offer);

    expect(pickOffer(state, first!, T0)).toEqual({ ok: true, conceptId: first });
    expect(state.owned).toContain(first);
    for (const language of LEARNING_LANGUAGE_IDS) {
      expect(progressOf(state, first!, language)).toMatchObject({ level: 0, dueAt: T0 });
    }
    expect(state.pendingOffer).toBeNull();
    expect(state.newToday).toBe(1);
    expect(state.stats.choices).toBe(1);
    expect(state.owned).not.toContain(second);
    expect(getQuestion(state, T0)).toMatchObject({ kind: 'discover', conceptId: first });
  });
});

describe('sobre de 3 al azar', () => {
  it('cuesta 2,5 veces el precio base y entrega 3 cartas nuevas sin repetir', () => {
    const state = makeState();
    ownFirst(state, 3);
    state.sparks = 100;
    setShopAlbum(state, 'casa'); // 6 cartas de casa sin tener

    const price = packPrice(state);
    expect(price).toBe(63);
    const result = buyPack(state, T0, mulberry32(3));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.price).toBe(63);
    expect(result.concepts).toHaveLength(3);
    expect(new Set(result.concepts).size).toBe(3);
    for (const id of result.concepts) {
      expect(state.owned).toContain(id);
      expect(albumConceptIds('casa')).toContain(id);
      expect(progressOf(state, id, 'en')).toMatchObject({ level: 0, dueAt: T0 });
      expect(progressOf(state, id, 'fr')).toMatchObject({ level: 0, dueAt: T0 });
    }
    expect(state.owned).toHaveLength(6);
    expect(state.sparks).toBe(37);
    expect(state.newToday).toBe(3);
    expect(state.stats.packs).toBe(1);
    expect(state.pendingOffer).toBeNull();
  });
});

describe('límite diario, bloqueo por atraso y candidatos', () => {
  it('no deja superar el límite diario con la elección ni con el sobre', () => {
    const state = makeState();
    ownFirst(state, 3);
    state.sparks = 10_000;

    state.newToday = 4;
    expect(canBuyPack(state, T0)).toEqual({ ok: false, reason: 'daily-limit' });
    expect(canBuyChoice(state, T0)).toEqual({ ok: true });

    const choice = buyChoiceOffer(state, T0, mulberry32(1));
    expect(choice.ok).toBe(true);
    if (!choice.ok) return;
    expect(pickOffer(state, choice.offer[0]!, T0).ok).toBe(true);
    expect(state.newToday).toBe(5);
    expect(canBuyChoice(state, T0)).toEqual({ ok: false, reason: 'daily-limit' });
    expect(buyChoiceOffer(state, T0)).toEqual({ ok: false, reason: 'daily-limit' });
  });

  it('el sobre exige que quepan sus 3 cartas en el límite y entrega justo las que caben', () => {
    const state = makeState();
    ownFirst(state, 3);
    state.sparks = 10_000;
    state.newToday = 3;
    expect(buyPack(state, T0)).toEqual({ ok: false, reason: 'daily-limit' });
    state.newToday = 2;
    const result = buyPack(state, T0, mulberry32(2));
    expect(result.ok).toBe(true);
    expect(state.newToday).toBe(5);
    expect(state.owned).toHaveLength(6);
  });

  it('al cambiar de fecha se reinicia el contador de nuevas hoy', () => {
    const state = makeState();
    ownFirst(state, 3);
    state.sparks = 10_000;
    state.newToday = 5;
    expect(buyChoiceOffer(state, T0)).toEqual({ ok: false, reason: 'daily-limit' });

    const nextDay = T0 + DAY;
    advanceTo(state, nextDay);
    expect(state.newToday).toBe(0);
    const result = buyChoiceOffer(state, nextDay, mulberry32(1));
    expect(result.ok).toBe(true);
  });

  it('bloquea las compras si hay más de 10 repasos pendientes (10 aún se permite)', () => {
    const allowed = makeState();
    ownFirst(allowed, 10);
    for (const { id } of ALL_CONCEPTS.slice(0, 10)) {
      setCard(allowed, id, { level: 1, dueAt: T0 - SEC });
    }
    allowed.sparks = 1_000_000;
    expect(pendingReviews(allowed, T0)).toBe(10);
    expect(canBuyChoice(allowed, T0)).toEqual({ ok: true });
    expect(canBuyPack(allowed, T0)).toEqual({ ok: true });

    const blocked = makeState();
    ownFirst(blocked, 11);
    for (const { id } of ALL_CONCEPTS.slice(0, 11)) {
      setCard(blocked, id, { level: 1, dueAt: T0 - SEC });
    }
    blocked.sparks = 1_000_000;
    expect(pendingReviews(blocked, T0)).toBe(11);
    expect(buyChoiceOffer(blocked, T0)).toEqual({ ok: false, reason: 'backlog' });
    expect(buyPack(blocked, T0)).toEqual({ ok: false, reason: 'backlog' });
    expect(blocked.sparks).toBe(1_000_000);
    expect(blocked.stats).toEqual({ choices: 0, packs: 0, exchanges: 0 });
  });

  it('exige chispas suficientes', () => {
    const state = makeState();
    ownFirst(state, 3);
    state.sparks = 24;
    expect(buyChoiceOffer(state, T0)).toEqual({ ok: false, reason: 'not-enough-sparks' });
    state.sparks = 62;
    expect(buyPack(state, T0)).toEqual({ ok: false, reason: 'not-enough-sparks' });
    expect(state.sparks).toBe(62);
    expect(state.owned).toHaveLength(3);
  });

  it('exige al menos 3 cartas sin tener en el ámbito elegido', () => {
    const state = makeState();
    const mesa = albumConceptIds('mesa');
    ownMany(state, mesa.slice(0, mesa.length - 2)); // quedan 2 en "mesa"
    state.sparks = 10_000;
    setShopAlbum(state, 'mesa');
    expect(unownedInScope(state)).toHaveLength(2);
    expect(buyChoiceOffer(state, T0)).toEqual({ ok: false, reason: 'not-enough-cards' });
    expect(buyPack(state, T0)).toEqual({ ok: false, reason: 'not-enough-cards' });
    setShopAlbum(state, 'any');
    expect(unownedInScope(state).length).toBe(ALL_CONCEPTS.length - (mesa.length - 2));
  });

  it('con todas las cartas obtenidas no quedan candidatos', () => {
    const state = makeState();
    ownFirst(state, 100);
    state.sparks = 1_000_000;
    expect(unownedInScope(state)).toHaveLength(0);
    expect(buyChoiceOffer(state, T0)).toEqual({ ok: false, reason: 'not-enough-cards' });
    expect(buyPack(state, T0)).toEqual({ ok: false, reason: 'not-enough-cards' });
  });
});

describe('cambio 2 por 1', () => {
  it('reemplaza dos cartas de nivel 0/1 por una al azar sin tener, sin contar para el límite diario', () => {
    const state = makeState();
    ownMany(state, ['cama', 'puerta', 'silla', 'pan']);
    state.newToday = 5;
    state.sparks = 0;
    setCard(state, 'cama', { level: 0 }, 'en');
    setCard(state, 'puerta', { level: 1 }, 'en');
    setCard(state, 'silla', { level: 2 }, 'en');
    setCard(state, 'pan', { level: 0 }, 'en');
    setCard(state, 'cama', { level: 4 }, 'fr'); // progreso en otro idioma que debe perderse

    expect(isExchangeEligible(state, 'cama')).toBe(true);
    expect(isExchangeEligible(state, 'puerta')).toBe(true);
    expect(isExchangeEligible(state, 'silla')).toBe(false);

    const result = exchangeCards(state, ['cama', 'puerta'], T0, mulberry32(4));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.removed).toEqual(['cama', 'puerta']);
    expect(state.owned).not.toContain('cama');
    expect(state.owned).not.toContain('puerta');
    expect(state.progress['cama']).toBeUndefined();
    expect(state.progress['puerta']).toBeUndefined();
    expect(state.owned).toContain(result.gained);
    expect(['silla', 'pan']).not.toContain(result.gained);
    expect(progressOf(state, result.gained, 'en')).toMatchObject({ level: 0, dueAt: T0 });
    expect(progressOf(state, result.gained, 'fr')).toMatchObject({ level: 0, dueAt: T0 });
    expect(state.owned).toHaveLength(3);
    expect(state.newToday).toBe(5);
    expect(state.stats.exchanges).toBe(1);
  });

  it('rechaza cartas no elegibles, repetidas, no propias o sin cartas restantes', () => {
    const state = makeState();
    ownMany(state, ['cama', 'puerta', 'silla']);
    setCard(state, 'cama', { level: 1 });
    setCard(state, 'puerta', { level: 1 });
    setCard(state, 'silla', { level: 2 });

    expect(exchangeCards(state, ['cama', 'silla'], T0)).toEqual({ ok: false, reason: 'invalid' });
    expect(exchangeCards(state, ['cama', 'cama'], T0)).toEqual({ ok: false, reason: 'invalid' });
    expect(exchangeCards(state, ['cama', 'pan'], T0)).toEqual({ ok: false, reason: 'invalid' });
    expect(state.owned).toHaveLength(3);
    expect(state.stats.exchanges).toBe(0);

    const full = makeState();
    ownFirst(full, 100);
    expect(exchangeCards(full, ['cama', 'puerta'], T0)).toEqual({
      ok: false,
      reason: 'not-enough-cards',
    });
    expect(full.owned).toHaveLength(100);
  });

  it('no está bloqueado por el atraso de repasos', () => {
    const state = makeState();
    ownFirst(state, 12);
    for (const { id } of ALL_CONCEPTS.slice(0, 12)) {
      setCard(state, id, { level: 1, dueAt: T0 - SEC });
    }
    expect(pendingReviews(state, T0)).toBe(12);
    const result = exchangeCards(state, ['cama', 'puerta'], T0, mulberry32(1));
    expect(result.ok).toBe(true);
  });
});

describe('mejoras', () => {
  it('la mejora de producción cuesta 200/600/1800/5400, sube 25 % por nivel y tiene máximo 4', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 2, dueAt: T0 + DAY }, 'en');
    setCard(state, 'cama', { level: 2, dueAt: T0 + DAY }, 'fr');
    state.sparks = 10_000;
    const initialRate = productionPerSecond(state, T0);

    let totalCost = 0;
    for (const expectedCost of [200, 600, 1800, 5400]) {
      const result = buyUpgrade(state, 'production', T0);
      expect(result).toEqual({
        ok: true,
        cost: expectedCost,
        level: state.upgrades.production,
      });
      totalCost += expectedCost;
    }
    expect(state.upgrades.production).toBe(4);
    expect(state.sparks).toBe(10_000 - totalCost);
    expect(productionPerSecond(state, T0)).toBeCloseTo(initialRate * 2, 10);
    expect(buyUpgrade(state, 'production', T0)).toEqual({ ok: false, reason: 'max-level' });
  });

  it('la mejora de polvo cuesta 150/450/1350, tiene máximo 3 y alarga gracia y rampa', () => {
    const state = makeState();
    own(state, 'cama');
    const progress = setCard(state, 'cama', { level: 2, dueAt: T0 });
    state.sparks = 2_000;

    expect(buyUpgrade(state, 'dust', T0)).toEqual({ ok: true, cost: 150, level: 1 });
    expect(state.sparks).toBe(1_850);
    // Con nivel 1 la gracia es 60 s: a los 60 s aún no hay polvo.
    expect(dustFactor(state, progress, T0 + 60_000)).toBe(1);
    expect(buyUpgrade(state, 'dust', T0)).toEqual({ ok: true, cost: 450, level: 2 });
    expect(buyUpgrade(state, 'dust', T0)).toEqual({ ok: true, cost: 1_350, level: 3 });
    expect(state.upgrades.dust).toBe(3);
    expect(buyUpgrade(state, 'dust', T0)).toEqual({ ok: false, reason: 'max-level' });
    expect(dustFactor(state, progress, T0 + 240_000)).toBe(1);
  });

  it('no compra mejoras sin chispas suficientes', () => {
    const state = makeState();
    state.sparks = 199;
    expect(buyUpgrade(state, 'production', T0)).toEqual({
      ok: false,
      reason: 'not-enough-sparks',
    });
    state.sparks = 149;
    expect(buyUpgrade(state, 'dust', T0)).toEqual({ ok: false, reason: 'not-enough-sparks' });
    expect(state.upgrades).toEqual({ production: 0, dust: 0 });
  });
});

describe('álbumes y medallas', () => {
  it('un álbum tiene medalla cuando todas sus cartas están y en nivel 3 o más en el idioma', () => {
    const state = makeState();
    const mesa = albumConceptIds('mesa');
    ownMany(state, mesa);

    for (const id of mesa) {
      setCard(state, id, { level: 3, dueAt: T0 + DAY }, 'en');
    }
    expect(albumStats(state, 'mesa')).toEqual({ total: mesa.length, owned: mesa.length });
    expect(hasMedal(state, 'mesa', 'en')).toBe(true);
    expect(hasMedal(state, 'mesa', 'fr')).toBe(false);

    setCard(state, mesa[0]!, { level: 2 }, 'en');
    expect(hasMedal(state, 'mesa', 'en')).toBe(false);
    setCard(state, mesa[0]!, { level: 3 }, 'en');

    const partial = makeState();
    ownMany(partial, mesa.slice(0, 5));
    expect(albumStats(partial, 'mesa')).toEqual({ total: mesa.length, owned: 5 });
    expect(hasMedal(partial, 'mesa', 'en')).toBe(false);

    const overview = albumOverview(state, 'en');
    expect(overview).toHaveLength(12);
    expect(overview.find((item) => item.albumId === 'mesa')).toEqual({
      albumId: 'mesa',
      total: mesa.length,
      owned: mesa.length,
      medal: true,
    });
  });

  it('una palabra en varios álbumes cuenta como una sola carta', () => {
    const state = makeState();
    own(state, 'agua'); // cocina, viaje, baño y playa
    expect(state.owned).toHaveLength(1);
    expect(albumStats(state, 'cocina')).toEqual({ total: 9, owned: 1 });
    expect(albumStats(state, 'viaje')).toEqual({ total: 13, owned: 1 });
    expect(albumStats(state, 'bano')).toEqual({ total: 14, owned: 1 });
    expect(albumStats(state, 'playa')).toEqual({ total: 14, owned: 1 });
  });

  it('ordena la lista: primero las repasables y luego las que faltan menos', () => {
    const state = makeState();
    ownMany(state, ['cama', 'puerta', 'silla']);
    setCard(state, 'cama', { level: 1, dueAt: T0 + 1_000 });
    setCard(state, 'puerta', { level: 1, dueAt: T0 + 10_000 });
    setCard(state, 'silla', { level: 1, dueAt: T0 - 1 });
    expect(sortOwnedByReadiness(state, T0)).toEqual(['silla', 'cama', 'puerta']);
  });
});

describe('idiomas: recursos compartidos y progreso independiente', () => {
  it('las chispas y las cartas se comparten, pero los niveles y la dorada son por idioma', () => {
    const state = makeState();
    const ids = startWithAlbum(state, 'mesa', T0, mulberry32(9));
    const target = ids[0]!;
    state.sparks = 100;
    setCard(state, target, { level: 1, dueAt: T0 }, 'fr');
    setCard(state, target, { level: 1, dueAt: T0 }, 'en');
    // Las otras dos cartas quedan no disponibles para aislar la pregunta.
    for (const id of ids.slice(1)) {
      setCard(state, id, { level: 1, dueAt: T0 + DAY }, 'en');
      setCard(state, id, { level: 1, dueAt: T0 + DAY }, 'fr');
    }

    const enSession = startQuestion(state, T0, mulberry32(1));
    if (enSession.question.kind !== 'chooseWord') throw new Error('expected chooseWord');
    const enResult = submitAnswer(
      state,
      enSession,
      ALL_CONCEPTS.find((item) => item.id === target)!.words.en.word,
      T0,
    );
    if (enResult.status !== 'answered') throw new Error('expected answered');
    expect(enResult.correct).toBe(true);
    expect(progressOf(state, target, 'en').level).toBe(2);
    expect(progressOf(state, target, 'fr').level).toBe(1);
    expect(state.sparks).toBe(100 + enResult.sparksEarned);

    setActiveLanguage(state, 'fr');
    expect(state.owned).toEqual(ids);
    setCard(state, target, { dueAt: T0 }, 'fr');
    const frSession = startQuestion(state, T0, mulberry32(2));
    if (frSession.question.kind !== 'chooseWord') throw new Error('expected chooseWord');
    const frWord = ALL_CONCEPTS.find((item) => item.id === target)!.words.fr.word;
    const frResult = submitAnswer(state, frSession, frWord, T0);
    if (frResult.status !== 'answered') throw new Error('expected answered');
    expect(frResult.correct).toBe(true);
    expect(progressOf(state, target, 'fr').level).toBe(2);
    expect(progressOf(state, target, 'en').level).toBe(2);

    // La dorada comprada en inglés no dora la carta en francés.
    setActiveLanguage(state, 'en');
    setCard(state, target, { level: 5, streakLevel5: 2, dueAt: T0 }, 'en');
    state.sparks = 500;
    expect(buyGolden(state, target, T0).ok).toBe(true);
    expect(progressOf(state, target, 'en').golden).toBe(true);
    expect(progressOf(state, target, 'fr').golden).toBe(false);
  });
});
