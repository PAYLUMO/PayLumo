/**
 * Convertit l'extraction produite par le modèle (`RawExtraction`) en `Payslip`,
 * la structure que consomme le moteur d'analyse déterministe — inchangé.
 *
 * On réutilise `matchCanonical` pour rattacher les libellés aux codes du
 * référentiel. Les champs présents reçoivent une confiance forte.
 */

import { matchCanonical } from '../data/taxonomy.js';
import type { RawExtraction } from '../extraction.js';
import { isNonMonetaryLabel, isNonSoumisLabel, isSummaryOrHeaderLabel, normLabel } from './summaryLabels.js';
import {
  valued,
  type ContribCategory,
  type ContributionLine,
  type EmployeeStatus,
  type GrossItem,
  type Payslip,
  type SocialRegime,
} from './model.js';

const C = 0.9;

/** L'impôt, les totaux et les lignes « net… » ne sont pas des retenues après cotisations. */
const NOT_A_NET_ADJUSTMENT = /prelevement a la source|impot sur le revenu|montant net social|^net\b|^total\b/;

export function payslipFromRaw(raw: RawExtraction): Payslip {
  const statut = raw.employee.status as EmployeeStatus;
  const regime = raw.employee.regime as SocialRegime;

  // Filet de sécurité : même si le modèle a laissé passer un total (« Total
  // salaire brut »…), un intitulé de rubrique, ou un repère qui n'est pas une
  // somme d'argent (nombre de jours du forfait, jours travaillés, heures…), on
  // l'écarte ici — sinon il est additionné aux lignes détaillées et fausse la
  // cohérence du brut (double comptage, ou un faux montant en euros).
  // Deux garde-fous indépendants : l'unité déclarée par le modèle (seuls les
  // « euros » sont des montants) et le libellé.
  const realGrossItems = raw.grossItems.filter(
    (g) =>
      g.unit === 'euros' &&
      !isSummaryOrHeaderLabel(g.label, g.rate != null, true) &&
      !isNonMonetaryLabel(g.label),
  );

  // Lignes d'après cotisations rangées à tort dans le brut (reprise d'avantage,
  // participation, non soumis…) : déplacées seulement si le brut retombe alors juste.
  const isAfterGross = (label: string) =>
    /^rep\b|\b(reprise|participation|acompte)\b|\b(non|n) soumis\b|\b(rembours\w*|rembt|rmbt|rmbrst|rbt)\b/.test(
      normLabel(label),
    );
  const sumOf = (items: typeof realGrossItems) => items.reduce((s, g) => s + g.amount, 0);
  const soumis = (items: typeof realGrossItems) => items.filter((g) => !isNonSoumisLabel(g.label));
  const kept = realGrossItems.filter((g) => !isAfterGross(g.label));
  const misplaced =
    raw.gross != null &&
    kept.length < realGrossItems.length &&
    Math.abs(sumOf(soumis(realGrossItems)) - raw.gross) > 0.05 &&
    Math.abs(sumOf(soumis(kept)) - raw.gross) <= 0.05;
  const grossRows = misplaced ? kept : realGrossItems;
  const movedToNet = misplaced
    ? realGrossItems.filter((g) => isAfterGross(g.label)).map((g) => ({ label: g.label, amount: g.amount }))
    : [];

  const grossItems: GrossItem[] = grossRows.map((g) => ({
    label: g.label,
    kind: g.kind,
    base: g.base != null ? valued(g.base, C) : undefined,
    rate: g.rate != null ? valued(g.rate, C) : undefined,
    amount: valued(g.amount, C),
  }));

  // Filet de sécurité : même si le modèle a laissé passer un total, un intitulé
  // de rubrique ou une ligne d'exonération globale, on l'écarte ici — sinon le
  // coût employeur et la cohérence brut → net sont faussés.
  const realContribs = raw.contributions.filter(
    (c) =>
      !isSummaryOrHeaderLabel(
        c.label,
        c.employeeRate != null || c.employerRate != null,
        c.employeeAmount != null || c.employerAmount != null,
      ),
  );

  // Régularisation sur assiette négative : la somme est rendue au salarié. Elle reste
  // négative si le bulletin l'imprime ainsi, ou si son total salarié ne tombe juste
  // qu'avec ce signe. Partout ailleurs, une retenue est notée en positif, quel que
  // soit le signe imprimé.
  const isRegul = (c: (typeof realContribs)[number]) => c.base != null && c.base < 0;
  const totalSal = raw.contributionsTotal?.employee;
  const sumSal = (rows: typeof realContribs) =>
    rows.reduce((s, c) => s + Math.abs(c.employeeAmount ?? 0), 0);
  const totalConfirmsRefund =
    totalSal != null &&
    Math.abs(sumSal(realContribs) - Math.abs(totalSal)) > 0.05 &&
    Math.abs(sumSal(realContribs) - 2 * sumSal(realContribs.filter(isRegul)) - Math.abs(totalSal)) <= 0.05;
  const isRefund = (c: (typeof realContribs)[number]) =>
    isRegul(c) && (totalConfirmsRefund || (c.employeeAmount ?? 0) < 0 || (c.employerAmount ?? 0) < 0);

  const contributions: ContributionLine[] = realContribs.map((c) => {
    const section = (c.section ?? undefined) as ContribCategory | undefined;
    const entry = matchCanonical(c.label, { section, statut, regime });
    const line: ContributionLine = {
      label: c.label,
      canonical: entry?.code,
      category: entry?.category ?? section ?? 'AUTRES',
      base: c.base != null ? valued(c.base, C) : undefined,
    };
    // Mutuelle au forfait lue de travers : « 45,00 / 18,00 / 27,00 » (cotisation, part
    // salariale, part patronale) rendue en taux de 18 % et montant de 27.
    if (
      entry?.code === 'COMPLEMENTAIRE_SANTE' &&
      c.base != null &&
      c.employeeRate != null &&
      c.employeeAmount != null &&
      Math.abs(c.employeeRate + Math.abs(c.employeeAmount) - c.base) <= 0.01 &&
      Math.abs((c.base * c.employeeRate) / 100 - Math.abs(c.employeeAmount)) > 0.05
    ) {
      line.employee = { amount: valued(c.employeeRate, C) };
      line.employer = { amount: valued(Math.abs(c.employerAmount ?? c.employeeAmount), C) };
      return line;
    }
    const signed = (amount: number) => (isRefund(c) ? -Math.abs(amount) : Math.abs(amount));
    if (c.employeeRate != null || c.employeeAmount != null) {
      line.employee = {
        rate: c.employeeRate != null ? valued(c.employeeRate, C) : undefined,
        amount: c.employeeAmount != null ? valued(signed(c.employeeAmount), C) : undefined,
      };
    }
    if (c.employerRate != null || c.employerAmount != null) {
      line.employer = {
        rate: c.employerRate != null ? valued(c.employerRate, C) : undefined,
        amount: c.employerAmount != null ? valued(signed(c.employerAmount), C) : undefined,
      };
    }
    return line;
  });

  const csgLines = contributions.filter((c) => c.category === 'CSG_CRDS');
  const csgCrds = csgLines.length
    ? {
        base: csgLines[0].base,
        csgDeductible: csgLines.find((c) => c.canonical === 'CSG_DEDUCTIBLE')?.employee?.amount,
        csgNonDeductible: csgLines.find((c) => c.canonical === 'CSG_NON_DEDUCTIBLE')?.employee?.amount,
        crds: csgLines.find((c) => c.canonical === 'CRDS')?.employee?.amount,
      }
    : undefined;

  // Une ligne « régul » indicative est parfois additionnée au prélèvement du mois.
  // Quand net avant impôt − net payé tombe juste sur base × taux, c'est ce
  // montant qui a réellement été retenu.
  let taxWithheld = raw.incomeTaxAmount != null ? Math.abs(raw.incomeTaxAmount) : null;
  // La base lue est parfois prise ailleurs (net avant impôt). Si elle n'explique pas
  // le prélèvement alors que le net imposable l'explique, on ne la retient pas.
  const explains = (base: number) =>
    taxWithheld != null &&
    raw.incomeTaxRate != null &&
    Math.abs(taxWithheld - (base * raw.incomeTaxRate) / 100) <= 0.5;
  const misreadBase =
    raw.incomeTaxBase != null &&
    raw.netTaxable != null &&
    !explains(raw.incomeTaxBase) &&
    explains(raw.netTaxable);
  const readTaxBase = misreadBase ? null : raw.incomeTaxBase;
  const taxBase = readTaxBase ?? raw.netTaxable;
  if (raw.netBeforeTax != null && raw.netPaid != null && raw.incomeTaxRate != null && taxBase != null) {
    const gap = Math.round((raw.netBeforeTax - raw.netPaid) * 100) / 100;
    if (Math.abs(gap - (taxBase * raw.incomeTaxRate) / 100) <= 0.02) taxWithheld = gap;
  }

  const hasGross = raw.gross != null && raw.gross > 0;
  const netAPayer = raw.netPaid ?? raw.netBeforeTax ?? 0;
  const parseConfidence =
    hasGross && netAPayer > 0 && contributions.length >= 5
      ? 0.95
      : hasGross && netAPayer > 0
        ? 0.8
        : 0.4;

  const contractHours = raw.employee.contractHours;

  return {
    meta: {
      editor: 'ai',
      parseConfidence,
      notes: [],
      pageCount: 0,
      scanned: false,
    },
    employer: {
      name: raw.employer.name ?? undefined,
      convention: raw.employer.convention ?? undefined,
      effectifTranche:
        raw.employer.headcount == null ? 'inconnu' : raw.employer.headcount < 50 ? 'lt50' : 'gte50',
    },
    employee: {
      emploi: raw.employee.jobTitle ?? undefined,
      statut,
      regime,
      tempsPartiel:
        raw.employee.partTime ?? (contractHours != null ? contractHours < 151 : undefined),
      forfaitJours: raw.employee.forfaitJours ?? undefined,
      indiceMajore: raw.employee.indiceMajore ?? undefined,
      enfantsSft: raw.employee.enfantsSft ?? undefined,
    },
    period: raw.period
      ? valued({ month: raw.period.month, year: raw.period.year }, C)
      : valued({ month: 0, year: 0 }, 0),
    time: {
      heuresContrat: contractHours != null ? valued(contractHours, C) : undefined,
    },
    grossItems,
    gross: hasGross ? valued(raw.gross as number, C) : valued(0, 0),
    contributions,
    contributionsTotal:
      raw.contributionsTotal &&
      (raw.contributionsTotal.employee != null || raw.contributionsTotal.employer != null)
        ? {
            employee:
              raw.contributionsTotal.employee != null
                ? valued(Math.abs(raw.contributionsTotal.employee), C)
                : undefined,
            employer:
              raw.contributionsTotal.employer != null
                ? valued(Math.abs(raw.contributionsTotal.employer), C)
                : undefined,
          }
        : undefined,
    employerCost: raw.employerCost != null ? valued(raw.employerCost, C) : undefined,
    csgCrds,
    adjustments: [],
    netAdjustments: [...raw.netAdjustments, ...movedToNet].filter(
      (a) => !NOT_A_NET_ADJUSTMENT.test(normLabel(a.label)),
    ),
    netImposable: raw.netTaxable != null ? valued(raw.netTaxable, C) : undefined,
    netSocial: raw.netSocial != null ? valued(raw.netSocial, C) : undefined,
    pas:
      raw.incomeTaxAmount != null || raw.incomeTaxRate != null
        ? {
            amount: taxWithheld != null ? valued(taxWithheld, C) : undefined,
            rate: raw.incomeTaxRate != null ? valued(raw.incomeTaxRate, C) : undefined,
            base: readTaxBase != null ? valued(readTaxBase, C) : undefined,
            type: 'inconnu',
          }
        : undefined,
    netAvantImpot: raw.netBeforeTax != null ? valued(raw.netBeforeTax, C) : undefined,
    netAPayer: netAPayer > 0 ? valued(netAPayer, C) : valued(0, 0),
    cumuls: raw.cumuls
      ? {
          brut: raw.cumuls.gross ?? undefined,
          netImposable: raw.cumuls.netTaxable ?? undefined,
          netSocial: raw.cumuls.netSocial ?? undefined,
          pas: raw.cumuls.incomeTax ?? undefined,
        }
      : undefined,
  };
}
