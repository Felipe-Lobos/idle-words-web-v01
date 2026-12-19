import type { Album, AlbumId, NativeLanguageId } from '../game/types';

export const ALBUMS: readonly Album[] = [
  { id: 'manana', names: { es: 'Mi mañana', en: 'My morning' }, emoji: '🌅' },
  { id: 'casa', names: { es: 'Mi casa', en: 'My home' }, emoji: '🏠' },
  { id: 'mesa', names: { es: 'En la mesa', en: 'At the table' }, emoji: '🍽️' },
  { id: 'cocina', names: { es: 'En la cocina', en: 'In the kitchen' }, emoji: '🍳' },
  { id: 'viaje', names: { es: 'De viaje', en: 'Travel' }, emoji: '🧳' },
  { id: 'aire', names: { es: 'Al aire libre', en: 'Outdoors' }, emoji: '🌳' },
  { id: 'ocio', names: { es: 'Tiempo libre', en: 'Free time' }, emoji: '🎨' },
  { id: 'bano', names: { es: 'El baño', en: 'Bathroom' }, emoji: '🛁' },
  { id: 'playa', names: { es: 'La playa', en: 'Beach' }, emoji: '🏖️' },
  { id: 'escuela', names: { es: 'La escuela', en: 'School' }, emoji: '🏫' },
  { id: 'compras', names: { es: 'Las compras', en: 'Shopping' }, emoji: '🛒' },
  { id: 'cuerpo', names: { es: 'El cuerpo', en: 'Body' }, emoji: '🧍' },
];

export const ALBUM_BY_ID = Object.fromEntries(ALBUMS.map((album) => [album.id, album])) as Record<
  AlbumId,
  Album
>;

export const ALBUM_IDS: readonly AlbumId[] = ALBUMS.map((album) => album.id);

export function isAlbumId(value: unknown): value is AlbumId {
  return typeof value === 'string' && value in ALBUM_BY_ID;
}

/** Nombre del álbum en el idioma nativo del jugador. */
export function albumName(album: Album, native: NativeLanguageId): string {
  return album.names[native];
}
