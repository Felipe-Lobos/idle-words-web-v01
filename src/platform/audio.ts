/** Sonidos suaves del juego. No usa archivos: sintetiza tonos cortos con Web Audio. */
export interface SoundPlayer {
  playCorrect(): void;
  playWrong(): void;
  /** Chispa breve al comprar una carta, dorar o mejorar. */
  playReward(): void;
}

interface ToneStep {
  frequency: number;
  /** Retraso respecto al inicio del sonido, en segundos. */
  delay: number;
  duration: number;
}

function getAudioContext(existing: AudioContext | null): AudioContext | null {
  if (existing) {
    return existing;
  }
  if (typeof AudioContext === 'undefined') {
    return null;
  }
  try {
    return new AudioContext();
  } catch {
    return null;
  }
}

/** Crea el reproductor con un AudioContext perezoso; si el navegador no puede, calla. */
export function createWebAudioSound(): SoundPlayer {
  let context: AudioContext | null = null;

  function playSequence(steps: readonly ToneStep[]): void {
    try {
      context = getAudioContext(context);
      if (!context) {
        return;
      }
      if (context.state === 'suspended') {
        void context.resume();
      }
      const baseTime = context.currentTime;
      for (const step of steps) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = baseTime + step.delay;
        const end = start + step.duration;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(step.frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.055, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(end + 0.02);
      }
    } catch {
      // El sonido es un extra: cualquier fallo del navegador se ignora.
    }
  }

  return {
    playCorrect() {
      playSequence([
        { frequency: 659.25, delay: 0, duration: 0.14 },
        { frequency: 880, delay: 0.1, duration: 0.2 },
      ]);
    },
    playWrong() {
      playSequence([
        { frequency: 220, delay: 0, duration: 0.18 },
        { frequency: 174.61, delay: 0.13, duration: 0.24 },
      ]);
    },
    playReward() {
      playSequence([
        { frequency: 523.25, delay: 0, duration: 0.1 },
        { frequency: 659.25, delay: 0.07, duration: 0.12 },
        { frequency: 783.99, delay: 0.14, duration: 0.18 },
      ]);
    },
  };
}
