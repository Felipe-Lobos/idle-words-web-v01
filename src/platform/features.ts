/**
 * Interruptores de funciones de desarrollo. El panel de pruebas se podrá ocultar
 * en versiones finales con VITE_SHOW_TEST_PANEL=0.
 */
export const SHOW_TEST_PANEL = import.meta.env.VITE_SHOW_TEST_PANEL !== '0';
