import { ALBUMS, albumName } from '../data/albums';
import { getConcept, meaningOf } from '../data/concepts';
import { getLanguage, languageName } from '../data/languages';
import { CONFIG } from '../game/config';
import type {
  AlbumId,
  AnswerResult,
  ConceptId,
  GameState,
  NativeLanguageId,
  QuestionSession,
  Result,
} from '../game/types';
import { renderCardFrame, renderEmoji } from './card';
import { h } from './dom';
import { formatDuration } from './format';
import { TEXT } from './i18n';

export type AnsweredResult = Extract<AnswerResult, { status: 'answered' }>;

export interface QuestionPanelDeps {
  state: GameState;
  now: number;
  session: QuestionSession;
  canSpeak: boolean;
  onChooseAlbum(albumId: AlbumId): void;
  onUnderstood(): void;
  onPickOffer(conceptId: ConceptId): void;
  onAnswer(response: string): AnswerResult;
  onEliminate(): Result<{ removed: string[] }>;
  onFirstLetter(): Result<{ letter: string }>;
  onSpeak(conceptId: ConceptId): void;
}

/** Texto del reloj de cuenta regresiva ("00:03"). */
export function countdownText(nextAt: number, now: number): string {
  if (!Number.isFinite(nextAt)) {
    return '--:--';
  }
  return TEXT.question.countdownLabel(formatDuration(nextAt - now));
}

function createEliminateControl(deps: QuestionPanelDeps): HTMLElement {
  const used = deps.session.eliminated !== null;
  const cost = CONFIG.hints.eliminateCost;
  const affordable = deps.state.sparks >= cost;
  const insufficient = !used && !affordable;
  const reason = h('p', {
    class: 'hint-line',
    text: insufficient ? TEXT.question.hintNotEnough : '',
    attrs: { id: 'eliminate-hint', role: 'status', 'aria-live': 'polite' },
    dataset: insufficient ? { hintReason: 'true' } : {},
  });
  const button = h('button', {
    class: 'hint-button',
    disabled: used || !affordable,
    text: used
      ? TEXT.question.eliminateUsed
      : `${TEXT.question.eliminate} (${TEXT.question.cost(cost)})`,
    attrs: {
      type: 'button',
      title: insufficient ? TEXT.question.hintNotEnough : TEXT.question.eliminateTitle,
      'aria-describedby': 'eliminate-hint',
    },
    dataset: {
      hintCost: String(cost),
      hintUsed: used ? 'true' : 'false',
      hintTitle: TEXT.question.eliminateTitle,
    },
    on: {
      click: () => {
        if (deps.session.eliminated === null) {
          deps.onEliminate();
        }
      },
    },
  });
  return h('div', { class: 'hint-control' }, [button, reason]);
}

function buildOnboarding(deps: QuestionPanelDeps): HTMLElement {
  const grid = h(
    'div',
    { class: 'album-grid' },
    ALBUMS.map((album) =>
      h(
        'button',
        {
          class: 'album-choice',
          attrs: { type: 'button' },
          on: { click: () => deps.onChooseAlbum(album.id) },
        },
        [
          h('span', {
            class: 'album-choice__emoji',
            text: album.emoji,
            attrs: { 'aria-hidden': 'true' },
          }),
          h('span', { class: 'album-choice__name', text: albumName(album, deps.state.nativeLanguage) }),
        ],
      ),
    ),
  );
  return h('div', { class: 'panel-body panel-body--onboarding' }, [
    h('h2', { class: 'panel-title', text: TEXT.onboarding.title }),
    h('p', { class: 'panel-subtitle', text: TEXT.onboarding.subtitle }),
    grid,
  ]);
}

function buildOffer(deps: QuestionPanelDeps, conceptIds: readonly ConceptId[]): HTMLElement {
  const language = deps.state.activeLanguage;
  const cards = conceptIds.map((conceptId) => {
    const concept = getConcept(conceptId);
    const word = concept.words[language].word;
    const meaning = meaningOf(concept, deps.state.nativeLanguage);
    const label = `${meaning}: ${word}${concept.isAction ? ` (${TEXT.question.actionMarker})` : ''}`;
    return h(
      'button',
      {
        class: 'offer-card',
        attrs: { type: 'button', 'aria-label': label },
        on: { click: () => deps.onPickOffer(conceptId) },
      },
      [
        renderCardFrame(concept.emoji, concept.isAction, { level: 0, golden: false }, 'md', false),
        h('span', { class: 'offer-card__name', text: meaning }),
        h('span', { class: 'offer-card__word', text: word }),
      ],
    );
  });
  return h('div', { class: 'panel-body panel-body--offer' }, [
    h('h2', { class: 'panel-title', text: TEXT.question.offerTitle }),
    h('p', { class: 'panel-subtitle', text: TEXT.question.offerSubtitle }),
    h('div', { class: 'offer-grid' }, cards),
  ]);
}

function buildCountdown(deps: QuestionPanelDeps, nextAt: number): HTMLElement {
  return h('div', { class: 'panel-body panel-body--countdown' }, [
    h('h2', {
      class: 'panel-title',
      text: TEXT.question.countdownTitle,
      attrs: { tabindex: '-1' },
    }),
    h('p', { class: 'panel-subtitle', text: TEXT.question.countdownSubtitle }),
    h('div', {
      class: 'countdown__time',
      text: countdownText(nextAt, deps.now),
      dataset: { countdown: '', nextAt: String(nextAt) },
    }),
  ]);
}

function buildDiscover(deps: QuestionPanelDeps, conceptId: ConceptId): HTMLElement {
  const concept = getConcept(conceptId);
  const language = deps.state.activeLanguage;
  const word = concept.words[language].word;
  const wordRowChildren: Array<HTMLElement> = [
    h('p', { class: 'discover__word', text: word }),
  ];
  if (deps.canSpeak) {
    const listenLabel = TEXT.question.listenNewWord(word);
    wordRowChildren.push(
      h('button', {
        class: 'speak-button',
        text: TEXT.actions.listen,
        title: listenLabel,
        attrs: { type: 'button', 'aria-label': listenLabel },
        on: { click: () => deps.onSpeak(conceptId) },
      }),
    );
  }
  return h('div', { class: 'panel-body panel-body--discover' }, [
    h('p', { class: 'kicker', text: TEXT.question.newWord }),
    renderEmoji(concept.emoji, concept.isAction, 'xl'),
    h('p', { class: 'discover__es', text: meaningOf(concept, deps.state.nativeLanguage) }),
    h('div', { class: 'discover__word-row' }, wordRowChildren),
    h('p', {
      class: 'discover__lang',
      text: languageName(getLanguage(language), deps.state.nativeLanguage),
    }),
    h('button', {
      class: 'primary-button',
      text: TEXT.question.understood,
      attrs: { type: 'button' },
      on: { click: () => deps.onUnderstood() },
    }),
  ]);
}

function buildChooseWord(deps: QuestionPanelDeps, session: QuestionSession): HTMLElement {
  const question = session.question;
  if (question.kind !== 'chooseWord') {
    throw new Error('buildChooseWord: expected chooseWord question');
  }
  const concept = getConcept(question.conceptId);
  const language = getLanguage(deps.state.activeLanguage);
  const languageLabel = languageName(language, deps.state.nativeLanguage);
  const eliminated = new Set(session.eliminated ?? []);
  const options = question.options.filter((option) => !eliminated.has(option));

  const optionButtons = options.map((option) =>
    h('button', {
      class: 'option-button',
      text: option,
      attrs: { type: 'button' },
      on: { click: () => deps.onAnswer(option) },
    }),
  );

  return h('div', { class: 'panel-body panel-body--quiz' }, [
    h('p', { class: 'kicker', text: TEXT.question.chooseWordPrompt(languageLabel) }),
    renderEmoji(
      concept.emoji,
      concept.isAction,
      'xl',
      TEXT.question.optionEmojiLabel(meaningOf(concept, deps.state.nativeLanguage), concept.isAction),
    ),
    h('div', { class: 'options-grid' }, optionButtons),
    createEliminateControl(deps),
  ]);
}

function buildChooseEmoji(deps: QuestionPanelDeps, session: QuestionSession): HTMLElement {
  const question = session.question;
  if (question.kind !== 'chooseEmoji') {
    throw new Error('buildChooseEmoji: expected chooseEmoji question');
  }
  const concept = getConcept(question.conceptId);
  const word = concept.words[deps.state.activeLanguage].word;
  const eliminated = new Set(session.eliminated ?? []);
  const options = question.options.filter((option) => !eliminated.has(option.conceptId));

  const optionButtons = options.map((option) => {
    const optionConcept = getConcept(option.conceptId);
    return h(
      'button',
      {
        class: 'option-button option-button--emoji',
        attrs: {
          type: 'button',
          'aria-label': TEXT.question.optionEmojiLabel(
            meaningOf(optionConcept, deps.state.nativeLanguage),
            option.isAction,
          ),
        },
        on: { click: () => deps.onAnswer(option.conceptId) },
      },
      [renderEmoji(option.emoji, option.isAction, 'lg')],
    );
  });

  return h('div', { class: 'panel-body panel-body--quiz' }, [
    h('p', { class: 'kicker', text: TEXT.question.chooseEmojiPrompt }),
    h('p', { class: 'quiz-word', text: word }),
    h('div', { class: 'options-grid options-grid--emoji' }, optionButtons),
    createEliminateControl(deps),
  ]);
}

function buildTypeWord(deps: QuestionPanelDeps, session: QuestionSession): HTMLElement {
  const question = session.question;
  if (question.kind !== 'typeWord') {
    throw new Error('buildTypeWord: expected typeWord question');
  }
  const concept = getConcept(question.conceptId);
  const language = getLanguage(deps.state.activeLanguage);
  const languageLabel = languageName(language, deps.state.nativeLanguage);
  const cost = CONFIG.hints.firstLetterCost;

  const input = h('input', {
    class: 'type-input',
    attrs: {
      type: 'text',
      id: 'type-input',
      inputmode: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      placeholder: TEXT.question.typePlaceholder,
      'data-autofocus': '',
    },
  });

  const message = h('p', {
    class: 'type-message',
    attrs: { role: 'status', 'aria-live': 'polite' },
  });
  const hintLine = h('p', {
    class: 'hint-line',
    attrs: { id: 'first-letter-hint', role: 'status', 'aria-live': 'polite' },
  });

  const form = h(
    'form',
    { class: 'type-form', attrs: { novalidate: '' } },
    [
      input,
      h('button', {
        class: 'primary-button type-submit',
        text: TEXT.question.submit,
        attrs: { type: 'submit' },
      }),
    ],
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (value.length === 0) {
      input.focus();
      return;
    }
    const result = deps.onAnswer(value);
    if (result.status === 'retry') {
      message.textContent = TEXT.question.retry;
      message.classList.add('is-visible');
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      input.select();
      input.focus();
    }
  });

  const firstLetterUsed = session.firstLetterUsed;
  const firstLetterAffordable = deps.state.sparks >= cost;
  const firstLetterInsufficient = !firstLetterUsed && !firstLetterAffordable;
  if (firstLetterInsufficient) {
    hintLine.textContent = TEXT.question.hintNotEnough;
    hintLine.dataset.hintReason = 'true';
  }
  const firstLetterButton = h('button', {
    class: 'hint-button',
    disabled: firstLetterUsed || !firstLetterAffordable,
    text: firstLetterUsed
      ? TEXT.question.firstLetterUsed
      : `${TEXT.question.firstLetter} (${TEXT.question.cost(cost)})`,
    attrs: {
      type: 'button',
      title: firstLetterInsufficient ? TEXT.question.hintNotEnough : TEXT.question.firstLetterTitle,
      'aria-describedby': 'first-letter-hint',
    },
    dataset: {
      hintCost: String(cost),
      hintUsed: firstLetterUsed ? 'true' : 'false',
      hintTitle: TEXT.question.firstLetterTitle,
    },
  });
  firstLetterButton.addEventListener('click', () => {
    if (session.firstLetterUsed) {
      return;
    }
    const result = deps.onFirstLetter();
    if (result.ok) {
      firstLetterButton.dataset.hintUsed = 'true';
      firstLetterButton.disabled = true;
      firstLetterButton.textContent = TEXT.question.firstLetterUsed;
      delete hintLine.dataset.hintReason;
      hintLine.textContent = TEXT.question.firstLetterHint(result.letter);
    } else if (result.reason === 'not-enough-sparks') {
      hintLine.dataset.hintReason = 'true';
      hintLine.textContent = TEXT.question.hintNotEnough;
    } else {
      delete hintLine.dataset.hintReason;
      hintLine.textContent = TEXT.question.hintNotAllowed;
    }
  });

  return h('div', { class: 'panel-body panel-body--type' }, [
    h('label', {
      class: 'kicker',
      text: TEXT.question.typePrompt(languageLabel),
      attrs: { for: 'type-input' },
    }),
    renderEmoji(
      concept.emoji,
      concept.isAction,
      'xl',
      TEXT.question.optionEmojiLabel(meaningOf(concept, deps.state.nativeLanguage), concept.isAction),
    ),
    form,
    message,
    firstLetterButton,
    hintLine,
  ]);
}

/** Construye el contenido del panel de pregunta para la sesión actual. */
export function createQuestionPanel(deps: QuestionPanelDeps): HTMLElement {
  const question = deps.session.question;
  switch (question.kind) {
    case 'onboarding':
      return buildOnboarding(deps);
    case 'offer':
      return buildOffer(deps, question.concepts);
    case 'countdown':
      return buildCountdown(deps, question.nextAt);
    case 'discover':
      return buildDiscover(deps, question.conceptId);
    case 'chooseWord':
      return buildChooseWord(deps, deps.session);
    case 'chooseEmoji':
      return buildChooseEmoji(deps, deps.session);
    case 'typeWord':
      return buildTypeWord(deps, deps.session);
  }
}

export interface FeedbackPanelOptions {
  canSpeak?: boolean;
  onSpeak?: () => void;
  onNext?: () => void;
  /** Idioma nativo para el significado que acompaña a la respuesta. */
  nativeLanguage?: NativeLanguageId;
}

/** Panel breve tras responder; se sustituye solo cuando termina la pausa. */
export function createFeedbackPanel(
  result: AnsweredResult,
  pauseMs: number,
  options: FeedbackPanelOptions = {},
): HTMLElement {
  const concept = getConcept(result.correctConceptId);
  const meaning = meaningOf(concept, options.nativeLanguage ?? 'es');
  const lines: string[] = [];

  if (result.correct) {
    if (result.sparksEarned > 0) {
      lines.push(TEXT.feedback.sparksEarned(result.sparksEarned));
    }
    if (result.flags.leveledUp) {
      lines.push(TEXT.feedback.levelUp(result.levelAfter));
    }
    if (result.flags.repairedCrack) {
      lines.push(TEXT.feedback.repairedCrack);
    }
    if (result.flags.goldenAvailable) {
      lines.push(TEXT.feedback.goldenAvailable);
    }
  } else {
    if (result.flags.lostGolden) {
      lines.push(TEXT.feedback.lostGolden);
    }
    if (result.flags.levelDown) {
      lines.push(TEXT.feedback.levelDown(result.levelAfter));
    } else if (result.flags.cracked) {
      lines.push(TEXT.feedback.cracked);
    }
    if (lines.length === 0) {
      lines.push(TEXT.feedback.wrongRetry);
    }
  }

  const summary = h(
    'div',
    {
      class: 'feedback__summary',
      attrs: { role: 'status', 'aria-live': 'polite' },
    },
    [
      h('div', {
        class: 'feedback__mark',
        text: result.correct ? '✓' : '✕',
        attrs: { 'aria-hidden': 'true' },
      }),
      h('h2', {
        class: 'feedback__title',
        text: result.correct ? TEXT.feedback.correct : TEXT.feedback.wrong,
        attrs: { tabindex: '-1', 'data-feedback-focus': '' },
      }),
      h('div', { class: 'feedback__answer' }, [
        renderEmoji(result.correctEmoji, concept.isAction, 'md'),
        h('span', { text: TEXT.feedback.answerWas(result.correctWord, meaning) }),
      ]),
      ...lines.map((line) => h('p', { class: 'feedback__line', text: line })),
    ],
  );

  const actions: HTMLElement[] = [];
  if (options.canSpeak && options.onSpeak) {
    actions.push(
      h('button', {
        class: 'speak-button speak-button--inline',
        text: TEXT.actions.listen,
        title: TEXT.feedback.listen(result.correctWord),
        attrs: {
          type: 'button',
          'aria-label': TEXT.feedback.listen(result.correctWord),
        },
        on: { click: () => options.onSpeak?.() },
      }),
    );
  }
  if (options.onNext) {
    actions.push(
      h('button', {
        class: 'ghost-button feedback__next',
        text: TEXT.actions.next,
        attrs: { type: 'button' },
        on: { click: () => options.onNext?.() },
      }),
    );
  }

  const panel = h(
    'div',
    {
      class: `panel-body panel-body--feedback feedback ${
        result.correct ? 'feedback--correct' : 'feedback--wrong'
      }`,
      dataset: { feedback: '' },
    },
    [
      summary,
      ...(actions.length > 0 ? [h('div', { class: 'feedback__actions' }, actions)] : []),
      h('div', { class: 'feedback__timer', attrs: { 'aria-hidden': 'true' } }),
    ],
  );
  panel.style.setProperty('--feedback-ms', `${pauseMs}ms`);
  return panel;
}
