import { describe, expect, it } from 'vitest';
import { productionPerSecond } from './economy';
import {
  createInitialState,
  grantConcept,
  ownedIn,
  resetState,
  setActiveLanguage,
  setNativeLanguage,
} from './state';
import { makeState, own, setCard, T0 } from './testHelpers';

describe('idioma nativo e idiomas de aprendizaje', () => {
  it('crea la partida con el idioma nativo indicado y un idioma activo distinto', () => {
    const spanish = createInitialState(T0);
    expect(spanish.nativeLanguage).toBe('es');
    expect(spanish.activeLanguage).toBe('en');

    const english = createInitialState(T0, 'en');
    expect(english.nativeLanguage).toBe('en');
    expect(english.activeLanguage).toBe('es');
  });

  it('rechaza el idioma nativo como idioma de aprendizaje', () => {
    const state = makeState();
    expect(() => setActiveLanguage(state, 'es')).toThrow();
    expect(state.activeLanguage).toBe('en');
    for (const language of ['fr', 'it', 'ja', 'pt'] as const) {
      setActiveLanguage(state, language);
      expect(state.activeLanguage).toBe(language);
    }
  });

  it('al cambiar el nativo ajusta el idioma activo solo si coincide con el nuevo nativo', () => {
    const state = makeState();
    expect(state.activeLanguage).toBe('en');

    // es → en: el activo era inglés, así que pasa al idioma por defecto para nativo inglés.
    setNativeLanguage(state, 'en');
    expect(state.nativeLanguage).toBe('en');
    expect(state.activeLanguage).toBe('es');

    // con nativo en y activo fr, cambiar a es no toca el activo.
    setActiveLanguage(state, 'fr');
    setNativeLanguage(state, 'es');
    expect(state.activeLanguage).toBe('fr');
    expect(() => setNativeLanguage(state, 'fr' as never)).toThrow();
  });

  it('desbloquea cada carta por idioma y crea progreso solo donde se tiene', () => {
    const state = makeState();
    expect(grantConcept(state, 'cama', T0, 'en')).toBe(true);
    expect(ownedIn(state)).toEqual(['cama']);
    expect(ownedIn(state, 'fr')).toEqual([]);
    expect(Object.keys(state.progress['cama']!)).toEqual(['en']);
    expect(grantConcept(state, 'cama', T0, 'en')).toBe(false);

    expect(grantConcept(state, 'cama', T0, 'fr')).toBe(true);
    expect(ownedIn(state, 'fr')).toEqual(['cama']);
    expect(Object.keys(state.progress['cama']!).sort()).toEqual(['en', 'fr']);
  });

  it('la producción pasiva suma el progreso de todos los idiomas', () => {
    const state = makeState();
    own(state, 'cama');
    expect(productionPerSecond(state, T0)).toBe(0);
    setCard(state, 'cama', { level: 2, dueAt: T0 }, 'ja');
    const japaneseOnly = productionPerSecond(state, T0);
    expect(japaneseOnly).toBeGreaterThan(0);
    setCard(state, 'cama', { level: 2, dueAt: T0 }, 'pt');
    expect(productionPerSecond(state, T0)).toBeCloseTo(japaneseOnly * 2, 10);
  });

  it('la producción pasiva solo cuenta las cartas desbloqueadas en cada idioma', () => {
    const state = makeState();
    expect(grantConcept(state, 'cama', T0, 'en')).toBe(true);
    setCard(state, 'cama', { level: 2, dueAt: T0 }, 'en');
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.012, 10);

    expect(grantConcept(state, 'cama', T0, 'fr')).toBe(true);
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.012, 10);

    setCard(state, 'cama', { level: 2, dueAt: T0 }, 'fr');
    expect(productionPerSecond(state, T0)).toBeCloseTo(0.024, 10);
  });

  it('resetState conserva el idioma nativo y descarta progreso y recursos', () => {
    const state = createInitialState(T0, 'en');
    own(state, 'cama');
    state.sparks = 500;
    setActiveLanguage(state, 'ja');
    const later = T0 + 10_000;
    resetState(state, later);
    expect(state.nativeLanguage).toBe('en');
    expect(state.activeLanguage).toBe('ja');
    expect(Object.values(state.ownedByLanguage)).toEqual([[], [], [], [], [], []]);
    expect(state.progress).toEqual({});
    expect(state.sparks).toBe(0);
    expect(state.lastUpdate).toBe(later);
  });

  it('resetState vuelve al idioma por defecto si el activo coincide con el nativo', () => {
    const state = makeState();
    state.activeLanguage = 'es'; // estado inválido forzado
    resetState(state, T0);
    expect(state.activeLanguage).toBe('en');
  });
});
