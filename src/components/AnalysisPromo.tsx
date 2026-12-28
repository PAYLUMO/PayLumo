import { Link } from 'react-router-dom';
import { ArrowRight, FileSearch } from 'lucide-react';

/** Renvoi vers l'analyse PayLumo, sous les outils gratuits. Aucun code tiers. */
export function AnalysisPromo() {
  return (
    <Link
      to="/analyser"
      className="flex items-center gap-3 rounded-2xl border border-brand-600 bg-brand-100 p-4 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200"
    >
      <FileSearch size={24} className="shrink-0" />
      <span className="flex-1">
        <span className="block font-semibold">Un doute sur votre bulletin de paie ?</span>
        <span className="block text-sm">PayLumo vérifie vos taux et vos calculs, à partir de 1,99 €.</span>
      </span>
      <ArrowRight size={18} className="shrink-0" />
    </Link>
  );
}
