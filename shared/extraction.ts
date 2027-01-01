/**
 * Schéma de l'extraction « brute » d'un bulletin de paie par un modèle.
 * Partagé entre le serveur (`server/`) et le client (`src/features/import`).
 *
 * L'IA ne fait que LIRE : elle transcrit ce qu'elle voit, sans calcul ni
 * déduction. Les champs absents valent `null`. Aucune enveloppe de confiance :
 * le mapping `fromRaw()` attribue une confiance forte aux champs présents, et
 * l'analyse déterministe reprend la main ensuite.
 *
 * ⚠ L’API compile ce schéma en grammaire et refuse TOUTE analyse s’il est trop
 * gros (« compiled grammar is too large »). Ne rien ajouter sans un appel réel
 * de contrôle (`npm run verify:claude`) ; voir tests/unit/extraction-size.test.ts.
 *
 * Zod v4 (`zod/v4`) — requis par le helper `zodOutputFormat` du SDK Anthropic.
 */

import * as z from 'zod/v4';

const num = z.number().nullable();

export const ContribSection = z.enum([
  'SANTE',
  'ATMP',
  'RETRAITE',
  'FAMILLE',
  'CHOMAGE',
  'AUTRES',
  'CSG_CRDS',
]);

export const GrossKind = z.enum([
  'base',
  'prime',
  'heures_supp',
  'heures_comp',
  'avantage',
  'indemnite',
  'absence',
  'autre',
]);

/**
 * Unité du champ `amount` d'une ligne de rémunération. Seul « euros » désigne
 * une somme d'argent versée (ou retenue) ce mois-ci. Un nombre de jours (forfait
 * jours : 216, jours travaillés…), d'heures ou un coefficient n'est PAS un
 * montant — le modèle doit le dire explicitement plutôt que de le glisser dans
 * `amount` comme s'il s'agissait d'euros.
 */
export const AmountUnit = z.enum(['euros', 'jours', 'heures', 'autre']);

export const RawGrossItem = z.object({
  label: z.string(),
  kind: GrossKind,
  base: num,
  rate: num,
  amount: z.number(),
  unit: AmountUnit,
});

export const RawContribution = z.object({
  label: z.string(),
  section: ContribSection.nullable(),
  base: num,
  employeeRate: num,
  employeeAmount: num,
  employerRate: num,
  employerAmount: num,
});

export const RawExtraction = z.object({
  /** false ⇒ le document n'est pas un bulletin de paie ; on arrête l'analyse. */
  isPayslip: z.boolean(),

  period: z
    .object({
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2000).max(2100),
    })
    .nullable(),

  employer: z.object({
    name: z.string().nullable(),
    convention: z.string().nullable(),
    headcount: z.number().int().nullable(),
  }),

  // Aucune donnée identifiant le salarié n'est demandée : ni nom, ni adresse, ni
  // n° de sécurité sociale, ni matricule. Le modèle les voit mais ne les ressort pas.
  employee: z.object({
    jobTitle: z.string().nullable(),
    status: z.enum(['cadre', 'non-cadre', 'inconnu']),
    regime: z.enum(['general', 'alsace-moselle']),
    partTime: z.boolean().nullable(),
    contractHours: num,
    /** nombre de jours de la convention de forfait annuel en jours (ex. 216, 218), si le bulletin le mentionne. */
    forfaitJours: num,
    /** indice majoré d'un agent public. */
    indiceMajore: num,
    /** nombre d'enfants à charge pour le supplément familial (agent public). */
    enfantsSft: num,
  }),

  grossItems: z.array(RawGrossItem),
  gross: num,

  /**
   * UNIQUEMENT des cotisations individuelles : ni ligne de total/sous-total, ni
   * intitulé de rubrique seul, ni ligne de récap, ni exonération globale.
   */
  contributions: z.array(RawContribution),
  /** Ligne « Total des cotisations et contributions » du bulletin, si présente. */
  contributionsTotal: z.object({ employee: num, employer: num }).nullable(),
  /** Montant de la ligne « Coût total employeur » / « Coût global », si affichée. */
  employerCost: num,

  /**
   * Retenues et ajouts APRÈS les cotisations (entre leur total et le net à payer
   * avant impôt) : titres-restaurant, acompte, remboursement de frais… Signés
   * (retenue négative). Ils ne font pas partie du brut ; sans cette place, le
   * passage du brut au net paraît faux sur tout bulletin avec titres-restaurant.
   */
  netAdjustments: z.array(z.object({ label: z.string(), amount: z.number() })),

  netTaxable: num,
  netSocial: num,
  incomeTaxBase: num,
  incomeTaxRate: num,
  incomeTaxAmount: num,
  netBeforeTax: num,
  netPaid: num,

  cumuls: z
    .object({
      gross: num,
      netTaxable: num,
      netSocial: num,
      incomeTax: num,
    })
    .nullable(),
});

/**
 * Relecture d'un bulletin à la lumière de la convention collective et/ou de
 * l'accord d'entreprise fournis par l'utilisateur. Seconde lecture, distincte
 * de la transcription : l'IA interprète ici, donc chaque constat doit citer
 * mot pour mot le texte source, et le serveur écarte toute citation introuvable
 * (voir `shared/analysis/documentReview.ts`).
 */
export const DocSource = z.enum(['convention', 'accord', 'autre', 'delib2', 'delib3']);

export const DocObservation = z.object({
  verdict: z.enum(['conforme', 'ecart', 'a_verifier']),
  /** sujet en quelques mots, ex. « Prime d'ancienneté ». */
  topic: z.string(),
  /** libellé de la ligne du bulletin concernée, si identifiable. */
  bulletinLine: z.string().nullable(),
  /** ce que montre le bulletin (montant, taux, nombre de jours…). */
  onPayslip: z.string(),
  /** ce que prévoit le texte, si chiffrable. */
  expected: z.string().nullable(),
  source: DocSource,
  /** article / page du texte source, si visible. */
  reference: z.string().nullable(),
  /** extrait du texte source recopié mot pour mot. */
  quote: z.string(),
  explanation: z.string(),
});

export const DocumentReviewRaw = z.object({ observations: z.array(DocObservation) });

export type RawExtraction = z.infer<typeof RawExtraction>;
export type DocObservation = z.infer<typeof DocObservation>;
export type DocSource = z.infer<typeof DocSource>;
export type RawContribution = z.infer<typeof RawContribution>;
export type RawGrossItem = z.infer<typeof RawGrossItem>;
export type ContribSection = z.infer<typeof ContribSection>;
