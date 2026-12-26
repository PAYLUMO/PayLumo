import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { Layout } from '@/app/Layout';
import { HomePage } from '@/features/home/HomePage';
import { NotFoundPage } from '@/app/NotFoundPage';
import { PageError, PageLoading } from '@/app/RouteStates';

/**
 * Seul l'accueil est chargé d'emblée ; les autres pages (et leurs bibliothèques
 * PDF) sont téléchargées à la première visite, pour un premier affichage rapide
 * sur téléphone.
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return async () => ({ Component: (await load())[name] });
}

const legal = () => import('@/features/legal/LegalPage');
const guides = () => import('@/features/guides/GuidesPages');

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <PageError />,
    hydrateFallbackElement: <PageLoading />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'analyser', lazy: page(() => import('@/features/import/ImportPage'), 'ImportPage') },
      { path: 'calculateur', lazy: page(() => import('@/features/calculator/CalculatorsPage'), 'CalculatorsPage') },
      { path: 'comprendre', lazy: page(guides, 'GuidesPage') },
      { path: 'comprendre/:slug', lazy: page(guides, 'GuidePage') },
      { path: 'comparateur', lazy: page(() => import('@/features/comparator/ComparatorPage'), 'ComparatorPage') },
      { path: 'resultats/:id', lazy: page(() => import('@/features/results/ResultsPage'), 'ResultsPage') },
      { path: 'cotisation/:code', lazy: page(() => import('@/features/explain/CotisationDetailPage'), 'CotisationDetailPage') },
      { path: 'historique', lazy: page(() => import('@/features/history/HistoryPage'), 'HistoryPage') },
      { path: 'parametres', lazy: page(() => import('@/features/settings/SettingsPage'), 'SettingsPage') },
      { path: 'mentions-legales', lazy: page(legal, 'MentionsLegales') },
      { path: 'confidentialite', lazy: page(legal, 'Confidentialite') },
      { path: 'conditions', lazy: page(legal, 'Conditions') },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
