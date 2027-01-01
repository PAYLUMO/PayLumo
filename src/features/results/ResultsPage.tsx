import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FileSearch } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { useAnalysisStore } from '@/app/store';
import type { StoredAnalysis } from '@shared/analysis/types';
import { Summary } from './Summary';
import { MoneyMap } from './MoneyMap';
import { GrossComposition } from './GrossComposition';
import { Contributions } from './Contributions';
import { CostVsNet } from './CostVsNet';
import { Declarations } from './Declarations';
import { PasCheck } from './PasCheck';
import { Positioning } from './Positioning';
import { Anomalies } from './Anomalies';
import { DocumentReviewCard } from './DocumentReviewCard';
import { UpgradeCard } from '@/features/upgrade/UpgradeCard';
import { DownloadReport } from './DownloadReport';
import { PayrollMessage } from './PayrollMessage';

export function ResultsPage() {
  const { id } = useParams();
  const { current, loadById } = useAnalysisStore();
  const [analysis, setAnalysis] = useState<StoredAnalysis | null>(
    current && current.id === id ? current : null,
  );
  const [loading, setLoading] = useState(!analysis);

  useEffect(() => {
    if (!id) return;
    if (analysis?.id === id) return;
    setLoading(true);
    loadById(id).then((a) => {
      setAnalysis(a);
      setLoading(false);
    });
  }, [id, analysis, loadById]);

  if (loading) {
    return <p className="py-16 text-center text-sm text-muted">Chargement…</p>;
  }

  if (!analysis) {
    return (
      <Card className="py-12 text-center">
        <p className="text-sm text-muted">Analyse introuvable. Elle a peut-être été effacée.</p>
        <Link to="/analyser" className="mt-4 inline-block">
          <Button>
            <FileSearch size={18} />
            Analyser un bulletin
          </Button>
        </Link>
      </Card>
    );
  }

  // la version en mémoire est la plus récente (comparaison ajoutée après coup)
  const shown = current?.id === analysis.id ? current : analysis;
  const { payslip, result } = shown;

  return (
    <div className="space-y-4">
      <Summary analysis={shown} />
      {result.summary.canAnalyze && <DownloadReport analysis={shown} />}
      {result.summary.canAnalyze && <CostVsNet payslip={payslip} />}
      <Anomalies result={result} />
      {shown.documentReview && <DocumentReviewCard review={shown.documentReview} />}
      <UpgradeCard key={`upgrade-${shown.id}`} analysis={shown} />
      {result.summary.canAnalyze && (
        <PayrollMessage key={`${shown.id}-${shown.documentReview?.status ?? 'seul'}`} analysis={shown} />
      )}
      {result.summary.canAnalyze && (
        <>
          <PasCheck payslip={payslip} />
          <MoneyMap payslip={payslip} />
          <GrossComposition payslip={payslip} />
          <Contributions payslip={payslip} result={result} />
          <Declarations payslip={payslip} />
          <Positioning payslip={payslip} />
        </>
      )}

      <Card className="surface-2 text-xs text-muted">
        Analyse <strong>indicative</strong> : PayLumo explique votre fiche et compare les taux au
        barème légal en vigueur à la date du bulletin (URSSAF, BOSS, Agirc-Arrco). Elle peut comporter des imprécisions si une
        ligne a été mal lue, et ne remplace pas votre gestionnaire de paie ou un expert-comptable.
      </Card>

      <div className="flex justify-center pb-4">
        <Link to="/analyser">
          <Button variant="secondary">
            <FileSearch size={18} />
            Analyser un autre bulletin
          </Button>
        </Link>
      </div>
    </div>
  );
}
