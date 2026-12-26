/**
 * Petites préférences gardées par le navigateur. Le stockage peut être refusé
 * (navigation privée stricte) : on ignore alors, rien d'essentiel n'en dépend.
 */
type Store = 'localStorage' | 'sessionStorage';

export function readPref(key: string, store: Store = 'localStorage'): string {
  try {
    return globalThis[store].getItem(key) ?? '';
  } catch {
    return '';
  }
}

/** Une valeur vide efface la préférence. */
export function writePref(key: string, value: string, store: Store = 'localStorage'): void {
  try {
    if (value) globalThis[store].setItem(key, value);
    else globalThis[store].removeItem(key);
  } catch {
    /* stockage indisponible */
  }
}
