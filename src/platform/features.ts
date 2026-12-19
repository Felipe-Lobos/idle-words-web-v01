/**
 * Interruptores de funciones de desarrollo. El panel de pruebas se muestra en
 * desarrollo y se oculta en el build de producción salvo que se pida con
 * VITE_SHOW_TEST_PANEL=1 (o se fuerce en desarrollo con VITE_SHOW_TEST_PANEL=0).
 */
export const SHOW_TEST_PANEL =
  import.meta.env.VITE_SHOW_TEST_PANEL === '1' ||
  (import.meta.env.DEV && import.meta.env.VITE_SHOW_TEST_PANEL !== '0');
