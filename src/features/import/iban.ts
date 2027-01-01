/**
 * Détection d'un IBAN français (ou monégasque) dans un texte, pour le masquer
 * avant l'envoi du bulletin : FR + clé (2) + banque (5) + guichet (5) +
 * compte (11) + clé RIB (2), avec ou sans espaces.
 */

const IBAN_RE = /(?<![A-Z0-9])(?:FR|MC)[ ]?\d{2}(?:[ ]?\d){10}(?:[ ]?[A-Z0-9]){11}(?:[ ]?\d){2}(?![0-9])/g;

export function findIban(text: string): { text: string; index: number; end: number }[] {
  return [...text.matchAll(IBAN_RE)].map((m) => ({ text: m[0], index: m.index, end: m.index + m[0].length }));
}
