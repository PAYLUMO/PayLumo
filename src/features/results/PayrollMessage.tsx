import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button, Card, SectionTitle } from '@/components/ui';
import type { StoredAnalysis } from '@shared/analysis/types';
import { payrollMessage } from './payrollText';

export function PayrollMessage({ analysis }: { analysis: StoredAnalysis }) {
  const initial = payrollMessage(analysis);
  const [text, setText] = useState(initial ?? '');
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  if (!initial) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <Card className="space-y-3">
      <SectionTitle>Message pour votre service paie</SectionTitle>
      <p className="text-sm text-muted">
        Vérifiez d’abord chaque point sur votre bulletin : une ligne peut avoir été mal lue. Modifiez
        le message comme vous voulez, puis copiez-le. PayLumo n’envoie rien.
      </p>
      <textarea
        aria-label="Message pour le service paie"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setStatus('idle');
        }}
        rows={14}
        className="w-full rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-3 text-sm focus:outline focus:outline-2 focus:outline-brand-500"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void copy()}>
          {status === 'copied' ? <Check size={18} /> : <Copy size={18} />}
          {status === 'copied' ? 'Message copié' : 'Copier le message'}
        </Button>
        {status === 'failed' && (
          <span role="alert" className="text-xs text-amber-700 dark:text-amber-400">
            Copie impossible : sélectionnez le texte et copiez-le à la main.
          </span>
        )}
      </div>
    </Card>
  );
}
