import { approxEqual, formatEuro, formatPercent, roundCents } from '../../lib/money.js';
import {
  DEFAULT_RATE_TOLERANCE_POINTS,
  type RateRef,
  type RateSpec,
} from '../../data/rates2026.js';
import { explainOf } from '../../data/explanations.fr.js';
import { taxonomyByCode } from '../../data/taxonomy.js';
import type { ContributionLine } from '../../parsing/model.js';
import type { Finding, PassedCheck } from '../findings.js';
import { expectedBase, isExpected, rateOf, resolveRate, type AnalysisContext } from '../context.js';
import {
  COMPLEMENTARY_CODES,
  RETIREMENT_BASE_CODES,
  effectiveEmployerRate,
  sharedRetirementBase,
} from './retirement.js';
import {
  annualCeilingCatchUp,
  CAPPED_CANONICALS,
  flatRateDeduction,
  negativeTrancheCatchUp,
  splitLinesMatch,
} from './bases.js';

const MIN_CONF = 0.55;

type LinePart = NonNullable<ContributionLine['employee']>;

/** Le taux lu peut-il être comparé au taux légal ? (partagé avec le décompte des points conformes) */
function isRateComparable(
  ctx: AnalysisContext,
  part: LinePart,
  spec: RateSpec | undefined,
  expected: number | null,
): boolean {
  return (
    ctx.periodCovered &&
    expected != null &&
    part.rate?.value != null &&
    (part.rate.confidence ?? 0) >= MIN_CONF &&
    spec?.kind !== 'variable'
  );
}

/** Peut-on vérifier base × taux = montant sur cette part de ligne ? */
function isCalcCheckable(part: LinePart, base: number | null): boolean {
  return (
    part.amount?.value != null &&
    part.rate?.value != null &&
    base != null &&
    (part.amount.confidence ?? 0) >= MIN_CONF &&
    (part.rate.confidence ?? 0) >= MIN_CONF
  );
}

function whatToDo(): string {
  return 'À faire préciser par votre gestionnaire de paie.';
}

function lineBase(line: ContributionLine, ref: RateRef, ctx: AnalysisContext): number | null {
  // On fait confiance à la base lue quand elle existe — y compris négative :
  // une ligne de régularisation (correction d'une période antérieure, tranches
  // Agirc-Arrco recalculées progressivement…) affiche couramment une base
  // négative sur un vrai bulletin, et c'est bien CETTE base qu'il faut vérifier
  // en cohérence avec le montant affiché, pas une base théorique du mois en cours.
  if (line.base && line.base.confidence >= 0.5) return line.base.value;
  return expectedBase(ref.assiette, ctx);
}

/**
 * Tolérance sur base × taux = montant. Un taux affiché à 2 décimales est arrondi
 * ou tronqué
 * (APEC : 0,024 % imprimé « 0,02 ») : l'écart peut atteindre 0,01 point de la base.
 */
function calcTolerance(theoretical: number, base: number, rate: number): number {
  const twoDecimals = Math.abs(rate * 100 - Math.round(rate * 100)) < 1e-6;
  const display = twoDecimals ? Math.abs(base) * 0.0001 + 0.01 : 0;
  return Math.max(0.05, theoretical * 0.01, display);
}

/**
 * Taux patronal de retraite complémentaire au-dessus du standard : jamais un
 * problème pour le salarié, et ce n'est pas non plus un taux « conforme ».
 */
function isHigherComplementaryEmployer(
  code: string,
  side: 'employee' | 'employer',
  found: number | undefined,
  expected: number | null,
  tol: number,
): boolean {
  return side === 'employer' && COMPLEMENTARY_CODES.has(code) && found != null && expected != null && found > expected + tol;
}

/** Écarts de taux et de calcul, ligne par ligne. */
export function checkRateLines(ctx: AnalysisContext): Finding[] {
  const findings: Finding[] = [];
  const { contributions } = ctx.payslip;
  const retirementBase = sharedRetirementBase(ctx);
  let retirementBaseReported = false;
  const hasAgsLine = contributions.some((c) => c.canonical === 'AGS');
  const deduction = flatRateDeduction(ctx);
  let deductionReported = false;
  const trancheCatchUp = negativeTrancheCatchUp(ctx);
  const annualCatchUp = annualCeilingCatchUp(ctx);
  // CSG/CRDS à 9,7 % sur les heures supplémentaires exonérées, à côté de la ligne à 2,9 %
  const hasMainCsgLine = contributions.some(
    (c) =>
      c.canonical === 'CSG_CRDS_NON_DEDUCTIBLE' && approxEqual(c.employee?.rate?.value ?? 0, 2.9, 0.01),
  );

  for (const line of contributions) {
    if (!line.canonical) continue;
    const ref = rateOf(ctx, line.canonical);
    if (!ref) continue;
    const tol = ref.tolerancePoints ?? DEFAULT_RATE_TOLERANCE_POINTS;
    const label = taxonomyByCode(line.canonical)?.label ?? line.label;

    for (const side of ['employee', 'employer'] as const) {
      const part = line[side];
      if (!part) continue;
      const spec = ref[side];
      const expected = resolveRate(spec, ctx);
      const foundRate = part.rate?.value;
      const base = lineBase(line, ref, ctx);

      // 1) Écart de taux — seulement si le bulletin est de l'année du référentiel
      if (isRateComparable(ctx, part, spec, expected) && expected != null && foundRate != null) {
        const isMin = spec?.kind === 'min';
        // sur le bulletin clarifié, l'AGS (0,25 %) est souvent fondue dans la ligne chômage
        const mergedAgs =
          line.canonical === 'ASSURANCE_CHOMAGE' && side === 'employer' && !hasAgsLine &&
          approxEqual(foundRate, expected + 0.25, tol);
        // plusieurs taux légitimes (ex. taux plein ou réduit) : l'un d'eux suffit
        const accepted = spec?.kind === 'either' ? [spec.standard, ...spec.alternatives] : [expected];
        const off =
          !mergedAgs &&
          (isMin ? foundRate < expected - tol : !accepted.some((r) => approxEqual(foundRate, r, tol))) &&
          !(line.canonical === 'CSG_CRDS_NON_DEDUCTIBLE' && hasMainCsgLine && approxEqual(foundRate, 9.7, 0.01));
        if (off && isHigherComplementaryEmployer(line.canonical, side, foundRate, expected, tol)) {
          // rien à signaler au salarié
        } else if (off && side === 'employee' && COMPLEMENTARY_CODES.has(line.canonical) && foundRate > expected) {
          const employerRate = effectiveEmployerRate(line, base);
          const employerStandard = resolveRate(ref.employer, ctx);
          const bothHigher =
            employerRate != null && employerStandard != null && employerRate > employerStandard + 0.05;
          findings.push({
            id: `taux:${line.canonical}:${side}`,
            // les deux parts au-dessus du standard : signe d'un taux contractuel plus élevé
            code: bothHigher ? 'TAUX_SUPERIEUR' : 'TAUX_INCORRECT',
            severity: bothHigher ? 'info' : 'avertissement',
            scope: ref.category,
            canonical: line.canonical,
            lineLabel: label,
            title: `${bothHigher ? 'Taux supérieur au taux standard' : 'Taux salarial au-dessus du standard'} — ${label}`,
            detail: bothHigher
              ? `Votre part (${formatPercent(foundRate)}) et celle de l’employeur (${formatPercent(roundCents(employerRate!))}) dépassent les taux standard Agirc-Arrco (${formatPercent(expected)} et ${formatPercent(employerStandard!)}). Certaines entreprises ou branches appliquent légalement un taux plus élevé : ce n’est pas signalé comme une anomalie. Votre service paie peut vous préciser sur quel accord il repose.`
              : 'Votre taux dépasse le taux standard Agirc-Arrco. Un accord peut prévoir un taux ou une répartition différente entre employeur et salarié ; aucun montant n’est donc calculé. À faire préciser par votre gestionnaire de paie.',
            expected: formatPercent(expected),
            found: formatPercent(foundRate),
          });
        } else if (off) {
          const impact =
            side === 'employee' && base != null
              ? roundCents(((foundRate - expected) / 100) * base)
              : undefined;
          findings.push({
            id: `taux:${line.canonical}:${side}`,
            code: 'TAUX_INCORRECT',
            severity: side === 'employee' ? 'erreur' : 'avertissement',
            scope: ref.category,
            canonical: line.canonical,
            lineLabel: label,
            title: `Taux ${side === 'employee' ? 'salarial' : 'patronal'} inhabituel — ${label}`,
            detail:
              `${explainOf(line.canonical)?.short ?? ''} Le taux ${
                side === 'employee' ? 'salarial' : 'patronal'
              } lu sur le bulletin diffère du taux ${isMin ? 'minimum ' : ''}légal ${ctx.referenceYear}. ` +
              (side === 'employer'
                ? 'Cela ne change pas votre net ; c’est plutôt un point de paramétrage à revoir côté employeur. '
                : '') +
              whatToDo(),
            expected: `${isMin ? '≥ ' : ''}${formatPercent(expected)}`,
            found: formatPercent(foundRate),
            impactEuro: impact,
          });
        }
      }

      // 2) Cohérence base × taux = montant
      // négatif sur une régularisation : le calcul se vérifie en valeur absolue
      const amount = part.amount ? Math.abs(part.amount.value) : null;
      if (isCalcCheckable(part, base) && amount != null && foundRate != null && base != null) {
        // `base` peut être négative (régularisation)
        const theoretical = Math.abs(roundCents((base * foundRate) / 100));
        // la mutuelle se calcule en % du plafond, même quand la base imprimée est différente
        const onCeiling =
          line.canonical === 'COMPLEMENTAIRE_SANTE' &&
          approxEqual(amount, (ctx.pmss * foundRate) / 100, calcTolerance(amount, ctx.pmss, foundRate));
        if (!onCeiling && !approxEqual(amount, theoretical, calcTolerance(theoretical, base, foundRate))) {
          findings.push({
            id: `calc:${line.canonical}:${side}`,
            code: 'CALCUL_INCOHERENT',
            severity: 'avertissement',
            scope: ref.category,
            canonical: line.canonical,
            lineLabel: label,
            title: `Montant incohérent avec base × taux — ${label}`,
            detail:
              `Sur cette ligne, base (${formatEuro(base)}) × taux (${formatPercent(
                foundRate,
              )}) donne ${formatEuro(theoretical)}, mais le bulletin affiche ${formatEuro(amount)}. ` +
              whatToDo(),
            expected: formatEuro(theoretical),
            found: formatEuro(amount),
            impactEuro:
              side === 'employee' ? roundCents(amount - theoretical) : undefined,
          });
        }
      }
    }

    // 3) Assiette suspecte — dépend des plafonds du référentiel
    if (ctx.periodCovered && line.base && line.base.confidence >= 0.6 && ctx.grossConfident) {
      const exp = expectedBase(ref.assiette, ctx);
      if (exp != null && exp > 0 && ref.assiette !== 'csg') {
        const tolEur = Math.max(1, exp * 0.02);
        const base = line.base.value;
        const explained =
          splitLinesMatch(ctx, line.canonical, exp) ||
          (trancheCatchUp && CAPPED_CANONICALS.has(line.canonical) && approxEqual(base, ctx.pmss, 1)) ||
          (annualCatchUp != null && approxEqual(base, annualCatchUp, 1));
        if (explained) {
          // rien à signaler : la base se retrouve autrement
        } else if (deduction && !approxEqual(base, exp, tolEur) && approxEqual(base, deduction.base, 1)) {
          if (!deductionReported) {
            deductionReported = true;
            findings.push({
              id: 'assiette:abattement',
              code: 'ASSIETTE_SUSPECTE',
              severity: 'info',
              scope: 'BRUT',
              title: `Cotisations calculées après un abattement de ${deduction.percent} %`,
              detail:
                `Plusieurs cotisations portent sur ${formatEuro(deduction.base)}, soit le brut du mois diminué de ${deduction.percent} %. ` +
                'C’est la « déduction forfaitaire spécifique » pour frais professionnels, encore pratiquée dans le bâtiment et en cours de suppression. ' +
                'Elle augmente un peu votre net, mais réduit la base de vos droits (retraite, chômage, indemnités). Vous pouvez demander à votre service paie comment elle est appliquée.',
              found: formatEuro(deduction.base),
            });
          }
        } else if (line.canonical === 'VIEILLESSE_PLAFONNEE' && base > 0 && base < exp - tolEur) {
          findings.push({
            id: `assiette:${line.canonical}`,
            code: 'ASSIETTE_SUSPECTE',
            severity: 'info',
            scope: ref.category,
            canonical: line.canonical,
            lineLabel: label,
            title: 'Base plafonnée inférieure au plafond du mois',
            detail:
              `La base (${formatEuro(base)}) est inférieure à ${formatEuro(exp)}. Le plafond est réduit en cas d’absence non payée, de temps partiel, d’entrée ou de sortie en cours de mois, et il est recalculé sur l’année. ` +
              'Si aucune de ces situations ne vous concerne, demandez l’explication à votre service paie.',
            expected: formatEuro(exp),
            found: formatEuro(base),
          });
        } else if (!approxEqual(line.base.value, exp, tolEur) && retirementBase?.explains(line)) {
          if (!retirementBaseReported) {
            retirementBaseReported = true;
            findings.push({
              id: 'assiette:retraite',
              code: 'ASSIETTE_SUSPECTE',
              severity: 'info',
              scope: 'RETRAITE',
              title: 'Retraite complémentaire : base de calcul supérieure au brut du mois',
              detail:
                `Ces cotisations portent sur ${formatEuro(retirementBase.total)}, alors que le brut du mois est de ${formatEuro(ctx.gross)}. ` +
                'Les lignes sont cohérentes entre elles. C’est courant dans le BTP, quand l’employeur cotise aussi sur les congés payés versés par la caisse de congés payés, ou lors d’une régularisation. ' +
                'Votre service paie peut vous le confirmer.',
              found: formatEuro(retirementBase.total),
            });
          }
        } else if (!approxEqual(line.base.value, exp, tolEur)) {
          // Au-dessus du brut mais sous le plafond : rattrapage progressif du plafond.
          // Impossible en janvier (rien à reprendre). Les lignes de retraite
          // complémentaire en sont exclues : elles ne sont expliquées que si elles
          // concordent entre elles (voir `sharedRetirementBase`).
          const ceilingCatchUp =
            ref.assiette === 'tranche_1' &&
            !RETIREMENT_BASE_CODES.has(line.canonical) &&
            ctx.payslip.period.value.month > 1 &&
            line.base.value > exp &&
            line.base.value <= ctx.pmss + 1;
          findings.push({
            id: `assiette:${line.canonical}`,
            code: 'ASSIETTE_SUSPECTE',
            severity: ceilingCatchUp ? 'info' : 'avertissement',
            scope: ref.category,
            canonical: line.canonical,
            lineLabel: label,
            title: `${ceilingCatchUp ? 'Base plafonnée supérieure au brut du mois' : 'Base de cotisation inattendue'} — ${label}`,
            detail: ceilingCatchUp
              ? `La base (${formatEuro(line.base.value)}) dépasse le brut du mois (${formatEuro(exp)}) sans dépasser le plafond. C’est en général le rattrapage progressif du plafond de la Sécurité sociale, calculé sur l’année : après un mois plafonné, une partie est reprise plus tard.`
              : `La base attendue pour « ${label} » est ${formatEuro(exp)} ` +
                `(${assietteLabel(ref.assiette)}), or le bulletin indique ${formatEuro(line.base.value)}. ` +
                'Une base différente peut être normale (proratisation, régularisation) mais mérite vérification. ' +
                whatToDo(),
            expected: formatEuro(exp),
            found: formatEuro(line.base.value),
          });
        }
      }
    }
  }

  return findings;
}

/**
 * Faut-il signaler l'absence de cette cotisation au salarié ? Seulement si elle a
 * une part salariale, ou s'il s'agit de la prévoyance des cadres (un droit pour
 * lui). Les contributions purement patronales (allocations familiales, AGS,
 * CSA, FNAL…) sont légalement regroupées sur le bulletin clarifié sous « Autres
 * contributions dues par l'employeur » : leur absence en détail est normale.
 */
function concernsEmployee(ref: RateRef): boolean {
  if (ref.code === 'PREVOYANCE_CADRE') return true;
  const own = ref.employee;
  return own != null && !(own.kind === 'fixed' && own.rate === 0);
}

/** Cotisations obligatoires absentes du bulletin. */
export function checkMissing(ctx: AnalysisContext): Finding[] {
  if (!ctx.periodCovered) return [];
  if (ctx.payslip.contributions.length < 5 || ctx.payslip.meta.parseConfidence < 0.6) return [];
  const present = new Set(ctx.payslip.contributions.map((c) => c.canonical).filter(Boolean));
  const findings: Finding[] = [];

  const critical = new Set([
    'VIEILLESSE_PLAFONNEE',
    'RETRAITE_COMPLEMENTAIRE_T1',
    'CEG_T1',
    'CSG_DEDUCTIBLE',
  ]);

  for (const ref of ctx.rates) {
    if (!isExpected(ref, ctx)) continue;
    if (present.has(ref.code)) continue;
    // plafond repris sur l'année : pas de tranche 2 ce mois-ci
    if (ref.expected && 'abovePmssOnly' in ref.expected && ref.expected.abovePmssOnly && annualCeilingCatchUp(ctx) != null) continue;
    if (!concernsEmployee(ref)) continue;
    // la prévoyance des cadres est souvent libellée « incapacité, invalidité, décès »
    if (ref.code === 'PREVOYANCE_CADRE' && present.has('PREVOYANCE')) continue;
    // CSG non déd. / CRDS peuvent être fusionnées
    if (
      (ref.code === 'CSG_NON_DEDUCTIBLE' || ref.code === 'CRDS') &&
      present.has('CSG_CRDS_NON_DEDUCTIBLE')
    )
      continue;
    const label = taxonomyByCode(ref.code)?.label ?? ref.label;
    findings.push({
      id: `manquante:${ref.code}`,
      code: 'COTISATION_MANQUANTE',
      severity: critical.has(ref.code) ? 'erreur' : 'avertissement',
      scope: ref.category,
      canonical: ref.code,
      lineLabel: label,
      title: `Cotisation attendue absente — ${label}`,
      detail:
        `${explainOf(ref.code)?.short ?? ''} Cette cotisation est normalement obligatoire ` +
        `pour votre situation (${describeExpectation(ref)}) mais n’a pas été trouvée sur le bulletin. ` +
        'Il est possible qu’elle porte un libellé non reconnu. ' +
        whatToDo(),
    });
  }
  return findings;
}

/** Lignes non identifiées (informatif). */
export function checkUnknownLines(ctx: AnalysisContext): Finding[] {
  // lignes propres à la fonction publique : annoncées une seule fois, pas une par une
  if (ctx.publicSector) return [];
  const findings: Finding[] = [];
  for (const line of ctx.payslip.contributions) {
    if (line.canonical) continue;
    const amt = line.employee?.amount?.value ?? line.employer?.amount?.value ?? 0;
    if (Math.abs(amt) < 0.5) continue;
    // réduction salariale sur les heures supplémentaires : ligne normale
    if (/r[ée]duction.*heures? (supp|sup\b)/i.test(line.label)) continue;
    findings.push({
      id: `inconnue:${line.label}`,
      code: 'LIGNE_INCONNUE',
      severity: 'info',
      scope: line.category,
      lineLabel: line.label,
      title: `Ligne non reconnue — ${line.label}`,
      detail:
        'PayLumo n’a pas pu rattacher cette ligne à une cotisation connue de son référentiel. ' +
        'C’est souvent normal (cotisation propre à votre branche, retenue spécifique). Au besoin, votre service paie pourra vous préciser à quoi elle correspond. ',
      found: line.employee?.amount ? formatEuro(line.employee.amount.value) : undefined,
    });
  }
  return findings;
}

/**
 * Clés `canonique:côté` distinctes réellement comparées / vérifiées. Une ligne de
 * régularisation partage le canonique de la ligne principale : on compte des clés
 * (comme les ids des constats, dédupliqués), pas des lignes.
 */
function checkedKeys(ctx: AnalysisContext): { rates: Set<string>; calcs: Set<string>; skipped: number } {
  let skipped = 0;
  const rates = new Set<string>();
  const calcs = new Set<string>();
  for (const line of ctx.payslip.contributions) {
    if (!line.canonical) continue;
    const ref = rateOf(ctx, line.canonical);
    if (!ref) continue;
    for (const side of ['employee', 'employer'] as const) {
      const part = line[side];
      if (!part) continue;
      const spec = ref[side];
      const key = `${line.canonical}:${side}`;
      const expected = resolveRate(spec, ctx);
      const tol = ref.tolerancePoints ?? DEFAULT_RATE_TOLERANCE_POINTS;
      if (isRateComparable(ctx, part, spec, expected)) {
        // au-dessus du standard : ni une anomalie, ni un taux « conforme »
        if (isHigherComplementaryEmployer(line.canonical, side, part.rate?.value, expected, tol)) skipped++;
        else rates.add(key);
      }
      if (isCalcCheckable(part, lineBase(line, ref, ctx))) calcs.add(key);
    }
  }
  return { rates, calcs, skipped };
}

/** Taux et calculs base × taux : ce qui a été vérifié sans écart. */
export function passedRateChecks(ctx: AnalysisContext, findings: Finding[]): PassedCheck[] {
  const { rates, calcs, skipped } = checkedKeys(ctx);
  const off = (prefix: string) =>
    new Set(findings.filter((f) => f.id.startsWith(`${prefix}:`)).map((f) => f.id.slice(prefix.length + 1)));
  const out: PassedCheck[] = [];

  const offRates = off('taux');
  const okRates = [...rates].filter((k) => !offRates.has(k)).length;
  if (okRates > 0) {
    out.push({
      id: 'ok:taux',
      title:
        offRates.size === 0 && skipped === 0
          ? `Taux ${ctx.publicSector ? 'de CSG et CRDS' : 'de cotisations'} conformes au barème ${ctx.referenceYear}`
          : `${okRates} ${offRates.size > 0 ? `autre${okRates > 1 ? 's' : ''} ` : ''}taux conforme${okRates > 1 ? 's' : ''} au barème ${ctx.referenceYear}`,
      detail: `${okRates} taux lus sur le bulletin comparés au barème légal, sans écart.`,
    });
  }

  const offCalcs = off('calc');
  const okCalcs = [...calcs].filter((k) => !offCalcs.has(k)).length;
  if (okCalcs > 0) {
    out.push({
      id: 'ok:calcul',
      title:
        offCalcs.size === 0
          ? ctx.publicSector
            ? 'CSG et CRDS : chaque montant correspond à base × taux'
            : 'Chaque montant correspond à base × taux'
          : `${okCalcs} autre${okCalcs > 1 ? 's' : ''} montant${okCalcs > 1 ? 's' : ''} cohérent${okCalcs > 1 ? 's' : ''} avec base × taux`,
      detail: `${okCalcs} lignes de cotisation recalculées, sans écart.`,
    });
  }
  return out;
}

/** Cotisations obligatoires : présentes, si le contrôle a pu s'exécuter. */
export function passedMissingCheck(ctx: AnalysisContext, findings: Finding[]): PassedCheck[] {
  if (!ctx.periodCovered || ctx.publicSector) return [];
  if (ctx.payslip.contributions.length < 5 || ctx.payslip.meta.parseConfidence < 0.6) return [];
  if (findings.some((f) => f.code === 'COTISATION_MANQUANTE')) return [];
  return [
    {
      id: 'ok:presentes',
      title: 'Cotisations obligatoires présentes',
      detail: 'Toutes les cotisations attendues pour votre statut figurent sur le bulletin.',
    },
  ];
}

function assietteLabel(kind: RateRef['assiette']): string {
  switch (kind) {
    case 'brut_total':
      return 'la totalité du salaire brut';
    case 'tranche_1':
      return 'la tranche 1, jusqu’à 1 plafond';
    case 'tranche_2':
      return 'la tranche 2, entre 1 et 8 plafonds';
    case 'tranche_1_2':
      return 'les tranches 1 et 2';
    case 'tranche_B':
      return 'la tranche B, entre 1 et 4 plafonds';
    case 'tranche_AB':
      return 'les tranches A et B, jusqu’à 4 plafonds';
    case 'chomage':
      return 'le salaire dans la limite de 4 plafonds';
    case 'csg':
      return '98,25 % du brut';
    case 'fnal':
      return 'la tranche 1 (moins de 50 salariés) ou la totalité du salaire (50 et plus)';
    case 'none':
      return 'assiette spécifique';
  }
}

function describeExpectation(ref: RateRef): string {
  const bits: string[] = [];
  if (ref.expected?.statut) bits.push(`statut ${ref.expected.statut}`);
  if (ref.expected?.regime === 'alsace-moselle') bits.push('régime local Alsace-Moselle');
  if (ref.expected?.abovePmssOnly) bits.push('rémunération supérieure au plafond');
  return bits.length ? bits.join(', ') : 'tous les salariés du privé';
}
