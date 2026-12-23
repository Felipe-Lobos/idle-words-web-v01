import { ALBUMS, albumName } from '../data/albums';
import { ALL_CONCEPTS, albumConceptIds, getConcept, meaningOf } from '../data/concepts';
import { getLanguage, languageName } from '../data/languages';
import { albumStats, hasMedal } from '../game/cards';
import { isOwnedIn, ownedIn } from '../game/state';
import type { AlbumId, GameState } from '../game/types';
import { renderCardFrame } from './card';
import { h } from './dom';
import { TEXT } from './i18n';

export interface AlbumsTabView {
  state: GameState;
  /** Álbum abierto en el detalle; si falta se usa el primero. */
  focusedAlbum: AlbumId | null;
  /** Vista de álbum a pantalla completa abierta en móvil. */
  detailOpen: boolean;
}

export interface AlbumsTabHandlers {
  onSelectAlbum(albumId: AlbumId): void;
  onCloseAlbum(): void;
}

function resolveAlbumId(focusedAlbum: AlbumId | null): AlbumId {
  if (focusedAlbum && ALBUMS.some((album) => album.id === focusedAlbum)) {
    return focusedAlbum;
  }
  return ALBUMS[0]!.id;
}

/**
 * Firma estructural de la pestaña Álbumes: cambia cuando cambian las cartas
 * obtenidas, su nivel o estado en el idioma activo, o el álbum enfocado.
 */
export function albumsSignature(view: AlbumsTabView): string {
  const { state } = view;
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
  return JSON.stringify([
    language,
    state.nativeLanguage,
    cards,
    resolveAlbumId(view.focusedAlbum),
    view.detailOpen,
  ]);
}

/** Pestaña Álbumes: índice de portadas con progreso y detalle del álbum elegido. */
export function createAlbumsTab(view: AlbumsTabView, handlers: AlbumsTabHandlers): HTMLElement {
  const { state } = view;
  const language = state.activeLanguage;
  const native = state.nativeLanguage;
  const languageLabel = languageName(getLanguage(language), native);
  const activeAlbumId = resolveAlbumId(view.focusedAlbum);

  const covers: HTMLElement[] = [];
  for (const album of ALBUMS) {
    const stats = albumStats(state, album.id, language);
    const medal = hasMedal(state, album.id, language);
    const isActive = album.id === activeAlbumId;
    const percent = stats.total > 0 ? Math.round((stats.owned / stats.total) * 100) : 0;
    const fill = h('span', { class: 'album-cover__fill' });
    fill.style.width = `${percent}%`;

    const topChildren: HTMLElement[] = [
      h('span', {
        class: 'album-cover__emoji',
        text: album.emoji,
        attrs: { 'aria-hidden': 'true' },
      }),
    ];
    if (medal) {
      topChildren.push(
        h('span', {
          class: 'album-cover__badge',
          text: TEXT.albums.medalBadge,
          title: TEXT.albums.medal,
        }),
      );
    }

    covers.push(
      h(
        'button',
        {
          class: 'album-cover',
          attrs: {
            type: 'button',
            'aria-current': isActive ? 'true' : 'false',
            'data-focus-id': `album-${album.id}`,
          },
          on: { click: () => handlers.onSelectAlbum(album.id) },
        },
        [
          h('span', { class: 'album-cover__top' }, topChildren),
          h('span', { class: 'album-cover__name', text: albumName(album, native) }),
          h('span', {
            class: 'album-cover__progress',
            text: TEXT.albums.progress(stats.owned, stats.total),
          }),
          h('span', { class: 'album-cover__bar', attrs: { 'aria-hidden': 'true' } }, [fill]),
        ],
      ),
    );
  }

  const index = h('div', { class: 'album-index' }, covers);

  // --- Detalle del álbum activo -------------------------------------------
  const activeAlbum = ALBUMS.find((album) => album.id === activeAlbumId)!;
  const activeStats = albumStats(state, activeAlbum.id, language);
  const activeMedal = hasMedal(state, activeAlbum.id, language);
  const detailHeaderChildren: HTMLElement[] = [
    h('span', {
      class: 'album-detail__emoji',
      text: activeAlbum.emoji,
      attrs: { 'aria-hidden': 'true' },
    }),
    h('div', { class: 'album-detail__heading' }, [
      h('h3', { class: 'album-detail__title', text: albumName(activeAlbum, native) }),
      h('div', { class: 'album-detail__meta' }, [
        h('span', {
          text: TEXT.albums.progress(activeStats.owned, activeStats.total),
        }),
        ...(activeMedal
          ? [
              h('span', {
                class: 'album-detail__medal',
                text: TEXT.albums.medalBadge,
                title: TEXT.albums.medal,
              }),
            ]
          : []),
      ]),
    ]),
    h('button', {
      class: 'sheet-close',
      text: '✕',
      title: TEXT.albums.closeAlbum,
      attrs: {
        type: 'button',
        'aria-label': TEXT.albums.closeAlbum,
        'data-focus-id': 'album-close',
        'data-sheet-focus': '',
      },
      on: { click: () => handlers.onCloseAlbum() },
    }),
  ];

  const cards = albumConceptIds(activeAlbum.id).map((conceptId) => {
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

  const detailAttrs: Record<string, string> = {
    'aria-label': TEXT.albums.detailLabel,
    role: view.detailOpen ? 'dialog' : 'region',
  };
  if (view.detailOpen) {
    detailAttrs['aria-modal'] = 'true';
  }
  const detail = h(
    'aside',
    {
      class: `album-detail${view.detailOpen ? ' is-open' : ''}`,
      attrs: detailAttrs,
      dataset: { sheet: '' },
    },
    [
      h('header', { class: 'album-detail__header' }, detailHeaderChildren),
      h('div', { class: 'album-cards' }, cards),
    ],
  );

  return h('section', { class: 'tab-panel albums-tab', attrs: { 'aria-label': TEXT.albums.title } }, [
    h('div', { class: 'tab-heading' }, [
      h('h2', { class: 'tab-title', text: TEXT.albums.title }),
      h('span', { class: 'tab-count', text: TEXT.albums.count(ALBUMS.length) }),
    ]),
    h('div', { class: 'albums-meta' }, [
      h('p', { class: 'albums-note', text: TEXT.albums.languageNote(languageLabel) }),
      h('span', {
        class: 'albums-total',
        text: TEXT.albums.totalProgress(ownedIn(state, language).length, ALL_CONCEPTS.length),
      }),
    ]),
    h('div', { class: 'albums-layout' }, [index, detail]),
  ]);
}
