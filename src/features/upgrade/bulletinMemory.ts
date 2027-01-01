/**
 * Le bulletin (déjà masqué) de la dernière analyse, gardé en mémoire le temps
 * que l'onglet reste ouvert. Rien n'est écrit sur l'appareil : après un
 * rechargement, le client rechoisit son fichier.
 */
const files = new Map<string, File>();

export function rememberBulletin(analysisId: string, file: File): void {
  files.clear();
  files.set(analysisId, file);
}

export const rememberedBulletin = (analysisId: string): File | undefined => files.get(analysisId);
