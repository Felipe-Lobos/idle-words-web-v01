import { CONFIG } from '../game/config';

export interface SaveStorage {
  read(): string | null;
  /** Devuelve `false` si el navegador bloquea o no puede completar el guardado. */
  write(raw: string): boolean;
  clear(): void;
}

function getLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Guardado local en el navegador; `write` devuelve `false` si el almacenamiento está bloqueado o lleno. */
export function createLocalStorage(key: string = CONFIG.save.storageKey): SaveStorage {
  return {
    read() {
      try {
        return getLocalStorage()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    write(raw: string) {
      try {
        const storage = getLocalStorage();
        if (!storage) {
          return false;
        }
        storage.setItem(key, raw);
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        getLocalStorage()?.removeItem(key);
      } catch {
        // Nada que hacer.
      }
    },
  };
}
