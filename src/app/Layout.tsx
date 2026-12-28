import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { Calculator, History, Home, Moon, Scale, Sun } from 'lucide-react';
import { BrandLockup } from '@/components/Brand';
import { useTheme } from '@/app/theme';
import { cx } from '@/components/ui';

const NAV = [
  { to: '/', label: 'Accueil', icon: Home, end: true },
  { to: '/calculateur', label: 'Calculateur', icon: Calculator, end: false },
  { to: '/comparateur', label: 'Comparateur', icon: Scale, end: false },
  { to: '/historique', label: 'Historique', icon: History, end: false },
];

function ThemeToggle() {
  const { resolved, setMode } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setMode(resolved === 'dark' ? 'light' : 'dark')}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg hover:surface-2"
      aria-label={resolved === 'dark' ? 'Passer en clair' : 'Passer en sombre'}
    >
      {resolved === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

export function Layout() {
  const { pathname } = useLocation();

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-1 border-b bg-[rgb(var(--bg))] px-2 py-3 sm:px-4">
        <NavLink to="/" aria-label="Accueil PayLumo">
          <BrandLockup className="h-11" />
        </NavLink>
        <div className="flex flex-1 items-center gap-1">
          <nav className="flex flex-1 justify-evenly">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cx(
                    'inline-flex flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-medium sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm',
                    isActive
                      ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200'
                      : 'hover:surface-2',
                  )
                }
              >
                <Icon size={16} className="shrink-0" />
                {label}
              </NavLink>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 px-4 py-5 pb-8">
        <Outlet key={pathname} />
      </main>
      {/* une nouvelle page s'ouvre en haut ; « retour » retrouve la position précédente */}
      <ScrollRestoration />

      <footer className="border-t px-4 py-3 text-center text-xs text-muted">
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <Link to="/comprendre" className="hover:underline">
            Comprendre
          </Link>
          <span aria-hidden>·</span>
          <Link to="/parametres" className="hover:underline">
            Réglages
          </Link>
          <span aria-hidden>·</span>
          <Link to="/mentions-legales" className="hover:underline">
            Mentions légales
          </Link>
          <span aria-hidden>·</span>
          <Link to="/confidentialite" className="hover:underline">
            Confidentialité
          </Link>
          <span aria-hidden>·</span>
          <Link to="/conditions" className="hover:underline">
            CGV
          </Link>
        </div>
        <p className="mt-1">PayLumo — barèmes 2026 et 2027</p>
      </footer>
    </div>
  );
}
