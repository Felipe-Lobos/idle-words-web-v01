import { CONFIG } from '../game/config';
import type { DailyLimit, GameState } from '../game/types';
import { h } from './dom';
import { TEXT } from './i18n';

export type ResetStep = 0 | 1 | 2;

export interface TestPanelView {
  state: GameState;
  message: string | null;
  resetStep: ResetStep;
}

export interface TestPanelHandlers {
  onDailyLimitChange(limit: DailyLimit): void;
  onPassDay(): void;
  onResetStep(step: ResetStep): void;
  onResetConfirm(): void;
}

/** Firma estructural del panel de pruebas: solo cambia con límite, contadores, mensaje o paso de reinicio. */
export function testPanelSignature(view: TestPanelView): string {
  return JSON.stringify([view.state.dailyLimit, view.state.stats, view.message, view.resetStep]);
}

function createCounter(label: string, value: number, key: string): HTMLElement {
  return h('div', { class: 'counter', dataset: { counter: key } }, [
    h('span', { class: 'counter__label', text: label }),
    h('strong', { class: 'counter__value', text: String(value) }),
  ]);
}

function createResetFlow(view: TestPanelView, handlers: TestPanelHandlers): HTMLElement {
  if (view.resetStep === 0) {
    return h('button', {
      class: 'row-button test-panel__reset-button',
      text: TEXT.testPanel.reset,
      attrs: { type: 'button' },
      on: { click: () => handlers.onResetStep(1) },
    });
  }

  const firstStep = view.resetStep === 1;
  const warning = firstStep ? TEXT.testPanel.resetStep1 : TEXT.testPanel.resetStep2;
  const confirmButton = firstStep
    ? h('button', {
        class: 'primary-button',
        text: TEXT.testPanel.resetContinue,
        attrs: { type: 'button' },
        on: { click: () => handlers.onResetStep(2) },
      })
    : h('button', {
        class: 'danger-button',
        text: TEXT.testPanel.resetConfirm,
        attrs: { type: 'button' },
        on: { click: () => handlers.onResetConfirm() },
      });
  const cancelButton = h('button', {
    class: 'ghost-button',
    text: TEXT.testPanel.resetCancel,
    attrs: { type: 'button' },
    on: { click: () => handlers.onResetStep(0) },
  });

  return h('div', { class: `reset-confirm${firstStep ? '' : ' reset-confirm--final'}` }, [
    h('p', { class: 'reset-confirm__warning', text: warning, attrs: { role: 'alert' } }),
    h('div', { class: 'reset-confirm__actions' }, [confirmButton, cancelButton]),
  ]);
}

/** Panel de pruebas al pie de la página: límite diario, pasar un día, reinicio y contadores. */
export function createTestPanel(view: TestPanelView, handlers: TestPanelHandlers): HTMLElement {
  const { state } = view;

  const limitSelect = h(
    'select',
    {
      class: 'select-input',
      attrs: { id: 'test-daily-limit', 'aria-label': TEXT.testPanel.dailyLimit },
    },
    CONFIG.shop.dailyLimits.map((limit) =>
      h('option', {
        text: TEXT.testPanel.dailyLimitOption(limit),
        attrs: { value: String(limit) },
      }),
    ),
  );
  limitSelect.value = String(state.dailyLimit);
  limitSelect.addEventListener('change', () => {
    const value = Number(limitSelect.value);
    if (value === 5 || value === 10) {
      handlers.onDailyLimitChange(value);
    }
  });

  const children: HTMLElement[] = [
    h('div', { class: 'tab-heading' }, [
      h('h2', { class: 'tab-title', text: TEXT.testPanel.title }),
    ]),
  ];

  if (view.message) {
    children.push(
      h('p', {
        class: 'list-message test-panel__message',
        text: view.message,
        attrs: { role: 'status' },
      }),
    );
  }

  children.push(
    h('div', { class: 'test-panel__controls' }, [
      h('label', { class: 'test-panel__field', attrs: { for: 'test-daily-limit' } }, [
        h('span', { class: 'field-label', text: TEXT.testPanel.dailyLimit }),
        limitSelect,
      ]),
      h('button', {
        class: 'row-button test-panel__day',
        text: TEXT.testPanel.passDay,
        attrs: { type: 'button' },
        on: { click: () => handlers.onPassDay() },
      }),
    ]),
    h('div', { class: 'test-panel__counters' }, [
      createCounter(TEXT.testPanel.counters.choices, state.stats.choices, 'choices'),
      createCounter(TEXT.testPanel.counters.packs, state.stats.packs, 'packs'),
      createCounter(TEXT.testPanel.counters.exchanges, state.stats.exchanges, 'exchanges'),
    ]),
    createResetFlow(view, handlers),
  );

  return h(
    'section',
    { class: 'tab-panel test-panel', attrs: { 'aria-label': TEXT.testPanel.title } },
    children,
  );
}
