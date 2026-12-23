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
  /** Carta mostrada en el detalle; si falta o ya no existe se usa la primera del índice. */
  focusedCard: ConceptId | null;
  /** Hoja de detalle abierta en móvil. */
  detailOpen: boolean;
}

export interface ListTabHandlers {
  onSelectCard(conceptId: ConceptId): void;
  onCloseDetail(): void;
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

function setDueText(node: HTMLElement, dueAt: number, now: number): void {
  if (dueAt <= now) {
    node.textContent = TEXT.list.ready;
    node.classList.add('is-ready');
  } else {
    node.textContent = TEXT.list.dueIn(formatDuration(dueAt - now));
    node.classList.remove('is-ready');
  }
}

/**
 * Firma estructural de la Lista: si cambia, hay que reconstruir el índice y el detalle
 * (orden, niveles, estados, botones disponibles, selección del cambio 2x1 o carta activa).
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
    view.focusedCard,
    view.detailOpen,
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
    return { element, update: () => undefined };
  }

  const ordered = sortOwnedByReadiness(state, view.now, language);
  const activeId =
    view.focusedCard && ordered.includes(view.focusedCard) ? view.focusedCard : ordered[0]!;
  const goldenAffordable = state.sparks >= CONFIG.golden.cost;

  const layout = h('div', { class: 'list-layout' });
  const index = h('div', {
    class: 'card-index',
    attrs: { role: 'group', 'aria-label': TEXT.list.indexLabel },
  });

  for (const conceptId of ordered) {
    const concept = getConcept(conceptId);
    const meaning = meaningOf(concept, state.nativeLanguage);
    const progress = state.progress[conceptId]![language]!;
    const initialDust = dustFactor(state, progress, view.now);
    const isActive = conceptId === activeId;
    const isSelected = view.selected.includes(conceptId);

    const prodNode = h('span', { class: 'card-index__prod' });
    const statusNode = h('span', { class: 'card-index__status' });
    const dueNode = h('span', { class: 'card-index__due' });

    const frame = renderCardFrame(concept.emoji, concept.isAction, progress, 'sm', true, {
      cracked: progress.cracked,
      dustFactor: initialDust,
    });
    const dustVeil = frame.querySelector<HTMLElement>('.card-frame__dust');

    const sideChildren: HTMLElement[] = [prodNode];
    if (isSelected) {
      sideChildren.push(
        h('span', { class: 'card-index__mark', text: TEXT.list.exchangeSelected }),
      );
    }

    const row = h(
      'button',
      {
        class: 'card-index__row',
        attrs: {
          type: 'button',
          'aria-current': isActive ? 'true' : 'false',
          'data-focus-id': `card-${conceptId}`,
        },
        on: { click: () => handlers.onSelectCard(conceptId) },
      },
      [
        frame,
        h('span', { class: 'card-index__main' }, [
          h('span', { class: 'card-index__name', text: meaning }),
          h('span', { class: 'card-index__meta' }, [statusNode, dueNode]),
        ]),
        h('span', { class: 'card-index__side' }, sideChildren),
      ],
    );
    index.append(row);

    updaters.push((now) => {
      const current = state.progress[conceptId]![language]!;
      prodNode.textContent = TEXT.list.production(
        formatCardProduction(conceptProductionPerSecond(state, conceptId, language, now)),
      );
      const status = statusFor(state, conceptId, language, now);
      statusNode.textContent = status.text;
      statusNode.className = `card-index__status list-status list-status--${status.tone}`;
      setDueText(dueNode, current.dueAt, now);
      if (dustVeil) {
        dustVeil.style.opacity = String(dustVeilOpacity(dustFactor(state, current, now)));
      }
    });
  }

  layout.append(index);
  element.append(layout);

  // --- Detalle de la carta activa -----------------------------------------
  const activeConcept = getConcept(activeId);
  const activeMeaning = meaningOf(activeConcept, state.nativeLanguage);
  const activeWord = activeConcept.words[language].word;
  const activeProgress = state.progress[activeId]![language]!;
  const activeDifficulty = activeConcept.words[language].difficulty;
  const activeStars = `${'★'.repeat(activeDifficulty)}${'☆'.repeat(3 - activeDifficulty)}`;
  const activeDust = dustFactor(state, activeProgress, view.now);
  const initialStatus = statusFor(state, activeId, language, view.now);
  const activeFrame = renderCardFrame(
    activeConcept.emoji,
    activeConcept.isAction,
    activeProgress,
    'lg',
    true,
    { cracked: activeProgress.cracked, dustFactor: activeDust },
  );
  const activeDustVeil = activeFrame.querySelector<HTMLElement>('.card-frame__dust');
  const detailProd = h('strong', { class: 'card-detail__stat-value' });
  const detailDue = h('strong', { class: 'card-detail__stat-value' });
  const statusChip = h('span', {
    class: `card-status card-status--${initialStatus.tone}`,
    text: initialStatus.text,
  });

  const actionNodes: HTMLElement[] = [];
  if (view.canSpeak) {
    actionNodes.push(
      h('button', {
        class: 'row-button row-button--speak',
        text: TEXT.actions.listen,
        title: TEXT.list.listen(activeWord),
        attrs: { type: 'button', 'aria-label': TEXT.list.listen(activeWord) },
        dataset: { focusId: `speak-${activeId}` },
        on: { click: () => handlers.onSpeak(activeId) },
      }),
    );
  }
  if (isGoldenEligible(state, activeId, language)) {
    actionNodes.push(
      h('button', {
        class: 'row-button row-button--golden',
        text: TEXT.list.goldenButton(CONFIG.golden.cost),
        title: goldenAffordable ? TEXT.list.goldenButtonTitle : TEXT.list.goldenNotEnough,
        disabled: !goldenAffordable,
        attrs: { type: 'button' },
        dataset: { focusId: `golden-${activeId}` },
        on: { click: () => handlers.onBuyGolden(activeId) },
      }),
    );
    if (!goldenAffordable) {
      actionNodes.push(h('span', { class: 'row-reason', text: TEXT.list.goldenNotEnough }));
    }
  } else if (
    activeProgress.level === CONFIG.question.maxLevel &&
    !activeProgress.golden &&
    activeProgress.streakLevel5 > 0
  ) {
    actionNodes.push(
      h('span', {
        class: 'golden-hint',
        text: TEXT.list.goldenProgress(
          Math.min(activeProgress.streakLevel5, CONFIG.golden.requiredStreak),
          CONFIG.golden.requiredStreak,
        ),
        title: TEXT.list.goldenButtonTitle,
      }),
    );
  }
  if (isExchangeEligible(state, activeId, language)) {
    const isSelected = view.selected.includes(activeId);
    const capped = view.selected.length >= 2 && !isSelected;
    const label = isSelected ? TEXT.list.exchangeSelected : TEXT.list.exchangeAdd;
    actionNodes.push(
      h('button', {
        class: `row-button row-button--exchange${isSelected ? ' is-selected' : ''}`,
        text: label,
        title: TEXT.list.exchangeBarHint,
        disabled: capped,
        attrs: {
          type: 'button',
          'aria-pressed': String(isSelected),
          'aria-label': `${label}: ${activeMeaning}`,
        },
        dataset: { focusId: `exchange-${activeId}` },
        on: { click: () => handlers.onToggleExchange(activeId) },
      }),
    );
  }

  const detailChildren: HTMLElement[] = [
    h('div', { class: 'card-detail__top' }, [
      activeFrame,
      h('div', { class: 'card-detail__identity' }, [
        h('div', { class: 'card-detail__badges' }, [
          h('span', { class: 'card-detail__level', text: TEXT.list.level(activeProgress.level) }),
          h('span', {
            class: 'stars',
            text: activeStars,
            title: TEXT.question.difficultyLabel(activeDifficulty),
            attrs: { role: 'img', 'aria-label': TEXT.question.difficultyLabel(activeDifficulty) },
          }),
          statusChip,
        ]),
        h('h3', { class: 'card-detail__name', text: activeMeaning }),
        h('p', { class: 'card-detail__word', text: activeWord }),
      ]),
      h('button', {
        class: 'sheet-close',
        text: '✕',
        title: TEXT.list.closeDetail,
        attrs: {
          type: 'button',
          'aria-label': TEXT.list.closeDetail,
          'data-focus-id': 'detail-close',
          'data-sheet-focus': '',
        },
        on: { click: () => handlers.onCloseDetail() },
      }),
    ]),
    h('div', { class: 'card-detail__stats' }, [
      h('div', { class: 'card-detail__stat' }, [
        h('span', { class: 'card-detail__stat-label', text: TEXT.list.productionLabel }),
        detailProd,
      ]),
      h('div', { class: 'card-detail__stat' }, [
        h('span', { class: 'card-detail__stat-label', text: TEXT.list.nextReview }),
        detailDue,
      ]),
    ]),
  ];
  if (actionNodes.length > 0) {
    detailChildren.push(h('div', { class: 'card-detail__actions' }, actionNodes));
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
    detailChildren.push(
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

  const detailAttrs: Record<string, string> = {
    'aria-label': TEXT.list.detailLabel,
    role: view.detailOpen ? 'dialog' : 'region',
  };
  if (view.detailOpen) {
    detailAttrs['aria-modal'] = 'true';
  }
  const detail = h(
    'aside',
    {
      class: `card-detail${view.detailOpen ? ' is-open' : ''}`,
      attrs: detailAttrs,
      dataset: { sheet: '' },
    },
    detailChildren,
  );
  layout.append(detail);

  if (view.detailOpen) {
    element.append(
      h('div', {
        class: 'sheet-backdrop',
        attrs: { 'aria-hidden': 'true' },
        on: { click: () => handlers.onCloseDetail() },
      }),
    );
  }

  updaters.push((now) => {
    const current = state.progress[activeId]![language]!;
    detailProd.textContent = TEXT.list.production(
      formatCardProduction(conceptProductionPerSecond(state, activeId, language, now)),
    );
    const status = statusFor(state, activeId, language, now);
    statusChip.textContent = status.text;
    statusChip.className = `card-status card-status--${status.tone}`;
    setDueText(detailDue, current.dueAt, now);
    if (activeDustVeil) {
      activeDustVeil.style.opacity = String(dustVeilOpacity(dustFactor(state, current, now)));
    }
  });

  const update = (now: number) => {
    for (const updater of updaters) {
      updater(now);
    }
  };
  update(view.now);

  return { element, update };
}
