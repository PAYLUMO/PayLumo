/**
 * Fonctionnaires territoriaux et hospitaliers (CNRACL) : retraite, RAFP et
 * traitement indiciaire. Valeurs lues le 01/01/2027 :
 * - CNRACL, page « Calcul des cotisations » : retenue 11,10 % ; employeur
 *   37,65 % en 2026 et 40,65 % en 2027 (décret n° 2025-86) ;
 * - rafp.fr : 5 % + 5 %, sur les primes dans la limite de 20 % du traitement
 *   indiciaire, plafond calculé en cumul sur l'année ;
 * - collectivites-locales.gouv.fr : indice 100 = 5 907,34 € par an depuis le
 *   01/07/2023. Non confirmé pour 2027 : le traitement n'est contrôlé qu'en 2026 ;
 * - service-public.gouv.fr F32513 (SFT, vérifié le 22/05/2026) et F32511
 *   (indemnité de résidence, vérifié le 11/09/2026).
 */

import { approxEqual, formatEuro, formatPercent, roundCents } from '../../lib/money.js';
import type { ContributionLine } from '../../parsing/model.js';
import type { AnalysisContext } from '../context.js';
import type { Finding, PassedCheck } from '../findings.js';

const RATES: Record<number, { cnracl: [number, number]; rafp: [number, number] }> = {
  2026: { cnracl: [11.1, 37.65], rafp: [5, 5] },
  2027: { cnracl: [11.1, 40.65], rafp: [5, 5] },
};
const INDEX_100_YEARLY: Record<number, number> = { 2026: 5907.34 };

/** SFT mensuel : part fixe et part du traitement, borné entre les indices 454 et 722. */
export function familySupplement(children: number, salary: number, indexValue: number): number {
  const month = (index: number) => (index * indexValue) / 100 / 12;
  if (children <= 0) return 0;
  if (children === 1) return 2.29;
  const base = Math.min(Math.max(salary, month(454)), month(722));
  if (children === 2) return roundCents(10.67 + base * 0.03);
  const more = children - 3;
  return roundCents(15.24 + 4.57 * more + base * (0.08 + 0.06 * more));
}

/** Montants possibles de l'indemnité de résidence (zones à 3 % et 1 %), plancher à l'indice 366. */
export function residenceAmounts(salary: number, indexValue: number): number[] {
  const base = Math.max(salary, (366 * indexValue) / 100 / 12);
  return [roundCents(base * 0.03), roundCents(base * 0.01)];
}

const SIDES = ['employee', 'employer'] as const;
const NAME = { cnracl: 'Retraite CNRACL', rafp: 'Retraite additionnelle (RAFP)' };
const ASK = 'À faire préciser par votre gestionnaire de paie.';

const schemeOf = (line: ContributionLine): 'cnracl' | 'rafp' | null =>
  /\bcnracl\b/i.test(line.label) ? 'cnracl' : /\brafp\b/i.test(line.label) ? 'rafp' : null;

const yearOf = (ctx: AnalysisContext) => Number(ctx.periodISO.slice(0, 4));

/** Traitement indiciaire et NBI lus sur le bulletin ; null si plusieurs lignes de traitement. */
function salaryScale(ctx: AnalysisContext): { base: number; withNbi: number } | null {
  const items = ctx.payslip.grossItems;
  const main = items.filter((i) => /^\s*traitement\b/i.test(i.label));
  if (main.length !== 1 || main[0].amount.value <= 0) return null;
  const nbi = items
    .filter((i) => /\bnbi\b|bonification indiciaire/i.test(i.label))
    .reduce((s, i) => s + i.amount.value, 0);
  return { base: main[0].amount.value, withNbi: roundCents(main[0].amount.value + nbi) };
}

/** Valeur de l'indice 100, pour un temps plein d'une année contrôlée ; sinon null. */
function fullTimeIndexValue(ctx: AnalysisContext): number | null {
  const hours = ctx.payslip.time.heuresContrat?.value;
  if (!ctx.periodCovered || ctx.payslip.employee.tempsPartiel || (hours != null && hours < 151)) return null;
  return INDEX_100_YEARLY[yearOf(ctx)] ?? null;
}

/** La ligne unique dont le libellé correspond ; null si aucune ou plusieurs (rappels). */
function singleItem(ctx: AnalysisContext, pattern: RegExp) {
  const found = ctx.payslip.grossItems.filter((i) => pattern.test(i.label));
  return found.length === 1 ? found[0] : null;
}

const RESIDENCE = /r[ée]sidence/i;
const FAMILY = /\bsft\b|\bsupp?\w*\.?\s*famil/i;

/** Traitement attendu d'après l'indice majoré, à temps plein. null si non vérifiable. */
function expectedSalary(ctx: AnalysisContext): number | null {
  const { indiceMajore } = ctx.payslip.employee;
  const value = fullTimeIndexValue(ctx);
  if (!value || !indiceMajore) return null;
  return roundCents((indiceMajore * value) / 100 / 12);
}

export function checkPublicService(ctx: AnalysisContext): Finding[] {
  if (!ctx.publicSector) return [];
  const findings: Finding[] = [];
  const rates = ctx.periodCovered ? RATES[yearOf(ctx)] : undefined;

  for (const line of ctx.payslip.contributions) {
    const scheme = schemeOf(line);
    if (!scheme) continue;
    const base = line.base?.value;
    for (const [index, side] of SIDES.entries()) {
      const rate = line[side]?.rate?.value;
      const amount = line[side]?.amount?.value;
      if (rate == null) continue;
      const expected = rates?.[scheme][index];
      const who = side === 'employee' ? 'votre part' : 'part employeur';
      if (expected != null && !approxEqual(rate, expected, 0.005)) {
        findings.push({
          id: `public:taux:${scheme}:${side}`,
          code: 'TAUX_INCORRECT',
          // la part employeur ne sort pas de la poche de l'agent
          severity: side === 'employee' ? 'erreur' : 'info',
          scope: 'RETRAITE',
          lineLabel: line.label,
          title: `Taux ${NAME[scheme]} (${who}) à vérifier`,
          detail: `Le bulletin applique ${formatPercent(rate)}, le taux en vigueur est ${formatPercent(expected)}. ${ASK}`,
          expected: formatPercent(expected),
          found: formatPercent(rate),
          impactEuro:
            side === 'employee' && base != null ? roundCents(((rate - expected) / 100) * base) : undefined,
        });
      }
      if (base != null && amount != null) {
        const theoretical = roundCents((base * rate) / 100);
        if (!approxEqual(Math.abs(amount), Math.abs(theoretical), 0.05)) {
          findings.push({
            id: `public:calc:${scheme}:${side}`,
            code: 'CALCUL_INCOHERENT',
            severity: 'avertissement',
            scope: 'RETRAITE',
            lineLabel: line.label,
            title: `Montant incohérent avec base × taux — ${NAME[scheme]} (${who})`,
            detail: `${formatEuro(base)} × ${formatPercent(rate)} donne ${formatEuro(theoretical)}, mais le bulletin affiche ${formatEuro(amount)}. ${ASK}`,
            expected: formatEuro(theoretical),
            found: formatEuro(amount),
          });
        }
      }
    }
  }

  const salary = salaryScale(ctx);
  const basesOf = (scheme: 'cnracl' | 'rafp') => [
    ...new Set(
      ctx.payslip.contributions.filter((l) => schemeOf(l) === scheme && l.base).map((l) => l.base!.value),
    ),
  ];

  // plusieurs assiettes différentes (NBI, rappels) : on ne tranche pas
  const cnracl = basesOf('cnracl');
  if (salary && cnracl.length === 1 && !approxEqual(cnracl[0], salary.base, 1) && !approxEqual(cnracl[0], salary.withNbi, 1)) {
    findings.push({
      id: 'public:assiette:cnracl',
      code: 'ASSIETTE_SUSPECTE',
      severity: 'avertissement',
      scope: 'RETRAITE',
      title: 'Base de la retraite CNRACL à vérifier',
      detail: `La CNRACL se calcule sur le traitement indiciaire (${formatEuro(salary.withNbi)} ce mois), mais la base du bulletin est ${formatEuro(cnracl[0])}. Un rappel ou une absence peut l’expliquer. ${ASK}`,
      expected: formatEuro(salary.withNbi),
      found: formatEuro(cnracl[0]),
    });
  }

  const rafp = basesOf('rafp');
  if (salary && rafp.length === 1 && rafp[0] > salary.base * 0.2 + 1) {
    findings.push({
      id: 'public:assiette:rafp',
      code: 'ASSIETTE_SUSPECTE',
      severity: 'info',
      scope: 'RETRAITE',
      title: 'RAFP : base au-dessus de 20 % du traitement ce mois-ci',
      detail: `La RAFP porte sur les primes dans la limite de 20 % du traitement (${formatEuro(roundCents(salary.base * 0.2))} pour un mois). Ce plafond se calcule sur l’année : un mois peut le dépasser pour rattraper les précédents.`,
      found: formatEuro(rafp[0]),
    });
  }

  const expected = expectedSalary(ctx);
  if (salary && expected != null && !approxEqual(salary.base, expected, 0.05)) {
    findings.push({
      id: 'public:traitement',
      code: 'BRUT_INCOHERENT',
      severity: 'avertissement',
      scope: 'BRUT',
      title: 'Traitement différent de celui de votre indice',
      detail: `À temps plein, l’indice majoré ${ctx.payslip.employee.indiceMajore} donne ${formatEuro(expected)} par mois, mais le traitement du bulletin est ${formatEuro(salary.base)}. Une absence, un demi-traitement ou un changement d’indice en cours de mois peut l’expliquer. ${ASK}`,
      expected: formatEuro(expected),
      found: formatEuro(salary.base),
    });
  }

  const value = fullTimeIndexValue(ctx);
  const residence = singleItem(ctx, RESIDENCE);
  if (salary && value && residence) {
    const possible = residenceAmounts(salary.withNbi, value);
    if (!possible.some((a) => approxEqual(residence.amount.value, a, 0.05))) {
      findings.push({
        id: 'public:residence',
        code: 'BRUT_INCOHERENT',
        severity: 'avertissement',
        scope: 'BRUT',
        title: 'Indemnité de résidence à vérifier',
        detail: `Elle vaut 3 % (zone 1) ou 1 % (zone 2) du traitement, soit ${formatEuro(possible[0])} ou ${formatEuro(possible[1])}. Le bulletin affiche ${formatEuro(residence.amount.value)}. ${ASK}`,
        expected: formatEuro(possible[0]),
        found: formatEuro(residence.amount.value),
      });
    }
  }

  const children = ctx.payslip.employee.enfantsSft;
  const family = singleItem(ctx, FAMILY);
  if (children === 0 && ctx.payslip.declared?.children === 0 && ctx.payslip.grossItems.some((i) => FAMILY.test(i.label))) {
    findings.push({
      id: 'public:sft',
      code: 'BRUT_INCOHERENT',
      severity: 'avertissement',
      scope: 'BRUT',
      title: 'Supplément familial sans enfant à charge déclaré',
      detail: `Vous avez indiqué n’avoir aucun enfant à charge, mais le bulletin comporte un supplément familial. Vérifiez votre réponse ; si elle est exacte, signalez-le à votre service paie.`,
    });
  }
  if (salary && value && children) {
    const due = familySupplement(children, salary.withNbi, value);
    const noLine = !ctx.payslip.grossItems.some((i) => FAMILY.test(i.label));
    if (family && !approxEqual(family.amount.value, due, 0.05)) {
      findings.push({
        id: 'public:sft',
        code: 'BRUT_INCOHERENT',
        severity: 'avertissement',
        scope: 'BRUT',
        title: 'Supplément familial de traitement à vérifier',
        detail: `Pour ${children} enfant${children > 1 ? 's' : ''} à charge et votre traitement, le montant à temps plein est de ${formatEuro(due)}, mais le bulletin affiche ${formatEuro(family.amount.value)}. Une garde alternée ou un changement en cours de mois peut l’expliquer. ${ASK}`,
        expected: formatEuro(due),
        found: formatEuro(family.amount.value),
      });
    } else if (noLine) {
      findings.push({
        id: 'public:sft',
        code: 'BRUT_INCOHERENT',
        severity: 'info',
        scope: 'BRUT',
        title: 'Aucun supplément familial sur ce bulletin',
        detail: `Le bulletin mentionne ${children} enfant${children > 1 ? 's' : ''} à charge sans ligne de supplément familial. C’est normal si l’autre parent, agent public, le perçoit. Sinon, interrogez votre service paie.`,
        expected: formatEuro(due),
      });
    }
  }

  return findings;
}

export function passedPublicChecks(ctx: AnalysisContext, findings: Finding[]): PassedCheck[] {
  if (!ctx.publicSector) return [];
  const off = (prefix: string) => findings.some((f) => f.id.startsWith(prefix));
  const out: PassedCheck[] = [];
  const checked = ctx.periodCovered && RATES[yearOf(ctx)] && ctx.payslip.contributions.some((l) => schemeOf(l));
  if (checked && !off('public:taux') && !off('public:calc')) {
    out.push({
      id: 'ok:public-taux',
      title: `Retraite de la fonction publique : taux ${yearOf(ctx)} conformes`,
      detail: 'Les taux CNRACL et RAFP du bulletin sont ceux en vigueur, et les montants correspondent à base × taux.',
    });
  }
  const salary = salaryScale(ctx);
  if (salary && expectedSalary(ctx) != null && !off('public:traitement')) {
    out.push({
      id: 'ok:public-traitement',
      title: 'Traitement conforme à votre indice',
      detail: `Indice majoré ${ctx.payslip.employee.indiceMajore} : ${formatEuro(salary.base)} par mois.`,
    });
  }
  const value = fullTimeIndexValue(ctx);
  const residence = singleItem(ctx, RESIDENCE);
  if (salary && value && residence && !off('public:residence')) {
    out.push({
      id: 'ok:public-residence',
      title: 'Indemnité de résidence conforme',
      detail: `${formatEuro(residence.amount.value)}, calculée sur le traitement.`,
    });
  }
  const children = ctx.payslip.employee.enfantsSft;
  const family = singleItem(ctx, FAMILY);
  if (salary && value && children && family && !off('public:sft')) {
    out.push({
      id: 'ok:public-sft',
      title: 'Supplément familial conforme',
      detail: `${children} enfant${children > 1 ? 's' : ''} à charge : ${formatEuro(family.amount.value)}.`,
    });
  }
  return out;
}
