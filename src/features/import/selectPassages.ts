/**
 * Document trop long (convention de plusieurs centaines de pages) : au lieu de
 * n'en lire que le début, on le parcourt en entier dans le navigateur et on ne
 * garde que les passages qui parlent de la paie, de préférence ceux qui
 * concernent les lignes de CE bulletin. Sélection par mots-clés, sans IA : un
 * passage formulé de façon inhabituelle peut être manqué, et c'est dit à l'écran.
 */

export interface DocLine {
  page: number;
  text: string;
}

const CHUNK_CHARS = 1800;
/** début du document (champ d'application, définitions) : toujours gardé. */
const HEAD_CHARS = 4000;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** thèmes de paie et leur poids. */
const TERMS: [RegExp, number][] = [
  [/salaire(s)? (annuel(s)? |mensuel(s)? )?minim|minima|remuneration minim|bareme des salaires/g, 6],
  [/anciennete/g, 4],
  [/treizieme mois|13e mois|13eme mois|prime de vacances|gratification/g, 5],
  [/heures? supplementaires?|majoration|travail de nuit|dimanche|jours? feries?|astreinte/g, 3],
  [/forfait (annuel )?(en )?jours|forfait jours|jours de repos|reduction du temps de travail/g, 4],
  [/prime|indemnite/g, 2],
  [/panier|repas|transport|trajet|grand deplacement|petit deplacement|frais professionnels/g, 3],
  [/conges? payes?|conges? exceptionnels?|conges? d.anciennete/g, 3],
  [/maladie|accident du travail|maintien (du |de )?(salaire|appointements)|maternite/g, 3],
  [/prevoyance|complementaire sante|mutuelle|retraite supplementaire/g, 3],
  [/classification|coefficient|position [a-d]\b|appointements|periode d.essai/g, 2],
  [/cadres?\b|etam|ouvriers?/g, 1],
  // fonction publique
  [/rifseep|ifse\b|complement indemnitaire|regime indemnitaire|sujetion|groupe de fonctions/g, 5],
  [/deliberation|echelon|cadre d.emplois|agents? titulaires?|agents? contractuels?/g, 2],
];

/** mots du bulletin trop courants pour orienter la recherche. */
const COMMON = new Set(
  ('salaire cotisation cotisations montant taux total securite sociale employeur salarie ' +
    'impot revenu tranche bulletin periode paiement virement adresse societe numero deductible ' +
    'contribution contributions plafonnee deplafonnee').split(' '),
);

/** mots propres aux lignes du bulletin (jamais envoyés : ils ne servent qu'à trier). */
export function bulletinTerms(lines: string[]): string[] {
  const words = new Set<string>();
  for (const l of lines) {
    // seules les lignes chiffrées : les intitulés d'identité (nom, adresse) sont ignorés
    if (!/\d[.,]\d{2}/.test(l)) continue;
    for (const w of norm(l).match(/[a-z]{6,}/g) ?? []) if (!COMMON.has(w)) words.add(w);
  }
  return [...words].slice(0, 60);
}

const HEADING = /^\s*(article|art\.|chapitre|titre|annexe|avenant|section)\b|^\s*\d+(\.\d+)+\s/i;

interface Chunk {
  order: number;
  lines: DocLine[];
  size: number;
}

function split(lines: DocLine[]): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Chunk | null = null;
  for (const line of lines) {
    const full = current && current.size >= CHUNK_CHARS;
    const newArticle = current && current.size >= 300 && HEADING.test(line.text);
    if (!current || full || newArticle) {
      current = { order: chunks.length, lines: [], size: 0 };
      chunks.push(current);
    }
    current.lines.push(line);
    current.size += line.text.length + 1;
  }
  return chunks;
}

function score(chunk: Chunk, extra: string[]): number {
  const text = norm(chunk.lines.map((l) => l.text).join(' '));
  const title = norm(chunk.lines[0].text);
  let s = 0;
  for (const [re, weight] of TERMS) {
    const hits = Math.min(text.match(re)?.length ?? 0, 3);
    s += hits * weight;
    if (title.match(re)) s += weight * 2;
  }
  for (const w of extra) if (text.includes(w)) s += 2;
  // un passage chiffré (%, €) dit en général ce qui est dû
  if (s > 0 && /\d\s*(%|€|euros?)/.test(text)) s *= 1.4;
  return s / Math.sqrt(Math.max(chunk.size, 600) / 600);
}

/** texte repéré par « [page N] », pour que les références renvoient à une vraie page. */
export function renderLines(lines: DocLine[]): string {
  let page = 0;
  return lines
    .map((l) => {
      const header = l.page !== page ? `[page ${l.page}]\n` : '';
      page = l.page;
      return `${header}${l.text}\n`;
    })
    .join('');
}

export function selectPassages(
  lines: DocLine[],
  maxChars: number,
  extra: string[] = [],
): { text: string; excerpts: boolean } {
  const whole = renderLines(lines);
  if (whole.length <= maxChars) return { text: whole, excerpts: false };

  const chunks = split(lines);
  const rendered = (c: Chunk) => `[…]\n${renderLines(c.lines)}`;
  const kept = new Set<Chunk>();
  let size = 0;
  const take = (c: Chunk) => {
    const length = rendered(c).length;
    if (kept.has(c) || size + length > maxChars) return;
    kept.add(c);
    size += length;
  };

  let head = 0;
  for (const c of chunks) {
    if (head >= HEAD_CHARS) break;
    take(c);
    head += c.size;
  }
  chunks
    .map((c) => ({ c, s: score(c, extra) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.c.order - b.c.order)
    .forEach((x) => take(x.c));

  const text = [...kept]
    .sort((a, b) => a.order - b.order)
    .map(rendered)
    .join('');
  return { text, excerpts: true };
}
