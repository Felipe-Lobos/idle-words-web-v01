import type { LanguageId, NativeLanguageId } from '../game/types';

export interface LearningLanguage {
  id: LanguageId;
  /** Nombre en el idioma nativo del jugador. */
  names: Record<NativeLanguageId, string>;
  nativeName: string;
  /** Código BCP-47 preferido para el TTS del navegador. */
  speechLang: string;
}

export const LEARNING_LANGUAGES: readonly LearningLanguage[] = [
  {
    id: 'en',
    names: { es: 'Inglés', en: 'English' },
    nativeName: 'English',
    speechLang: 'en-US',
  },
  {
    id: 'fr',
    names: { es: 'Francés', en: 'French' },
    nativeName: 'Français',
    speechLang: 'fr-FR',
  },
  {
    id: 'es',
    names: { es: 'Español', en: 'Spanish' },
    nativeName: 'Español',
    speechLang: 'es-MX',
  },
  {
    id: 'it',
    names: { es: 'Italiano', en: 'Italian' },
    nativeName: 'Italiano',
    speechLang: 'it-IT',
  },
  {
    id: 'ja',
    names: { es: 'Japonés (romaji)', en: 'Japanese (romaji)' },
    nativeName: '日本語',
    speechLang: 'ja-JP',
  },
  {
    id: 'pt',
    names: { es: 'Portugués', en: 'Portuguese' },
    nativeName: 'Português',
    speechLang: 'pt-BR',
  },
];

export const LEARNING_LANGUAGE_IDS: readonly LanguageId[] = LEARNING_LANGUAGES.map(
  (language) => language.id,
);

export const NATIVE_LANGUAGE_IDS: readonly NativeLanguageId[] = ['es', 'en'];

export const NATIVE_LANGUAGE_NAMES: Record<NativeLanguageId, string> = {
  es: 'Español',
  en: 'English',
};

export function isLanguageId(value: unknown): value is LanguageId {
  return (
    value === 'en' ||
    value === 'fr' ||
    value === 'es' ||
    value === 'it' ||
    value === 'ja' ||
    value === 'pt'
  );
}

export function isNativeLanguageId(value: unknown): value is NativeLanguageId {
  return value === 'es' || value === 'en';
}

/** Idioma de aprendizaje por defecto cuando el nativo es `native`. */
export function defaultLearningLanguage(native: NativeLanguageId): LanguageId {
  return native === 'es' ? 'en' : 'es';
}

export function getLanguage(id: LanguageId): LearningLanguage {
  const language = LEARNING_LANGUAGES.find((item) => item.id === id);
  if (!language) {
    throw new Error(`Unknown language: ${id}`);
  }
  return language;
}

/** Nombre del idioma de aprendizaje en el idioma nativo del jugador. */
export function languageName(language: LearningLanguage, native: NativeLanguageId): string {
  return language.names[native];
}
