import { useState, type ReactNode } from 'react';
import { Card } from '@/components/ui';
import { formatEuro } from '@shared/lib/money';
import { overtimePay, partialMonthPay, thirteenthMonth } from '@shared/calc/payTools';
import { DUREE_LEGALE_MENSUELLE } from '@shared/data/params';

const THIS_YEAR = new Date().getFullYear();
const fieldCx =
  'mt-1 w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-brand-500';

const num = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: 'text' | 'date' }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input type={type} inputMode={type === 'text' ? 'decimal' : undefined} value={value} onChange={(e) => onChange(e.target.value)} className={fieldCx} />
    </label>
  );
}

function Tool({ title, intro, children, result, detail, note }: { title: string; intro: string; children: ReactNode; result: number | null; detail: string; note: string }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">{title}</h1>
        <p className="mt-1 text-sm text-muted">{intro}</p>
      </div>
      <Card className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">{children}</div>
        <div role="status" className="rounded-xl surface-2 p-4 text-center">
          <p className="text-2xl font-extrabold tabular-nums">{result == null ? '—' : formatEuro(result)}</p>
          <p className="text-xs text-muted">{result == null ? 'Vérifiez les valeurs saisies.' : detail}</p>
        </div>
        <p className="text-xs text-muted">
          <strong>Montant brut, indicatif.</strong> {note}
        </p>
      </Card>
    </div>
  );
}

export function Overtime() {
  const [monthly, setMonthly] = useState('2200');
  const [h25, setH25] = useState('8');
  const [h50, setH50] = useState('0');
  const hourly = num(monthly) / DUREE_LEGALE_MENSUELLE;
  const r = overtimePay(hourly, num(h25), num(h50));
  return (
    <Tool
      title="Heures supplémentaires"
      intro="À partir de votre salaire mensuel brut de base pour 35 heures."
      result={hourly > 0 ? r.total : null}
      detail={`Taux horaire ${formatEuro(hourly)} · dont ${formatEuro(r.at25)} à +25 % et ${formatEuro(r.at50)} à +50 %`}
      note="Par défaut, la loi majore de 25 % de la 36e à la 43e heure de la semaine, puis de 50 %. Un accord ou votre convention peut prévoir d’autres taux, un repos à la place du paiement ou des primes à inclure dans le taux horaire. Ne s’applique pas au forfait jours."
    >
      <Field label="Salaire mensuel brut (€)" value={monthly} onChange={setMonthly} />
      <span className="hidden sm:block" />
      <Field label="Heures à +25 % dans le mois" value={h25} onChange={setH25} />
      <Field label="Heures à +50 % dans le mois" value={h50} onChange={setH50} />
    </Tool>
  );
}

export function PartialMonth() {
  const [monthly, setMonthly] = useState('2200');
  const [from, setFrom] = useState(`${THIS_YEAR}-06-15`);
  const [to, setTo] = useState(`${THIS_YEAR}-06-30`);
  const r = num(monthly) > 0 ? partialMonthPay(num(monthly), from, to) : null;
  return (
    <Tool
      title="Mois incomplet"
      intro="Salaire du mois quand vous arrivez ou partez en cours de mois (les deux dates dans le même mois)."
      result={r?.amount ?? null}
      detail={r ? `${r.worked} jours sur ${r.total}, du lundi au vendredi` : ''}
      note="Calcul au prorata des jours du lundi au vendredi, jours fériés compris. Votre entreprise peut compter en heures réelles, ce qui donne un résultat proche mais différent. Votre planning et votre convention priment."
    >
      <Field label="Salaire mensuel brut (€)" value={monthly} onChange={setMonthly} />
      <span className="hidden sm:block" />
      <Field label="Premier jour dans l’entreprise ce mois-là" type="date" value={from} onChange={setFrom} />
      <Field label="Dernier jour ce mois-là" type="date" value={to} onChange={setTo} />
    </Tool>
  );
}

export function Thirteenth() {
  const [full, setFull] = useState('2200');
  const [from, setFrom] = useState(`${THIS_YEAR}-01-01`);
  const [to, setTo] = useState(`${THIS_YEAR}-12-31`);
  const [unpaid, setUnpaid] = useState('0');
  const year = Number(from.slice(0, 4));
  const r = num(full) > 0 ? thirteenthMonth(num(full), year, from, to, num(unpaid)) : null;
  return (
    <Tool
      title="Treizième mois"
      intro="Part due selon votre présence dans l’année, en jours calendaires, absences non payées déduites."
      result={r?.amount ?? null}
      detail={r ? `${r.counted} jours retenus sur ${r.yearDays} (${r.present} de présence)` : ''}
      note="Le 13e mois n’est pas obligatoire par la loi : il vient de votre convention, d’un accord, du contrat ou d’un usage, qui fixent ses conditions (montant, ancienneté, présence à la date de versement, absences déduites). Ce calcul retient les jours calendaires et déduit les absences non payées, méthode fréquente mais pas universelle."
    >
      <Field label="13e mois pour une année complète (€)" value={full} onChange={setFull} />
      <Field label="Absences non payées (jours calendaires)" value={unpaid} onChange={setUnpaid} />
      <Field label="Présent à partir du" type="date" value={from} onChange={setFrom} />
      <Field label="Jusqu’au (même année)" type="date" value={to} onChange={setTo} />
    </Tool>
  );
}
