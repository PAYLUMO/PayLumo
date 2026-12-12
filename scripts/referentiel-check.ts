/**
 * Contrôle du référentiel de paie par période.
 *
 *   npm run referentiel:check              état des tables, avertissements
 *   npm run referentiel:check -- --strict  échoue si le mois courant n'est pas couvert
 *                                           ou si des valeurs ne sont pas validées
 *   npm run referentiel:check -- --markdown fichier.md   liste de validation à cocher
 */
import { writeFileSync } from 'node:fs';
import { DEFAULT_RATE_SOURCE, RATE_CHECKS, RATE_CHECKS_ON, RATE_SOURCES, REFERENTIEL, resolvePeriod, type Dated } from '../shared/data/referentiel.js';
import type { RateSpec } from '../shared/data/rates2026.js';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const mdPath = args.includes('--markdown') ? args[args.indexOf('--markdown') + 1] : null;

const span = (e: Dated) => `${e.from} → ${e.until ?? 'jusqu’à la prochaine entrée'}`;
const state = (e: Dated) => (e.validated ? `validé par ${e.validated.by} le ${e.validated.on}` : 'À VALIDER');
const spec = (s?: RateSpec): string => {
  if (!s) return '—';
  switch (s.kind) {
    case 'fixed': return `${s.rate} %`;
    case 'min': return `au moins ${s.rate} %`;
    case 'range': return `entre ${s.min} et ${s.max} %`;
    case 'either': return `${s.standard} % (taux réduit accepté : ${s.alternatives.join(', ')} %)`;
    case 'smic_threshold': return `${s.low} % jusqu’à ${s.smicMultiple} SMIC, sinon ${s.high} %`;
    case 'effectif_threshold': return `${s.lt50} % (< 50 salariés) / ${s.gte50} % (≥ 50)`;
    case 'variable': return 'variable (contrat)';
  }
};

const lines: string[] = [];
const out = (s = '') => lines.push(s);
let toValidate = 0;
const count = (e: Dated) => (e.validated ? 0 : 1);

out('# Référentiel de paie — liste de validation\n');
out('Pour chaque valeur : ouvre la source, compare, puis coche. Rien n’est validé tant que tu ne l’as pas dit.\n');

out('## Plafonds de la Sécurité sociale');
for (const e of REFERENTIEL.plafonds) {
  toValidate += count(e);
  out(`- [${e.validated ? 'x' : ' '}] ${span(e)} : mensuel **${e.pmss} €**, annuel **${e.pass} €** — ${e.source}`);
}
out('\n## SMIC (chaque changement a sa date)');
for (const e of REFERENTIEL.smic) {
  toValidate += count(e);
  out(`- [${e.validated ? 'x' : ' '}] depuis le ${e.from} : **${e.horaire} €/h**, **${e.mensuel151_67} €/mois** (151,67 h) — ${e.source}`);
}
out('\n## Grille du prélèvement à la source (taux par défaut)');
for (const e of REFERENTIEL.pasGrids) {
  toValidate += count(e);
  out(`- [${e.validated ? 'x' : ' '}] ${span(e)} : ${e.grid.length + 1} tranches, de ${e.grid[0][1]} % à ${e.topRate} % — ${e.source}`);
}
out('\n## Taux de cotisations');
for (const set of REFERENTIEL.rates) {
  out(`\n### ${span(set)} — ${set.source}`);
  toValidate += count(set);
  out(`- [${set.validated ? 'x' : ' '}] ensemble du tableau\n`);
  out(`| Cotisation | Part salarié | Part employeur | Contrôle Claude (${RATE_CHECKS_ON}) | Source(s) officielle(s) |`);
  out('|---|---|---|---|---|');
  for (const r of set.rates) {
    out(`| ${r.label} (${r.code}) | ${spec(r.employee)} | ${spec(r.employer)} | ${RATE_CHECKS[r.code] ?? 'non contrôlé'} | ${RATE_SOURCES[r.code] ?? DEFAULT_RATE_SOURCE} |`);
  }
}

const now = new Date();
const today = resolvePeriod(now.getUTCMonth() + 1, now.getUTCFullYear());
const warnings: string[] = [];
if (today.coverage !== 'covered') {
  warnings.push(`Le mois courant (${now.toISOString().slice(0, 7)}) n'est pas couvert : ajouter la table de l'année.`);
}
if (toValidate > 0) warnings.push(`${toValidate} entrée(s) du référentiel ne sont pas validées.`);

if (mdPath) {
  writeFileSync(mdPath, lines.join('\n') + '\n');
  console.log(`Liste de validation écrite dans ${mdPath}`);
}
console.log(
  `Référentiel : ${REFERENTIEL.plafonds.length} plafond(s), ${REFERENTIEL.smic.length} période(s) de SMIC, ` +
    `${REFERENTIEL.rates.length} table(s) de taux, ${REFERENTIEL.pasGrids.length} grille(s) de prélèvement.`,
);
for (const w of warnings) console.log(`⚠  ${w}`);
if (!warnings.length) console.log('✓ Tout est validé et le mois courant est couvert.');
if (strict && warnings.length) process.exit(1);
