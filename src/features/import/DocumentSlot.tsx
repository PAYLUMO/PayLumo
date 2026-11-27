import { useRef } from 'react';
import { FileText, Loader2, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui';
import type { LoadedDoc } from './docText';

interface Props {
  label: string;
  hint: string;
  doc?: LoadedDoc;
  loading: boolean;
  error?: string;
  disabled: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}

/** Un emplacement pour un document complémentaire facultatif (PDF). */
export function DocumentSlot({ label, hint, doc, loading, error, disabled, onPick, onRemove }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="rounded-xl border border-[rgb(var(--border))] p-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-muted">{hint}</p>
        </div>

        {doc ? (
          <Button variant="ghost" size="sm" onClick={onRemove} disabled={disabled} aria-label={`Retirer ${label}`}>
            <X size={16} />
            Retirer
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={disabled || loading}>
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            {loading ? 'Lecture…' : 'Ajouter le PDF'}
          </Button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onPick(f);
          }}
        />
      </div>

      {doc && (
        <div className="mt-2 text-xs">
          <p className="flex items-center gap-1.5">
            <FileText size={14} className="shrink-0 text-muted" />
            <span className="truncate font-medium">{doc.fileName}</span>
          </p>
          {doc.truncated ? (
            <p className="mt-1 text-amber-800 dark:text-amber-300">
              Document long : seules les {doc.pagesRead} premières pages sur {doc.pages} seront lues.
              Pour un meilleur résultat, joignez plutôt les extraits utiles (rémunération, primes,
              congés, temps de travail).
            </p>
          ) : (
            <p className="mt-1 text-muted">{doc.pages} page{doc.pages > 1 ? 's' : ''} lue{doc.pages > 1 ? 's' : ''}.</p>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">{error}</p>}
    </div>
  );
}
