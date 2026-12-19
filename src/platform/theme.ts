/**
 * Tema claro/oscuro elegido por el jugador. Se guarda aparte de la partida
 * porque es una preferencia de interfaz, no una regla del juego.
 */
export type ThemeMode = 'light' | 'dark';

const THEME_KEY = 'idle-words.theme';
const THEME_COLORS: Record<ThemeMode, string> = {
  light: '#f6f1e7',
  dark: '#151412',
};

function systemTheme(): ThemeMode {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

/** Tema inicial: el guardado por el jugador o, si no hay, el del sistema. */
export function initialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Sin almacenamiento disponible se usa el tema del sistema.
  }
  return systemTheme();
}

/** Aplica el tema al documento y sincroniza el color de la barra del navegador. */
export function applyTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = THEME_COLORS[mode];
  }
}

export function saveTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_KEY, mode);
  } catch {
    // La preferencia no se conserva si el navegador bloquea el almacenamiento.
  }
}
