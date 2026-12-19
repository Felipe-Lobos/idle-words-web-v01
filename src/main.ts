import './ui/styles.css';
import { SystemClock } from './game/clock';
import { createWebAudioSound } from './platform/audio';
import { createLocalStorage } from './platform/storage';
import { applyTheme, initialTheme } from './platform/theme';
import { createBrowserSpeech } from './platform/tts';
import { createApp } from './ui/app';

applyTheme(initialTheme());

const root = document.querySelector<HTMLElement>('#app');
if (!root) {
  throw new Error('No se encontró el contenedor #app');
}

createApp({
  root,
  storage: createLocalStorage(),
  clock: new SystemClock(),
  sound: createWebAudioSound(),
  speech: createBrowserSpeech(),
});
