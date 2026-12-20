const numberLocaleByLanguage = {
  es: 'es-ES',
  en: 'en-US',
} as const;

let currentLocale: string = numberLocaleByLanguage.es;

/** Cambia el idioma de formato de números (coma decimal en español, punto en inglés). */
export function setFormatLocale(locale: 'es-ES' | 'en-US'): void {
  currentLocale = locale;
}

/** Chispas mostradas en la cabecera: entero con separador de miles (1.240 / 1,240). */
export function formatSparks(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString(currentLocale, {
    maximumFractionDigits: 0,
  });
}

/** Ritmo de producción o valor decimal con el separador decimal del idioma. */
export function formatDecimal(value: number, minDigits = 2, maxDigits = minDigits): string {
  return value.toLocaleString(currentLocale, {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  });
}

/** Producción por segundo de una carta (0,012 ✨/s / 0.012 ✨/s). */
export function formatCardProduction(value: number): string {
  if (value === 0) {
    return '0';
  }
  return value.toLocaleString(currentLocale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

/** Cuenta regresiva compacta: mm:ss o h:mm:ss. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

/** Porcentaje de polvo acumulado: 0 sin polvo y sube hasta 75 cuando la producción está al mínimo. */
export function dustPercent(factor: number): number {
  if (factor >= 1) {
    return 0;
  }
  return Math.max(1, Math.min(100, Math.round((1 - factor) * 100)));
}
