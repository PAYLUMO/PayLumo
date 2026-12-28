/**
 * Solde de tout compte : minimum LÉGAL, montants bruts.
 * Règles lues le 28/12/2026 sur service-public.gouv.fr : F987 (indemnité de
 * licenciement), F371 (ancienneté), F2855 et F24660 (préavis), F31225
 * (inaptitude), F19030 et F31539 (rupture conventionnelle), F803 et F40
 * (précarité), F24661 (congés payés).
 */

import { roundCents } from '../lib/money.js';

export type Motif = 'licenciement' | 'inaptitude' | 'inaptitude-pro' | 'rupture-conv';
export type Notice = 'effectue' | 'dispense' | 'refus';

export interface CdiInput {
  motif: Motif;
  /** dates « AAAA-MM-JJ » */
  entry: string;
  /** envoi de la lettre de licenciement ; date de rupture pour une rupture conventionnelle */
  letter: string;
  notice: Notice;
  disabled: boolean;
  /** total brut des 12 derniers mois (ou depuis l'entrée), primes comprises */
  gross12: number;
  /** total brut des 3 derniers mois, sans les primes annuelles ou exceptionnelles */
  gross3: number;
  /** primes annuelles ou exceptionnelles des 12 derniers mois */
  annualBonus: number;
  /** salaire mensuel brut actuel (préavis, congés) */
  monthly: number;
  /** jours calendaires d'absence non comptés dans l'ancienneté */
  excludedDays: number;
  /** jours calendaires de congé parental à temps plein (comptés pour moitié) */
  parentalDays: number;
}

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Ajoute des mois « de date à date », borné à la fin du mois d'arrivée. */
function addMonths(t: number, n: number): number {
  const d = new Date(t);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last));
}

/** Mois complets travaillés du premier au dernier jour inclus. */
export function fullMonths(from: number, to: number): number {
  const a = new Date(from);
  const b = new Date(to + DAY);
  const n =
    (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
    (b.getUTCMonth() - a.getUTCMonth()) -
    (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
  return Math.max(0, n);
}

/** Durée légale du préavis de licenciement, en mois. `null` : fixée par la convention ou les usages. */
export function noticeMonths(months: number, disabled: boolean): number | null {
  if (months < 6) return null;
  const base = months < 24 ? 1 : 2;
  return disabled ? Math.min(3, base * 2) : base;
}

/** 1/4 de mois par année jusqu'à 10 ans, 1/3 au-delà, au prorata des mois complets. */
export function legalSeverance(reference: number, months: number): number {
  const first = Math.min(months, 120) / 12;
  const after = Math.max(0, months - 120) / 12;
  return roundCents(reference * (first / 4 + after / 3));
}

export function cdiSettlement(i: CdiInput) {
  const entry = utc(i.entry);
  const letter = utc(i.letter);
  if (Number.isNaN(entry) || Number.isNaN(letter) || letter < entry) return null;

  const rc = i.motif === 'rupture-conv';
  const pro = i.motif === 'inaptitude-pro';
  const atLetter = fullMonths(entry, letter);
  // inaptitude professionnelle : le doublement « travailleur handicapé » ne s'applique pas
  const notice = rc ? null : noticeMonths(atLetter, i.disabled && !pro);
  const noticeEnd = notice == null ? letter : addMonths(letter, notice);

  // Ancienneté : jusqu'à la fin du préavis, exécuté ou non à la demande de l'employeur,
  // et en inaptitude non professionnelle même s'il n'est pas payé.
  const countsNotice = i.motif === 'inaptitude' || (i.motif === 'licenciement' && i.notice !== 'refus');
  const end = countsNotice ? noticeEnd : letter;
  const removed = Math.max(0, i.excludedDays) + Math.max(0, i.parentalDays) / 2;
  const seniority = fullMonths(entry, end - Math.round(removed) * DAY);

  const span = Math.max(1, atLetter);
  const avg12 = roundCents(i.gross12 / Math.min(12, span));
  const avg3 = roundCents(i.gross3 / Math.min(3, span) + i.annualBonus / 12);
  const reference = Math.max(avg12, avg3);

  const eligible = rc || pro || atLetter >= 8;
  const legal = eligible ? legalSeverance(reference, seniority) : 0;
  const severance = pro ? roundCents(legal * 2) : legal;

  let noticePay = 0;
  let noticeHolidays = 0;
  if (notice != null && pro) noticePay = roundCents(i.monthly * notice);
  else if (notice != null && i.motif === 'licenciement' && i.notice === 'dispense') {
    noticePay = roundCents(i.monthly * notice);
    noticeHolidays = roundCents(noticePay / 10);
  }

  return { atLetter, seniority, notice, avg12, avg3, reference, eligible, severance, noticePay, noticeHolidays };
}

export interface LeaveInput {
  /** jours de congés acquis et non pris */
  remaining: number;
  unit: 'ouvrables' | 'ouvres';
  monthly: number;
  /** méthode du dixième : brut de la période de référence et jours acquis sur celle-ci */
  referenceGross: number;
  acquired: number;
}

/** Indemnité de congés payés d'un CDI : la plus favorable des deux méthodes. */
export function leavePay(i: LeaveInput) {
  const days = Math.max(0, i.remaining);
  const maintien = roundCents((i.monthly * days) / (i.unit === 'ouvrables' ? 26 : 21.67));
  const dixieme =
    i.referenceGross > 0 && i.acquired > 0
      ? roundCents((i.referenceGross / 10) * Math.min(1, days / i.acquired))
      : null;
  return { maintien, dixieme, amount: Math.max(maintien, dixieme ?? 0) };
}

/** Fin de CDD : prime de précarité, puis congés payés au dixième (précarité comprise). */
export function cddSettlement(gross: number, rate: 0 | 6 | 10, leaveAlreadyPaid: number) {
  const precarity = roundCents((gross * rate) / 100);
  const leave = Math.max(0, roundCents((gross + precarity) / 10 - Math.max(0, leaveAlreadyPaid)));
  return { precarity, leave, total: roundCents(precarity + leave) };
}
