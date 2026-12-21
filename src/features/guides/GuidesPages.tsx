import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { NotFoundPage } from '@/app/NotFoundPage';
import { GUIDES, guideBySlug } from './guides';

/** Titre et description propres à la page, lus par les moteurs de recherche. */
function usePageMeta(title: string, description: string) {
  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const before = { title: document.title, description: meta?.getAttribute('content') ?? '' };
    document.title = `${title} — PayLumo`;
    meta?.setAttribute('content', description);
    return () => {
      document.title = before.title;
      meta?.setAttribute('content', before.description);
    };
  }, [title, description]);
}

export function GuidesPage() {
  usePageMeta('Comprendre son bulletin de paie', 'CSG, net social, forfait jours, heures supplémentaires : les réponses simples.');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold sm:text-2xl">Comprendre son bulletin de paie</h1>
      <ul className="space-y-3">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link to={`/comprendre/${g.slug}`} className="flex items-center gap-3 rounded-2xl border border-[rgb(var(--border))] p-4 hover:surface-2">
              <div className="flex-1">
                <h2 className="font-semibold">{g.title}</h2>
                <p className="text-sm text-muted">{g.summary}</p>
              </div>
              <ArrowRight size={18} className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Article({ slug }: { slug: string }) {
  const g = guideBySlug(slug)!;
  usePageMeta(g.title, g.summary);
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <Link to="/comprendre" className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline dark:text-brand-300">
        <ArrowLeft size={15} /> Toutes les explications
      </Link>
      <h1 className="text-xl font-extrabold sm:text-2xl">{g.title}</h1>
      <p className="text-muted">{g.summary}</p>
      {g.sections.map((s) => (
        <section key={s.heading}>
          <h2 className="font-bold">{s.heading}</h2>
          <p className="mt-1 text-sm leading-relaxed">{s.text}</p>
        </section>
      ))}
      <p className="text-xs text-muted">
        Informations générales (repères 2026 et 2027), qui ne remplacent pas votre gestionnaire de paie : votre convention ou un accord peut prévoir d’autres règles.
      </p>
      <Card className="flex flex-col items-center gap-2 text-center">
        <p className="font-semibold">Et sur votre bulletin à vous ?</p>
        <Link to="/analyser">
          <Button>Vérifier mon bulletin</Button>
        </Link>
      </Card>
    </article>
  );
}

export function GuidePage() {
  const { slug } = useParams();
  return slug && guideBySlug(slug) ? <Article slug={slug} /> : <NotFoundPage />;
}
