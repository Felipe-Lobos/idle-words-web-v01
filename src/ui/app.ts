import { getConcept, meaningOf } from '../data/concepts';
import {
  LEARNING_LANGUAGES,
  NATIVE_LANGUAGE_IDS,
  getLanguage,
  isLanguageId,
  languageName,
} from '../data/languages';
import { buyGolden, exchangeCards, pickOffer } from '../game/cards';
import type { Clock } from '../game/clock';
import { CONFIG } from '../game/config';
import { productionPerSecond } from '../game/economy';
import {
  acknowledgeDiscover,
  startQuestion,
  startWithAlbum,
  submitAnswer,
  useEliminateOptions,
  useFirstLetter,
} from '../game/review';
import { loadState, serializeState } from '../game/save';
import { buyChoiceOffer, buyPack, buyUpgrade } from '../game/shop';
import {
  advanceDebugDay,
  advanceTo,
  createInitialState,
  gameNow,
  ownedIn,
  pendingOfferIn,
  resetState,
  setActiveLanguage,
  setDailyLimit,
  setNativeLanguage,
  setShopAlbum,
  setSound,
} from '../game/state';
import type {
  AlbumId,
  AnswerResult,
  ConceptId,
  DailyLimit,
  GameState,
  LanguageId,
  NativeLanguageId,
  QuestionSession,
  Result,
  ShopAlbumId,
  UpgradeKind,
} from '../game/types';
import type { SoundPlayer } from '../platform/audio';
import { SHOW_TEST_PANEL } from '../platform/features';
import type { SaveStorage } from '../platform/storage';
import { applyTheme, saveTheme } from '../platform/theme';
import type { SpeechPlayer } from '../platform/tts';
import { albumsSignature, createAlbumsTab, type AlbumsTabHandlers } from './albumsTab';
import { h } from './dom';
import { formatDecimal, formatSparks } from './format';
import { TEXT, setUiLocale } from './i18n';
import { speakerIcon, themeIcon } from './icons';
import { createListTab, listSignature, type ListTabHandlers, type ListTabInstance } from './listTab';
import {
  countdownText,
  createFeedbackPanel,
  createQuestionPanel,
  type AnsweredResult,
} from './questionPanel';
import {
  createShopTab,
  shopReasonText,
  shopSignature,
  type ShopTabHandlers,
} from './shopTab';
import {
  createTestPanel,
  testPanelSignature,
  type ResetStep,
  type TestPanelHandlers,
  type TestPanelView,
} from './testPanel';

export interface AppOptions {
  root: HTMLElement;
  storage: SaveStorage;
  clock: Clock;
  sound: SoundPlayer;
  speech: SpeechPlayer;
}

type TabId = 'list' | 'albums' | 'shop';

const TAB_IDS: readonly TabId[] = ['list', 'albums', 'shop'];

const INTERACTIVE_SELECTOR = 'button, a[href], input, select, textarea';

function tabLabel(id: TabId): string {
  if (id === 'list') {
    return TEXT.tabs.list;
  }
  if (id === 'albums') {
    return TEXT.tabs.albums;
  }
  return TEXT.tabs.shop;
}

/** Pantalla previa al primer arranque: elige el idioma nativo (interfaz y significados). */
function renderLanguagePicker(root: HTMLElement, onPick: (locale: NativeLanguageId) => void): void {
  const spanishButton = h('button', {
    class: 'primary-button language-picker__option',
    text: TEXT.languagePicker.spanish,
    attrs: { type: 'button', lang: 'es' },
    on: { click: () => onPick('es') },
  });
  const englishButton = h('button', {
    class: 'primary-button language-picker__option',
    text: TEXT.languagePicker.english,
    attrs: { type: 'button', lang: 'en' },
    on: { click: () => onPick('en') },
  });
  root.replaceChildren(
    h('div', { class: 'app' }, [
      h('main', { class: 'language-picker' }, [
        h('span', { class: 'language-picker__brand', text: TEXT.header.appName }),
        h('h1', { class: 'language-picker__title', text: TEXT.languagePicker.title }),
        h('p', { class: 'language-picker__subtitle', text: TEXT.languagePicker.subtitle }),
        h('div', { class: 'language-picker__options' }, [spanishButton, englishButton]),
      ]),
    ]),
  );
  spanishButton.focus();
}

/**
 * Punto de entrada: carga la partida o muestra el selector de idioma en el primer arranque.
 * Si el navegador bloquea el guardado, el primer arranque continúa en memoria con un aviso
 * en lugar de recargar en bucle hacia el selector.
 */
export function createApp(options: AppOptions): void {
  const { root, storage, clock } = options;
  const wallNow = clock.now();
  const loaded = loadState(storage.read(), wallNow);

  if (loaded.status === 'empty') {
    renderLanguagePicker(root, (locale) => {
      const fresh = createInitialState(wallNow, locale);
      if (storage.write(serializeState(fresh))) {
        window.location.reload();
        return;
      }
      runGame(options, fresh, loaded.status, true);
    });
    return;
  }

  runGame(options, loaded.state, loaded.status, false);
}

/**
 * Controlador de la interfaz: conecta el estado puro con el DOM, el guardado local,
 * el reloj real y los sonidos. El panel de pregunta no se desmonta al cambiar de pestaña.
 */
function runGame(
  options: AppOptions,
  state: GameState,
  loadStatus: string,
  storageBlocked: boolean,
): void {
  const { root, storage, clock, sound, speech } = options;
  const canSpeak = speech.isSupported();
  setUiLocale(state.nativeLanguage);
  document.documentElement.lang = state.nativeLanguage;
  advanceTo(state, gameNow(state, clock.now()));

  // --- Estado de la interfaz ----------------------------------------------
  let activeTab: TabId = 'list';
  let session: QuestionSession | null = null;
  let feedback: AnsweredResult | null = null;
  let feedbackToken = 0;
  let storageWarningShown = false;
  let selected: ConceptId[] = [];
  let exchangeMessage: string | null = null;
  let shopMessage: string | null = null;
  let testMessage: string | null = null;
  let resetStep: ResetStep = 0;
  let focusedCard: ConceptId | null = null;
  let listDetailOpen = false;
  let focusedAlbum: AlbumId | null = null;
  let albumDetailOpen = false;
  let listInstance: ListTabInstance | null = null;
  /** Mismo corte que la hoja de estilos: rail lateral en escritorio, barras y hojas en móvil. */
  const mobileQuery = window.matchMedia('(max-width: 959px)');
  let listSig = '';
  let albumsSig = '';
  let shopSig = '';
  let testPanelSig = '';
  let lastPersistedAt = Date.now();

  const now = (): number => gameNow(state, clock.now());

  function persist(): boolean {
    const ok = storage.write(serializeState(state));
    lastPersistedAt = Date.now();
    if (!ok && !storageWarningShown) {
      storageWarningShown = true;
      showNotice(TEXT.notices.storageBlocked);
    }
    return ok;
  }

  function showNotice(text: string): void {
    noticeSlot.replaceChildren(createNoticeBanner(text));
  }

  // --- Esqueleto del DOM ---------------------------------------------------
  const sparksValue = h('strong', { class: 'sparks__value' });
  const rateValue = h('span', { class: 'sparks__rate' });
  const sparksBox = h('div', { class: 'sparks', title: TEXT.header.sparksLabel }, [
    h('span', { class: 'sparks__icon', text: '✨', attrs: { 'aria-hidden': 'true' } }),
    sparksValue,
    rateValue,
  ]);
  sparksBox.addEventListener('animationend', () => sparksBox.classList.remove('is-bumping'));

  const learningLanguages = LEARNING_LANGUAGES.filter(
    (language) => language.id !== state.nativeLanguage,
  );
  const languageSelect = h(
    'select',
    { class: 'language-select', attrs: { 'aria-label': TEXT.header.languageLabel } },
    learningLanguages.map((language) =>
      h('option', {
        text: languageName(language, state.nativeLanguage),
        attrs: { value: language.id },
      }),
    ),
  );
  languageSelect.addEventListener('change', () => {
    const value = languageSelect.value;
    if (isLanguageId(value)) {
      changeLanguage(value);
    }
  });

  const learningField = h('label', { class: 'header-field header-field--learning' }, [
    h('span', {
      class: 'header-field__label',
      text: TEXT.header.languageShort,
      attrs: { 'aria-hidden': 'true' },
    }),
    languageSelect,
  ]);

  const soundButton = h('button', {
    class: 'icon-button settings-row__toggle',
    attrs: { type: 'button' },
    on: { click: toggleSound },
  });
  const themeButton = h('button', {
    class: 'icon-button settings-row__toggle',
    attrs: { type: 'button' },
    on: { click: toggleTheme },
  });
  const soundValue = h('span', { class: 'settings-row__value' });
  const themeValue = h('span', { class: 'settings-row__value' });

  const settingsButton = h('button', {
    class: 'settings-button',
    title: TEXT.header.settings,
    attrs: { type: 'button', 'aria-label': TEXT.header.settings },
    on: { click: openSettings },
  }, [h('span', { class: 'settings-button__text', text: TEXT.header.settings })]);

  const tabButtons = new Map<TabId, HTMLButtonElement>();
  const tabsNav = h('nav', {
    class: 'tabs',
    attrs: { role: 'tablist', 'aria-label': TEXT.tabs.ariaLabel },
  });
  for (const tabId of TAB_IDS) {
    const button = h('button', {
      class: 'tab-button',
      text: tabLabel(tabId),
      attrs: {
        type: 'button',
        role: 'tab',
        id: `tab-${tabId}`,
        'aria-controls': 'tab-content',
        'aria-selected': 'false',
      },
      on: { click: () => switchTab(tabId) },
    });
    tabButtons.set(tabId, button);
    tabsNav.append(button);
  }

  const header = h('header', { class: 'app-header' }, [
    h('h1', { class: 'app-brand', text: TEXT.header.appName }),
    sparksBox,
    learningField,
    tabsNav,
    settingsButton,
  ]);

  const noticeSlot = h('div', { class: 'notice-slot' });
  const loadNotice = createLoadNotice(loadStatus);
  if (loadNotice) {
    noticeSlot.append(loadNotice);
  }
  if (storageBlocked) {
    storageWarningShown = true;
    noticeSlot.append(createNoticeBanner(TEXT.notices.storageBlocked));
  }

  const panel = h('section', {
    class: 'question-panel',
    dataset: { panel: '' },
    attrs: { 'aria-label': TEXT.question.panelLabel },
  });

  const tabPanel = h('div', {
    class: 'tab-content',
    attrs: { id: 'tab-content', role: 'tabpanel' },
  });
  const main = h('main', { class: 'app-main' }, [tabPanel]);

  const testFooter = SHOW_TEST_PANEL
    ? h('div', { class: 'settings-test', dataset: { testPanel: '' } })
    : null;

  // --- Ajustes: diálogo con idioma de interfaz, sonido, tema y datos de prueba
  const nativeButtons = new Map<NativeLanguageId, HTMLButtonElement>();
  const nativeOptions = NATIVE_LANGUAGE_IDS.map((id) => {
    const button = h('button', {
      class: 'segmented__option',
      text: id === 'es' ? TEXT.languagePicker.spanish : TEXT.languagePicker.english,
      attrs: { type: 'button', lang: id, 'aria-pressed': String(id === state.nativeLanguage) },
      on: { click: () => changeNativeLanguage(id) },
    });
    nativeButtons.set(id, button);
    return button;
  });

  const settingsClose = h('button', {
    class: 'icon-button settings-dialog__close',
    text: '✕',
    title: TEXT.settings.close,
    attrs: { type: 'button', 'aria-label': TEXT.settings.close },
    on: { click: closeSettings },
  });

  const settingsSections: HTMLElement[] = [
    h('section', { class: 'settings-section' }, [
      h('h3', { class: 'settings-section__title', text: TEXT.settings.interfaceTitle }),
      h('span', { class: 'settings-label', text: TEXT.settings.nativeLabel }),
      h(
        'div',
        {
          class: 'segmented',
          attrs: { role: 'group', 'aria-label': TEXT.settings.nativeLabel },
        },
        nativeOptions,
      ),
      h('p', { class: 'settings-help', text: TEXT.settings.nativeHelp }),
    ]),
    h('section', { class: 'settings-section' }, [
      h('h3', { class: 'settings-section__title', text: TEXT.settings.soundThemeTitle }),
      h('div', { class: 'settings-list' }, [
        h('div', { class: 'settings-row' }, [
          soundButton,
          h('span', { class: 'settings-row__label', text: TEXT.settings.soundLabel }),
          soundValue,
        ]),
        h('div', { class: 'settings-row' }, [
          themeButton,
          h('span', { class: 'settings-row__label', text: TEXT.settings.themeLabel }),
          themeValue,
        ]),
      ]),
    ]),
  ];
  if (testFooter) {
    settingsSections.push(
      h('section', { class: 'settings-section' }, [
        h('h3', { class: 'settings-section__title', text: TEXT.settings.advancedTitle }),
        h('details', { class: 'settings-advanced' }, [
          h('summary', { class: 'settings-advanced__summary', text: TEXT.testPanel.title }),
          testFooter,
        ]),
      ]),
    );
  }

  const settingsDialog = h(
    'dialog',
    {
      class: 'settings-dialog',
      attrs: { 'aria-labelledby': 'settings-title' },
    },
    [
      h('div', { class: 'settings-dialog__inner' }, [
        h('header', { class: 'settings-dialog__header' }, [
          h('h2', {
            class: 'settings-dialog__title',
            text: TEXT.settings.title,
            attrs: { id: 'settings-title' },
          }),
          settingsClose,
        ]),
        h('div', { class: 'settings-dialog__body' }, settingsSections),
      ]),
    ],
  );
  settingsDialog.addEventListener('click', (event) => {
    if (event.target === settingsDialog) {
      settingsDialog.close();
    }
  });
  settingsDialog.addEventListener('close', () => {
    settingsButton.focus({ preventScroll: true });
  });

  const content = h('div', { class: 'app-content' }, [noticeSlot, panel, main]);
  root.replaceChildren(h('div', { class: 'app' }, [header, content, settingsDialog]));

  function openSettings(): void {
    if (!settingsDialog.open) {
      settingsDialog.showModal();
    }
  }

  function closeSettings(): void {
    if (settingsDialog.open) {
      settingsDialog.close();
    }
  }

  function syncNativeButtons(): void {
    for (const [id, button] of nativeButtons) {
      button.setAttribute('aria-pressed', String(id === state.nativeLanguage));
    }
  }

  tabsNav.addEventListener('keydown', (event) => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const order = TAB_IDS;
    const currentIndex = order.indexOf(activeTab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % order.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + order.length) % order.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else {
      nextIndex = order.length - 1;
    }
    const nextTab = order[nextIndex]!;
    switchTab(nextTab);
    tabButtons.get(nextTab)?.focus();
  });

  tabPanel.addEventListener('keydown', (event) => {
    const overlayOpen =
      (activeTab === 'list' && listDetailOpen) || (activeTab === 'albums' && albumDetailOpen);
    if (!overlayOpen || !mobileQuery.matches) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (activeTab === 'list') {
        handleCloseDetail();
      } else {
        handleCloseAlbum();
      }
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const container = tabPanel.querySelector<HTMLElement>('[data-sheet]');
    if (!container) {
      return;
    }
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    if (focusables.length === 0) {
      return;
    }
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const current = document.activeElement;
    if (!container.contains(current)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && current === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  });

  // El rail de escritorio y las barras de móvil pueden cambiar de alto con el zoom: el CSS usa
  // estas medidas para que el foco nunca quede tapado al desplazarse.
  const syncChromeMetrics = (): void => {
    document.documentElement.style.setProperty(
      '--sticky-header-h',
      `${Math.round(header.getBoundingClientRect().height)}px`,
    );
    document.documentElement.style.setProperty(
      '--bottom-nav-h',
      `${Math.round(tabsNav.getBoundingClientRect().height)}px`,
    );
  };
  syncChromeMetrics();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(syncChromeMetrics);
    observer.observe(header);
    observer.observe(tabsNav);
  } else {
    window.addEventListener('resize', syncChromeMetrics);
  }

  // --- Cabecera ------------------------------------------------------------
  function updateHeader(t: number): void {
    sparksValue.textContent = formatSparks(state.sparks);
    rateValue.textContent = TEXT.header.rate(formatDecimal(productionPerSecond(state, t), 2));
    rateValue.title = TEXT.header.rateLabel;
    if (languageSelect.value !== state.activeLanguage) {
      languageSelect.value = state.activeLanguage;
    }
    const soundTitle = state.settings.sound
      ? TEXT.header.soundOnTitle
      : TEXT.header.soundOffTitle;
    const soundState = String(state.settings.sound);
    if (soundButton.dataset.sound !== soundState) {
      soundButton.dataset.sound = soundState;
      soundButton.replaceChildren(speakerIcon(state.settings.sound));
    }
    soundButton.title = soundTitle;
    soundButton.setAttribute(
      'aria-label',
      `${TEXT.settings.soundLabel}: ${
        state.settings.sound ? TEXT.settings.soundOn : TEXT.settings.soundOff
      }`,
    );
    soundButton.setAttribute('aria-pressed', String(state.settings.sound));
    soundValue.textContent = state.settings.sound
      ? TEXT.settings.soundOn
      : TEXT.settings.soundOff;

    const isDark = document.documentElement.dataset.theme === 'dark';
    themeButton.title = isDark ? TEXT.header.themeToLight : TEXT.header.themeToDark;
    themeButton.setAttribute(
      'aria-label',
      `${TEXT.settings.themeLabel}: ${
        isDark ? TEXT.settings.themeDark : TEXT.settings.themeLight
      }`,
    );
    themeButton.setAttribute('aria-pressed', String(isDark));
    const themeState = String(isDark);
    if (themeButton.dataset.theme !== themeState) {
      themeButton.dataset.theme = themeState;
      themeButton.replaceChildren(themeIcon(isDark));
    }
    themeValue.textContent = isDark ? TEXT.settings.themeDark : TEXT.settings.themeLight;
  }

  function toggleSound(): void {
    setSound(state, !state.settings.sound);
    persist();
    updateHeader(now());
  }

  function toggleTheme(): void {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    saveTheme(next);
    updateHeader(now());
  }

  function playReward(): void {
    if (state.settings.sound) {
      sound.playReward();
    }
  }

  function pulseSparks(): void {
    sparksBox.classList.remove('is-bumping');
    void sparksBox.offsetWidth;
    sparksBox.classList.add('is-bumping');
  }

  function speakConcept(conceptId: ConceptId): void {
    const word = getConcept(conceptId).words[state.activeLanguage];
    // En japonés se pronuncia el kana oculto (ttsText); el resto usa la palabra mostrada.
    speech.speak(word.ttsText ?? word.word, getLanguage(state.activeLanguage).speechLang);
  }

  /** Cambia el idioma nativo (interfaz y significados). Se guarda y se recarga la página. */
  function changeNativeLanguage(native: NativeLanguageId): void {
    if (native === state.nativeLanguage) {
      return;
    }
    const previousNative = state.nativeLanguage;
    const previousActive = state.activeLanguage;
    advanceTo(state, now());
    setNativeLanguage(state, native);
    if (persist()) {
      window.location.reload();
      return;
    }
    state.nativeLanguage = previousNative;
    state.activeLanguage = previousActive;
    syncNativeButtons();
  }

  function changeLanguage(language: LanguageId): void {
    setActiveLanguage(state, language);
    selected = [];
    exchangeMessage = null;
    shopMessage = null;
    focusedCard = null;
    listDetailOpen = false;
    focusedAlbum = null;
    albumDetailOpen = false;
    invalidateFeedback();
    session = null;
    persist();
    const t = now();
    updateHeader(t);
    ensureSession(t);
    syncActiveTab(t, true);
    syncTestPanel();
  }

  // --- Panel de pregunta ---------------------------------------------------
  function invalidateFeedback(): void {
    feedbackToken += 1;
    feedback = null;
    delete panel.dataset.feedback;
  }

  function syncHintButtons(): void {
    const buttons = panel.querySelectorAll<HTMLButtonElement>('button[data-hint-cost]');
    for (const button of buttons) {
      const used = button.dataset.hintUsed === 'true';
      const cost = Number(button.dataset.hintCost);
      const affordable = state.sparks >= cost;
      button.disabled = used || !affordable;
      button.title =
        !used && !affordable ? TEXT.question.hintNotEnough : (button.dataset.hintTitle ?? '');
      const describedBy = button.getAttribute('aria-describedby');
      if (!describedBy) {
        continue;
      }
      const reason = document.getElementById(describedBy);
      if (!reason) {
        continue;
      }
      if (!used && !affordable) {
        reason.textContent = TEXT.question.hintNotEnough;
        reason.dataset.hintReason = 'true';
      } else if (reason.dataset.hintReason === 'true') {
        delete reason.dataset.hintReason;
        reason.textContent = '';
      }
    }
  }

  function renderCurrentQuestion(t: number): void {
    if (feedback || !session) {
      return;
    }
    delete panel.dataset.feedback;
    const content = createQuestionPanel({
      state,
      now: t,
      session,
      canSpeak,
      onChooseAlbum: handleChooseAlbum,
      onUnderstood: handleUnderstood,
      onPickOffer: handlePickOffer,
      onAnswer: handleAnswer,
      onEliminate: handleEliminate,
      onFirstLetter: handleFirstLetter,
      onSpeak: speakConcept,
    });
    panel.replaceChildren(content);
    syncHintButtons();
    const active = document.activeElement;
    const focusIsNearPanel =
      !active || active === document.body || panel.contains(active);
    const autofocus = panel.querySelector<HTMLInputElement>('[data-autofocus]');
    if (autofocus && focusIsNearPanel) {
      autofocus.focus({ preventScroll: true });
    }
  }

  function focusQuestionStart(): void {
    const target =
      panel.querySelector<HTMLElement>('[data-autofocus]') ??
      panel.querySelector<HTMLElement>(
        '.option-button:not(:disabled), .album-choice, .offer-card, .primary-button, .panel-title',
      );
    target?.focus({ preventScroll: true });
  }

  /** Crea una sesión si no hay o si la cuenta regresiva ya venció; renderiza si cambió. */
  function ensureSession(t: number): void {
    if (feedback) {
      return;
    }
    let needsRender = false;
    if (!session) {
      session = startQuestion(state, t);
      needsRender = true;
    } else {
      const question = session.question;
      if (
        question.kind === 'countdown' &&
        (!Number.isFinite(question.nextAt) || t >= question.nextAt)
      ) {
        session = startQuestion(state, t);
        needsRender = true;
      } else if (question.kind === 'onboarding' && ownedIn(state).length > 0) {
        session = startQuestion(state, t);
        needsRender = true;
      } else if (question.kind === 'offer' && !pendingOfferIn(state)) {
        session = startQuestion(state, t);
        needsRender = true;
      }
    }
    if (needsRender) {
      renderCurrentQuestion(t);
    }
  }

  function updateQuestionDynamic(t: number): void {
    const countdown = panel.querySelector<HTMLElement>('[data-countdown]');
    if (countdown) {
      countdown.textContent = countdownText(Number(countdown.dataset.nextAt), t);
    }
    syncHintButtons();
  }

  function continueAfterAction(t: number): void {
    session = null;
    ensureSession(t);
    updateHeader(t);
    syncActiveTab(t, false);
    syncTestPanel();
  }

  function handleChooseAlbum(albumId: AlbumId): void {
    const t = now();
    try {
      startWithAlbum(state, albumId, t);
    } catch {
      // Solo se puede elegir álbum inicial cuando aún no hay cartas.
      return;
    }
    shopMessage = null;
    persist();
    continueAfterAction(t);
  }

  function handleUnderstood(): void {
    if (!session) {
      return;
    }
    const t = now();
    acknowledgeDiscover(state, session, t);
    persist();
    continueAfterAction(t);
  }

  function handlePickOffer(conceptId: ConceptId): void {
    const t = now();
    const result = pickOffer(state, conceptId, t);
    if (!result.ok) {
      return;
    }
    exchangeMessage = null;
    shopMessage = null;
    persist();
    continueAfterAction(t);
  }

  function handleAnswer(response: string): AnswerResult {
    if (!session || feedback) {
      throw new Error('No hay pregunta activa');
    }
    const t = now();
    const result = submitAnswer(state, session, response, t);
    if (result.status === 'retry') {
      return result;
    }

    persist();
    if (state.settings.sound) {
      if (result.correct) {
        sound.playCorrect();
      } else {
        sound.playWrong();
      }
    }
    if (result.correct) {
      pulseSparks();
    }

    feedbackToken += 1;
    const token = feedbackToken;
    feedback = result;
    panel.dataset.feedback = result.correct ? 'correct' : 'wrong';
    const feedbackEl = createFeedbackPanel(result, {
      canSpeak,
      onSpeak: () => speakConcept(result.correctConceptId),
      onNext: () => finishFeedback(token),
      nativeLanguage: state.nativeLanguage,
    });
    panel.replaceChildren(feedbackEl);
    updateHeader(t);
    syncActiveTab(t, false);
    feedbackEl.querySelector<HTMLElement>('[data-feedback-focus]')?.focus({ preventScroll: true });

    return result;
  }

  /** Cierra el feedback (solo con el botón Siguiente) y prepara la siguiente pregunta. */
  function finishFeedback(token: number): void {
    if (token !== feedbackToken) {
      return;
    }
    const active = document.activeElement;
    const keepFocus =
      active instanceof HTMLElement && panel.contains(active) && active.matches(INTERACTIVE_SELECTOR);
    feedbackToken += 1;
    feedback = null;
    session = null;
    const nextNow = now();
    ensureSession(nextNow);
    if (keepFocus) {
      focusQuestionStart();
    }
    updateHeader(nextNow);
    syncActiveTab(nextNow, false);
  }

  function handleEliminate(): Result<{ removed: string[] }> {
    if (!session) {
      return { ok: false, reason: 'invalid' };
    }
    const t = now();
    const result = useEliminateOptions(state, session, t);
    if (result.ok) {
      persist();
      updateHeader(t);
      renderCurrentQuestion(t);
      panel.querySelector<HTMLButtonElement>('.option-button:not(:disabled)')?.focus({
        preventScroll: true,
      });
      syncActiveTab(t, false);
    }
    return result;
  }

  function handleFirstLetter(): Result<{ letter: string }> {
    if (!session) {
      return { ok: false, reason: 'invalid' };
    }
    const t = now();
    const result = useFirstLetter(state, session, t);
    if (result.ok) {
      persist();
      updateHeader(t);
      syncActiveTab(t, false);
    }
    return result;
  }

  // --- Pestaña Lista -------------------------------------------------------
  const listHandlers: ListTabHandlers = {
    onSelectCard: handleSelectCard,
    onCloseDetail: handleCloseDetail,
    onToggleExchange: handleToggleExchange,
    onConfirmExchange: handleConfirmExchange,
    onCancelExchange: handleCancelExchange,
    onBuyGolden: handleBuyGolden,
    onSpeak: speakConcept,
  };

  /**
   * Sustituye el contenido de la pestaña conservando el foco si estaba en un control
   * con `data-focus-id`; si ese control desaparece, enfoca el destino de reserva.
   */
  function replacePanel(next: HTMLElement): void {
    const active = document.activeElement;
    const activeInPanel = active instanceof HTMLElement && tabPanel.contains(active);
    const focusKey = activeInPanel
      ? (active.closest<HTMLElement>('[data-focus-id]')?.dataset.focusId ?? null)
      : null;
    tabPanel.replaceChildren(next);
    if (!activeInPanel) {
      return;
    }
    let target = focusKey
      ? tabPanel.querySelector<HTMLElement>(`[data-focus-id="${focusKey}"]`)
      : null;
    if (!target || (target as HTMLButtonElement).disabled) {
      target = tabPanel.querySelector<HTMLElement>('[data-focus-fallback]');
    }
    target?.focus({ preventScroll: true });
  }

  function syncList(t: number, force: boolean): void {
    const view = {
      state,
      now: t,
      selected,
      message: exchangeMessage,
      canSpeak,
      focusedCard,
      detailOpen: listDetailOpen,
    };
    const signature = listSignature(view);
    if (force || !listInstance || signature !== listSig) {
      listSig = signature;
      listInstance = createListTab(view, listHandlers);
      replacePanel(listInstance.element);
    }
    listInstance.update(t);
  }

  function handleSelectCard(conceptId: ConceptId): void {
    focusedCard = conceptId;
    if (mobileQuery.matches) {
      listDetailOpen = true;
    }
    const t = now();
    syncActiveTab(t, false);
    if (listDetailOpen) {
      tabPanel.querySelector<HTMLElement>('[data-sheet-focus]')?.focus({ preventScroll: true });
    }
  }

  function handleCloseDetail(): void {
    listDetailOpen = false;
    const t = now();
    syncActiveTab(t, false);
    if (focusedCard) {
      tabPanel
        .querySelector<HTMLElement>(`[data-focus-id="card-${focusedCard}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  function handleToggleExchange(conceptId: ConceptId): void {
    if (selected.includes(conceptId)) {
      selected = selected.filter((id) => id !== conceptId);
    } else if (selected.length < 2) {
      selected = [...selected, conceptId];
    }
    exchangeMessage = null;
    const t = now();
    updateHeader(t);
    syncActiveTab(t, false);
  }

  function handleCancelExchange(): void {
    selected = [];
    exchangeMessage = null;
    syncActiveTab(now(), false);
  }

  function handleConfirmExchange(): void {
    if (selected.length !== 2) {
      return;
    }
    const t = now();
    const result = exchangeCards(state, selected, t);
    if (!result.ok) {
      exchangeMessage =
        result.reason === 'not-enough-cards' ? TEXT.list.exchangeNoCards : TEXT.list.actionFailed;
      syncActiveTab(t, false);
      return;
    }
    const native = state.nativeLanguage;
    const removedNames = result.removed
      .map((id) => meaningOf(getConcept(id), native))
      .join(' + ');
    const gained = getConcept(result.gained);
    const gainedLabel = `${gained.emoji}${gained.isAction ? '⚡' : ''} ${meaningOf(gained, native)}`;
    exchangeMessage = TEXT.list.exchangeDone(removedNames, gainedLabel);
    selected = [];
    focusedCard = result.gained;
    listDetailOpen = false;
    persist();
    playReward();
    continueAfterAction(now());
  }

  function handleBuyGolden(conceptId: ConceptId): void {
    const t = now();
    const result = buyGolden(state, conceptId, t);
    if (!result.ok) {
      exchangeMessage =
        result.reason === 'not-enough-sparks' ? TEXT.list.goldenNotEnough : TEXT.list.actionFailed;
      syncActiveTab(t, false);
      return;
    }
    exchangeMessage = TEXT.list.goldenDone(
      meaningOf(getConcept(conceptId), state.nativeLanguage),
    );
    selected = [];
    listDetailOpen = false;
    persist();
    playReward();
    continueAfterAction(now());
  }

  // --- Pestaña Tienda ------------------------------------------------------
  const shopHandlers: ShopTabHandlers = {
    onSelectAlbum: handleSelectShopAlbum,
    onBuyChoice: handleBuyChoice,
    onBuyPack: handleBuyPack,
    onBuyUpgrade: handleBuyUpgrade,
  };

  function syncShop(t: number, force: boolean): void {
    const view = { state, now: t, message: shopMessage };
    const signature = shopSignature(view);
    if (force || signature !== shopSig) {
      shopSig = signature;
      replacePanel(createShopTab(view, shopHandlers));
    }
  }

  function handleSelectShopAlbum(album: ShopAlbumId): void {
    const t = now();
    advanceTo(state, t);
    try {
      setShopAlbum(state, album);
    } catch {
      return;
    }
    shopMessage = null;
    persist();
    updateHeader(t);
    syncActiveTab(t, false);
    syncTestPanel();
  }

  function handleBuyChoice(): void {
    const t = now();
    const result = buyChoiceOffer(state, t);
    if (!result.ok) {
      shopMessage = shopReasonText(result.reason);
      syncActiveTab(t, false);
      return;
    }
    shopMessage = null;
    session = null;
    persist();
    playReward();
    continueAfterAction(t);
  }

  function handleBuyPack(): void {
    const t = now();
    const result = buyPack(state, t);
    if (!result.ok) {
      shopMessage = shopReasonText(result.reason);
      syncActiveTab(t, false);
      return;
    }
    const gainedNames = result.concepts
      .map((conceptId) => {
        const concept = getConcept(conceptId);
        return `${concept.emoji}${concept.isAction ? '⚡' : ''} ${meaningOf(concept, state.nativeLanguage)}`;
      })
      .join(', ');
    shopMessage = TEXT.shop.packResult(gainedNames);
    session = null;
    persist();
    playReward();
    continueAfterAction(t);
  }

  function handleBuyUpgrade(kind: UpgradeKind): void {
    const t = now();
    const result = buyUpgrade(state, kind, t);
    if (!result.ok) {
      shopMessage = shopReasonText(result.reason);
      syncActiveTab(t, false);
      return;
    }
    const perLevelBonusPercent = Math.round(CONFIG.production.upgradeBonusPerLevel * 100);
    const upgradeTitle =
      kind === 'production'
        ? TEXT.shop.upgrades.production.title(perLevelBonusPercent)
        : TEXT.shop.upgrades.dust.title;
    shopMessage = TEXT.shop.upgradeDone(upgradeTitle, result.level);
    persist();
    playReward();
    const freshNow = now();
    updateHeader(freshNow);
    syncActiveTab(freshNow, false);
    syncTestPanel();
  }

  // --- Panel de pruebas ----------------------------------------------------
  const testPanelHandlers: TestPanelHandlers = {
    onDailyLimitChange: handleDailyLimitChange,
    onPassDay: handlePassDay,
    onResetStep: handleResetStep,
    onResetConfirm: handleResetConfirm,
  };

  function syncTestPanel(force = false): void {
    if (!testFooter) {
      return;
    }
    const view: TestPanelView = { state, message: testMessage, resetStep };
    const signature = testPanelSignature(view);
    if (force || signature !== testPanelSig || !testFooter.hasChildNodes()) {
      testPanelSig = signature;
      testFooter.replaceChildren(createTestPanel(view, testPanelHandlers));
    }
  }

  function handleDailyLimitChange(limit: DailyLimit): void {
    const t = now();
    advanceTo(state, t);
    setDailyLimit(state, limit);
    testMessage = null;
    persist();
    updateHeader(t);
    syncTestPanel();
    syncActiveTab(t, false);
  }

  function handlePassDay(): void {
    const wallNow = clock.now();
    const { passiveGained } = advanceDebugDay(state, wallNow);
    testMessage = TEXT.testPanel.dayDone(formatDecimal(passiveGained, 1, 1));
    resetStep = 0;
    session = null;
    persist();
    const t = now();
    ensureSession(t);
    updateHeader(t);
    syncActiveTab(t, false);
    syncTestPanel();
  }

  function handleResetStep(step: ResetStep): void {
    resetStep = step;
    syncTestPanel();
  }

  function handleResetConfirm(): void {
    const wallNow = clock.now();
    resetState(state, wallNow);
    resetStep = 0;
    testMessage = TEXT.testPanel.resetDone;
    selected = [];
    exchangeMessage = null;
    shopMessage = null;
    focusedCard = null;
    listDetailOpen = false;
    focusedAlbum = null;
    albumDetailOpen = false;
    noticeSlot.replaceChildren();
    invalidateFeedback();
    session = null;
    activeTab = 'list';
    updateTabButtons();
    persist();
    const t = now();
    updateHeader(t);
    ensureSession(t);
    renderTabContent(t, true);
    syncTestPanel();
  }

  // --- Pestañas ------------------------------------------------------------
  const albumsHandlers: AlbumsTabHandlers = {
    onSelectAlbum: handleSelectAlbum,
    onCloseAlbum: handleCloseAlbum,
  };

  function syncAlbums(force: boolean): void {
    const view = { state, focusedAlbum, detailOpen: albumDetailOpen };
    const signature = albumsSignature(view);
    if (force || signature !== albumsSig) {
      albumsSig = signature;
      replacePanel(createAlbumsTab(view, albumsHandlers));
    }
  }

  function handleSelectAlbum(albumId: AlbumId): void {
    focusedAlbum = albumId;
    if (mobileQuery.matches) {
      albumDetailOpen = true;
    }
    const t = now();
    syncActiveTab(t, false);
    if (albumDetailOpen) {
      tabPanel.querySelector<HTMLElement>('[data-sheet-focus]')?.focus({ preventScroll: true });
    }
  }

  function handleCloseAlbum(): void {
    albumDetailOpen = false;
    const t = now();
    syncActiveTab(t, false);
    if (focusedAlbum) {
      tabPanel
        .querySelector<HTMLElement>(`[data-focus-id="album-${focusedAlbum}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  function updateTabButtons(): void {
    for (const [id, button] of tabButtons) {
      const active = id === activeTab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    tabPanel.setAttribute('aria-labelledby', `tab-${activeTab}`);
  }

  function renderTabContent(t: number, force: boolean): void {
    if (activeTab === 'list') {
      syncList(t, force);
    } else if (activeTab === 'albums') {
      syncAlbums(force);
    } else {
      syncShop(t, force);
    }
  }

  function syncActiveTab(t: number, force: boolean): void {
    renderTabContent(t, force);
  }

  function switchTab(tab: TabId): void {
    if (activeTab === tab) {
      return;
    }
    listDetailOpen = false;
    albumDetailOpen = false;
    activeTab = tab;
    updateTabButtons();
    renderTabContent(now(), true);
  }

  // --- Bucle temporal y guardado ------------------------------------------
  function tick(): void {
    const t = now();
    advanceTo(state, t);
    updateHeader(t);
    if (!feedback) {
      ensureSession(t);
      updateQuestionDynamic(t);
    }
    syncActiveTab(t, false);
    syncTestPanel();
    if (Date.now() - lastPersistedAt >= CONFIG.save.autosaveMs) {
      persist();
    }
  }

  function saveOnExit(): void {
    advanceTo(state, now());
    persist();
  }

  // --- Arranque ------------------------------------------------------------
  updateTabButtons();
  syncNativeButtons();
  const startNow = now();
  updateHeader(startNow);
  ensureSession(startNow);
  renderTabContent(startNow, true);
  syncTestPanel(true);
  persist();

  window.setInterval(tick, CONFIG.intervals.tickMs);
  mobileQuery.addEventListener('change', () => {
    if (!mobileQuery.matches && (listDetailOpen || albumDetailOpen)) {
      listDetailOpen = false;
      albumDetailOpen = false;
      syncActiveTab(now(), false);
    }
  });
  window.addEventListener('pagehide', saveOnExit);
  window.addEventListener('beforeunload', saveOnExit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveOnExit();
    } else {
      tick();
    }
  });
}

function createNoticeBanner(text: string): HTMLElement {
  const dismiss = h('button', {
    class: 'notice__dismiss',
    text: '✕',
    title: TEXT.notices.dismiss,
    attrs: { type: 'button', 'aria-label': TEXT.notices.dismiss },
  });
  const banner = h('div', { class: 'notice', attrs: { role: 'status' } }, [
    h('span', { class: 'notice__text', text }),
    dismiss,
  ]);
  dismiss.addEventListener('click', () => banner.remove());
  return banner;
}

function createLoadNotice(status: string): HTMLElement | null {
  let text: string | null = null;
  if (status === 'invalid') {
    text = TEXT.notices.invalidSave;
  } else if (status === 'version-mismatch') {
    text = TEXT.notices.versionMismatch;
  }
  return text ? createNoticeBanner(text) : null;
}
