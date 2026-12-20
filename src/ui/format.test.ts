import { describe, expect, it } from 'vitest';
import { dustPercent } from './format';

describe('dustPercent', () => {
  it('es 0 cuando la carta no tiene polvo', () => {
    expect(dustPercent(1)).toBe(0);
  });

  it('sube a medida que se acumula el polvo', () => {
    expect(dustPercent(0.9)).toBe(10);
    expect(dustPercent(0.6)).toBe(40);
    expect(dustPercent(0.25)).toBe(75);
  });

  it('nunca redondea a 0 si ya hay algo de polvo', () => {
    expect(dustPercent(0.9999)).toBe(1);
  });
});
