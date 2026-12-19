export type Rng = () => number;

export const defaultRng: Rng = () => Math.random();

/** Generador determinista (mulberry32) para pruebas y simulación. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng = defaultRng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function pickRandom<T>(items: readonly T[], rng: Rng = defaultRng): T {
  if (items.length === 0) {
    throw new Error('pickRandom: empty list');
  }
  return items[Math.floor(rng() * items.length)]!;
}

export function sample<T>(items: readonly T[], count: number, rng: Rng = defaultRng): T[] {
  if (count > items.length) {
    throw new Error(`sample: cannot take ${count} items from ${items.length}`);
  }
  return shuffle(items, rng).slice(0, count);
}
