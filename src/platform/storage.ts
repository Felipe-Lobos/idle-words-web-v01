import { CONFIG } from '../game/config';

export interface SaveStorage {
  read(): string | null;
  write(raw: string): void;
  clear(): void;
}

function getLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Guardado local en el navegador; si localStorage no está disponible, falla en silencio. */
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
        getLocalStorage()?.setItem(key, raw);
      } catch {
        // Almacenamiento lleno o bloqueado: la partida sigue en memoria.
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
