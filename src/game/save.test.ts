import { describe, expect, it } from 'vitest';
import { LEARNING_LANGUAGE_IDS } from '../data/languages';
import { CONFIG } from './config';
import { loadState, serializeState } from './save';
import { createInitialState, ownedIn } from './state';
import type { GameState } from './types';
import { makeState, own, ownIn, setCard, T0 } from './testHelpers';

function validState(): GameState {
  const state = makeState();
  own(state, 'cama');
  own(state, 'perro');
  setCard(state, 'cama', { level: 2, dueAt: T0 + 10_000, cracked: false }, 'en');
  setCard(state, 'cama', { level: 1, dueAt: T0 + 5_000, cracked: true, streakLevel5: 2 }, 'fr');
  state.sparks = 123.45;
  state.newTodayByLanguage.en = 2;
  state.shopAlbum = 'casa';
  state.pendingOfferByLanguage.en = ['gato', 'vaca', 'pez'];
  state.upgrades = { production: 1, dust: 2 };
  state.stats = { choices: 3, packs: 1, exchanges: 2 };
  state.settings.sound = false;
  state.debug.timeOffsetMs = 86_400_000;
  return state;
}

function mutate(mutator: (draft: Record<string, any>) => void): string {
  const draft = JSON.parse(serializeState(validState())) as Record<string, any>;
  mutator(draft);
  return JSON.stringify(draft);
}

function legacyV2(state: GameState = validState()): Record<string, any> {
  const draft = JSON.parse(serializeState(state)) as Record<string, any>;
  draft.version = 2;
  draft.owned = draft.ownedByLanguage[state.activeLanguage];
  draft.newToday = draft.newTodayByLanguage[state.activeLanguage];
  draft.pendingOffer = draft.pendingOfferByLanguage[state.activeLanguage];
  delete draft.ownedByLanguage;
  delete draft.newTodayByLanguage;
  delete draft.pendingOfferByLanguage;
  return draft;
}

describe('guardado y carga', () => {
  it('serializa y recupera exactamente el estado', () => {
    const state = validState();
    const raw = serializeState(state);
    expect(typeof raw).toBe('string');
    const result = loadState(raw, T0 + 999_999);
    expect(result.status).toBe('loaded');
    expect(result.state).toEqual(state);
  });

  it('sin guardado o con cadena vacía devuelve un estado inicial nuevo', () => {
    const now = T0 + 5_000;
    for (const raw of [null, '']) {
      const result = loadState(raw, now);
      expect(result.status).toBe('empty');
      expect(result.state).toEqual(createInitialState(now));
    }
  });

  it('con JSON corrupto o forma inválida devuelve estado inicial e informa', () => {
    const now = T0 + 5_000;
    for (const raw of ['{no es json', '[]', 'null', '42', '"texto"']) {
      const result = loadState(raw, now);
      expect(result.status, raw).toBe('invalid');
      expect(result.state).toEqual(createInitialState(now));
    }
  });

  it('con otra versión de guardado no carga y empieza de cero', () => {
    const raw = mutate((draft) => {
      draft.version = CONFIG.saveVersion + 1;
    });
    const result = loadState(raw, T0);
    expect(result.status).toBe('version-mismatch');
    expect(result.state.sparks).toBe(0);
    expect(Object.values(result.state.ownedByLanguage)).toEqual([[], [], [], [], [], []]);
  });

  it('carga una partida con nativo inglés, activo español y progreso en los 6 idiomas', () => {
    const state = createInitialState(T0, 'en');
    own(state, 'cama');
    expect(state.activeLanguage).toBe('es');
    expect(Object.keys(state.progress['cama']!)).toHaveLength(6);
    const result = loadState(serializeState(state), T0);
    expect(result.status).toBe('loaded');
    expect(result.state.nativeLanguage).toBe('en');
    expect(result.state.activeLanguage).toBe('es');
    expect(result.state).toEqual(state);
  });

  it('acepta progreso solo en los idiomas donde la carta está desbloqueada', () => {
    const state = makeState();
    ownIn(state, 'cama', 'en');
    ownIn(state, 'perro', 'fr');
    setCard(state, 'cama', { level: 2, dueAt: T0 + 1_000 }, 'en');
    const result = loadState(serializeState(state), T0);
    expect(result.status).toBe('loaded');
    expect(result.state.ownedByLanguage.en).toEqual(['cama']);
    expect(result.state.ownedByLanguage.fr).toEqual(['perro']);
    expect(Object.keys(result.state.progress['cama']!)).toEqual(['en']);
    expect(Object.keys(result.state.progress['perro']!)).toEqual(['fr']);
  });

  it('rechaza una partida de la versión 1 (reinicio sin migración)', () => {
    const legacy = mutate((draft) => {
      draft.version = 1;
      delete draft.nativeLanguage;
    });
    const result = loadState(legacy, T0);
    expect(result.status).toBe('version-mismatch');
    expect(result.state).toEqual(createInitialState(T0));
  });

  it('migra un guardado v2: copia las cartas a todos los idiomas y pasa oferta y contador al idioma activo', () => {
    const state = validState();
    const legacy = legacyV2(state);
    const result = loadState(JSON.stringify(legacy), T0);
    expect(result.status).toBe('loaded');
    expect(result.state.version).toBe(CONFIG.saveVersion);
    for (const language of LEARNING_LANGUAGE_IDS) {
      expect(result.state.ownedByLanguage[language]).toEqual(ownedIn(state, 'en'));
      expect(result.state.newTodayByLanguage[language]).toBe(language === 'en' ? 2 : 0);
      expect(result.state.pendingOfferByLanguage[language]).toEqual(
        language === 'en' ? ['gato', 'vaca', 'pez'] : null,
      );
    }
    expect(result.state.progress).toEqual(state.progress);
    expect(result.state.sparks).toBe(state.sparks);
    expect(result.state.upgrades).toEqual(state.upgrades);
    expect(result.state.stats).toEqual(state.stats);
    expect(result.state.settings).toEqual(state.settings);
    expect('owned' in result.state).toBe(false);
    expect('newToday' in result.state).toBe(false);
    expect('pendingOffer' in result.state).toBe(false);
  });

  it('migra un v2 activo en otro idioma y conserva progreso y oferta en ese idioma', () => {
    const state = validState();
    state.activeLanguage = 'fr';
    state.newTodayByLanguage.fr = 2;
    state.pendingOfferByLanguage.fr = ['gato', 'vaca', 'pez'];
    state.newTodayByLanguage.en = 4;
    state.pendingOfferByLanguage.en = null;
    const legacy = legacyV2(state);
    const result = loadState(JSON.stringify(legacy), T0);
    expect(result.status).toBe('loaded');
    expect(result.state.activeLanguage).toBe('fr');
    expect(result.state.newTodayByLanguage.fr).toBe(2);
    expect(result.state.newTodayByLanguage.en).toBe(0);
    expect(result.state.pendingOfferByLanguage.fr).toEqual(['gato', 'vaca', 'pez']);
    expect(result.state.pendingOfferByLanguage.en).toBeNull();
    expect(result.state.ownedByLanguage.ja).toEqual(ownedIn(state, 'fr'));
  });

  it('rechaza un v2 corrupto en lugar de migrarlo a ciegas', () => {
    const corrupt = legacyV2();
    delete corrupt.progress.cama.fr;
    const missingProgress = loadState(JSON.stringify(corrupt), T0);
    expect(missingProgress.status).toBe('invalid');
    expect(missingProgress.state).toEqual(createInitialState(T0));

    const badOffer = legacyV2();
    badOffer.pendingOffer = ['gato', 'vaca'];
    const invalidOffer = loadState(JSON.stringify(badOffer), T0);
    expect(invalidOffer.status).toBe('invalid');
  });

  it('rechaza estados con campos o valores corruptos', () => {
    const invalidCases: Array<[string, (draft: Record<string, any>) => void]> = [
      ['chispas negativas', (d) => (d.sparks = -1)],
      ['chispas NaN', (d) => (d.sparks = null)],
      ['concepto desconocido', (d) => d.ownedByLanguage.en.push('unicornio')],
      ['concepto duplicado', (d) => d.ownedByLanguage.en.push('cama')],
      ['falta ownedByLanguage de un idioma', (d) => delete d.ownedByLanguage.fr],
      ['falta el progreso de una carta', (d) => delete d.progress.cama],
      ['falta un idioma en el progreso', (d) => delete d.progress.cama.fr],
      ['falta el japonés en el progreso', (d) => delete d.progress.cama.ja],
      ['progreso vacío de un concepto', (d) => (d.progress.cama = {})],
      ['progreso de un idioma sin la carta', (d) => delete d.ownedByLanguage.fr],
      ['progreso de un concepto no obtenido', (d) => {
        d.progress.gato = {
          en: { level: 0, dueAt: T0, cracked: false, golden: false, streakLevel5: 0 },
        };
      }],
      ['nivel fuera de rango', (d) => (d.progress.cama.en.level = 6)],
      ['nivel no entero', (d) => (d.progress.cama.en.level = 1.5)],
      ['racha inválida', (d) => (d.progress.cama.en.streakLevel5 = -1)],
      ['dueAt no finito', (d) => (d.progress.cama.en.dueAt = null)],
      ['límite diario inválido', (d) => (d.dailyLimit = 7)],
      ['idioma inválido', (d) => (d.activeLanguage = 'es')],
      ['idioma activo desconocido', (d) => (d.activeLanguage = 'de')],
      ['nativo inválido', (d) => (d.nativeLanguage = 'fr')],
      ['nativo ausente', (d) => delete d.nativeLanguage],
      ['activo igual al nativo', (d) => {
        d.nativeLanguage = 'en';
        d.activeLanguage = 'en';
      }],
      ['newToday negativo', (d) => (d.newTodayByLanguage.en = -1)],
      ['newToday de idioma ausente', (d) => delete d.newTodayByLanguage.ja],
      ['álbum de tienda inválido', (d) => (d.shopAlbum = 'luna')],
      ['oferta con longitud incorrecta', (d) => (d.pendingOfferByLanguage.en = ['gato', 'vaca'])],
      ['oferta con carta ya obtenida', (d) => (d.pendingOfferByLanguage.en = ['gato', 'vaca', 'cama'])],
      ['oferta con repetidas', (d) => (d.pendingOfferByLanguage.en = ['gato', 'gato', 'vaca'])],
      ['oferta de idioma ausente', (d) => delete d.pendingOfferByLanguage.ja],
      ['mejora de producción por encima del máximo', (d) => (d.upgrades.production = 5)],
      ['mejora de polvo por encima del máximo', (d) => (d.upgrades.dust = 4)],
      ['estadísticas negativas', (d) => (d.stats.choices = -1)],
      ['sonido no booleano', (d) => (d.settings.sound = 'sí')],
      ['falta debug', (d) => delete d.debug],
      ['última actualización no finita', (d) => (d.lastUpdate = null)],
      ['versión ausente', (d) => delete d.version],
      ['dayKey inválido', (d) => (d.dayKey = '05/01/2026')],
    ];
    const now = T0;
    for (const [name, mutator] of invalidCases) {
      const result = loadState(mutate(mutator), now);
      expect(result.status, name).toBe('invalid');
      expect(result.state, name).toEqual(createInitialState(now));
    }
  });

  it('acepta ofertas pendientes nulas y estados sin cartas', () => {
    const raw = mutate((draft) => {
      draft.ownedByLanguage = { en: [], fr: [], es: [], it: [], ja: [], pt: [] };
      draft.progress = {};
      draft.pendingOfferByLanguage = {
        en: null,
        fr: null,
        es: null,
        it: null,
        ja: null,
        pt: null,
      };
    });
    const result = loadState(raw, T0);
    expect(result.status).toBe('loaded');
    expect(ownedIn(result.state)).toEqual([]);
  });
});
