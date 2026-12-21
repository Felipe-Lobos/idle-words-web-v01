export type LanguageId = 'en' | 'fr' | 'es' | 'it' | 'ja' | 'pt';

export type NativeLanguageId = 'es' | 'en';

export type AlbumId =
  | 'manana'
  | 'casa'
  | 'mesa'
  | 'cocina'
  | 'viaje'
  | 'aire'
  | 'ocio'
  | 'bano'
  | 'playa'
  | 'escuela'
  | 'compras'
  | 'cuerpo';

export type Difficulty = 1 | 2 | 3;

export type Level = 0 | 1 | 2 | 3 | 4 | 5;

export type ConceptId = string;

export type DailyLimit = 5 | 10;

export type ShopAlbumId = AlbumId | 'any';

export interface LanguageWord {
  /** Forma mostrada al jugador, con artículo en las lenguas romances. */
  word: string;
  difficulty: Difficulty;
  /** Texto que se envía al TTS cuando difiere de `word` (kana en japonés). */
  ttsText?: string;
  /** Variantes adicionales aceptadas al escribir (por ejemplo, romaji sin macrones). */
  accept?: readonly string[];
}

export interface Concept {
  id: ConceptId;
  emoji: string;
  /** Las acciones muestran un ⚡ junto al emoji en la interfaz. */
  isAction: boolean;
  /** Significado en el idioma nativo del jugador. */
  meanings: Record<NativeLanguageId, string>;
  albums: readonly AlbumId[];
  words: Record<LanguageId, LanguageWord>;
}

export interface Album {
  id: AlbumId;
  names: Record<NativeLanguageId, string>;
  emoji: string;
}

export interface Progress {
  level: Level;
  /** Marca de tiempo en ms (reloj del juego) en la que la carta vuelve a estar disponible. */
  dueAt: number;
  cracked: boolean;
  golden: boolean;
  /** Aciertos consecutivos respondidos estando ya en nivel 5. */
  streakLevel5: number;
}

export interface GameStats {
  choices: number;
  packs: number;
  exchanges: number;
}

export interface GameSettings {
  sound: boolean;
}

export interface DebugState {
  /** Desfase del reloj para la herramienta de pruebas "Pasar un día". */
  timeOffsetMs: number;
}

export interface GameState {
  version: number;
  sparks: number;
  /** Idioma nativo: define la interfaz y los significados. */
  nativeLanguage: NativeLanguageId;
  /** Idioma de aprendizaje activo; nunca puede ser el nativo. */
  activeLanguage: LanguageId;
  dailyLimit: DailyLimit;
  /** Cartas nuevas obtenidas hoy en cada idioma de aprendizaje. */
  newTodayByLanguage: Record<LanguageId, number>;
  /** Fecha local (YYYY-MM-DD) a la que corresponden los contadores diarios. */
  dayKey: string;
  /** Cartas desbloqueadas en cada idioma de aprendizaje. */
  ownedByLanguage: Record<LanguageId, ConceptId[]>;
  /** Progreso por concepto e idioma; solo existe para idiomas con la carta desbloqueada. */
  progress: Record<ConceptId, Partial<Record<LanguageId, Progress>>>;
  shopAlbum: ShopAlbumId;
  /** Oferta "elige 1 de 3" pendiente en cada idioma de aprendizaje. */
  pendingOfferByLanguage: Record<LanguageId, ConceptId[] | null>;
  upgrades: {
    production: number;
    dust: number;
  };
  lastUpdate: number;
  stats: GameStats;
  settings: GameSettings;
  debug: DebugState;
}

export interface EmojiOption {
  conceptId: ConceptId;
  emoji: string;
  isAction: boolean;
}

export type Question =
  | { kind: 'onboarding' }
  | { kind: 'offer'; concepts: ConceptId[] }
  | { kind: 'countdown'; nextAt: number }
  | { kind: 'discover'; conceptId: ConceptId }
  | { kind: 'chooseWord'; conceptId: ConceptId; options: string[] }
  | { kind: 'chooseEmoji'; conceptId: ConceptId; options: EmojiOption[] }
  | { kind: 'typeWord'; conceptId: ConceptId };

export interface QuestionSession {
  question: Question;
  /** Opciones quitadas con "Quitar 2"; null si no se ha usado en esta pregunta. */
  eliminated: string[] | null;
  firstLetterUsed: boolean;
  retryUsed: boolean;
}

export interface AnswerFlags {
  repairedCrack: boolean;
  cracked: boolean;
  levelDown: boolean;
  lostGolden: boolean;
  leveledUp: boolean;
  /** El progreso ya cumple los requisitos para comprar la dorada (independiente de las chispas). */
  goldenAvailable: boolean;
}

export type AnswerResult =
  | { status: 'retry' }
  | {
      status: 'answered';
      correct: boolean;
      correctConceptId: ConceptId;
      correctWord: string;
      correctEmoji: string;
      sparksEarned: number;
      levelBefore: Level;
      levelAfter: Level;
      flags: AnswerFlags;
    };

export type FailureReason =
  | 'invalid'
  | 'pending-offer'
  | 'daily-limit'
  | 'backlog'
  | 'not-enough-sparks'
  | 'not-enough-cards'
  | 'max-level'
  | 'already-used'
  | 'not-allowed';

export type Result<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; reason: FailureReason };

export type UpgradeKind = 'production' | 'dust';
