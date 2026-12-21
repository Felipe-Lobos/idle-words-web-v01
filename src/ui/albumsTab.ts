import { ALBUMS, albumName } from '../data/albums';
import { ALL_CONCEPTS, albumConceptIds, getConcept, meaningOf } from '../data/concepts';
import { getLanguage, languageName } from '../data/languages';
import { albumStats, hasMedal } from '../game/cards';
import { isOwnedIn } from '../game/state';
import type { GameState } from '../game/types';
import { renderCardFrame } from './card';
import { h } from './dom';
import { TEXT } from './i18n';

/**
 * Firma estructural de la pestaña Álbumes: cambia cuando cambian las cartas
 * obtenidas, su nivel o su estado dorado en el idioma activo.
 */
export function albumsSignature(state: GameState): string {
  const language = state.activeLanguage;
  const cards = ALL_CONCEPTS.map((concept) => {
    const owned = isOwnedIn(state, concept.id, language);
    const progress = state.progress[concept.id]?.[language];
    return [
      concept.id,
      owned,
      progress?.level ?? -1,
      progress?.golden ?? false,
      progress?.cracked ?? false,
    ];
  });
  return JSON.stringify([language, state.nativeLanguage, cards]);
}

/** Pestaña Álbumes: un bloque por álbum con su avance, medalla y cuadrícula de cartas. */
export function createAlbumsTab(state: GameState): HTMLElement {
  const language = state.activeLanguage;
  const native = state.nativeLanguage;
  const languageLabel = languageName(getLanguage(language), native);
  const blocks: HTMLElement[] = [];

  for (const album of ALBUMS) {
    const conceptIds = albumConceptIds(album.id);
    const stats = albumStats(state, album.id, language);
    const medal = hasMedal(state, album.id, language);

    const headerChildren: HTMLElement[] = [
      h('h3', { class: 'album-block__title' }, [
        h('span', {
          class: 'album-block__emoji',
          text: album.emoji,
          attrs: { 'aria-hidden': 'true' },
        }),
        albumName(album, native),
      ]),
      h('span', {
        class: 'album-block__progress',
        text: TEXT.albums.progress(stats.owned, stats.total),
      }),
    ];
    if (medal) {
      headerChildren.push(
        h('span', {
          class: 'album-block__medal',
          text: TEXT.albums.medalBadge,
          title: TEXT.albums.medal,
        }),
      );
    }

    const cards = conceptIds.map((conceptId) => {
      const concept = getConcept(conceptId);
      const owned = isOwnedIn(state, conceptId, language);
      if (!owned) {
        return h(
          'div',
          {
            class: 'album-card album-card--unowned',
            title: TEXT.albums.unowned,
            attrs: { role: 'img', 'aria-label': TEXT.albums.unowned },
            dataset: { concept: conceptId },
          },
          [h('div', { class: 'album-card__unknown', text: '?', attrs: { 'aria-hidden': 'true' } })],
        );
      }
      const progress = state.progress[conceptId]![language]!;
      const meaning = meaningOf(concept, native);
      return h(
        'div',
        {
          class: 'album-card',
          title: `${meaning}: ${TEXT.list.level(progress.level)}`,
          dataset: { concept: conceptId },
        },
        [
          renderCardFrame(concept.emoji, concept.isAction, progress, 'md', true, {
            cracked: progress.cracked,
          }),
          h('span', { class: 'album-card__name', text: meaning }),
        ],
      );
    });

    blocks.push(
      h('article', { class: 'album-block', dataset: { album: album.id } }, [
        h('header', { class: 'album-block__header' }, headerChildren),
        h('div', { class: 'album-cards' }, cards),
      ]),
    );
  }

  return h('section', { class: 'tab-panel albums-tab', attrs: { 'aria-label': TEXT.albums.title } }, [
    h('div', { class: 'tab-heading' }, [
      h('h2', { class: 'tab-title', text: TEXT.albums.title }),
      h('span', { class: 'tab-count', text: TEXT.albums.count(ALBUMS.length) }),
    ]),
    h('p', { class: 'albums-note', text: TEXT.albums.languageNote(languageLabel) }),
    h('div', { class: 'albums-list' }, blocks),
  ]);
}
