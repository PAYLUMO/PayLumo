import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EDITOR } from '@/features/legal/editor';

/** Avertissement obligatoire avant tout lancement d'analyse. */
export function LaunchWarning({
  accepted,
  onChange,
  disabled,
}: {
  accepted: boolean;
  onChange: (accepted: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="note"
      className="space-y-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle size={18} className="shrink-0" />
        Important — à lire avant de lancer l’analyse
      </p>
      <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
        <li>
          <strong>Aucun remboursement</strong>, en raison des frais engagés par PayLumo pour chaque
          analyse.
        </li>
        <li>
          <strong>Une erreur ?</strong> Contactez le support
          {EDITOR.email ? (
            <>
              {' '}
              (<a href={`mailto:${EDITOR.email}`} className="underline">{EDITOR.email}</a>)
            </>
          ) : (
            <>
              {' '}
              (coordonnées dans les{' '}
              <Link to="/mentions-legales" className="underline">mentions légales</Link>)
            </>
          )}{' '}
          : il vérifiera votre analyse et vous enverra la version corrigée.
        </li>
        <li>
          <strong>L’IA peut mal interpréter des lignes.</strong> Une ligne du bulletin (ou d’un
          document joint) peut être mal lue ou mal comprise, ce qui peut créer une fausse anomalie ou
          en manquer une. Vérifiez les résultats ; en cas de doute, demandez à votre gestionnaire de
          paie.
        </li>
        <li>
          <strong>PDF natif uniquement</strong> — pas une photo ni un scan (Ctrl+F / ⌘F doit trouver
          du texte dans le fichier).
        </li>
      </ul>
      <label className="flex cursor-pointer items-start gap-2 pt-1 text-sm font-medium">
        <input
          type="checkbox"
          checked={accepted}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
        />
        <span>
          Je demande que l’analyse commence immédiatement et je reconnais perdre mon droit de
          rétractation une fois qu’elle est entièrement réalisée. J’ai compris que l’IA peut se
          tromper, et qu’il n’y a aucun remboursement.
        </span>
      </label>
    </div>
  );
}
