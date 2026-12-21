import { describe, expect, it } from 'vitest';
import { ALL_CONCEPTS, albumConceptIds, getConcept } from '../data/concepts';
import { buyGolden, canBuyGolden, isGoldenEligible } from './cards';
import { CONFIG } from './config';
import { dustFactor } from './economy';
import {
  acknowledgeDiscover,
  getQuestion,
  levenshtein,
  normalizeAnswer,
  startQuestion,
  startWithAlbum,
  submitAnswer,
  useEliminateOptions,
  useFirstLetter,
} from './review';
import { mulberry32 } from './rng';
import { ownedIn, setActiveLanguage } from './state';
import type { GameState, Level, Question, QuestionSession } from './types';
import { makeState, MIN, own, progressOf, SEC, setCard, T0 } from './testHelpers';

type QuizQuestion = Extract<Question, { kind: 'chooseWord' | 'chooseEmoji' | 'typeWord' }>;

function startQuiz(state: GameState, now: number, seed?: number) {
  const session = startQuestion(state, now, seed === undefined ? undefined : mulberry32(seed));
  const question = session.question;
  if (
    question.kind !== 'chooseWord' &&
    question.kind !== 'chooseEmoji' &&
    question.kind !== 'typeWord'
  ) {
    throw new Error(`Expected quiz question, got ${question.kind}`);
  }
  return { session, question };
}

function correctResponse(state: GameState, question: QuizQuestion): string {
  if (question.kind === 'chooseWord') {
    return getConcept(question.conceptId).words[state.activeLanguage].word;
  }
  if (question.kind === 'chooseEmoji') {
    return question.conceptId;
  }
  return getConcept(question.conceptId).words[state.activeLanguage].word;
}

function wrongResponse(state: GameState, question: QuizQuestion): string {
  if (question.kind === 'chooseWord') {
    return question.options.find((option) => option !== correctResponse(state, question))!;
  }
  if (question.kind === 'chooseEmoji') {
    return question.options.find((option) => option.conceptId !== question.conceptId)!.conceptId;
  }
  return 'zzzzzz';
}

function answerCorrect(state: GameState, now: number, seed = 1) {
  const { session, question } = startQuiz(state, now, seed);
  return submitAnswer(state, session, correctResponse(state, question), now);
}

function answerWrong(state: GameState, now: number, seed = 1) {
  const { session, question } = startQuiz(state, now, seed);
  return submitAnswer(state, session, wrongResponse(state, question), now);
}

describe('inicio y descubrimiento', () => {
  it('sin cartas la pregunta es el onboarding', () => {
    const state = makeState();
    expect(getQuestion(state, T0)).toEqual({ kind: 'onboarding' });
  });

  it('startWithAlbum entrega 3 cartas del álbum solo en el idioma activo, en nivel 0 y sin contar para el límite diario', () => {
    const state = makeState();
    const ids = startWithAlbum(state, 'mesa', T0, mulberry32(7));
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    const albumIds = albumConceptIds('mesa');
    for (const id of ids) {
      expect(albumIds).toContain(id);
      expect(progressOf(state, id, 'en')).toMatchObject({ level: 0, dueAt: T0, cracked: false, golden: false });
      expect(state.progress[id]?.fr).toBeUndefined();
    }
    expect(ownedIn(state)).toHaveLength(3);
    expect(ownedIn(state, 'fr')).toHaveLength(0);
    expect(state.newTodayByLanguage.en).toBe(0);
    expect(state.sparks).toBe(0);
    expect(() => startWithAlbum(state, 'mesa', T0)).toThrow();

    // Otro idioma de aprendizaje empieza con su propio onboarding y su propio álbum.
    setActiveLanguage(state, 'fr');
    expect(getQuestion(state, T0)).toEqual({ kind: 'onboarding' });
    const frIds = startWithAlbum(state, 'casa', T0, mulberry32(8));
    expect(frIds).toHaveLength(3);
    expect(ownedIn(state, 'fr')).toHaveLength(3);
    expect(ownedIn(state, 'en')).toEqual(ids);
    expect(state.newTodayByLanguage.fr).toBe(0);
  });

  it('palabra nueva: "Entendido" pasa a nivel 1 y vuelve a los 3 segundos', () => {
    const state = makeState();
    own(state, 'cama');
    const question = getQuestion(state, T0);
    expect(question).toEqual({ kind: 'discover', conceptId: 'cama' });
    const session: QuestionSession = {
      question,
      eliminated: null,
      firstLetterUsed: false,
      retryUsed: false,
    };
    acknowledgeDiscover(state, session, T0);
    const progress = progressOf(state, 'cama');
    expect(progress.level).toBe(1);
    expect(progress.dueAt).toBe(T0 + 3_000);
    expect(state.sparks).toBe(0);

    expect(getQuestion(state, T0 + 2_999)).toEqual({ kind: 'countdown', nextAt: T0 + 3_000 });
    expect(getQuestion(state, T0 + 3_000).kind).toBe('chooseWord');
  });

  it('sin cartas disponibles muestra cuenta regresiva a la próxima', () => {
    const state = makeState();
    own(state, 'cama');
    own(state, 'puerta');
    setCard(state, 'cama', { level: 2, dueAt: T0 + 5_000 });
    setCard(state, 'puerta', { level: 2, dueAt: T0 + 2_000 });
    expect(getQuestion(state, T0)).toEqual({ kind: 'countdown', nextAt: T0 + 2_000 });
  });
});

describe('selección de pregunta', () => {
  it('prioriza agrietadas > con polvo > nuevas > resto, y a igual prioridad la más antigua', () => {
    const state = makeState();
    own(state, 'cama'); // agrietada
    own(state, 'puerta'); // con polvo
    own(state, 'silla'); // nueva
    own(state, 'libro'); // normal, dueAt más antiguo
    own(state, 'pan'); // normal, dueAt más reciente
    setCard(state, 'cama', { level: 3, cracked: true, dueAt: T0 - 5_000 });
    setCard(state, 'puerta', { level: 2, dueAt: T0 - 40_000 });
    setCard(state, 'silla', { level: 0, dueAt: T0 });
    setCard(state, 'libro', { level: 2, dueAt: T0 - 5_000 });
    setCard(state, 'pan', { level: 2, dueAt: T0 - 1_000 });

    expect(dustFactor(state, progressOf(state, 'puerta'), T0)).toBeLessThan(1);
    expect(getQuestion(state, T0)).toMatchObject({ kind: 'typeWord', conceptId: 'cama' });

    setCard(state, 'cama', { dueAt: T0 + MIN });
    expect(getQuestion(state, T0)).toMatchObject({ conceptId: 'puerta' });

    setCard(state, 'puerta', { dueAt: T0 + MIN });
    expect(getQuestion(state, T0)).toMatchObject({ kind: 'discover', conceptId: 'silla' });

    setCard(state, 'silla', { dueAt: T0 + MIN });
    expect(getQuestion(state, T0)).toMatchObject({ conceptId: 'libro' });

    setCard(state, 'libro', { dueAt: T0 + MIN });
    expect(getQuestion(state, T0)).toMatchObject({ conceptId: 'pan' });
  });

  it('una oferta pendiente tiene prioridad sobre cualquier pregunta', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 1, dueAt: T0 - SEC });
    state.pendingOfferByLanguage.en = ['perro', 'gato', 'vaca'];
    expect(getQuestion(state, T0)).toEqual({ kind: 'offer', concepts: ['perro', 'gato', 'vaca'] });
  });
});

describe('tipos de ejercicio y opciones', () => {
  it('nivel 1: elegir la palabra entre 4 opciones distintas con la correcta', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 1, dueAt: T0 });
    const { question } = startQuiz(state, T0, 42);
    expect(question.kind).toBe('chooseWord');
    if (question.kind !== 'chooseWord') return;
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options).size).toBe(4);
    expect(question.options).toContain('bed');
    const allWords = new Set(ALL_CONCEPTS.map((item) => item.words.en.word));
    for (const option of question.options) {
      expect(allWords.has(option)).toBe(true);
    }
  });

  it('nivel 2: elegir el emoji entre 4 opciones sin emojis repetidos', () => {
    const state = makeState();
    own(state, 'reloj');
    setCard(state, 'reloj', { level: 2, dueAt: T0 });
    const { question } = startQuiz(state, T0, 9);
    expect(question.kind).toBe('chooseEmoji');
    if (question.kind !== 'chooseEmoji') return;
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options.map((option) => option.conceptId)).size).toBe(4);
    expect(new Set(question.options.map((option) => option.emoji)).size).toBe(4);
    expect(question.options.map((option) => option.conceptId)).toContain('reloj');
    expect(question.options.find((option) => option.conceptId === 'reloj')?.emoji).toBe('🕐');
  });

  it('las opciones de emoji marcan las acciones', () => {
    const state = makeState();
    own(state, 'comer');
    setCard(state, 'comer', { level: 2, dueAt: T0 });
    const { question } = startQuiz(state, T0, 3);
    if (question.kind !== 'chooseEmoji') throw new Error('expected chooseEmoji');
    expect(question.options.find((option) => option.conceptId === 'comer')).toMatchObject({
      emoji: '🍽️',
      isAction: true,
    });
  });

  it('niveles 3 a 5: escribir la palabra', () => {
    for (const level of [3, 4, 5] as Level[]) {
      const state = makeState();
      own(state, 'cama');
      setCard(state, 'cama', { level, dueAt: T0 });
      expect(getQuestion(state, T0)).toEqual({ kind: 'typeWord', conceptId: 'cama' });
    }
  });

  it('las opciones son deterministas con la misma semilla', () => {
    const getOptions = () => {
      const state = makeState();
      own(state, 'cama');
      setCard(state, 'cama', { level: 1, dueAt: T0 });
      const q = getQuestion(state, T0, mulberry32(123));
      return q.kind === 'chooseWord' ? q.options : [];
    };
    expect(getOptions()).toEqual(getOptions());
  });
});

describe('aciertos, premios y esperas', () => {
  it('premia según nivel previo y dificultad, redondeando al entero', () => {
    const cases: Array<{ id: string; level: Level; expected: number }> = [
      { id: 'cama', level: 1, expected: 5 }, // 5 × 1
      { id: 'ducha', level: 1, expected: 8 }, // 5 × 1,5 = 7,5 → 8
      { id: 'cepillo_dientes', level: 1, expected: 10 }, // 5 × 2
      { id: 'cama', level: 2, expected: 8 }, // 8 × 1
      { id: 'cama', level: 3, expected: 12 }, // 12 × 1
      { id: 'reloj', level: 3, expected: 18 }, // 12 × 1,5
      { id: 'reloj', level: 5, expected: 18 }, // 12 × 1,5
    ];
    for (const testCase of cases) {
      const state = makeState();
      own(state, testCase.id);
      setCard(state, testCase.id, { level: testCase.level, dueAt: T0 });
      const result = answerCorrect(state, T0);
      expect(result.status, testCase.id).toBe('answered');
      if (result.status !== 'answered') continue;
      expect(result.correct).toBe(true);
      expect(result.sparksEarned, `${testCase.id} nivel ${testCase.level}`).toBe(testCase.expected);
      expect(state.sparks).toBe(testCase.expected);
    }
  });

  it('programa las esperas: 10 s, 20 s, 40 s, 1 min, 3 min, 7 min y 15 min', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 1, dueAt: T0 });

    let now = T0;
    const steps: Array<{ level: Level; waitMs: number; streak?: number; golden?: boolean }> = [
      { level: 2, waitMs: 10_000 },
      { level: 3, waitMs: 20_000 },
      { level: 4, waitMs: 40_000 },
      { level: 5, waitMs: 60_000, streak: 0, golden: false },
      { level: 5, waitMs: 3 * MIN, streak: 1, golden: false },
      { level: 5, waitMs: 7 * MIN, streak: 2, golden: true },
      { level: 5, waitMs: 15 * MIN, streak: 3, golden: true },
      { level: 5, waitMs: 15 * MIN, streak: 4, golden: true },
    ];

    for (const step of steps) {
      const result = answerCorrect(state, now);
      expect(result.status).toBe('answered');
      if (result.status !== 'answered') continue;
      const progress = progressOf(state, 'cama');
      expect(progress.level, `nivel tras ${step.level}`).toBe(step.level);
      expect(progress.dueAt - now, `espera nivel ${step.level}`).toBe(step.waitMs);
      if (step.streak !== undefined) {
        expect(progress.streakLevel5).toBe(step.streak);
      }
      if (step.golden !== undefined) {
        expect(result.flags.goldenAvailable).toBe(step.golden);
      }
      now = progress.dueAt;
    }
    expect(progressOf(state, 'cama').streakLevel5).toBe(4);
  });
});

describe('fallos, grietas y bajada de nivel', () => {
  it('fallar en nivel 1 solo retrasa 20 s', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 1, dueAt: T0 });
    const result = answerWrong(state, T0);
    expect(result.status).toBe('answered');
    if (result.status !== 'answered') return;
    expect(result.correct).toBe(false);
    expect(result.sparksEarned).toBe(0);
    expect(result.levelBefore).toBe(1);
    expect(result.levelAfter).toBe(1);
    const progress = progressOf(state, 'cama');
    expect(progress).toMatchObject({ level: 1, cracked: false, dueAt: T0 + 20_000, streakLevel5: 0 });
    expect(state.sparks).toBe(0);
  });

  it('primer fallo en nivel ≥ 2 deja la carta agrietada sin bajar nivel', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 2, dueAt: T0 });
    const result = answerWrong(state, T0);
    if (result.status !== 'answered') throw new Error('expected answered');
    expect(result.correct).toBe(false);
    expect(result.flags.cracked).toBe(true);
    expect(result.levelAfter).toBe(2);
    expect(progressOf(state, 'cama')).toMatchObject({
      level: 2,
      cracked: true,
      dueAt: T0 + 20_000,
    });
  });

  it('fallar estando agrietada baja un nivel, limpia la grieta y reinicia la racha', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 2, dueAt: T0 });
    answerWrong(state, T0);
    const second = answerWrong(state, T0 + 20_000);
    if (second.status !== 'answered') throw new Error('expected answered');
    expect(second.flags.levelDown).toBe(true);
    expect(second.levelBefore).toBe(2);
    expect(second.levelAfter).toBe(1);
    expect(progressOf(state, 'cama')).toMatchObject({
      level: 1,
      cracked: false,
      dueAt: T0 + 40_000,
      streakLevel5: 0,
    });
  });

  it('acertar en una carta agrietada la repara y la sube de nivel', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 2, cracked: true, dueAt: T0 });
    const result = answerCorrect(state, T0);
    if (result.status !== 'answered') throw new Error('expected answered');
    expect(result.correct).toBe(true);
    expect(result.flags.repairedCrack).toBe(true);
    expect(progressOf(state, 'cama')).toMatchObject({
      level: 3,
      cracked: false,
      dueAt: T0 + 20_000,
    });
  });

  it('un fallo en nivel 5 reinicia la racha de aciertos consecutivos', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, dueAt: T0, streakLevel5: 1 });
    answerWrong(state, T0);
    let progress = progressOf(state, 'cama');
    expect(progress.streakLevel5).toBe(0);
    expect(progress.cracked).toBe(true);
    expect(progress.level).toBe(5);

    const repaired = answerCorrect(state, T0 + 20_000);
    if (repaired.status !== 'answered') throw new Error('expected answered');
    expect(repaired.flags.repairedCrack).toBe(true);
    expect(repaired.flags.goldenAvailable).toBe(false);
    progress = progressOf(state, 'cama');
    expect(progress.level).toBe(5);
    expect(progress.streakLevel5).toBe(1);
    expect(progress.dueAt).toBe(T0 + 20_000 + 3 * MIN);

    const second = answerCorrect(state, progress.dueAt);
    if (second.status !== 'answered') throw new Error('expected answered');
    expect(second.flags.goldenAvailable).toBe(true);
    expect(progressOf(state, 'cama').streakLevel5).toBe(2);
  });
});

describe('palabra dorada', () => {
  it('solo se puede comprar en nivel 5 con 2 aciertos consecutivos y chispas suficientes', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, dueAt: T0, streakLevel5: 1 });
    state.sparks = 500;
    expect(isGoldenEligible(state, 'cama')).toBe(false);
    expect(canBuyGolden(state, 'cama')).toEqual({ ok: false, reason: 'not-allowed' });

    setCard(state, 'cama', { streakLevel5: 2 });
    expect(isGoldenEligible(state, 'cama')).toBe(true);
    state.sparks = 100;
    expect(canBuyGolden(state, 'cama')).toEqual({ ok: false, reason: 'not-enough-sparks' });

    state.sparks = 500;
    expect(buyGolden(state, 'cama', T0)).toEqual({ ok: true, cost: 200 });
    const progress = progressOf(state, 'cama');
    expect(progress.golden).toBe(true);
    expect(progress.dueAt).toBe(T0 + 30 * MIN);
    expect(state.sparks).toBe(300);
    expect(buyGolden(state, 'cama', T0)).toEqual({ ok: false, reason: 'not-allowed' });
  });

  it('las cartas doradas no tienen polvo', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, golden: true, dueAt: T0 - 10 * MIN });
    expect(dustFactor(state, progressOf(state, 'cama'), T0)).toBe(1);
    setCard(state, 'cama', { golden: false });
    expect(dustFactor(state, progressOf(state, 'cama'), T0)).toBe(CONFIG.dust.minFactor);
  });

  it('acertar una dorada mantiene la dorada y espera 30 minutos', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, golden: true, streakLevel5: 2, dueAt: T0 });
    state.sparks = 0;
    const result = answerCorrect(state, T0);
    if (result.status !== 'answered') throw new Error('expected answered');
    expect(result.sparksEarned).toBe(12);
    expect(result.flags.goldenAvailable).toBe(false);
    expect(progressOf(state, 'cama')).toMatchObject({
      golden: true,
      level: 5,
      dueAt: T0 + 30 * MIN,
    });
  });

  it('fallar una dorada quita la dorada y la agrieta; el segundo fallo baja el nivel', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 5, golden: true, streakLevel5: 2, dueAt: T0 });
    const first = answerWrong(state, T0);
    if (first.status !== 'answered') throw new Error('expected answered');
    expect(first.flags.lostGolden).toBe(true);
    expect(first.flags.cracked).toBe(true);
    expect(first.levelAfter).toBe(5);
    expect(progressOf(state, 'cama')).toMatchObject({
      level: 5,
      golden: false,
      cracked: true,
      streakLevel5: 0,
      dueAt: T0 + 20_000,
    });

    const second = answerWrong(state, T0 + 20_000);
    if (second.status !== 'answered') throw new Error('expected answered');
    expect(second.flags.levelDown).toBe(true);
    expect(second.levelAfter).toBe(4);
    expect(progressOf(state, 'cama')).toMatchObject({ level: 4, cracked: false, golden: false });
    expect(isGoldenEligible(state, 'cama')).toBe(false);
  });
});

describe('respuesta escrita', () => {
  it('normaliza mayúsculas, tildes, artículos, apóstrofos, espacios y ligaduras', () => {
    expect(normalizeAnswer('  WATER  ')).toBe('water');
    expect(normalizeAnswer('Wáter')).toBe('water');
    expect(normalizeAnswer('L’Hôtel')).toBe('hotel');
    expect(normalizeAnswer('la brosse à dents')).toBe('brosse a dents');
    expect(normalizeAnswer("l' horloge")).toBe('horloge');
    expect(normalizeAnswer('les toilettes')).toBe('toilettes');
    expect(normalizeAnswer('LE LIT')).toBe('lit');
    expect(normalizeAnswer("l'œuf")).toBe('oeuf');
    expect(normalizeAnswer('œuf')).toBe('oeuf');
    expect(normalizeAnswer('café')).toBe('cafe');
    expect(normalizeAnswer('  la   porte ')).toBe('porte');
  });

  it('quita artículos según el idioma sin confundir palabras que empiezan igual', () => {
    expect(normalizeAnswer('el agua', 'es')).toBe('agua');
    expect(normalizeAnswer('LA ESCUELA', 'es')).toBe('escuela');
    expect(normalizeAnswer('una manzana', 'es')).toBe('manzana');
    expect(normalizeAnswer('los deberes', 'es')).toBe('deberes');

    expect(normalizeAnswer('il libro', 'it')).toBe('libro');
    expect(normalizeAnswer("l'acqua", 'it')).toBe('acqua');
    expect(normalizeAnswer('lo specchio', 'it')).toBe('specchio');
    expect(normalizeAnswer('la scuola', 'it')).toBe('scuola');
    expect(normalizeAnswer('i capelli', 'it')).toBe('capelli');
    expect(normalizeAnswer('limone', 'it')).toBe('limone');

    expect(normalizeAnswer('o pão', 'pt')).toBe('pao');
    expect(normalizeAnswer('a água', 'pt')).toBe('agua');
    expect(normalizeAnswer('os olhos', 'pt')).toBe('olhos');
    expect(normalizeAnswer('um livro', 'pt')).toBe('livro');

    expect(normalizeAnswer('the water', 'en')).toBe('water');
    expect(normalizeAnswer('an apple', 'en')).toBe('apple');
    expect(normalizeAnswer('a book', 'en')).toBe('book');
    expect(normalizeAnswer('ant', 'en')).toBe('ant');
    expect(normalizeAnswer('theater', 'en')).toBe('theater');
  });

  it('en japonés pliega los macrones a la vocal base', () => {
    expect(normalizeAnswer('tō', 'ja')).toBe('to');
    expect(normalizeAnswer('shawā', 'ja')).toBe('shawa');
    expect(normalizeAnswer('KŌHĪ', 'ja')).toBe('kohi');
    expect(normalizeAnswer('sūtsukēsu', 'ja')).toBe('sutsukesu');
    expect(normalizeAnswer('toiretto pēpā', 'ja')).toBe('toiretto pepa');
  });

  it('en japonés acepta romaji con macrones y variantes ASCII al escribir', () => {
    const cases: Array<{ id: string; answers: string[] }> = [
      { id: 'cafe', answers: ['kōhī', 'kohi', 'koohii', 'KŌHĪ'] },
      { id: 'avion', answers: ['hikōki', 'hikouki'] },
      { id: 'maleta', answers: ['sūtsukēsu', 'suutsukeesu', 'sutsukesu'] },
      { id: 'escuela', answers: ['gakkō', 'gakkou'] },
      { id: 'papel_higienico', answers: ['toiretto pēpā', 'toiretto peepaa'] },
    ];
    for (const testCase of cases) {
      for (const answer of testCase.answers) {
        const state = makeState();
        state.activeLanguage = 'ja';
        own(state, testCase.id);
        setCard(state, testCase.id, { level: 3, dueAt: T0 }, 'ja');
        const { session } = startQuiz(state, T0);
        const result = submitAnswer(state, session, answer, T0);
        expect(result.status, `${testCase.id}: ${answer}`).toBe('answered');
        if (result.status === 'answered') {
          expect(result.correct, `${testCase.id}: ${answer}`).toBe(true);
        }
      }
    }
  });

  it('en japonés el reintento de una letra compara contra las variantes aceptadas', () => {
    const state = makeState();
    state.activeLanguage = 'ja';
    own(state, 'avion'); // hikōki, acepta hikouki
    setCard(state, 'avion', { level: 3, dueAt: T0 }, 'ja');
    const session = startQuestion(state, T0, mulberry32(1));
    expect(submitAnswer(state, session, 'hikouk', T0)).toEqual({ status: 'retry' });
    expect(session.retryUsed).toBe(true);
    const result = submitAnswer(state, session, 'hikouki', T0);
    if (result.status !== 'answered') throw new Error('expected answered');
    expect(result.correct).toBe(true);
    expect(state.sparks).toBe(18);
  });

  it('acepta respuestas españolas, italianas y portuguesas con o sin artículo', () => {
    const cases: Array<{ language: 'es' | 'it' | 'pt'; id: string; answers: string[] }> = [
      { language: 'es', id: 'agua', answers: ['agua', 'el agua'] },
      { language: 'es', id: 'escuela', answers: ['escuela', 'LA ESCUELA'] },
      { language: 'it', id: 'libro', answers: ['libro', 'il libro'] },
      { language: 'it', id: 'agua', answers: ['acqua', "l'acqua"] },
      { language: 'pt', id: 'agua', answers: ['água', 'a água'] },
      { language: 'pt', id: 'pan', answers: ['pao', 'o pão'] },
    ];
    for (const testCase of cases) {
      for (const answer of testCase.answers) {
        const state = makeState();
        state.activeLanguage = testCase.language;
        own(state, testCase.id);
        setCard(state, testCase.id, { level: 3, dueAt: T0 }, testCase.language);
        const { session } = startQuiz(state, T0);
        const result = submitAnswer(state, session, answer, T0);
        expect(result.status, `${testCase.language} ${testCase.id}: ${answer}`).toBe('answered');
        if (result.status === 'answered') {
          expect(result.correct, `${testCase.language} ${testCase.id}: ${answer}`).toBe(true);
        }
      }
    }
  });

  it('calcula la distancia de Levenshtein de una edición', () => {
    expect(levenshtein('water', 'water')).toBe(0);
    expect(levenshtein('water', 'watur')).toBe(1);
    expect(levenshtein('water', 'wate')).toBe(1);
    expect(levenshtein('water', 'watter')).toBe(1);
    expect(levenshtein('water', 'wxyer')).toBe(2);
  });

  it('acepta mayúsculas y tildes al escribir', () => {
    const state = makeState();
    own(state, 'agua');
    setCard(state, 'agua', { level: 3, dueAt: T0 });
    const session = startQuestion(state, T0, mulberry32(1));
    const result = submitAnswer(state, session, 'WáTER', T0);
    expect(result.status).toBe('answered');
    if (result.status !== 'answered') return;
    expect(result.correct).toBe(true);
    expect(result.sparksEarned).toBe(12);
  });

  it('en francés acepta la respuesta con o sin artículo', () => {
    const cases: Array<{ id: string; answers: string[] }> = [
      { id: 'cama', answers: ['lit', 'LE LIT'] },
      { id: 'agua', answers: ['eau', "L’EAU"] },
      { id: 'huevo', answers: ['oeuf', "l'œuf"] },
      { id: 'inodoro', answers: ['toilettes', 'les toilettes'] },
      { id: 'hotel', answers: ['hôtel', "L'HÔTEL"] },
    ];
    for (const testCase of cases) {
      for (const answer of testCase.answers) {
        const state = makeState();
        state.activeLanguage = 'fr';
        own(state, testCase.id);
        setCard(state, testCase.id, { level: 3, dueAt: T0 });
        const { session } = startQuiz(state, T0);
        const result = submitAnswer(state, session, answer, T0);
        expect(result.status, `${testCase.id}: ${answer}`).toBe('answered');
        if (result.status === 'answered') {
          expect(result.correct, `${testCase.id}: ${answer}`).toBe(true);
        }
      }
    }
  });

  it('un error de una letra en palabras de 4+ letras da un reintento sin penalización', () => {
    const state = makeState();
    own(state, 'agua');
    setCard(state, 'agua', { level: 3, dueAt: T0 });
    const session = startQuestion(state, T0, mulberry32(5));

    const retry = submitAnswer(state, session, 'watur', T0);
    expect(retry).toEqual({ status: 'retry' });
    expect(session.retryUsed).toBe(true);
    expect(state.sparks).toBe(0);
    expect(progressOf(state, 'agua')).toMatchObject({
      level: 3,
      cracked: false,
      dueAt: T0,
      streakLevel5: 0,
    });

    // Segundo intento: ya no hay más reintentos.
    const failed = submitAnswer(state, session, 'watur', T0);
    expect(failed.status).toBe('answered');
    if (failed.status !== 'answered') return;
    expect(failed.correct).toBe(false);
    expect(progressOf(state, 'agua').cracked).toBe(true);
  });

  it('tras el reintento, acertar cuenta como acierto normal', () => {
    const state = makeState();
    own(state, 'agua');
    setCard(state, 'agua', { level: 3, dueAt: T0 });
    const session = startQuestion(state, T0, mulberry32(5));
    expect(submitAnswer(state, session, 'watur', T0)).toEqual({ status: 'retry' });
    const result = submitAnswer(state, session, 'water', T0);
    if (result.status !== 'answered') throw new Error('expected answered');
    expect(result.correct).toBe(true);
    expect(result.sparksEarned).toBe(12);
    expect(progressOf(state, 'agua').level).toBe(4);
  });

  it('no da reintento en palabras de menos de 4 letras ni con 2 errores', () => {
    const short = makeState();
    own(short, 'huevo');
    setCard(short, 'huevo', { level: 3, dueAt: T0 });
    const shortSession = startQuestion(short, T0, mulberry32(1));
    const shortResult = submitAnswer(short, shortSession, 'egx', T0);
    expect(shortResult.status).toBe('answered');
    if (shortResult.status === 'answered') expect(shortResult.correct).toBe(false);
    expect(shortSession.retryUsed).toBe(false);

    const long = makeState();
    own(long, 'agua');
    setCard(long, 'agua', { level: 3, dueAt: T0 });
    const longSession = startQuestion(long, T0, mulberry32(1));
    const longResult = submitAnswer(long, longSession, 'wxyer', T0);
    expect(longResult.status).toBe('answered');
    if (longResult.status === 'answered') expect(longResult.correct).toBe(false);
  });
});

describe('pistas', () => {
  it('"Quitar 2" cobra 8, elimina 2 incorrectas y solo se usa una vez por pregunta', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 1, dueAt: T0 });
    state.sparks = 20;
    const session = startQuestion(state, T0, mulberry32(2));
    if (session.question.kind !== 'chooseWord') throw new Error('expected chooseWord');
    const options = session.question.options;

    const result = useEliminateOptions(state, session, T0, mulberry32(11));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.removed).toHaveLength(2);
    expect(result.removed).not.toContain('bed');
    for (const removed of result.removed) {
      expect(options).toContain(removed);
    }
    expect(state.sparks).toBe(12);
    expect(session.eliminated).toEqual(result.removed);
    expect(options.filter((option) => !result.removed.includes(option))).toHaveLength(2);

    const again = useEliminateOptions(state, session, T0, mulberry32(12));
    expect(again).toEqual({ ok: false, reason: 'already-used' });
    expect(state.sparks).toBe(12);
  });

  it('"Quitar 2" funciona en nivel 2, no en niveles de escribir, y exige chispas', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 2, dueAt: T0 });
    state.sparks = 8;
    const session = startQuestion(state, T0, mulberry32(3));
    if (session.question.kind !== 'chooseEmoji') throw new Error('expected chooseEmoji');
    const result = useEliminateOptions(state, session, T0, mulberry32(4));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.removed).toHaveLength(2);
      expect(result.removed).not.toContain('cama');
      for (const removed of result.removed) {
        expect(session.question.kind === 'chooseEmoji' && session.question.options.map((o) => o.conceptId)).toContain(removed);
      }
    }
    expect(state.sparks).toBe(0);

    const typing = makeState();
    own(typing, 'cama');
    setCard(typing, 'cama', { level: 3, dueAt: T0 });
    typing.sparks = 100;
    const typingSession = startQuestion(typing, T0);
    expect(useEliminateOptions(typing, typingSession, T0)).toEqual({ ok: false, reason: 'not-allowed' });

    const poor = makeState();
    own(poor, 'cama');
    setCard(poor, 'cama', { level: 1, dueAt: T0 });
    poor.sparks = 7;
    const poorSession = startQuestion(poor, T0, mulberry32(1));
    expect(useEliminateOptions(poor, poorSession, T0)).toEqual({ ok: false, reason: 'not-enough-sparks' });
    expect(poor.sparks).toBe(7);
    expect(poorSession.eliminated).toBeNull();
  });

  it('"Primera letra" cobra 8, muestra la primera letra sin artículo y solo se usa una vez', () => {
    const state = makeState();
    own(state, 'agua');
    setCard(state, 'agua', { level: 3, dueAt: T0 });
    state.sparks = 10;
    const session = startQuestion(state, T0, mulberry32(1));
    const result = useFirstLetter(state, session, T0);
    expect(result).toEqual({ ok: true, letter: 'w' });
    expect(state.sparks).toBe(2);
    expect(session.firstLetterUsed).toBe(true);
    expect(useFirstLetter(state, session, T0)).toEqual({ ok: false, reason: 'already-used' });
    expect(state.sparks).toBe(2);

    const frenchCases: Array<{ id: string; letter: string }> = [
      { id: 'reloj', letter: 'h' }, // l'horloge
      { id: 'agua', letter: 'e' }, // l'eau
      { id: 'escribir', letter: 'é' }, // écrire
    ];
    for (const testCase of frenchCases) {
      const fr = makeState();
      fr.activeLanguage = 'fr';
      own(fr, testCase.id);
      setCard(fr, testCase.id, { level: 3, dueAt: T0 });
      fr.sparks = 8;
      const frSession = startQuestion(fr, T0, mulberry32(1));
      expect(useFirstLetter(fr, frSession, T0)).toEqual({ ok: true, letter: testCase.letter });
      expect(fr.sparks).toBe(0);
    }

    const otherLanguageCases: Array<{
      language: 'es' | 'it' | 'pt' | 'ja' | 'en';
      id: string;
      letter: string;
    }> = [
      { language: 'es', id: 'agua', letter: 'a' }, // el agua
      { language: 'it', id: 'agua', letter: 'a' }, // l'acqua
      { language: 'pt', id: 'agua', letter: 'á' }, // a água
      { language: 'ja', id: 'cafe', letter: 'k' }, // kōhī
      { language: 'en', id: 'agua', letter: 'w' }, // water
    ];
    for (const testCase of otherLanguageCases) {
      const state = makeState();
      state.activeLanguage = testCase.language;
      own(state, testCase.id);
      setCard(state, testCase.id, { level: 3, dueAt: T0 }, testCase.language);
      state.sparks = 8;
      const session = startQuestion(state, T0, mulberry32(1));
      expect(useFirstLetter(state, session, T0), `${testCase.language} ${testCase.id}`).toEqual({
        ok: true,
        letter: testCase.letter,
      });
    }
  });

  it('"Primera letra" no se permite en niveles 1-2 y exige chispas', () => {
    const state = makeState();
    own(state, 'cama');
    setCard(state, 'cama', { level: 1, dueAt: T0 });
    state.sparks = 100;
    const session = startQuestion(state, T0, mulberry32(1));
    expect(useFirstLetter(state, session, T0)).toEqual({ ok: false, reason: 'not-allowed' });

    const poor = makeState();
    own(poor, 'cama');
    setCard(poor, 'cama', { level: 3, dueAt: T0 });
    poor.sparks = 7;
    const poorSession = startQuestion(poor, T0);
    expect(useFirstLetter(poor, poorSession, T0)).toEqual({ ok: false, reason: 'not-enough-sparks' });
    expect(poor.sparks).toBe(7);
    expect(poorSession.firstLetterUsed).toBe(false);
  });
});
