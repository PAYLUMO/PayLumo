/** Appels au serveur PayLumo. `VITE_API_BASE` vide : même origine que le site. */
const API = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

export const apiUrl = (path: string) => `${API}${path}`;

/** POST d'un corps JSON déjà sérialisé. */
export const postJson = (path: string, body: string) =>
  fetch(apiUrl(path), { method: 'POST', headers: { 'content-type': 'application/json' }, body });
