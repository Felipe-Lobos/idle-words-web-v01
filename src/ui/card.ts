import { appEmojiProvider } from '../platform/emojiProvider';
import type { Progress } from '../game/types';
import { h } from './dom';
import { TEXT } from './i18n';

export type FrameTier = 'gray' | 'bronze' | 'silver' | 'golden';

/** Marco de la carta según su progreso: gris (0-1), bronce (2-3), plata (4-5) y dorado. */
export function frameTier(progress: Pick<Progress, 'level' | 'golden'>): FrameTier {
  if (progress.golden) {
    return 'golden';
  }
  if (progress.level <= 1) {
    return 'gray';
  }
  if (progress.level <= 3) {
    return 'bronze';
  }
  return 'silver';
}

export function frameClass(tier: FrameTier, extra = ''): string {
  return ['card-frame', `card-frame--${tier}`, extra].filter(Boolean).join(' ');
}

export type EmojiSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Emoji resuelto a través de la capa de arte. Las acciones llevan un ⚡ junto al emoji.
 * Si una imagen no carga (por ejemplo, sin red o sin archivo), se vuelve al emoji de texto.
 */
export function renderEmoji(emoji: string, isAction: boolean, size: EmojiSize = 'md'): HTMLElement {
  const asset = appEmojiProvider.resolve(emoji, emoji);
  const glyph: Node =
    asset.kind === 'text'
      ? document.createTextNode(asset.text)
      : h('img', {
          class: 'emoji__image',
          attrs: { src: asset.src, alt: asset.alt, draggable: 'false', decoding: 'async' },
        });

  if (glyph instanceof HTMLImageElement) {
    glyph.addEventListener('error', () => {
      glyph.replaceWith(document.createTextNode(emoji));
    });
  }

  const children: Node[] = [h('span', { class: 'emoji__glyph', attrs: { 'aria-hidden': 'true' } }, [glyph])];
  if (isAction) {
    children.push(
      h('span', {
        class: 'emoji__action',
        text: '⚡',
        title: TEXT.question.actionMarker,
        attrs: { 'aria-hidden': 'true' },
      }),
    );
  }
  return h('span', { class: `emoji emoji--${size}${isAction ? ' emoji--action' : ''}` }, children);
}

export interface CardFrameOptions {
  cracked?: boolean;
  /** Factor de polvo (0,25–1); si es menor que 1 se muestra el velo de polvo. */
  dustFactor?: number;
}

/** Opacidad del velo de polvo a partir del factor de producción. */
export function dustVeilOpacity(dustFactor: number): number {
  if (dustFactor >= 1) {
    return 0;
  }
  return Math.min(0.62, (1 - dustFactor) * 0.8);
}

/** Carta compacta con marco (emoji + nivel), usada en la Lista, Álbumes y la oferta pendiente. */
export function renderCardFrame(
  emoji: string,
  isAction: boolean,
  progress: Pick<Progress, 'level' | 'golden'>,
  size: 'sm' | 'md' = 'md',
  showLevel = true,
  options: CardFrameOptions = {},
): HTMLElement {
  const dusty = (options.dustFactor ?? 1) < 1 && !progress.golden;
  const extra = [
    `card-frame--${size}`,
    options.cracked ? 'card-frame--cracked' : '',
    dusty ? 'card-frame--dusty' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const children: HTMLElement[] = [renderEmoji(emoji, isAction, size === 'sm' ? 'sm' : 'md')];
  if (showLevel) {
    children.push(h('span', { class: 'card-frame__level', text: TEXT.list.level(progress.level) }));
  }
  if (dusty) {
    const veil = h('span', { class: 'card-frame__dust', attrs: { 'aria-hidden': 'true' } });
    veil.style.opacity = String(dustVeilOpacity(options.dustFactor ?? 1));
    children.push(veil);
    children.push(
      h('span', {
        class: 'card-frame__badge card-frame__badge--dust',
        text: '🕸️',
        title: TEXT.list.status.dusty(Math.round((options.dustFactor ?? 1) * 100)),
        attrs: { 'aria-hidden': 'true' },
      }),
    );
  }
  if (options.cracked) {
    children.push(
      h('span', {
        class: 'card-frame__badge card-frame__badge--cracked',
        text: '⚠️',
        title: TEXT.list.status.cracked,
        attrs: { 'aria-hidden': 'true' },
      }),
    );
  }
  return h('div', { class: frameClass(frameTier(progress), extra) }, children);
}
