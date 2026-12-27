/**
 * Identité de l'éditeur, reprise par les trois pages légales.
 * Un champ à `null` s'affiche surligné « à compléter » sur le site.
 */
export const EDITOR = {
  name: 'Valentin DA COSTA' as string | null,
  tradeName: 'COSTAIGENCY',
  siren: '133 671 446' as string | null,
  siret: '133 671 446 00010' as string | null,
  rcsCity: 'Évry' as string | null,
  address: '2 Allée des Pommiers, 91310 Montlhéry' as string | null,
  email: 'paylumocontact@gmail.com' as string | null,
  phone: '09 64 01 31 88' as string | null,
  /** franchise en base ; à remplacer par le n° de TVA si l'entreprise y devient assujettie */
  vat: 'TVA non applicable, art. 293 B du CGI' as string | null,
  /** date de mise en ligne de ces textes, ex. « 5 janvier 2027 » */
  updated: '27 décembre 2026' as string | null,
};
