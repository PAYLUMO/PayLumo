import type { Payslip } from '../parsing/model.js';
import { buildContext, hasPublicLines } from './context.js';
import { coveredYears, type Referentiel } from '../data/referentiel.js';
import { CHECKS, collectPassed } from './checks/index.js';
import {
  sortFindings,
  summarize,
  type AnalysisResult,
  type Finding,
  type PassedCheck,
} from './findings.js';

export interface AnalyzeOptions {
  /** force l'année affichée (tests) ; par défaut celle du bulletin. */
  year?: number;
  /** libellé de convention choisi explicitement par l'utilisateur ; sinon détecté sur le bulletin. */
  conventionLabel?: string | null;
  /** tables de référence à utiliser (tests) ; par défaut celles de l'application. */
  referentiel?: Referentiel;
}

/**
 * Analyse un bulletin déjà extrait : applique tous les contrôles, agrège et
 * trie les constats, et produit une synthèse.
 *
 * Défensif : si l'extraction est trop incomplète (pas de brut, pas de net,
 * moins de 3 cotisations), on ne produit pas d'analyse chiffrée — seulement
 * un constat `LECTURE_INCOMPLETE`.
 */
export function analyzePayslip(payslip: Payslip, opts: AnalyzeOptions = {}): AnalysisResult {
  const ctx = buildContext(payslip, opts.year, {
    userConvention: opts.conventionLabel,
    referentiel: opts.referentiel,
  });
  const summaryOpts = {
    periodCovered: ctx.periodCovered,
    referenceYear: ctx.referenceYear,
    periodYear: ctx.periodYear,
    conventionIdcc: ctx.conventionIdcc,
    conventionLabel: ctx.conventionLabel,
    conventionSource: ctx.conventionSource,
  };

  const canAnalyze =
    payslip.gross.value > 0 &&
    payslip.gross.confidence >= 0.5 &&
    payslip.contributions.length >= 3 &&
    payslip.meta.parseConfidence >= 0.4 &&
    !payslip.meta.scanned;

  if (!canAnalyze) {
    const reason = payslip.meta.scanned
      ? 'Ce PDF ne contient pas de texte exploitable (scan ou photo). Exportez votre bulletin en PDF depuis votre espace RH.'
      : 'PayLumo n’a pas pu lire assez d’informations sur ce bulletin pour l’analyser de façon fiable.';
    const finding: Finding = {
      id: 'lecture:incomplete',
      code: 'LECTURE_INCOMPLETE',
      severity: 'avertissement',
      scope: 'GENERAL',
      title: 'Lecture du bulletin incomplète',
      detail: `${reason} ${payslip.meta.notes.join(' ')}`.trim(),
    };
    return {
      findings: [finding],
      passed: [],
      summary: summarize([finding], payslip.meta.parseConfidence, false, summaryOpts),
    };
  }

  const findings: Finding[] = [];

  // Bulletin d'une autre année que le référentiel : lecture seule, pas de
  // comparaison de taux (les contrôles concernés se coupent via ctx.periodCovered).
  if (ctx.coverage === 'mixed') {
    findings.push({
      id: 'periode:a-cheval',
      code: 'PERIODE_NON_COUVERTE',
      severity: 'info',
      scope: 'GENERAL',
      title: 'Mois à cheval sur deux barèmes — taux non comparés',
      detail:
        `Une valeur de référence change au milieu de ce mois (${ctx.changedMidMonth.join(', ')}). ` +
        'Pour ne pas comparer avec la mauvaise valeur, les taux, les assiettes et le SMIC ne sont pas vérifiés ; ' +
        'la lecture du bulletin, la décomposition du salaire et les explications restent affichées.',
    });
  } else if (!ctx.periodCovered && ctx.periodYear != null) {
    findings.push({
      id: 'periode:hors-referentiel',
      code: 'PERIODE_NON_COUVERTE',
      severity: 'info',
      scope: 'GENERAL',
      title: `Bulletin ${ctx.periodYear} — taux non comparés`,
      detail:
        `PayLumo ne connaît que les barèmes légaux ${coveredYears(opts.referentiel).join(' et ')}. Pour un bulletin de ${ctx.periodYear}, ` +
        'seules la lecture du bulletin, la décomposition du salaire et les explications sont affichées ; ' +
        'les taux, les assiettes et le SMIC ne sont pas vérifiés.',
    });
  }

  // Le client a indiqué « hors Alsace-Moselle » mais le bulletin porte la cotisation locale.
  if (
    payslip.declared?.regime === 'general' &&
    payslip.contributions.some((c) => c.canonical === 'MALADIE_ALSACE_MOSELLE')
  ) {
    findings.push({
      id: 'declaration:alsace-moselle',
      code: 'DECLARATION_DIFFERENTE',
      severity: 'avertissement',
      scope: 'GENERAL',
      title: 'Régime Alsace-Moselle : votre réponse et le bulletin diffèrent',
      detail:
        'Vous avez indiqué ne pas relever du régime d’Alsace-Moselle, mais le bulletin comporte une cotisation maladie locale. ' +
        'L’un des deux est à vérifier : votre lieu de travail ou de rattachement, ou la ligne du bulletin.',
    });
  }

  if (ctx.publicSector) {
    findings.push({
      id: 'statut:fonction-publique',
      code: 'FONCTION_PUBLIQUE',
      severity: 'info',
      scope: 'GENERAL',
      title: 'Bulletin de la fonction publique — contrôle partiel',
      detail:
        payslip.contributions.some((c) => /\bcnracl\b/i.test(c.label))
          ? 'Sur ce bulletin, PayLumo vérifie la CSG et la CRDS, la retraite CNRACL et RAFP, le traitement d’après l’indice, l’indemnité de résidence et le supplément familial (2026, temps plein), le brut et le passage au net. ' +
            'Le barème national ne couvre pas vos primes et autres indemnités, fixées par votre employeur, ni ses autres contributions.'
          : 'PayLumo est conçu pour les salariés du privé. Sur ce bulletin, il vérifie la CSG et la CRDS, le brut et le passage au net. ' +
            'Il ne vérifie pas les cotisations propres à votre statut (retraite, contributions de l’employeur), ni le traitement et les primes.',
    });
  }

  const sector = payslip.declared?.sector;
  if ((sector === 'prive' && hasPublicLines(payslip)) || (sector === 'public' && !ctx.publicSector)) {
    const choisi = sector === 'prive' ? 'salarié du privé' : 'agent de la fonction publique';
    const lu =
      sector === 'prive'
        ? 'celles d’un agent public (CNRACL, RAFP, Ircantec ou pension civile)'
        : 'celles d’un salarié du privé (retraite complémentaire Agirc-Arrco, assurance chômage…)';
    findings.push({
      id: 'declaration:secteur',
      code: 'DECLARATION_DIFFERENTE',
      severity: 'avertissement',
      scope: 'GENERAL',
      title: 'Votre statut et le bulletin diffèrent',
      detail:
        `Attention : vous avez choisi « ${choisi} », mais les cotisations du bulletin sont ${lu}. ` +
        'PayLumo a contrôlé le bulletin d’après ses cotisations. Vérifiez votre choix.',
    });
  }

  for (const check of CHECKS) {
    try {
      findings.push(...check(ctx));
    } catch (err) {
      findings.push({
        id: `erreur-interne:${check.name}`,
        code: 'LECTURE_INCOMPLETE',
        severity: 'info',
        scope: 'GENERAL',
        title: 'Un contrôle n’a pas pu être exécuté',
        detail: `Le contrôle « ${check.name} » a échoué : ${(err as Error).message}.`,
      });
    }
  }

  // déduplication par id
  const byId = new Map<string, Finding>();
  for (const f of findings) if (!byId.has(f.id)) byId.set(f.id, f);
  const unique = sortFindings([...byId.values()]);

  let passed: PassedCheck[] = [];
  try {
    passed = collectPassed(ctx, unique);
  } catch {
    /* un point « conforme » manquant vaut mieux qu'une analyse en échec */
  }

  return {
    findings: unique,
    passed,
    summary: summarize(unique, payslip.meta.parseConfidence, true, summaryOpts),
  };
}
