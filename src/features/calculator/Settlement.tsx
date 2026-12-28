import { useState, type ReactNode } from 'react';
import { Card } from '@/components/ui';
import { formatEuro, roundCents } from '@shared/lib/money';
import { cddSettlement, cdiSettlement, leavePay, type Motif, type Notice } from '@shared/calc/stc';

const fieldCx =
  'mt-1 w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-brand-500';

const num = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function Field({ label, hint, value, onChange, type = 'text' }: { label: string; hint?: string; value: string; onChange: (v: string) => void; type?: 'text' | 'date' }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input type={type} inputMode={type === 'text' ? 'decimal' : undefined} value={value} onChange={(e) => onChange(e.target.value)} className={fieldCx} />
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={fieldCx}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

type Line = { label: string; amount: number; why: string };

function Result({ lines, children }: { lines: Line[] | null; children?: ReactNode }) {
  if (!lines) return <p role="status" className="rounded-xl surface-2 p-4 text-center text-sm text-muted">Indiquez des dates valides et vos salaires.</p>;
  const total = roundCents(lines.reduce((s, l) => s + l.amount, 0));
  return (
    <div role="status" className="space-y-3 rounded-xl surface-2 p-4">
      {lines.map((l) => (
        <div key={l.label}>
          <p className="flex justify-between gap-3 text-sm font-semibold">
            <span>{l.label}</span>
            <span className="tabular-nums">{formatEuro(l.amount)}</span>
          </p>
          <p className="text-xs text-muted">{l.why}</p>
        </div>
      ))}
      <p className="flex justify-between gap-3 border-t border-[rgb(var(--border))] pt-3 font-extrabold">
        <span>Total brut</span>
        <span className="tabular-nums">{formatEuro(total)}</span>
      </p>
      {children}
    </div>
  );
}

const years = (m: number) => {
  const y = Math.floor(m / 12);
  const r = m % 12;
  return [y ? `${y} an${y > 1 ? 's' : ''}` : '', r || !y ? `${r} mois` : ''].filter(Boolean).join(' et ');
};

export function Settlement() {
  const [motif, setMotif] = useState<Motif | 'cdd'>('licenciement');
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">Solde de tout compte</h1>
        <p className="mt-1 text-sm text-muted">
          Estimez les sommes de fin de contrat au <strong>minimum légal</strong>. Votre convention collective, un accord ou votre contrat peut prévoir plus.
        </p>
      </div>
      <Card className="space-y-4">
        <Select
          label="Fin de contrat"
          value={motif}
          onChange={(v) => setMotif(v as Motif | 'cdd')}
          options={[
            ['licenciement', 'Licenciement (hors faute grave ou lourde)'],
            ['inaptitude', 'Inaptitude non professionnelle'],
            ['inaptitude-pro', 'Inaptitude professionnelle (accident du travail, maladie professionnelle)'],
            ['rupture-conv', 'Rupture conventionnelle'],
            ['cdd', 'Fin de CDD'],
          ]}
        />
        {motif === 'cdd' ? <Cdd /> : <Cdi motif={motif} />}
        <p className="text-xs text-muted">
          <strong>Montants bruts, indicatifs, au minimum légal.</strong> L’impôt et les cotisations dépendent de la somme et du motif. Ne sont pas compris : salaire du
          dernier mois, RTT, compte épargne-temps, primes dues, clause de non-concurrence. Cet outil ne traite pas les salariés protégés, les plans de sauvegarde de
          l’emploi ni les statuts particuliers (journalistes, VRP, particulier employeur, Alsace-Moselle pour le préavis).
        </p>
      </Card>
    </div>
  );
}

function Cdi({ motif }: { motif: Motif }) {
  const [entry, setEntry] = useState('2020-01-06');
  const [letter, setLetter] = useState(() => new Date().toISOString().slice(0, 10));
  const [notice, setNotice] = useState<Notice>('effectue');
  const [disabled, setDisabled] = useState('non');
  const [gross12, setGross12] = useState('26400');
  const [gross3, setGross3] = useState('6600');
  const [bonus, setBonus] = useState('0');
  const [monthly, setMonthly] = useState('2200');
  const [excluded, setExcluded] = useState('0');
  const [parental, setParental] = useState('0');
  const [remaining, setRemaining] = useState('0');
  const [unit, setUnit] = useState<'ouvrables' | 'ouvres'>('ouvrables');
  const [refGross, setRefGross] = useState('');
  const [acquired, setAcquired] = useState('');

  const rc = motif === 'rupture-conv';
  const r =
    num(gross12) > 0 || num(gross3) > 0
      ? cdiSettlement({
          motif, entry, letter, notice, disabled: disabled === 'oui', gross12: num(gross12), gross3: num(gross3),
          annualBonus: num(bonus), monthly: num(monthly), excludedDays: num(excluded), parentalDays: num(parental),
        })
      : null;
  const leave = leavePay({ remaining: num(remaining), unit, monthly: num(monthly), referenceGross: num(refGross), acquired: num(acquired) });

  const lines: Line[] | null = r && [
    {
      label: rc ? 'Indemnité de rupture conventionnelle' : motif === 'inaptitude-pro' ? 'Indemnité spéciale de licenciement' : 'Indemnité de licenciement',
      amount: r.severance,
      why: r.eligible
        ? `Ancienneté retenue : ${years(r.seniority)}. Salaire de référence : ${formatEuro(r.reference)} (le plus favorable : 12 mois ${formatEuro(r.avg12)}, 3 mois ${formatEuro(r.avg3)}). 1/4 de mois par année jusqu’à 10 ans, 1/3 au-delà${motif === 'inaptitude-pro' ? ', le tout doublé' : ''}.`
        : `Il faut au moins 8 mois d’ancienneté à l’envoi de la lettre (ici ${years(r.atLetter)}).`,
    },
    ...(r.noticePay > 0
      ? [{
          label: motif === 'inaptitude-pro' ? 'Somme égale au préavis' : 'Préavis non effectué (dispense)',
          amount: r.noticePay,
          why: `${r.notice} mois de salaire.${motif === 'inaptitude-pro' ? ' Comptée ici sans congés payés en plus.' : ''}`,
        }]
      : []),
    ...(r.noticeHolidays > 0 ? [{ label: 'Congés payés sur le préavis', amount: r.noticeHolidays, why: '10 % du préavis payé.' }] : []),
    {
      label: 'Congés payés non pris',
      amount: leave.amount,
      why:
        leave.dixieme == null
          ? 'Méthode du maintien de salaire seule (26 jours ouvrables ou 21,67 jours ouvrés par mois). Indiquez la période de référence pour comparer avec le dixième.'
          : `Le plus favorable : maintien du salaire ${formatEuro(leave.maintien)}, dixième ${formatEuro(leave.dixieme)}.`,
    },
  ];

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date d’entrée (CDD précédent compris s’il a été suivi aussitôt du CDI)" type="date" value={entry} onChange={setEntry} />
        <Field label={rc ? 'Date de rupture du contrat' : 'Date d’envoi de la lettre de licenciement'} type="date" value={letter} onChange={setLetter} />
        {motif === 'licenciement' && (
          <Select label="Préavis" value={notice} onChange={(v) => setNotice(v as Notice)} options={[['effectue', 'Effectué'], ['dispense', 'Dispensé par l’employeur'], ['refus', 'Non effectué à ma demande']]} />
        )}
        {(motif === 'licenciement' || motif === 'inaptitude') && (
          <Select label="Reconnu travailleur handicapé" value={disabled} onChange={setDisabled} options={[['non', 'Non'], ['oui', 'Oui (préavis doublé, 3 mois au plus)']]} />
        )}
        <Field label="Total brut des 12 derniers mois (€)" hint="Primes comprises. Depuis l’entrée si moins de 12 mois. Après un arrêt maladie : les mois d’avant l’arrêt." value={gross12} onChange={setGross12} />
        <Field label="Total brut des 3 derniers mois (€)" hint="Sans les primes annuelles ou exceptionnelles." value={gross3} onChange={setGross3} />
        <Field label="Primes annuelles ou exceptionnelles sur 12 mois (€)" value={bonus} onChange={setBonus} />
        <Field label="Salaire mensuel brut actuel (€)" value={monthly} onChange={setMonthly} />
        <Field
          label="Absences non comptées (jours calendaires)"
          hint="Maladie non professionnelle, accident de trajet, sans solde, sabbatique, grève, mise à pied, activité partielle. Accident du travail, maladie professionnelle, maternité, paternité et congés payés comptent : ne les mettez pas."
          value={excluded}
          onChange={setExcluded}
        />
        <Field label="Congé parental à temps plein (jours calendaires)" hint="Compté pour moitié." value={parental} onChange={setParental} />
        <Field
          label="Jours de congés restant à payer"
          hint={
            'Acquis et non pris jusqu’au dernier jour travaillé, préavis travaillé compris.' +
            (motif === 'licenciement' ? ' Préavis dispensé : n’ajoutez pas les jours de cette période, ils sont déjà comptés (10 % du préavis).' : '') +
            ' Sert seulement à la ligne « Congés payés non pris ».'
          }
          value={remaining}
          onChange={setRemaining}
        />
        <Select label="Comptés en" value={unit} onChange={(v) => setUnit(v as 'ouvrables' | 'ouvres')} options={[['ouvrables', 'Jours ouvrables (30 par an)'], ['ouvres', 'Jours ouvrés (25 par an)']]} />
        <Field label="Brut de la période de référence des congés (€, facultatif)" value={refGross} onChange={setRefGross} />
        <Field label="Jours acquis sur cette période (facultatif)" value={acquired} onChange={setAcquired} />
      </div>
      <Result lines={lines}>
        <p className="text-xs text-muted">
          {r && r.notice != null && `Préavis légal : ${r.notice} mois. `}
          {r && !rc && r.notice == null && 'Moins de 6 mois d’ancienneté : le préavis est fixé par la convention ou les usages, il n’est pas calculé ici. '}
          Temps partiel et temps plein dans la même ancienneté : l’indemnité se calcule période par période, ce que cet outil ne fait pas.
        </p>
      </Result>
    </>
  );
}

function Cdd() {
  const [gross, setGross] = useState('12000');
  const [rate, setRate] = useState('10');
  const [paid, setPaid] = useState('0');
  const r = num(gross) > 0 ? cddSettlement(num(gross), Number(rate) as 0 | 6 | 10, num(paid)) : null;
  const lines: Line[] | null = r && [
    {
      label: 'Prime de précarité',
      amount: r.precarity,
      why: rate === '0' ? 'Non due dans la situation choisie.' : `${rate} % de la rémunération brute totale du contrat.`,
    },
    { label: 'Congés payés', amount: r.leave, why: 'Un dixième de la rémunération brute totale, prime de précarité comprise, moins les congés déjà payés.' },
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Total brut versé sur le contrat (€)" hint="Sans la prime de précarité." value={gross} onChange={setGross} />
        <Select
          label="Prime de précarité"
          value={rate}
          onChange={setRate}
          options={[
            ['10', '10 % (cas général)'],
            ['6', '6 % (prévu par ma convention, avec contreparties)'],
            ['0', 'Non due (voir les cas ci-dessous)'],
          ]}
        />
        <Field label="Indemnités de congés déjà payées pendant le contrat (€)" value={paid} onChange={setPaid} />
      </div>
      <p className="text-xs text-muted">
        La précarité n’est pas due notamment si : embauche en CDI à la suite, refus d’un CDI équivalent, faute grave, force majeure, rupture à votre initiative, rupture
        pendant l’essai, emploi saisonnier, CDD d’usage, contrat d’apprentissage, de professionnalisation ou aidé, job pendant les vacances d’un jeune scolarisé. Certaines
        conventions sont plus favorables.
      </p>
      <Result lines={lines} />
    </>
  );
}
