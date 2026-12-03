import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui';
import type { StoredAnalysis } from '@shared/analysis/types';

export function DownloadReport({ analysis }: { analysis: StoredAnalysis }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      // chargé à la demande : la bibliothèque PDF n'alourdit pas la page
      const { buildReportPdf } = await import('./reportPdf');
      const bytes = await buildReportPdf(analysis);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const { month, year } = analysis.payslip.period.value;
      const a = document.createElement('a');
      a.href = url;
      a.download = month && year ? `paylumo-rapport-${year}-${String(month).padStart(2, '0')}.pdf` : 'paylumo-rapport.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      console.error('Rapport PDF impossible :', err);
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <Button onClick={() => void download()} disabled={busy}>
        {busy ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
        Télécharger le rapport PDF
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">
          Le PDF n’a pas pu être créé. Rechargez la page, puis réessayez.
        </p>
      )}
    </div>
  );
}
