import { describe, expect, it } from 'vitest';
import { ALBUMS, ALBUM_BY_ID, ALBUM_IDS } from './albums';
import { ALL_CONCEPTS, albumConceptIds, CONCEPT_BY_ID, CONCEPT_IDS } from './concepts';
import {
  defaultLearningLanguage,
  isLanguageId,
  isNativeLanguageId,
  LEARNING_LANGUAGES,
  LEARNING_LANGUAGE_IDS,
  NATIVE_LANGUAGE_IDS,
} from './languages';
import type { AlbumId } from '../game/types';

const ALBUM_NAMES_ES: Record<AlbumId, string> = {
  manana: 'Mi mañana',
  casa: 'Mi casa',
  mesa: 'En la mesa',
  cocina: 'En la cocina',
  viaje: 'De viaje',
  aire: 'Al aire libre',
  ocio: 'Tiempo libre',
  bano: 'El baño',
  playa: 'La playa',
  escuela: 'La escuela',
  compras: 'Las compras',
  cuerpo: 'El cuerpo',
};

describe('datos de contenido', () => {
  it('contiene 100 conceptos, 12 álbumes y 6 idiomas de aprendizaje', () => {
    expect(ALL_CONCEPTS).toHaveLength(100);
    expect(CONCEPT_IDS).toHaveLength(100);
    expect(ALBUMS).toHaveLength(12);
    expect(ALBUM_IDS).toHaveLength(12);
    expect(LEARNING_LANGUAGE_IDS).toEqual(['en', 'fr', 'es', 'it', 'ja', 'pt']);
    expect(LEARNING_LANGUAGES).toHaveLength(6);
  });

  it('tiene 12 álbumes con id, emoji y nombres es/en únicos', () => {
    expect(new Set(ALBUM_IDS).size).toBe(12);
    expect(new Set(ALBUMS.map((album) => album.names.es)).size).toBe(12);
    expect(new Set(ALBUMS.map((album) => album.names.en)).size).toBe(12);
    expect(new Set(ALBUMS.map((album) => album.emoji)).size).toBe(12);
    for (const album of ALBUMS) {
      expect(album.names.es, album.id).toBe(ALBUM_NAMES_ES[album.id]);
      expect(album.names.en.trim().length, album.id).toBeGreaterThan(0);
    }
  });

  it('tiene ids, emojis y significados únicos', () => {
    expect(new Set(ALL_CONCEPTS.map((item) => item.id)).size).toBe(100);
    expect(new Set(ALL_CONCEPTS.map((item) => item.emoji)).size).toBe(100);
    expect(new Set(ALL_CONCEPTS.map((item) => item.meanings.es)).size).toBe(100);
    expect(new Set(ALL_CONCEPTS.map((item) => item.meanings.en)).size).toBe(100);
    for (const item of ALL_CONCEPTS) {
      expect(item.meanings.es.trim().length, item.id).toBeGreaterThan(0);
      expect(item.meanings.en.trim().length, item.id).toBeGreaterThan(0);
    }
  });

  it('cada concepto tiene palabras únicas por idioma, dificultad válida y kana japonés', () => {
    for (const language of LEARNING_LANGUAGE_IDS) {
      const words = ALL_CONCEPTS.map((item) => item.words[language].word);
      expect(new Set(words).size, `palabras duplicadas en ${language}`).toBe(100);
      for (const item of ALL_CONCEPTS) {
        const entry = item.words[language];
        expect(entry, `${item.id} sin ${language}`).toBeDefined();
        expect(entry.word.trim().length, `${item.id} ${language}`).toBeGreaterThan(0);
        expect([1, 2, 3], `${item.id} ${language}`).toContain(entry.difficulty);
        if (language === 'ja') {
          // El kana oculto es lo que se envía al TTS; debe ser distinto del romaji mostrado.
          expect(entry.ttsText, `${item.id} ja`).toBeTruthy();
          expect(entry.ttsText, `${item.id} ja`).not.toBe(entry.word);
        }
      }
    }
  });

  it('las lenguas romances llevan artículo en los sustantivos y las acciones no', () => {
    const articlePatterns: Record<string, RegExp> = {
      fr: /^(le |la |les |l')/,
      es: /^(el |la |los |las )/,
      it: /^(il |lo |la |i |gli |le |l')/,
      pt: /^(o |a |os |as )/,
    };
    for (const item of ALL_CONCEPTS) {
      for (const [language, pattern] of Object.entries(articlePatterns)) {
        const word = item.words[language as keyof typeof item.words].word;
        if (item.isAction) {
          expect(pattern.test(word), `${item.id} (${language}) no debería llevar artículo: ${word}`).toBe(false);
        } else {
          expect(pattern.test(word), `${item.id} (${language}) debería llevar artículo: ${word}`).toBe(true);
        }
      }
    }
  });

  it('todos los álbumes tienen al menos 5 cartas y cada concepto pertenece a un álbum', () => {
    expect(Object.keys(ALBUM_BY_ID).sort()).toEqual([...ALBUM_IDS].sort());
    for (const albumId of ALBUM_IDS) {
      expect(albumConceptIds(albumId).length, albumId).toBeGreaterThanOrEqual(5);
      for (const conceptId of albumConceptIds(albumId)) {
        expect(CONCEPT_BY_ID[conceptId]?.albums).toContain(albumId);
      }
    }
    for (const item of ALL_CONCEPTS) {
      expect(item.albums.length, item.id).toBeGreaterThan(0);
      for (const albumId of item.albums) {
        expect(ALBUM_BY_ID[albumId], `${item.id} → ${albumId}`).toBeDefined();
      }
    }
  });

  it('incluye solapamientos reales entre álbumes (palabras compartidas)', () => {
    const albumsOf = (id: string) => CONCEPT_BY_ID[id]!.albums;
    expect(albumsOf('agua')).toEqual(expect.arrayContaining(['cocina', 'viaje', 'bano', 'playa']));
    expect(albumsOf('llave')).toEqual(expect.arrayContaining(['casa', 'viaje']));
    expect(albumsOf('sol')).toEqual(expect.arrayContaining(['manana', 'playa', 'aire']));
    expect(albumsOf('reloj')).toEqual(expect.arrayContaining(['manana', 'escuela', 'compras']));
    const multiAlbum = ALL_CONCEPTS.filter((item) => item.albums.length > 1);
    expect(multiAlbum.length).toBeGreaterThanOrEqual(30);
  });

  it('las 5 categorías nuevas despliegan sus palabras', () => {
    const has = (albumId: AlbumId, ids: string[]) => {
      expect(albumConceptIds(albumId)).toEqual(expect.arrayContaining(ids));
    };
    has('bano', ['champu', 'esponja', 'papel_higienico', 'grifo', 'peine', 'banarse', 'afeitarse']);
    has('playa', ['playa', 'sol', 'mar', 'arena', 'ola', 'sombrilla', 'traje_bano', 'concha', 'palmera', 'helado', 'barco']);
    has('escuela', ['lapiz', 'boligrafo', 'papel', 'mochila', 'profesor', 'alumno', 'escuela', 'deberes', 'cuaderno', 'ordenador', 'leer', 'hablar', 'escuchar', 'jugar']);
    has('compras', ['dinero', 'tarjeta', 'bolsa', 'tienda', 'mercado', 'precio', 'recibo', 'carrito', 'zapato', 'camisa', 'pantalon', 'abrigo', 'comprar']);
    has('cuerpo', ['pelo', 'mano', 'pie', 'ojo', 'boca', 'nariz', 'oreja', 'brazo', 'rodilla', 'corazon', 'diente']);
  });

  it('marca las 15 acciones con ⚡', () => {
    const actions = ALL_CONCEPTS.filter((item) => item.isAction).map((item) => item.id);
    expect(actions.sort()).toEqual(
      [
        'afeitarse',
        'bailar',
        'banarse',
        'caminar',
        'comer',
        'comprar',
        'correr',
        'cortar',
        'dormir',
        'escribir',
        'escuchar',
        'hablar',
        'jugar',
        'leer',
        'nadar',
      ].sort(),
    );
  });

  it('conserva dificultades, artículos y kana del documento', () => {
    expect(CONCEPT_BY_ID['reloj']!.words.en).toEqual({ word: 'clock', difficulty: 2 });
    expect(CONCEPT_BY_ID['reloj']!.words.fr).toEqual({ word: "l'horloge", difficulty: 3 });
    expect(CONCEPT_BY_ID['huevo']!.words.fr).toEqual({ word: "l'œuf", difficulty: 3 });
    expect(CONCEPT_BY_ID['inodoro']!.words.fr).toEqual({ word: 'les toilettes', difficulty: 2 });
    expect(CONCEPT_BY_ID['escribir']!.words.en).toEqual({ word: 'write', difficulty: 2 });
    expect(CONCEPT_BY_ID['escribir']!.words.fr).toEqual({ word: 'écrire', difficulty: 3 });
    expect(CONCEPT_BY_ID['agua']!.words.pt).toEqual({ word: 'a água', difficulty: 1 });
    expect(CONCEPT_BY_ID['libro']!.words.it).toEqual({ word: 'il libro', difficulty: 1 });
    expect(CONCEPT_BY_ID['cafe']!.words.ja).toEqual({
      word: 'kōhī',
      difficulty: 2,
      ttsText: 'コーヒー',
      accept: ['koohii', 'kohi'],
    });
  });

  it('valida identificadores de idioma y nativo', () => {
    for (const language of ['en', 'fr', 'es', 'it', 'ja', 'pt']) {
      expect(isLanguageId(language), language).toBe(true);
    }
    expect(isLanguageId('de')).toBe(false);
    expect(isLanguageId('en-US')).toBe(false);
    expect(isNativeLanguageId('es')).toBe(true);
    expect(isNativeLanguageId('en')).toBe(true);
    expect(isNativeLanguageId('fr')).toBe(false);
    expect(NATIVE_LANGUAGE_IDS).toEqual(['es', 'en']);
    expect(defaultLearningLanguage('es')).toBe('en');
    expect(defaultLearningLanguage('en')).toBe('es');
  });
});
