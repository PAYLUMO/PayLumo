/** Mémorise le dernier pack (les identifiants seulement ; les analyses sont dans IndexedDB). */

const KEY = 'paylumo.lastPack';

export const packReportPath = (ids: string[]): string => `/pack-annuel/bilan?ids=${ids.join(',')}`;

export function rememberPack(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* stockage indisponible : le bilan reste accessible par son adresse */
  }
}

export function lastPackIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
