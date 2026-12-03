/** Petits calculs de paie (heures supplémentaires, mois incomplet, 13e mois). Bruts uniquement. */

import { roundCents } from '../lib/money.js';

/** Majorations légales par défaut ; un accord peut en prévoir d'autres (10 % minimum). */
export function overtimePay(hourly: number, hours25: number, hours50: number, rate25 = 25, rate50 = 50) {
  const at25 = roundCents(hourly * (1 + rate25 / 100) * hours25);
  const at50 = roundCents(hourly * (1 + rate50 / 100) * hours50);
  return { at25, at50, total: roundCents(at25 + at50) };
}

const DAY = 86_400_000;
/** date « AAAA-MM-JJ » → minuit UTC (pas de décalage d'heure d'été). */
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const isWeekday = (t: number) => ![0, 6].includes(new Date(t).getUTCDay());

function weekdays(from: number, to: number): number {
  let n = 0;
  for (let t = from; t <= to; t += DAY) if (isWeekday(t)) n++;
  return n;
}

/**
 * Mois incomplet (arrivée ou départ), au prorata des jours travaillés du lundi au
 * vendredi sur ceux du mois (jours fériés comptés des deux côtés).
 * `null` si les dates sont invalides, inversées ou sur deux mois différents.
 */
export function partialMonthPay(monthly: number, from: string, to: string) {
  const a = utc(from);
  const b = utc(to);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a || from.slice(0, 7) !== to.slice(0, 7)) return null;
  const d = new Date(a);
  const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const last = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
  const worked = weekdays(a, b);
  const total = weekdays(first, last);
  return { worked, total, amount: roundCents((monthly * worked) / total) };
}

/**
 * 13e mois au prorata en jours CALENDAIRES : jours de présence dans l'année, moins
 * les jours d'absence non payée, sur 365 (366 les années bissextiles).
 * `null` si les dates ne sont pas dans l'année ou sont inversées.
 */
export function thirteenthMonth(full: number, year: number, from: string, to: string, unpaidDays: number) {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year, 11, 31);
  const a = utc(from);
  const b = utc(to);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a || a < start || b > end) return null;
  const yearDays = Math.round((end - start) / DAY) + 1;
  const present = Math.round((b - a) / DAY) + 1;
  const counted = Math.max(0, present - Math.max(0, unpaidDays));
  return { yearDays, present, counted, amount: roundCents((full * counted) / yearDays) };
}
