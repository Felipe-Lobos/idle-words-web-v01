import { afterEach, describe, expect, it } from 'vitest';
import { createLocalStorage } from './storage';

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

function setLocalStorage(value: unknown): void {
  Object.defineProperty(globalThis, 'localStorage', {
    value,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  if (original) {
    Object.defineProperty(globalThis, 'localStorage', original);
  } else {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

describe('createLocalStorage', () => {
  it('guarda, lee y borra cuando localStorage funciona', () => {
    const data = new Map<string, string>();
    setLocalStorage({
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    });
    const storage = createLocalStorage('test');
    expect(storage.write('hola')).toBe(true);
    expect(storage.read()).toBe('hola');
    storage.clear();
    expect(storage.read()).toBeNull();
  });

  it('devuelve false si setItem lanza (almacenamiento bloqueado o lleno)', () => {
    setLocalStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    });
    expect(createLocalStorage('test').write('x')).toBe(false);
  });

  it('devuelve false si localStorage no existe', () => {
    setLocalStorage(undefined);
    expect(createLocalStorage('test').write('x')).toBe(false);
  });

  it('lee null si getItem lanza', () => {
    setLocalStorage({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {},
      removeItem: () => {},
    });
    expect(createLocalStorage('test').read()).toBeNull();
  });
});
