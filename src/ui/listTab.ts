import { getConcept, meaningOf } from '../data/concepts';
import { isExchangeEligible, isGoldenEligible, sortOwnedByReadiness } from '../game/cards';
import { CONFIG } from '../game/config';
import { conceptProductionPerSecond, dustFactor } from '../game/economy';
import { ownedIn } from '../game/state';
import type { ConceptId, GameState, LanguageId } from '../game/types';
import { dustVeilOpacity, renderCardFrame } from './card';
import { h } from './dom';
import { dustPercent, formatCardProduction, formatDuration } from './format';
import { TEXT } from './i18n';

export interface ListTabView {
  state: GameState;
  now: number;
  selected: readonly ConceptId[];
  message: string | null;
  canSpeak: boolean;
}

export interface ListTabHandlers {
  onToggleExchange(conceptId: ConceptId): void;
  onConfirmExchange(): void;
  onCancelExchange(): void;
  onBuyGolden(conceptId: ConceptId): void;
  onSpeak(conceptId: ConceptId): void;
}

export interface ListTabInstance {
  element: HTMLElement;
  /** Actualiza solo los textos que dependen del tiempo (producción, polvo, cuenta regresiva). */
  update(now: number): void;
}

function statusFor(
  state: GameState,
  conceptId: ConceptId,
  language: LanguageId,
  now: number,
): { text: string; tone: string } {
  const progress = state.progress[conceptId]![language]!;
  if (progress.cracked) {
    return { text: TEXT.list.status.cracked, tone: 'cracked' };
  }
  if (progress.golden) {
    return { text: TEXT.list.status.golden, tone: 'golden' };
  }
  if (progress.level === 0) {
    return { text: TEXT.list.status.new, tone: 'new' };
  }
  const dust = dustFactor(state, progress, now);
  if (dust < 1) {
    return { text: TEXT.list.status.dusty(dustPercent(dust)), tone: 'dusty' };
  }
  return { text: TEXT.list.status.well, tone: 'well' };
}

/**
 * Firma estructural de la Lista: si cambia, hay que reconstruir las filas
 * (orden, niveles, estados, botones disponibles o selección del cambio 2x1).
 * Los textos que cambian con el tiempo se actualizan sin reconstruir.
 */
export function listSignature(view: ListTabView): string {
  const { state, now, selected } = view;
  const language = state.activeLanguage;
  const ordered = sortOwnedByReadiness(state, now, language);
  const cards = ordered.map((conceptId) => {
    const progress = state.progress[conceptId]![language]!;
    const goldenEligible = isGoldenEligible(state, conceptId, language);
    return [
      conceptId,
      progress.level,
      progress.cracked,
      progress.golden,
      progress.streakLevel5,
      dustFactor(state, progress, now) < 1,
      isExchangeEligible(state, conceptId, language),
      goldenEligible,
      state.sparks >= CONFIG.golden.cost,
    ];
  });
  return JSON.stringify([
    language,
    state.nativeLanguage,
    ordered,
    cards,
    [...selected],
    view.message,
    view.canSpeak,
  ]);
}

export function createListTab(view: ListTabView, handlers: ListTabHandlers): ListTabInstance {
  const { state } = view;
  const language = state.activeLanguage;
  const updaters: Array<(now: number) => void> = [];
  const ownedCount = ownedIn(state, language).length;

  const element = h('section', {
    class: 'tab-panel list-tab',
    attrs: { 'aria-label': TEXT.list.title },
  });

  element.append(
    h('div', { class: 'tab-heading' }, [
      h('h2', {
        class: 'tab-title',
        text: TEXT.list.title,
        attrs: view.message ? {} : { tabindex: '-1', 'data-focus-fallback': '' },
      }),
      h('span', { class: 'tab-count', text: TEXT.list.count(ownedCount) }),
    ]),
  );

  if (view.message) {
    element.append(
      h('p', {
        class: 'list-message',
        text: view.message,
        attrs: { role: 'status', tabindex: '-1', 'data-focus-fallback': '' },
      }),
    );
  }

  if (ownedCount === 0) {
    element.append(h('p', { class: 'empty-state', text: TEXT.list.empty }));
  } else {
    const list = h('div', { class: 'list' });
    const ordered = sortOwnedByReadiness(state, view.now, language);
    const goldenAffordable = state.sparks >= CONFIG.golden.cost;

    for (const conceptId of ordered) {
      const concept = getConcept(conceptId);
      const meaning = meaningOf(concept, state.nativeLanguage);
      const progress = state.progress[conceptId]![language]!;
      const difficulty = concept.words[language].difficulty;
      const stars = `${'★'.repeat(difficulty)}${'☆'.repeat(3 - difficulty)}`;
      const goldenEligible = isGoldenEligible(state, conceptId, language);
      const initialDust = dustFactor(state, progress, view.now);

      const prodNode = h('span', { class: 'list-row__prod' });
      const statusNode = h('span', { class: 'list-row__status' });
      const dueNode = h('span', { class: 'list-row__due' });

      const frame = renderCardFrame(concept.emoji, concept.isAction, progress, 'md', true, {
        cracked: progress.cracked,
        dustFactor: initialDust,
      });

      const actions: Array<HTMLElement | HTMLButtonElement> = [];
      if (view.canSpeak) {
        const word = concept.words[language].word;
        actions.push(
          h('button', {
            class: 'row-button row-button--speak',
            text: TEXT.actions.listen,
            title: TEXT.list.listen(word),
            attrs: { type: 'button', 'aria-label': TEXT.list.listen(word) },
            dataset: { focusId: `speak-${conceptId}` },
            on: { click: () => handlers.onSpeak(conceptId) },
          }),
        );
      }
      if (goldenEligible) {
        const goldenButton = h('button', {
          class: 'row-button row-button--golden',
          text: TEXT.list.goldenButton(CONFIG.golden.cost),
          title: goldenAffordable ? TEXT.list.goldenButtonTitle : TEXT.list.goldenNotEnough,
          disabled: !goldenAffordable,
          attrs: { type: 'button' },
          dataset: { focusId: `golden-${conceptId}` },
          on: { click: () => handlers.onBuyGolden(conceptId) },
        });
        actions.push(goldenButton);
        if (!goldenAffordable) {
          actions.push(h('span', { class: 'row-reason', text: TEXT.list.goldenNotEnough }));
        }
      } else if (
        progress.level === CONFIG.question.maxLevel &&
        !progress.golden &&
        progress.streakLevel5 > 0
      ) {
        actions.push(
          h('span', {
            class: 'golden-hint',
            text: TEXT.list.goldenProgress(
              Math.min(progress.streakLevel5, CONFIG.golden.requiredStreak),
              CONFIG.golden.requiredStreak,
            ),
            title: TEXT.list.goldenButtonTitle,
          }),
        );
      }
      if (isExchangeEligible(state, conceptId, language)) {
        const isSelected = view.selected.includes(conceptId);
        const capped = view.selected.length >= 2 && !isSelected;
        const label = isSelected ? TEXT.list.exchangeSelected : TEXT.list.exchangeButtonTitle;
        const exchangeButton = h('button', {
          class: `row-button row-button--exchange${isSelected ? ' is-selected' : ''}`,
          text: isSelected ? TEXT.list.exchangeSelected : TEXT.list.exchangeButton,
          title: label,
          disabled: capped,
          attrs: {
            type: 'button',
            'aria-pressed': String(isSelected),
            'aria-label': `${label}: ${meaning}`,
          },
          dataset: { focusId: `exchange-${conceptId}` },
          on: { click: () => handlers.onToggleExchange(conceptId) },
        });
        actions.push(exchangeButton);
      }

      const row = h('article', { class: 'list-row' }, [
        frame,
        h('div', { class: 'list-row__main' }, [
          h('div', { class: 'list-row__top' }, [
            h('span', {
              class: 'list-row__name',
              text: `${meaning} · ${TEXT.list.level(progress.level)}`,
            }),
            prodNode,
          ]),
          h('div', { class: 'list-row__meta' }, [
            statusNode,
            h('span', {
              class: 'list-row__difficulty',
              text: stars,
              title: TEXT.question.difficultyLabel(difficulty),
              attrs: { role: 'img', 'aria-label': TEXT.question.difficultyLabel(difficulty) },
            }),
            dueNode,
          ]),
          ...(actions.length > 0 ? [h('div', { class: 'list-row__actions' }, actions)] : []),
        ]),
      ]);

      const dustVeil = frame.querySelector<HTMLElement>('.card-frame__dust');
      list.append(row);
      updaters.push((now) => {
        const current = state.progress[conceptId]![language]!;
        prodNode.textContent = TEXT.list.production(
          formatCardProduction(conceptProductionPerSecond(state, conceptId, language, now)),
        );
        const status = statusFor(state, conceptId, language, now);
        statusNode.textContent = status.text;
        statusNode.className = `list-row__status list-row__status--${status.tone}`;
        if (dustVeil) {
          dustVeil.style.opacity = String(dustVeilOpacity(dustFactor(state, current, now)));
        }
        if (current.dueAt <= now) {
          dueNode.textContent = TEXT.list.ready;
          dueNode.classList.add('is-ready');
        } else {
          dueNode.textContent = TEXT.list.dueIn(formatDuration(current.dueAt - now));
          dueNode.classList.remove('is-ready');
        }
      });
    }

    element.append(list);
  }

  if (view.selected.length > 0) {
    const confirmButton = h('button', {
      class: 'primary-button',
      text: TEXT.list.exchangeConfirm,
      disabled: view.selected.length !== 2,
      attrs: { type: 'button' },
      dataset: { focusId: 'exchange-confirm' },
      on: { click: () => handlers.onConfirmExchange() },
    });
    const cancelButton = h('button', {
      class: 'ghost-button',
      text: TEXT.list.exchangeCancel,
      attrs: { type: 'button' },
      dataset: { focusId: 'exchange-cancel' },
      on: { click: () => handlers.onCancelExchange() },
    });
    element.append(
      h('div', { class: 'exchange-bar' }, [
        h('p', {
          class: 'exchange-bar__title',
          text: TEXT.list.exchangeBarTitle(view.selected.length),
        }),
        h('p', { class: 'exchange-bar__hint', text: TEXT.list.exchangeBarHint }),
        h('div', { class: 'exchange-bar__actions' }, [confirmButton, cancelButton]),
      ]),
    );
  }

  const update = (now: number) => {
    for (const updater of updaters) {
      updater(now);
    }
  };
  update(view.now);

  return { element, update };
}
