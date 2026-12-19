import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_CONCEPTS } from '../data/concepts';
import { FLUENT_EMOJI_FILES } from './fluentEmojiAssets';
import { fluentEmojiProvider, systemEmojiProvider } from './emojiProvider';

describe('proveedor de emojis', () => {
  it('resuelve todos los emojis del contenido a imágenes Fluent existentes', () => {
    for (const concept of ALL_CONCEPTS) {
      const file = FLUENT_EMOJI_FILES[concept.emoji];
      expect(file, concept.id).toBeTruthy();
      expect(existsSync(join(process.cwd(), 'public', 'emoji', file!)), file).toBe(true);
      const asset = fluentEmojiProvider.resolve(concept.emoji, concept.meanings.es);
      expect(asset.kind).toBe('image');
      if (asset.kind === 'image') {
        expect(asset.src).toContain(`/emoji/${file}`);
        expect(asset.alt).toBe(concept.meanings.es);
      }
    }
  });

  it('vuelve al emoji de texto si no hay imagen o se fuerza el proveedor del sistema', () => {
    expect(fluentEmojiProvider.resolve('❓', 'desconocido')).toEqual({
      kind: 'text',
      text: '❓',
    });
    expect(systemEmojiProvider.resolve('🐶', 'perro')).toEqual({
      kind: 'text',
      text: '🐶',
    });
  });
});
