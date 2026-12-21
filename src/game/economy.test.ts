import { describe, expect, it } from 'vitest';
import { ALL_CONCEPTS } from '../data/concepts';
import { CONFIG } from './config';
import {
  basePrice,
  conceptProductionPerSecond,
  dustFactor,
  packPrice,
  pendingReviews,
  productionPerSecond,
  upgradeCost,
} from './economy';
import {
  advanceDebugDay,
  advanceTo,
  createInitialState,
  gameNow,
  localDayKey,
  resetState,
  setActiveLanguage,
  setSound,
} from './state';
import type { GameState } from './types';
import { DAY, makeState, own, ownMany, SEC, setCard, T0 } from './testHelpers';

function ownFirstConcepts(state: GameState, count: number): void {
  ownMany(
    state,
    ALL_CONCEPTS.slice(0, count).map((item) => item.id),
  );
}

describe('producción pasiva', () => {
  it('aplica nivel × 0,006 × dificultad × mejora y suma todos los idiomas', () => {
    const state = makeState();
    own(state, 'cama'); // dificultad 1 en en y fr
    setCard(state, 'cama', { level: 2, dueAt: T0 }, 'en');
    setCard(state, 'cama', { level: 2, dueAt: T0 }, 'fr');
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.024, 10);
    expect(conceptProductionPerSecond(state, 'cama', 'en', T0)).toBeCloseTo(0.012, 10);

    state.upgrades.production = 1;
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.03, 10);

    // Polvo al mínimo en inglés (0,25) y sin polvo en francés.
    setCard(state, 'cama', { dueAt: T0 - (CONFIG.dust.graceMs + CONFIG.dust.rampMs) }, 'en');
    // en: 2 × 0,006 × 1 × 1,25 × 0,25 = 0,00375 · fr: 2 × 0,006 × 1 × 1,25 = 0,015
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.00375 + 0.015, 10);
  });

  it('usa la dificultad de cada idioma y suma aunque el idioma no esté activo', () => {
    const state = makeState();
    own(state, 'reloj'); // en: 2 (x1,5), fr: 3 (x2)
    setCard(state, 'reloj', { level: 3, dueAt: T0 }, 'en');
    setCard(state, 'reloj', { level: 1, dueAt: T0 }, 'fr');
    state.activeLanguage = 'fr';
    // en: 3 × 0,006 × 1,5 = 0,027 · fr: 1 × 0,006 × 2 = 0,012
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.039, 10);
  });

  it('las cartas en nivel 0 no producen', () => {
    const state = makeState();
    own(state, 'cama');
    expect(productionPerSecond(state, T0)).toBe(0);
    expect(conceptProductionPerSecond(state, 'cama', 'en', T0)).toBe(0);
  });
});

describe('polvo', () => {
  it('respeta la gracia de 30 s y baja linealmente hasta 0,25 a los 5 minutos', () => {
    const state = makeState();
    own(state, 'cama');
    const progress = setCard(state, 'cama', { level: 2, dueAt: T0 });

    expect(dustFactor(state, progress, T0)).toBe(1);
    expect(dustFactor(state, progress, T0 + 30_000)).toBe(1);
    expect(dustFactor(state, progress, T0 + 30_000 + 150_000)).toBeCloseTo(0.625, 10);
    expect(dustFactor(state, progress, T0 + 30_000 + 300_000)).toBe(0.25);
    expect(dustFactor(state, progress, T0 + DAY)).toBe(0.25);
  });

  it('cada nivel de mejora de polvo duplica gracia y duración', () => {
    const state = makeState();
    own(state, 'cama');
    const progress = setCard(state, 'cama', { level: 2, dueAt: T0 });
    state.upgrades.dust = 1;

    expect(dustFactor(state, progress, T0 + 60_000)).toBe(1);
    expect(dustFactor(state, progress, T0 + 60_000 + 300_000)).toBeCloseTo(0.625, 10);
    expect(dustFactor(state, progress, T0 + 60_000 + 600_000)).toBe(0.25);

    state.upgrades.dust = 2;
    expect(dustFactor(state, progress, T0 + 120_000)).toBe(1);
    expect(dustFactor(state, progress, T0 + 120_000 + 600_000)).toBeCloseTo(0.625, 10);
  });
});

describe('precios', () => {
  it('precio base = 25 × 1,08^(obtenidas − 3), redondeado y con mínimo 25', () => {
    const state = makeState();
    const expectedByOwned: Record<number, number> = {
      0: 25,
      2: 25,
      3: 25,
      4: 27,
      5: 29,
      6: 31,
      7: 34,
      8: 37,
      10: 43,
    };
    let owned = 0;
    for (const [countText, expected] of Object.entries(expectedByOwned)) {
      const count = Number(countText);
      while (owned < count) {
        own(state, ALL_CONCEPTS[owned]!.id);
        owned += 1;
      }
      expect(basePrice(state), `${count} cartas`).toBe(expected);
    }
  });

  it('el sobre cuesta 2,5 veces el precio base, redondeado', () => {
    const state = makeState();
    ownFirstConcepts(state, 3);
    expect(packPrice(state)).toBe(63); // 25 × 2,5 = 62,5 → 63
    own(state, ALL_CONCEPTS[3]!.id);
    expect(packPrice(state)).toBe(68); // 27 × 2,5 = 67,5 → 68
  });
});

describe('ausencia y tope de producción', () => {
  function highProductionState(): GameState {
    const state = makeState();
    ownFirstConcepts(state, 15);
    for (const { id } of ALL_CONCEPTS.slice(0, 15)) {
      setCard(state, id, { level: 5, dueAt: T0 + DAY }, 'en');
      setCard(state, id, { level: 5, dueAt: T0 + DAY }, 'fr');
    }
    state.upgrades.production = 4;
    state.sparks = 0;
    return state;
  }

  it('con huecos de hasta 60 s suma producción normal', () => {
    const state = highProductionState();
    state.sparks = 0;
    const rate = productionPerSecond(state, T0);
    const raw = rate * 60;
    expect(raw).toBeGreaterThan(basePrice(state));

    const { passiveGained } = advanceTo(state, T0 + 60_000);
    expect(passiveGained).toBeCloseTo(raw, 8);
    expect(state.sparks).toBeCloseTo(raw, 8);
    expect(state.lastUpdate).toBe(T0 + 60_000);
  });

  it('si el hueco supera un minuto, lo ganado se limita al precio de una palabra', () => {
    const state = highProductionState();
    const price = basePrice(state);
    const { passiveGained } = advanceTo(state, T0 + 60_001);
    expect(passiveGained).toBe(price);
    expect(state.sparks).toBe(price);

    const dayState = highProductionState();
    const dayPrice = basePrice(dayState);
    const dayGain = advanceTo(dayState, T0 + DAY);
    expect(dayGain.passiveGained).toBe(dayPrice);
    expect(dayState.sparks).toBe(dayPrice);
  });

  it('con producción baja y un hueco largo no recorta por debajo de lo producido', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, dueAt: T0 + DAY }, 'en');
    setCard(state, 'cama', { level: 5, dueAt: T0 + DAY }, 'fr');
    state.sparks = 0;
    // 0,06 ✨/s × 61 s = 3,66 ✨ < 25 ✨ de precio
    const { passiveGained } = advanceTo(state, T0 + 61_000);
    expect(passiveGained).toBeCloseTo(3.66, 8);
  });

  it('ignora tiempos que no avanzan', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, dueAt: T0 + DAY }, 'en');
    expect(advanceTo(state, T0 - 1_000)).toEqual({ passiveGained: 0 });
    expect(state.lastUpdate).toBe(T0);
  });
});

describe('cambio de día y herramientas de prueba', () => {
  it('localDayKey usa la fecha local en formato YYYY-MM-DD', () => {
    expect(localDayKey(new Date(2026, 0, 5, 9, 0, 0).getTime())).toBe('2026-01-05');
    expect(localDayKey(new Date(2026, 11, 31, 23, 59, 59).getTime())).toBe('2026-12-31');
  });

  it('reinicia newTodayByLanguage al cambiar la fecha local', () => {
    const state = makeState();
    own(state, 'cama');
    state.newTodayByLanguage.en = 3;
    state.newTodayByLanguage.fr = 2;
    setCard(state, 'cama', { level: 5, dueAt: T0 + DAY }, 'en');
    // 14 h después: mismo día (23:00).
    advanceTo(state, T0 + 14 * 60 * 60 * 1000);
    expect(state.newTodayByLanguage.en).toBe(3);
    expect(state.dayKey).toBe('2026-01-05');
    // 15 h después: medianoche del día siguiente.
    advanceTo(state, T0 + 15 * 60 * 60 * 1000);
    expect(state.newTodayByLanguage.en).toBe(0);
    expect(state.newTodayByLanguage.fr).toBe(0);
    expect(state.dayKey).toBe('2026-01-06');
  });

  it('resetState deja la partida como nueva en el instante indicado', () => {
    const state = makeState();
    ownMany(state, ['cama', 'perro']);
    setCard(state, 'cama', { level: 3, golden: true, cracked: true, streakLevel5: 2 });
    state.sparks = 999;
    state.activeLanguage = 'fr';
    state.dailyLimit = 10;
    state.newTodayByLanguage.fr = 4;
    state.shopAlbum = 'casa';
    state.pendingOfferByLanguage.fr = ['gato', 'vaca', 'pez'];
    state.upgrades = { production: 2, dust: 1 };
    state.stats = { choices: 1, packs: 2, exchanges: 3 };
    setSound(state, false);
    state.debug.timeOffsetMs = DAY;

    const later = T0 + 5 * DAY;
    resetState(state, later);

    // Conserva el idioma nativo y el idioma activo (si sigue siendo válido); reinicia el resto.
    expect(state).toEqual({ ...createInitialState(later), activeLanguage: 'fr' });
    expect(state.nativeLanguage).toBe('es');
    expect(Object.values(state.ownedByLanguage)).toEqual([[], [], [], [], [], []]);
    expect(Object.values(state.newTodayByLanguage)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.progress).toEqual({});
    expect(state.sparks).toBe(0);
    expect(state.activeLanguage).toBe('fr');
    expect(state.dailyLimit).toBe(5);
    expect(state.settings.sound).toBe(true);
    expect(state.debug.timeOffsetMs).toBe(0);
  });

  it('"Pasar un día" avanza el reloj del juego 24 h, reinicia el límite y aplica el tope de ausencia', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, dueAt: T0 + 3 * DAY }, 'en');
    setCard(state, 'cama', { level: 5, dueAt: T0 + 3 * DAY }, 'fr');
    state.newTodayByLanguage.en = 4;
    const wallNow = T0;

    const result = advanceDebugDay(state, wallNow);
    expect(state.debug.timeOffsetMs).toBe(DAY);
    expect(gameNow(state, wallNow)).toBe(T0 + DAY);
    expect(state.lastUpdate).toBe(T0 + DAY);
    expect(Object.values(state.newTodayByLanguage)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.dayKey).toBe('2026-01-06');
    // 0,06 ✨/s × 24 h supera el precio de una palabra (25 ✨).
    expect(result.passiveGained).toBe(25);
    expect(state.sparks).toBe(25);
  });
});

describe('repasos pendientes y mejoras', () => {
  it('cuenta solo cartas de nivel ≥ 1 con repaso vencido en el idioma indicado', () => {
    const state = makeState();
    ownMany(state, ['cama', 'puerta', 'silla', 'libro']);
    setCard(state, 'cama', { level: 1, dueAt: T0 - 1 }, 'en');
    setCard(state, 'puerta', { level: 0, dueAt: T0 - 1 }, 'en');
    setCard(state, 'silla', { level: 1, dueAt: T0 + SEC }, 'en');
    setCard(state, 'libro', { level: 2, dueAt: T0 - 1 }, 'en');
    setCard(state, 'libro', { level: 1, dueAt: T0 - 1 }, 'fr');

    expect(pendingReviews(state, T0)).toBe(2);
    expect(pendingReviews(state, T0, 'en')).toBe(2);
    expect(pendingReviews(state, T0, 'fr')).toBe(1);

    setActiveLanguage(state, 'fr');
    expect(pendingReviews(state, T0)).toBe(1);
  });

  it('devuelve los costes de mejoras en orden y null al llegar al máximo', () => {
    expect([0, 1, 2, 3, 4].map((level) => upgradeCost('production', level))).toEqual([
      200,
      600,
      1800,
      5400,
      null,
    ]);
    expect([0, 1, 2, 3].map((level) => upgradeCost('dust', level))).toEqual([
      150,
      450,
      1350,
      null,
    ]);
  });

  it('createInitialState arranca con los valores por defecto', () => {
    const state = createInitialState(T0);
    expect(state).toMatchObject({
      version: CONFIG.saveVersion,
      sparks: 0,
      activeLanguage: 'en',
      dailyLimit: 5,
      newTodayByLanguage: { en: 0, fr: 0, es: 0, it: 0, ja: 0, pt: 0 },
      dayKey: '2026-01-05',
      ownedByLanguage: { en: [], fr: [], es: [], it: [], ja: [], pt: [] },
      pendingOfferByLanguage: { en: null, fr: null, es: null, it: null, ja: null, pt: null },
      upgrades: { production: 0, dust: 0 },
      lastUpdate: T0,
      stats: { choices: 0, packs: 0, exchanges: 0 },
      settings: { sound: true },
      debug: { timeOffsetMs: 0 },
    });
  });
});
