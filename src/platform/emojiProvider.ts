import { FLUENT_EMOJI_FILES } from './fluentEmojiAssets';

/**
 * Capa de arte para los emojis. La interfaz solo conoce `EmojiProvider`:
 * por defecto se usan imágenes 3D de Microsoft Fluent Emoji (MIT) servidas
 * desde `public/emoji/`; si falta un emoji o se pide el proveedor del sistema,
 * se devuelve el texto del emoji.
 */
export type EmojiAsset =
  | { kind: 'text'; text: string }
  | { kind: 'image'; src: string; alt: string };

export interface EmojiProvider {
  resolve(emoji: string, label: string): EmojiAsset;
}

export const systemEmojiProvider: EmojiProvider = {
  resolve(emoji) {
    return { kind: 'text', text: emoji };
  },
};

const assetBase = `${import.meta.env.BASE_URL ?? '/'}emoji/`;

export const fluentEmojiProvider: EmojiProvider = {
  resolve(emoji, label) {
    const file = FLUENT_EMOJI_FILES[emoji];
    if (!file) {
      return { kind: 'text', text: emoji };
    }
    return { kind: 'image', src: `${assetBase}${file}`, alt: label };
  },
};

/** Proveedor activo de la app. `VITE_SYSTEM_EMOJI=1` fuerza los emojis del sistema. */
export const appEmojiProvider: EmojiProvider =
  import.meta.env.VITE_SYSTEM_EMOJI === '1' ? systemEmojiProvider : fluentEmojiProvider;
