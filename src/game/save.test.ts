import { describe, expect, it } from 'vitest';
import { CONFIG } from './config';
import { loadState, serializeState } from './save';
import { createInitialState } from './state';
import type { GameState } from './types';
import { makeState, own, setCard, T0 } from './testHelpers';

function validState(): GameState {
  const state = makeState();
  own(state, 'cama');
  own(state, 'perro');
  setCard(state, 'cama', { level: 2, dueAt: T0 + 10_000, cracked: false }, 'en');
  setCard(state, 'cama', { level: 1, dueAt: T0 + 5_000, cracked: true, streakLevel5: 2 }, 'fr');
  state.sparks = 123.45;
  state.newToday = 2;
  state.shopAlbum = 'casa';
  state.pendingOffer = ['gato', 'vaca', 'pez'];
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
    expect(result.state.owned).toEqual([]);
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

  it('rechaza una partida de la versión 1 (reinicio sin migración)', () => {
    const legacy = mutate((draft) => {
      draft.version = 1;
      delete draft.nativeLanguage;
    });
    const result = loadState(legacy, T0);
    expect(result.status).toBe('version-mismatch');
    expect(result.state).toEqual(createInitialState(T0));
  });

  it('rechaza estados con campos o valores corruptos', () => {
    const invalidCases: Array<[string, (draft: Record<string, any>) => void]> = [
      ['chispas negativas', (d) => (d.sparks = -1)],
      ['chispas NaN', (d) => (d.sparks = null)],
      ['concepto desconocido', (d) => d.owned.push('unicornio')],
      ['concepto duplicado', (d) => d.owned.push('cama')],
      ['falta el progreso de una carta', (d) => delete d.progress.cama],
      ['falta un idioma en el progreso', (d) => delete d.progress.cama.fr],
      ['falta el japonés en el progreso', (d) => delete d.progress.cama.ja],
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
      ['álbum de tienda inválido', (d) => (d.shopAlbum = 'luna')],
      ['oferta con longitud incorrecta', (d) => (d.pendingOffer = ['gato', 'vaca'])],
      ['oferta con carta ya obtenida', (d) => (d.pendingOffer = ['gato', 'vaca', 'cama'])],
      ['oferta con repetidas', (d) => (d.pendingOffer = ['gato', 'gato', 'vaca'])],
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
      expect(result.state.owned, name).toEqual([]);
      expect(result.state.lastUpdate, name).toBe(now);
    }
  });

  it('acepta una oferta pendiente vacía como null y estados sin cartas', () => {
    const raw = mutate((draft) => {
      draft.owned = [];
      draft.progress = {};
      draft.pendingOffer = null;
    });
    const result = loadState(raw, T0);
    expect(result.status).toBe('loaded');
    expect(result.state.owned).toEqual([]);
  });
});
