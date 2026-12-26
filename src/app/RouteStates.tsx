import { Button, Card } from '@/components/ui';

/** Le temps de télécharger la page demandée à la première ouverture. */
export function PageLoading() {
  return <p className="py-16 text-center text-sm text-muted">Chargement…</p>;
}

/** Page impossible à charger (connexion coupée, nouvelle version en ligne) ou erreur d'affichage. */
export function PageError() {
  return (
    <div className="mx-auto max-w-md p-4">
      <Card className="space-y-3 py-10 text-center">
        <p className="font-semibold">Cette page n’a pas pu s’afficher.</p>
        <p className="text-sm text-muted">Vérifiez votre connexion, puis rechargez la page.</p>
        <Button onClick={() => window.location.reload()}>Recharger</Button>
      </Card>
    </div>
  );
}
