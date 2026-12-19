/**
 * Pronunciación con la síntesis de voz del navegador (Web Speech API).
 * No usa archivos ni servicios externos; si el navegador no la soporta, calla.
 */
export interface SpeechPlayer {
  isSupported(): boolean;
  speak(text: string, lang: string): void;
}

function findVoice(
  synth: SpeechSynthesis,
  lang: string,
): SpeechSynthesisVoice | null {
  const target = lang.toLowerCase();
  const prefix = target.split('-')[0] ?? target;
  const voices = synth.getVoices();
  return (
    voices.find((voice) => voice.lang.toLowerCase() === target) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith(`${prefix}-`)) ??
    voices.find((voice) => voice.lang.toLowerCase() === prefix) ??
    null
  );
}

export function createBrowserSpeech(): SpeechPlayer {
  function supported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.speechSynthesis !== 'undefined' &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  return {
    isSupported: supported,
    speak(text, lang) {
      if (!supported()) {
        return;
      }
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = 0.9;
        utterance.pitch = 1;
        const voice = findVoice(synth, lang);
        if (voice) {
          utterance.voice = voice;
        }
        synth.speak(utterance);
      } catch {
        // La pronunciación es un extra: cualquier fallo del navegador se ignora.
      }
    },
  };
}
