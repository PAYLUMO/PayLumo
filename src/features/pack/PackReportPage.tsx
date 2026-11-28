import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { Badge, Button, Card, SectionTitle, cx } from '@/components/ui';
import { getAnalysis } from '@/lib/storage';
import { formatEuro, formatSignedEuro } from '@shared/lib/money';
import { MONTH_NAMES } from '@shared/lib/dates';
import {
  MAX_PACK_BULLETINS,
  buildAnnualReport,
  type AnnualReport,
  type PackPoint,
} from '@shared/analysis/annualReport';
import type { StoredAnalysis } from '@shared/analysis/types';
import { SeverityBadge } from '@/features/results/shared';

const SOURCE_LABEL = { convention: 'Convention collective', accord: 'Accord d’entreprise' } as const;
const CAUSE_LABEL = {
  illisible: 'lecture trop incomplète',
  periode_inconnue: 'mois non identifié',
  doublon: 'doublon : un autre bulletin du même mois est retenu',
} as const;

const MONTH_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
/** Au-delà, les points secondaires sont repliés pour ne pas noyer l'essentiel. */
const VISIBLE_SECONDARY = 3;

const monthName = (m: { month: number }) => MONTH_NAMES[m.month - 1];
const monthYear = (m: { month: number; year: number }) => `${monthName(m)} ${m.year}`;

function MonthChips({ months }: { months: { id: string; month: number; year: number }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {months.map((m) => (
        <Link
          key={m.id}
          to={`/resultats/${m.id}`}
          className="rounded-full border border-[rgb(var(--border))] px-2.5 py-0.5 text-xs hover:surface-2"
        >
          {MONTH_SHORT[m.month - 1]} {String(m.year).slice(2)}
        </Link>
      ))}
    </div>
  );
}

function PointItem({ point }: { point: PackPoint }) {
  const n = point.occurrences.length;
  return (
    <li className="space-y-2 rounded-xl border border-[rgb(var(--border))] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={point.severity} />
        <span className="text-sm font-semibold">{point.title}</span>
      </div>
      <p className="text-sm text-muted">
        {n > 1 ? `Relevé sur ${n} mois` : 'Relevé sur un mois'}
        {point.totalImpactEuro != null && Math.abs(point.totalImpactEuro) >= 0.5 && (
          <>
            {' '}
            · écart cumulé estimé :{' '}
            <strong className="text-[rgb(var(--text))]">{formatSignedEuro(point.totalImpactEuro)}</strong>{' '}
            {point.totalImpactEuro > 0 ? '(en votre faveur)' : '(en votre défaveur)'}
          </>
        )}
      </p>
      <MonthChips months={point.occurrences} />
    </li>
  );
}

/** Les anomalies et les écarts chiffrés d'abord ; le reste se déplie. */
function RecurringList({ points }: { points: PackPoint[] }) {
  const isMain = (p: PackPoint) => p.severity === 'erreur' || p.totalImpactEuro != null;
  const main = points.filter(isMain);
  const others = points.filter((p) => !isMain(p));
  const shown = [...main, ...others.slice(0, VISIBLE_SECONDARY)];
  const folded = others.slice(VISIBLE_SECONDARY);
  return (
    <>
      <ul className="space-y-3">
        {shown.map((p) => (
          <PointItem key={p.key} point={p} />
        ))}
      </ul>
      {folded.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">
            Voir les {folded.length} autres points à vérifier qui se répètent
          </summary>
          <ul className="mt-3 space-y-3">
            {folded.map((p) => (
              <PointItem key={p.key} point={p} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Warnings({ report }: { report: AnnualReport }) {
  const notes: string[] = [];
  if (report.missingMonths.length > 0) {
    notes.push(
      `Mois absents entre le premier et le dernier bulletin : ${report.missingMonths.map(monthYear).join(', ')}. Un écart de ces mois-là n’apparaît pas ici.`,
    );
  }
  if (report.employers.length > 1) {
    notes.push(
      `Plusieurs employeurs lus (${report.employers.join(', ')}) : un écart « récurrent » n’a de sens que chez le même employeur.`,
    );
  }
  const notCompared = report.months.filter((m) => !m.ratesCompared);
  if (notCompared.length > 0) {
    notes.push(
      `Taux non comparés au barème pour : ${notCompared.map(monthYear).join(', ')} (année hors référentiel).`,
    );
  }
  if (report.documentReviewFailed > 0) {
    notes.push(
      `La comparaison avec vos documents n’a pas abouti pour ${report.documentReviewFailed} mois : l’analyse de base de ces mois reste valable.`,
    );
  }
  for (const e of report.excluded) notes.push(`« ${e.label} » écarté du bilan : ${CAUSE_LABEL[e.cause]}.`);

  if (notes.length === 0) return null;
  return (
    <Card className="border-amber-300 bg-amber-50 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <ul className="list-disc space-y-1 pl-5">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </Card>
  );
}

function SalaryTable({ report }: { report: AnnualReport }) {
  const euro = (v: number | null) => (v == null ? '—' : formatEuro(v));
  const { totals } = report;
  const partial = (months: number) => (months < report.months.length ? ` (${months} mois lus)` : '');
  return (
    <Card>
      <SectionTitle hint="montants lus sur les bulletins">Votre salaire mois par mois</SectionTitle>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted">
              <th className="py-2 pr-3 font-medium">Mois</th>
              <th className="py-2 pr-3 text-right font-medium">Brut</th>
              <th className="py-2 pr-3 text-right font-medium">Net payé</th>
              <th className="py-2 pr-3 text-right font-medium">Net imposable</th>
              <th className="py-2 text-right font-medium">Points</th>
            </tr>
          </thead>
          <tbody>
            {report.months.map((m, i) => {
              const prev = report.months[i - 1]?.gross;
              const delta = m.gross != null && prev != null ? m.gross - prev : null;
              return (
                <tr key={m.id} className="border-b border-[rgb(var(--border))]">
                  <td className="py-2 pr-3">
                    <Link to={`/resultats/${m.id}`} className="underline">
                      {monthYear(m)}
                    </Link>
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {euro(m.gross)}
                    {/* évolution du brut par rapport au bulletin précédent du pack */}
                    {delta != null && Math.abs(delta) >= 0.5 && (
                      <span className="block text-xs text-muted">{formatSignedEuro(delta)}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right">{euro(m.netPaid)}</td>
                  <td className="py-2 pr-3 text-right">{euro(m.netTaxable)}</td>
                  <td className={cx('py-2 text-right', m.points > 0 && 'font-semibold text-amber-700 dark:text-amber-400')}>
                    {m.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        {(
          [
            ['Brut cumulé', totals.gross],
            ['Net payé cumulé', totals.netPaid],
            ['Net imposable cumulé', totals.netTaxable],
            ['Impôt prélevé cumulé', totals.pas],
          ] as const
        ).map(([label, t]) =>
          t.months > 0 ? (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted">
                {label}
                {partial(t.months)}
              </dt>
              <dd className="font-semibold tabular-nums">{formatEuro(t.sum)}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <p className="mt-2 text-xs text-muted">
        Ces cumuls portent uniquement sur les bulletins fournis. Pour votre déclaration de revenus, le
        montant de référence reste le cumul du bulletin de décembre.
      </p>
    </Card>
  );
}

/** Bilan d'un pack : calculé dans ce navigateur à partir des analyses enregistrées. */
export function PackReportPage() {
  const [params] = useSearchParams();
  const idsParam = params.get('ids') ?? '';
  const [analyses, setAnalyses] = useState<StoredAnalysis[] | null>(null);

  useEffect(() => {
    let alive = true;
    const ids = idsParam.split(',').filter(Boolean).slice(0, MAX_PACK_BULLETINS);
    void Promise.all(ids.map(getAnalysis)).then((list) => {
      if (alive) setAnalyses(list.filter((a): a is StoredAnalysis => Boolean(a)));
    });
    return () => {
      alive = false;
    };
  }, [idsParam]);

  if (analyses === null) return <p className="py-16 text-center text-sm text-muted">Chargement…</p>;

  const report = buildAnnualReport(analyses);

  if (report.months.length === 0) {
    return (
      <Card className="py-12 text-center">
        <p className="text-sm text-muted">
          Aucun bulletin exploitable pour ce bilan. Les analyses ont peut-être été effacées.
        </p>
        <Link to="/pack-annuel" className="mt-4 inline-block">
          <Button>Nouveau pack</Button>
        </Link>
      </Card>
    );
  }

  const first = report.months[0];
  const last = report.months[report.months.length - 1];
  const n = report.months.length;
  const hasCumulative = report.cumulative.inFavour >= 0.5 || report.cumulative.against >= 0.5;
  const hasDocuments = analyses.some((a) => a.documentReview);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
          <CalendarRange size={22} className="text-brand-600 dark:text-brand-400" />
          Bilan sur {n} bulletin{n > 1 ? 's' : ''}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {n > 1 ? `De ${monthYear(first)} à ${monthYear(last)}.` : `${monthYear(first)}.`}
        </p>
      </div>

      <Warnings report={report} />

      <Card>
        <SectionTitle hint={report.recurring.length ? `${report.recurring.length}` : undefined}>
          Ce qui revient d’un mois à l’autre
        </SectionTitle>
        {report.recurring.length === 0 ? (
          <p className="rounded-xl surface-2 p-3 text-sm text-muted">
            {n < 2
              ? 'Il faut au moins deux mois pour repérer ce qui se répète.'
              : 'Aucun point ne se répète sur plusieurs mois parmi les contrôles effectués.'}
          </p>
        ) : (
          <RecurringList points={report.recurring} />
        )}
      </Card>

      {hasCumulative && (
        <Card>
          <SectionTitle hint="cotisations salariales et SMIC">Écarts chiffrés cumulés</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl surface-2 p-3">
              <p className="text-xs text-muted">Écarts en votre faveur, à faire vérifier</p>
              <p className="text-2xl font-extrabold tabular-nums">{formatEuro(report.cumulative.inFavour)}</p>
            </div>
            <div className="rounded-xl surface-2 p-3">
              <p className="text-xs text-muted">Écarts en votre défaveur</p>
              <p className="text-2xl font-extrabold tabular-nums">{formatEuro(report.cumulative.against)}</p>
            </div>
          </div>
          <p className="mt-3 text-sm">
            <strong>Ce n’est pas un montant dû.</strong>{' '}
            <span className="text-muted">
              C’est la somme des écarts estimés sur les seuls bulletins fournis. Une ligne a pu être
              mal lue, et votre convention, un accord ou votre situation peuvent justifier une
              différence. Avant toute démarche, faites confirmer chaque ligne sur vos bulletins avec
              votre gestionnaire de paie ou un expert-comptable. Les écarts de cohérence (brut, net,
              impôt) ne sont pas comptés ici.
            </span>
          </p>
        </Card>
      )}

      {hasDocuments && (
        <Card>
          <SectionTitle hint="interprétation par IA, à confirmer">Avec votre convention et votre accord</SectionTitle>
          {report.documentPoints.length === 0 ? (
            <p className="rounded-xl surface-2 p-3 text-sm text-muted">
              Aucun écart ni point à vérifier relevé dans les comparaisons qui ont abouti.
            </p>
          ) : (
            <ul className="space-y-3">
              {report.documentPoints.map((p) => (
                <li key={`${p.source}-${p.topic}`} className="space-y-2 rounded-xl border border-[rgb(var(--border))] p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={p.hasEcart ? 'warn' : 'info'}>{p.hasEcart ? 'Écart' : 'À vérifier'}</Badge>
                    <span className="font-semibold">{p.topic}</span>
                    <span className="text-xs text-muted">{SOURCE_LABEL[p.source]}</span>
                  </div>
                  <p>{p.latest.explanation}</p>
                  <blockquote className="border-l-2 border-[rgb(var(--border))] pl-3 text-xs text-muted">
                    « {p.latest.quote} »{p.latest.reference ? ` — ${p.latest.reference}` : ''}
                  </blockquote>
                  <MonthChips months={p.months} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <SalaryTable report={report} />

      {report.isolated.length > 0 && (
        <Card>
          <details>
            <summary className="cursor-pointer text-sm font-semibold">
              Points relevés sur un seul mois ({report.isolated.length})
            </summary>
            <ul className="mt-3 space-y-3">
              {report.isolated.map((p) => (
                <PointItem key={p.key} point={p} />
              ))}
            </ul>
          </details>
        </Card>
      )}

      <Card className="surface-2 text-xs text-muted">
        Bilan <strong>indicatif</strong>, construit à partir de lectures par IA et du barème légal. Il
        peut comporter des erreurs et ne remplace pas votre gestionnaire de paie ou un
        expert-comptable.
      </Card>

      <div className="flex justify-center pb-4">
        <Link to="/pack-annuel">
          <Button variant="secondary">Nouveau pack</Button>
        </Link>
      </div>
    </div>
  );
}
