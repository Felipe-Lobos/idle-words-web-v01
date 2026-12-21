import { ALL_CONCEPTS, albumConceptIds, getConcept } from '../data/concepts';
import { isGoldenEligible } from './cards';
import { CONFIG } from './config';
import { dustFactor } from './economy';
import { defaultRng, sample, shuffle, type Rng } from './rng';
import { advanceTo, grantConcept } from './state';
import type {
  AlbumId,
  AnswerFlags,
  AnswerResult,
  Concept,
  ConceptId,
  EmojiOption,
  GameState,
  LanguageId,
  Level,
  Progress,
  Question,
  QuestionSession,
  Result,
} from './types';

/** Artículos iniciales que se aceptan (y se ignoran) al escribir, por idioma. */
const ARTICLES: Record<LanguageId, readonly string[]> = {
  en: ['the', 'an', 'a'],
  fr: ['les', "l'", 'le', 'la'],
  es: ['los', 'las', 'el', 'la', 'un', 'una'],
  it: ['gli', 'il', 'lo', "l'", 'la', 'i', 'le'],
  pt: ['os', 'as', 'o', 'a', 'um', 'uma'],
  ja: [],
};

/**
 * Quita el artículo inicial del idioma indicado sin modificar tildes ni mayúsculas.
 * Los artículos con apóstrofo (l', l'acqua, l'école) se quitan pegados a la palabra.
 */
export function stripLeadingArticle(text: string, language: LanguageId = 'fr'): string {
  let result = text.trim().toLowerCase().replace(/’/g, "'");
  for (const article of ARTICLES[language]) {
    if (!result.startsWith(article)) {
      continue;
    }
    const rest = result.slice(article.length);
    if (article.endsWith("'") || rest === '' || rest.startsWith(' ')) {
      result = rest.trim();
      break;
    }
  }
  return result;
}

function foldCharacters(text: string): string {
  return text
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza una respuesta escrita: minúsculas, sin tildes, sin artículo inicial,
 * espacios colapsados y ligaduras francesas (œ → oe). Los macrones japoneses
 * (tō, shawā) también se pliegan a la vocal base.
 */
export function normalizeAnswer(text: string, language: LanguageId = 'fr'): string {
  return foldCharacters(stripLeadingArticle(text, language)).replace(/\s+/g, ' ').trim();
}

/** Formas aceptadas de una palabra: la mostrada y sus variantes. */
export function acceptedForms(concept: Concept, language: LanguageId): string[] {
  const entry = concept.words[language];
  return [entry.word, ...(entry.accept ?? [])];
}

/** Distancia de Levenshtein (sustitución, inserción o supresión = 1). */
export function levenshtein(a: string, b: string): number {
  const s = Array.from(a);
  const t = Array.from(b);
  let previous = Array.from({ length: t.length + 1 }, (_, index) => index);
  for (let i = 1; i <= s.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= t.length; j += 1) {
      const substitution = previous[j - 1]! + (s[i - 1] === t[j - 1] ? 0 : 1);
      const deletion = previous[j]! + 1;
      const insertion = current[j - 1]! + 1;
      current[j] = Math.min(substitution, deletion, insertion);
    }
    previous = current;
  }
  return previous[t.length]!;
}

function questionForLevel(
  state: GameState,
  conceptId: ConceptId,
  progress: Progress,
  rng: Rng,
): Question {
  const concept = getConcept(conceptId);
  const language = state.activeLanguage;

  if (progress.level === 0) {
    return { kind: 'discover', conceptId };
  }
  if (progress.level === 1) {
    const targetWord = concept.words[language].word;
    const pool = ALL_CONCEPTS.filter(
      (item) => item.id !== conceptId && item.words[language].word !== targetWord,
    ).map((item) => item.words[language].word);
    const distractors = sample(pool, CONFIG.question.optionCount - 1, rng);
    return { kind: 'chooseWord', conceptId, options: shuffle([targetWord, ...distractors], rng) };
  }
  if (progress.level === 2) {
    const pool = ALL_CONCEPTS.filter(
      (item) => item.id !== conceptId && item.emoji !== concept.emoji,
    );
    const distractors = sample(pool, CONFIG.question.optionCount - 1, rng);
    const options: EmojiOption[] = shuffle([concept, ...distractors], rng).map((item) => ({
      conceptId: item.id,
      emoji: item.emoji,
      isAction: item.isAction,
    }));
    return { kind: 'chooseEmoji', conceptId, options };
  }
  return { kind: 'typeWord', conceptId };
}

/**
 * Construye la siguiente pregunta sin mutar el estado.
 * Prioridad entre cartas disponibles: agrietadas > con polvo > nuevas > resto;
 * a igual prioridad, la que lleva más tiempo esperando (dueAt más antiguo).
 */
export function getQuestion(state: GameState, now: number, rng: Rng = defaultRng): Question {
  const language = state.activeLanguage;
  const pendingOffer = state.pendingOfferByLanguage[language];
  if (pendingOffer) {
    return { kind: 'offer', concepts: [...pendingOffer] };
  }
  const owned = state.ownedByLanguage[language];
  if (owned.length === 0) {
    return { kind: 'onboarding' };
  }

  let chosen: { id: ConceptId; progress: Progress; priority: number } | null = null;
  let nextAt = Number.POSITIVE_INFINITY;

  for (const conceptId of owned) {
    const progress = state.progress[conceptId]?.[language];
    if (!progress) {
      continue;
    }
    nextAt = Math.min(nextAt, progress.dueAt);
    if (progress.dueAt > now) {
      continue;
    }

    let priority: number;
    if (progress.cracked) {
      priority = 0;
    } else if (progress.level >= 1 && dustFactor(state, progress, now) < 1) {
      priority = 1;
    } else if (progress.level === 0) {
      priority = 2;
    } else {
      priority = 3;
    }

    if (
      !chosen ||
      priority < chosen.priority ||
      (priority === chosen.priority && progress.dueAt < chosen.progress.dueAt) ||
      (priority === chosen.priority &&
        progress.dueAt === chosen.progress.dueAt &&
        conceptId < chosen.id)
    ) {
      chosen = { id: conceptId, progress, priority };
    }
  }

  if (!chosen) {
    return { kind: 'countdown', nextAt };
  }
  return questionForLevel(state, chosen.id, chosen.progress, rng);
}

export function startQuestion(state: GameState, now: number, rng: Rng = defaultRng): QuestionSession {
  return {
    question: getQuestion(state, now, rng),
    eliminated: null,
    firstLetterUsed: false,
    retryUsed: false,
  };
}

/** Empieza la partida en un idioma: recibe 3 cartas del álbum elegido. No cuenta para el límite diario. */
export function startWithAlbum(
  state: GameState,
  albumId: AlbumId,
  now: number,
  rng: Rng = defaultRng,
): ConceptId[] {
  advanceTo(state, now);
  const language = state.activeLanguage;
  if (state.ownedByLanguage[language].length > 0) {
    throw new Error('Onboarding already completed for this language');
  }
  const albumConcepts = albumConceptIds(albumId);
  const initialIds = sample(albumConcepts, CONFIG.initial.startingCards, rng);
  for (const conceptId of initialIds) {
    grantConcept(state, conceptId, now, language);
  }
  return initialIds;
}

/** Botón "Entendido" de una palabra nueva: pasa a nivel 1 y vuelve a los 3 segundos. */
export function acknowledgeDiscover(
  state: GameState,
  session: QuestionSession,
  now: number,
): void {
  const question = session.question;
  if (question.kind !== 'discover') {
    throw new Error(`acknowledgeDiscover: expected discover question, got ${question.kind}`);
  }
  advanceTo(state, now);
  const progress = state.progress[question.conceptId]?.[state.activeLanguage];
  if (!progress) {
    throw new Error(`Unknown owned concept: ${question.conceptId}`);
  }
  if (progress.level !== 0) {
    return;
  }
  progress.level = 1;
  progress.dueAt = now + CONFIG.waits.afterDiscoverMs;
  progress.cracked = false;
  progress.golden = false;
  progress.streakLevel5 = 0;
}

function isCorrectResponse(
  state: GameState,
  question: Extract<Question, { kind: 'chooseWord' | 'chooseEmoji' | 'typeWord' }>,
  response: string,
): boolean {
  if (question.kind === 'chooseWord') {
    return response === getConcept(question.conceptId).words[state.activeLanguage].word;
  }
  if (question.kind === 'chooseEmoji') {
    return response === question.conceptId;
  }
  const language = state.activeLanguage;
  const forms = acceptedForms(getConcept(question.conceptId), language).map((form) =>
    normalizeAnswer(form, language),
  );
  const input = normalizeAnswer(response, language);
  return forms.includes(input);
}

function emptyFlags(): AnswerFlags {
  return {
    repairedCrack: false,
    cracked: false,
    levelDown: false,
    lostGolden: false,
    leveledUp: false,
    goldenAvailable: false,
  };
}

/** Resuelve la respuesta de una pregunta de niveles 1 a 5. */
export function submitAnswer(
  state: GameState,
  session: QuestionSession,
  response: string,
  now: number,
): AnswerResult {
  const question = session.question;
  if (
    question.kind !== 'chooseWord' &&
    question.kind !== 'chooseEmoji' &&
    question.kind !== 'typeWord'
  ) {
    throw new Error(`submitAnswer: question of kind ${question.kind} cannot be answered`);
  }

  advanceTo(state, now);
  const language = state.activeLanguage;
  const concept = getConcept(question.conceptId);
  const progress = state.progress[question.conceptId]?.[language];
  if (!progress) {
    throw new Error(`Unknown owned concept: ${question.conceptId}`);
  }

  const correct = isCorrectResponse(state, question, response);
  const correctWord = concept.words[language].word;
  const levelBefore = progress.level;
  const flags = emptyFlags();

  if (!correct && question.kind === 'typeWord' && !session.retryUsed) {
    const target = normalizeAnswer(correctWord, language);
    const input = normalizeAnswer(response, language);
    const distance = Math.min(
      ...acceptedForms(concept, language).map((form) =>
        levenshtein(input, normalizeAnswer(form, language)),
      ),
    );
    if (
      target.length >= CONFIG.typing.minLengthForRetry &&
      distance > 0 &&
      distance <= CONFIG.typing.retryMaxDistance
    ) {
      session.retryUsed = true;
      return { status: 'retry' };
    }
  }

  if (correct) {
    const baseReward = CONFIG.rewards.byPreviousLevel[levelBefore] ?? 0;
    const difficulty = concept.words[language].difficulty;
    const sparksEarned = Math.round(baseReward * CONFIG.difficultyMultipliers[difficulty]);
    state.sparks += sparksEarned;

    if (progress.cracked) {
      progress.cracked = false;
      flags.repairedCrack = true;
    }

    if (progress.golden) {
      progress.dueAt = now + CONFIG.golden.waitMs;
    } else {
      const newLevel = Math.min(CONFIG.question.maxLevel, levelBefore + 1) as Level;
      progress.level = newLevel;
      flags.leveledUp = newLevel > levelBefore;
      if (newLevel === 5) {
        if (levelBefore < 5) {
          progress.streakLevel5 = 0;
          progress.dueAt = now + CONFIG.waits.firstLevel5Ms;
        } else {
          progress.streakLevel5 += 1;
          progress.dueAt =
            now + (CONFIG.waits.level5ByStreak[progress.streakLevel5] ?? CONFIG.waits.level5MaxMs);
        }
      } else {
        progress.dueAt = now + CONFIG.waits.byReachedLevel[newLevel]!;
      }
    }

    flags.goldenAvailable = isGoldenEligible(state, question.conceptId);
    return {
      status: 'answered',
      correct: true,
      correctConceptId: question.conceptId,
      correctWord,
      correctEmoji: concept.emoji,
      sparksEarned,
      levelBefore,
      levelAfter: progress.level,
      flags,
    };
  }

  // Fallo: siempre vuelve a los 20 segundos y reinicia la racha de nivel 5.
  progress.dueAt = now + CONFIG.waits.afterFailMs;
  progress.streakLevel5 = 0;
  if (levelBefore >= 2) {
    if (progress.golden) {
      progress.golden = false;
      flags.lostGolden = true;
    }
    if (!progress.cracked) {
      progress.cracked = true;
      flags.cracked = true;
    } else {
      progress.level = (levelBefore - 1) as Level;
      progress.cracked = false;
      flags.levelDown = true;
    }
  }

  return {
    status: 'answered',
    correct: false,
    correctConceptId: question.conceptId,
    correctWord,
    correctEmoji: concept.emoji,
    sparksEarned: 0,
    levelBefore,
    levelAfter: progress.level,
    flags,
  };
}

/** Pista "Quitar 2": elimina 2 opciones incorrectas en niveles 1 y 2, una vez por pregunta. */
export function useEliminateOptions(
  state: GameState,
  session: QuestionSession,
  now: number,
  rng: Rng = defaultRng,
): Result<{ removed: string[] }> {
  const question = session.question;
  if (question.kind !== 'chooseWord' && question.kind !== 'chooseEmoji') {
    return { ok: false, reason: 'not-allowed' };
  }
  if (session.eliminated !== null) {
    return { ok: false, reason: 'already-used' };
  }
  advanceTo(state, now);
  if (state.sparks < CONFIG.hints.eliminateCost) {
    return { ok: false, reason: 'not-enough-sparks' };
  }

  const concept = getConcept(question.conceptId);
  const wrongValues =
    question.kind === 'chooseWord'
      ? question.options.filter((option) => option !== concept.words[state.activeLanguage].word)
      : question.options.map((option) => option.conceptId).filter((id) => id !== question.conceptId);
  const keepCount = wrongValues.length - CONFIG.question.eliminatedCount;
  if (keepCount < 0) {
    return { ok: false, reason: 'not-allowed' };
  }
  const kept = sample(wrongValues, keepCount, rng);
  const removed = wrongValues.filter((value) => !kept.includes(value));
  state.sparks -= CONFIG.hints.eliminateCost;
  session.eliminated = removed;
  return { ok: true, removed };
}

/** Pista "Primera letra": muestra la primera letra (sin artículo) en niveles 3 a 5, una vez por pregunta. */
export function useFirstLetter(
  state: GameState,
  session: QuestionSession,
  now: number,
): Result<{ letter: string }> {
  const question = session.question;
  if (question.kind !== 'typeWord') {
    return { ok: false, reason: 'not-allowed' };
  }
  if (session.firstLetterUsed) {
    return { ok: false, reason: 'already-used' };
  }
  advanceTo(state, now);
  if (state.sparks < CONFIG.hints.firstLetterCost) {
    return { ok: false, reason: 'not-enough-sparks' };
  }
  const language = state.activeLanguage;
  const word = stripLeadingArticle(getConcept(question.conceptId).words[language].word, language);
  const letter = Array.from(word)[0] ?? '';
  state.sparks -= CONFIG.hints.firstLetterCost;
  session.firstLetterUsed = true;
  return { ok: true, letter };
}
