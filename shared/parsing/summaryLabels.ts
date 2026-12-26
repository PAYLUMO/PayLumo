/**
 * Reconnaît les libellés qui ne sont PAS des cotisations individuelles :
 * totaux, sous-totaux, cumuls, intitulés de rubrique, lignes de récapitulatif
 * (net imposable, coût employeur…), lignes globales d'exonération / allègement.
 *
 * Sans ce filtre, une ligne « Total des cotisations et contributions » ou un
 * sous-total de rubrique lu comme une cotisation fausserait le coût employeur
 * (double comptage) et la cohérence brut → net.
 */

/** minuscules, sans accents, ponctuation → espace. */
export function normLabel(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Rubriques / sous-totaux qui portent souvent un montant en paie SAP → à écarter même avec un montant. */
const RUBRIC_SUBTOTALS = new Set([
  'autres contributions dues par l employeur',
  'autres contributions patronales',
  'autres contributions',
  'cotisations statutaires ou conventionnelles',
  'cotisations et contributions sociales',
  'exonerations et allegements',
  'exonerations et allegements de cotisations',
]);

/** Intitulés de rubrique « purs » : à écarter seulement s'ils n'ont ni taux ni montant. */
const SECTION_HEADERS = new Set([
  'sante',
  'accidents du travail',
  'accidents du travail maladies professionnelles',
  'at mp',
  'atmp',
  'retraite',
  'famille',
  'assurance chomage',
  'chomage',
  'csg crds',
  'csg',
  'cotisations',
]);

/**
 * @param label  libellé de la ligne
 * @param hasRate  la ligne porte-t-elle un taux (salarial ou patronal) ?
 * @param hasAmount  la ligne porte-t-elle un montant (salarial ou patronal) ?
 */
export function isSummaryOrHeaderLabel(label: string, hasRate = false, hasAmount = false): boolean {
  const n = normLabel(label);
  if (!n) return true;

  // Totaux / sous-totaux / cumuls / récapitulatifs
  if (/^(sous )?tota(l|ux)\b/.test(n)) return true;
  if (/^cumul/.test(n)) return true;
  if (/^recapitulatif/.test(n)) return true;
  if (/\btotal des cotisations\b/.test(n)) return true;

  // Lignes de synthèse du pied de bulletin
  if (/^net (a payer|imposable|fiscal|social|a verser|impos)/.test(n)) return true;
  // « BRUT IJSS / MALADIE » est une vraie ligne (retenue des indemnités journalières), pas le total
  if (/^(salaire |remuneration )?brut\b/.test(n) && !/\b(ijss|ij|maladie|maternite|accident)\b/.test(n)) return true;
  if (/^cout (total |global )?(employeur|du poste|global|patronal)/.test(n)) return true;
  if (/^montant net social/.test(n)) return true;
  if (/^prelevement a la source$|^impot sur le revenu/.test(n)) return true;

  // Sous-total de rubrique (porte souvent un montant, mais double-compte les lignes détaillées)
  if (!hasRate && RUBRIC_SUBTOTALS.has(n)) return true;

  // Intitulé de rubrique employé seul comme une ligne
  if (!hasRate && !hasAmount && SECTION_HEADERS.has(n)) return true;

  // Lignes globales d'exonération / allègement / écrêtement : minorations
  // agrégées, pas des cotisations qui s'ajoutent au coût.
  if (
    !hasRate &&
    /\b(exonerations?|allegements?|allegm|ecretements?|ecret|reduction generale|reduction des cotisations)\b/.test(
      n,
    )
  )
    return true;

  return false;
}

/**
 * Élément de rémunération explicitement marqué « non soumis » (à cotisations)
 * par le bulletin lui-même : indemnité de prévoyance, panier non soumis… Ce
 * sont de vraies lignes de rémunération (on les affiche), mais elles ne font
 * pas partie de l'assiette comparée au salaire brut affiché — les compter
 * fausserait la cohérence du brut (cf. bug réel : une indemnité prévoyance et
 * un panier « non soumis » gonflaient à tort la somme comparée au brut).
 */
export function isNonSoumisLabel(label: string): boolean {
  return /\bn(on)? soumis\w*\b/.test(normLabel(label));
}

/** Forfaits qui sont de vraies sommes en euros : à ne jamais confondre avec le forfait jours. */
const MONETARY_FORFAIT = /\b(mobilit|teletravail|transport|panier|repas|social|deplacement|garde)\w*/;

/**
 * « Forfait jours » : le nombre de jours de la convention de forfait annuel
 * en jours (régime des cadres autonomes, typiquement 215 à 218 j/an), pas un
 * montant en euros. Il apparaît souvent dans un encart de repères contractuels
 * (à côté du salaire mensuel de base), formaté exactement comme un montant
 * (« 217,00 ») — un vrai bulletin a fait lire cette ligne comme une
 * composante du brut, faussant sa cohérence. Jamais une ligne de
 * rémunération : à exclure de grossItems, pas seulement de son total.
 */
export function isForfaitJoursLabel(label: string): boolean {
  const n = normLabel(label);
  // « Forfait jours », « forfait annuel en jours », « jours de forfait »… — mais pas
  // les vrais forfaits en euros (mobilités durables, télétravail, panier, social…).
  if (MONETARY_FORFAIT.test(n)) return false;
  return /\bforfait\b.*\bjours?\b|\bjours?\b.*\bforfait\b/.test(n);
}

/**
 * Libellé qui désigne une QUANTITÉ (nombre de jours, durée…) et non une somme :
 * « Nombre de jours travaillés », « Nb jours », « Jours de présence »…
 */
export function isQuantityLabel(label: string): boolean {
  const n = normLabel(label);
  return /^(nombre|nbre|nb)\b/.test(n) || /\bjours? (travaill|ouvr|calendaire|de presence|presents?)\w*/.test(n);
}

/** Ligne qui n'est pas un montant en euros : repère contractuel ou quantité. */
export function isNonMonetaryLabel(label: string): boolean {
  return isForfaitJoursLabel(label) || isQuantityLabel(label);
}

/**
 * Indice faible qu'une ligne est un repère et non une rémunération. Ne sert
 * JAMAIS seul à écarter une ligne : uniquement en complément d'un montant égal
 * à l'écart exact avec le brut (voir `composeGross`).
 */
export function looksNonMonetary(label: string): boolean {
  if (isNonMonetaryLabel(label)) return true;
  const n = normLabel(label);
  if (MONETARY_FORFAIT.test(n)) return false;
  return /\b(jours?|forfait|nombre|nb|duree|coefficient|indice)\b/.test(n);
}
