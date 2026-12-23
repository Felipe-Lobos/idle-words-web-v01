import { ALBUMS, ALBUM_BY_ID, albumName, isAlbumId } from '../data/albums';
import { CONFIG } from '../game/config';
import { basePrice, packPrice, upgradeCost } from '../game/economy';
import { canBuyChoice, canBuyPack, unownedInScope } from '../game/shop';
import { ownedIn, newTodayIn, pendingOfferIn } from '../game/state';
import type { FailureReason, GameState, ShopAlbumId, UpgradeKind } from '../game/types';
import { h } from './dom';
import { TEXT } from './i18n';

export interface ShopTabView {
  state: GameState;
  now: number;
  message: string | null;
}

export interface ShopTabHandlers {
  onSelectAlbum(album: ShopAlbumId): void;
  onBuyChoice(): void;
  onBuyPack(): void;
  onBuyUpgrade(kind: UpgradeKind): void;
}

/** Traduce el motivo por el que falla o se bloquea una compra. */
export function shopReasonText(reason: FailureReason): string {
  switch (reason) {
    case 'pending-offer':
      return TEXT.shop.reasons.pendingOffer;
    case 'daily-limit':
      return TEXT.shop.reasons.dailyLimit;
    case 'backlog':
      return TEXT.shop.reasons.backlog(CONFIG.shop.blockBacklogOver);
    case 'not-enough-sparks':
      return TEXT.shop.reasons.notEnoughSparks;
    case 'not-enough-cards':
      return TEXT.shop.reasons.notEnoughCards;
    case 'max-level':
      return TEXT.shop.reasons.maxLevel;
    default:
      return TEXT.shop.reasons.generic;
  }
}

/** Firma estructural de la Tienda: cambia si cambia cualquier texto o estado de botón. */
export function shopSignature(view: ShopTabView): string {
  const { state, now } = view;
  const choicePrice = basePrice(state);
  const packCost = packPrice(state);
  const choiceCheck = canBuyChoice(state, now, choicePrice);
  const packCheck = canBuyPack(state, now, packCost);
  const upgradeState = (['production', 'dust'] as const).map((kind) => {
    const level = state.upgrades[kind];
    const cost = upgradeCost(kind, level);
    return [kind, level, cost, cost !== null && state.sparks >= cost];
  });
  return JSON.stringify([
    state.activeLanguage,
    state.nativeLanguage,
    state.shopAlbum,
    ownedIn(state).length,
    unownedInScope(state).length,
    newTodayIn(state),
    state.dailyLimit,
    pendingOfferIn(state) !== null,
    choicePrice,
    packCost,
    state.sparks >= choicePrice,
    state.sparks >= packCost,
    choiceCheck,
    packCheck,
    upgradeState,
    view.message,
  ]);
}

/** Motivos que bloquean las dos compras a la vez y se muestran una sola vez encima del par. */
const SHARED_REASONS: ReadonlySet<FailureReason> = new Set([
  'pending-offer',
  'daily-limit',
  'backlog',
  'invalid',
  'already-used',
  'not-allowed',
]);

interface BuyBlockOptions {
  focusId: string;
  label: string;
  price: number;
  help: string;
  blockedReason: string | null;
  localReason: string | null;
  onClick: () => void;
}

function createBuyBlock(options: BuyBlockOptions): HTMLElement {
  const { focusId, label, price, help, blockedReason, localReason, onClick } = options;
  const button = h(
    'button',
    {
      class: 'shop-buy__button',
      disabled: blockedReason !== null,
      title: blockedReason ?? help,
      attrs: { type: 'button' },
      dataset: { focusId },
      on: { click: onClick },
    },
    [
      h('span', { class: 'shop-buy__label', text: label }),
      h('span', { class: 'shop-buy__price', text: TEXT.shop.price(price) }),
    ],
  );
  return h('div', { class: 'shop-buy' }, [
    button,
    h('p', { class: 'shop-buy__help', text: help }),
    ...(localReason ? [h('p', { class: 'shop-buy__reason', text: localReason })] : []),
  ]);
}

interface UpgradeRowOptions {
  kind: UpgradeKind;
  title: string;
  description: string;
  current: string;
  level: number;
  maxLevel: number;
  cost: number | null;
  affordable: boolean;
  onBuy: () => void;
}

function createUpgradeRow(options: UpgradeRowOptions): HTMLElement {
  const { kind, title, description, current, level, maxLevel, cost, affordable, onBuy } = options;
  const maxed = cost === null;
  const reason = maxed
    ? TEXT.shop.reasons.maxLevel
    : !affordable
      ? TEXT.shop.reasons.notEnoughSparks
      : null;
  const buttonText = cost === null ? TEXT.shop.upgrades.maxLevel : TEXT.shop.upgrades.buy(cost);
  const pips = h(
    'div',
    { class: 'upgrade-pips', attrs: { 'aria-hidden': 'true' } },
    Array.from({ length: maxLevel }, (_, index) =>
      h('span', {
        class: `upgrade-pip${index < level ? ' is-filled' : ''}`,
      }),
    ),
  );
  return h('article', { class: 'upgrade-row', dataset: { upgrade: kind } }, [
    h('div', { class: 'upgrade-row__top' }, [
      h('div', { class: 'upgrade-row__copy' }, [
        h('h4', { class: 'upgrade-row__title', text: title }),
        h('p', { class: 'upgrade-row__desc', text: description }),
      ]),
      h('button', {
        class: 'upgrade-card__buy upgrade-row__buy',
        text: buttonText,
        disabled: reason !== null,
        title: reason ?? description,
        attrs: { type: 'button' },
        dataset: { focusId: `upgrade-${kind}` },
        on: { click: onBuy },
      }),
    ]),
    h('div', { class: 'upgrade-row__meta' }, [
      h('span', { text: current }),
      h('span', {
        class: 'upgrade-row__level',
        text: TEXT.shop.upgrades[kind].level(level, maxLevel),
      }),
    ]),
    pips,
    ...(reason ? [h('p', { class: 'shop-buy__reason', text: reason })] : []),
  ]);
}

/** Pestaña Tienda: compra de cartas nuevas (elegir 1 de 3 o sobre) y mejoras. */
export function createShopTab(view: ShopTabView, handlers: ShopTabHandlers): HTMLElement {
  const { state, now } = view;
  const choicePrice = basePrice(state);
  const packCost = packPrice(state);
  const choiceCheck = canBuyChoice(state, now, choicePrice);
  const packCheck = canBuyPack(state, now, packCost);
  const newToday = newTodayIn(state);
  const pendingOffer = pendingOfferIn(state);

  const scopeRemaining = unownedInScope(state).length;
  const scopeText =
    state.shopAlbum === 'any'
      ? TEXT.shop.scopeAny
      : TEXT.shop.scopeAlbum(albumName(ALBUM_BY_ID[state.shopAlbum], state.nativeLanguage));

  const albumSelect = h(
    'select',
    {
      class: 'select-input',
      attrs: { id: 'shop-album', 'aria-label': TEXT.shop.albumLabel },
      dataset: { focusId: 'shop-album' },
    },
    [
      h('option', { text: TEXT.shop.anyAlbum, attrs: { value: 'any' } }),
      ...ALBUMS.map((album) =>
        h('option', {
          text: albumName(album, state.nativeLanguage),
          attrs: { value: album.id },
        }),
      ),
    ],
  );
  albumSelect.value = state.shopAlbum;
  albumSelect.addEventListener('change', () => {
    const value = albumSelect.value;
    if (value === 'any') {
      handlers.onSelectAlbum('any');
    } else if (isAlbumId(value)) {
      handlers.onSelectAlbum(value);
    }
  });

  const scopeRow = h('label', { class: 'shop-scope', attrs: { for: 'shop-album' } }, [
    h('span', { class: 'field-label', text: TEXT.shop.albumLabel }),
    albumSelect,
  ]);

  const percent =
    state.dailyLimit > 0 ? Math.min(100, Math.round((newToday / state.dailyLimit) * 100)) : 0;
  const progressFill = h('span', { class: 'shop-progress__fill' });
  progressFill.style.width = `${percent}%`;

  const overview = h('div', { class: 'shop-overview' }, [
    scopeRow,
    h('div', { class: 'shop-stats' }, [
      h('div', { class: 'shop-stat' }, [
        h('span', { class: 'shop-stat__label', text: TEXT.shop.newTodayLabel }),
        h('strong', {
          class: 'shop-stat__value',
          text: `${newToday}/${state.dailyLimit}`,
        }),
      ]),
      h('div', { class: 'shop-stat' }, [
        h('span', { class: 'shop-stat__label', text: TEXT.shop.remainingLabel }),
        h('strong', {
          class: 'shop-stat__value',
          text: TEXT.shop.remainingValue(scopeRemaining, scopeText),
        }),
      ]),
    ]),
    h(
      'div',
      {
        class: 'shop-progress',
        attrs: {
          role: 'progressbar',
          'aria-label': TEXT.shop.newTodayLabel,
          'aria-valuemin': '0',
          'aria-valuemax': String(state.dailyLimit),
          'aria-valuenow': String(newToday),
        },
      },
      [progressFill],
    ),
  ]);

  const children: HTMLElement[] = [
    h('div', { class: 'tab-heading' }, [
      h('h2', {
        class: 'tab-title',
        text: TEXT.shop.title,
        attrs: { tabindex: '-1', 'data-focus-fallback': '' },
      }),
    ]),
    overview,
  ];

  if (pendingOffer) {
    children.push(
      h('p', { class: 'shop-note', text: TEXT.shop.offerPending, attrs: { role: 'status' } }),
    );
  }
  if (view.message) {
    children.push(
      h('p', {
        class: 'list-message shop-message',
        text: view.message,
        attrs: { role: 'status' },
      }),
    );
  }

  const choiceReason = choiceCheck.ok ? null : choiceCheck.reason;
  const packReason = packCheck.ok ? null : packCheck.reason;
  const sharedReasons: FailureReason[] = [];
  for (const reason of [choiceReason, packReason]) {
    if (
      reason &&
      SHARED_REASONS.has(reason) &&
      !(reason === 'pending-offer' && pendingOffer) &&
      !sharedReasons.includes(reason)
    ) {
      sharedReasons.push(reason);
    }
  }
  if (sharedReasons.length > 0) {
    children.push(
      h('p', {
        class: 'shop-shared-reason',
        text: sharedReasons.map(shopReasonText).join(' '),
        attrs: { role: 'note' },
      }),
    );
  }
  const localReason = (reason: FailureReason | null): string | null =>
    reason && !SHARED_REASONS.has(reason) ? shopReasonText(reason) : null;

  children.push(
    h('div', { class: 'shop-buys' }, [
      createBuyBlock({
        focusId: 'shop-choice',
        label: TEXT.shop.choiceButton,
        price: choicePrice,
        help: TEXT.shop.choiceHelp,
        blockedReason: choiceReason ? shopReasonText(choiceReason) : null,
        localReason: localReason(choiceReason),
        onClick: handlers.onBuyChoice,
      }),
      createBuyBlock({
        focusId: 'shop-pack',
        label: TEXT.shop.packButton,
        price: packCost,
        help: TEXT.shop.packHelp,
        blockedReason: packReason ? shopReasonText(packReason) : null,
        localReason: localReason(packReason),
        onClick: handlers.onBuyPack,
      }),
    ]),
  );

  const perLevelBonusPercent = Math.round(CONFIG.production.upgradeBonusPerLevel * 100);
  const dustDurationMultiplier = CONFIG.dust.upgradeDurationMultiplier;
  const productionLevel = state.upgrades.production;
  const dustLevel = state.upgrades.dust;
  const productionCost = upgradeCost('production', productionLevel);
  const dustCost = upgradeCost('dust', dustLevel);

  children.push(
    h('h3', { class: 'shop-section-title', text: TEXT.shop.upgradesTitle }),
    h('div', { class: 'upgrades' }, [
      createUpgradeRow({
        kind: 'production',
        title: TEXT.shop.upgrades.production.title(perLevelBonusPercent),
        description: TEXT.shop.upgrades.production.description(perLevelBonusPercent),
        current: TEXT.shop.upgrades.production.current(productionLevel * perLevelBonusPercent),
        level: productionLevel,
        maxLevel: CONFIG.upgrades.production.costs.length,
        cost: productionCost,
        affordable: productionCost !== null && state.sparks >= productionCost,
        onBuy: () => handlers.onBuyUpgrade('production'),
      }),
      createUpgradeRow({
        kind: 'dust',
        title: TEXT.shop.upgrades.dust.title,
        description: TEXT.shop.upgrades.dust.description(dustDurationMultiplier),
        current: TEXT.shop.upgrades.dust.current(dustDurationMultiplier ** dustLevel),
        level: dustLevel,
        maxLevel: CONFIG.upgrades.dust.costs.length,
        cost: dustCost,
        affordable: dustCost !== null && state.sparks >= dustCost,
        onBuy: () => handlers.onBuyUpgrade('dust'),
      }),
    ]),
  );

  return h(
    'section',
    { class: 'tab-panel shop-tab', attrs: { 'aria-label': TEXT.shop.title } },
    children,
  );
}
