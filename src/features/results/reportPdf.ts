/**
 * Rapport PDF d'une analyse, fabriqué dans le navigateur (rien n'est envoyé).
 * Il reprend les mêmes données que l'écran, sans refaire aucun calcul métier.
 */

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatEuro, formatPercent, formatSignedEuro } from '@shared/lib/money';
import type { StoredAnalysis } from '@shared/analysis/types';
import type { Severity } from '@shared/analysis/findings';
import { comparePas } from '@shared/analysis/pasComparison';
import type { ContribCategory } from '@shared/parsing/model';
import { INSEE_YEAR, NATIONAL } from '@/data/insee';
import {
  CAT_COLOR,
  COTIS_COLOR,
  employeeCostByCategory,
  employerCostByCategory,
  IMPOT_COLOR,
  NET_COLOR,
  OTHER_COLOR,
  PAT_COLOR,
} from './categoryViz';
import { costBreakdown, netDeductions } from './costBreakdown';
import { salaryPosition } from './position';

/** Les polices standard du PDF ne connaissent pas tous les caractères de l'écran. */
export function pdfSafe(text: string): string {
  return text
    .replace(/[    ]/g, ' ')
    .replace(/−/g, '-')
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .replace(/≈/g, '~')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/ᵉ/g, 'e')
    .replace(/ᵉʳ|ʳ/g, 'r')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7e¡-ÿ€’‘“”–—…•œŒ]/g, '?');
}

const SEVERITY: Record<Severity, string> = {
  erreur: 'Anomalie',
  avertissement: 'À vérifier',
  info: 'Remarque',
};
const VERDICT = { ecart: 'Écart', a_verifier: 'À vérifier', conforme: 'Conforme' } as const;
const SOURCE = { convention: 'convention collective', accord: 'accord d’entreprise', autre: 'autre document' } as const;

const FAMILY: Record<ContribCategory, string> = {
  SANTE: 'Santé',
  ATMP: 'Accidents du travail',
  RETRAITE: 'Retraite',
  FAMILLE: 'Famille',
  CHOMAGE: 'Chômage',
  CSG_CRDS: 'CSG / CRDS',
  AUTRES: 'Autres',
};

const hex = (c: string) =>
  rgb(...([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number]));
const SOFT = rgb(0.955, 0.965, 0.958);

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;
const WIDTH = A4[0] - 2 * MARGIN;
const GREEN = rgb(0.157, 0.553, 0.247);
const GREY = rgb(0.38, 0.4, 0.43);
const INK = rgb(0.07, 0.09, 0.11);

export async function buildReportPdf(analysis: StoredAnalysis): Promise<Uint8Array> {
  const { payslip: p, result, documentReview: review } = analysis;
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(pdfSafe(`Rapport PayLumo - ${analysis.label}`));

  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - MARGIN;
  const room = (h: number) => {
    if (y - h < MARGIN + 14) {
      page = doc.addPage(A4);
      y = A4[1] - MARGIN;
    }
  };

  const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const lines: string[] = [];
    let line = '';
    for (const word of pdfSafe(text).split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  const write = (
    text: string,
    { size = 10, font = regular, color = INK, indent = 0, after = 2 } = {},
  ) => {
    for (const l of wrap(text, font, size, WIDTH - indent)) {
      room(size * 1.4);
      y -= size * 1.4;
      page.drawText(l, { x: MARGIN + indent, y, size, font, color });
    }
    y -= after;
  };

  const title = (text: string) => {
    room(60); // un titre ne reste pas seul en bas de page
    y -= 10;
    write(text, { size: 13, font: bold, color: GREEN, after: 4 });
  };

  /** ligne de tableau : la 1re colonne à gauche, les montants alignés à droite. */
  const row = (cells: string[], widths: number[], font = regular) => {
    room(13);
    y -= 13;
    let x = MARGIN;
    cells.forEach((cell, i) => {
      let t = pdfSafe(cell);
      while (t.length > 1 && font.widthOfTextAtSize(t, 8.5) > widths[i] - 6) t = `${t.slice(0, -2)}…`;
      const left = i === 0 ? x : x + widths[i] - font.widthOfTextAtSize(t, 8.5);
      page.drawText(t, { x: left, y, size: 8.5, font, color: INK });
      x += widths[i];
    });
  };

  const text = (t: string, x: number, at: number, size = 9, font = regular, color = INK) =>
    page.drawText(pdfSafe(t), { x, y: at, size, font, color });
  const box = (x: number, at: number, w: number, h: number, color = SOFT) =>
    page.drawRectangle({ x, y: at, width: w, height: h, color });

  /** tuiles côte à côte : libellé, montant, pastille de couleur. */
  const tiles = (items: { label: string; value: string; color: string }[]) => {
    const gap = 8;
    const w = (WIDTH - gap * (items.length - 1)) / items.length;
    room(52);
    y -= 52;
    items.forEach((it, i) => {
      const x = MARGIN + i * (w + gap);
      box(x, y, w, 48);
      box(x, y, 3, 48, hex(it.color));
      text(it.label, x + 10, y + 32, 7.5, regular, GREY);
      text(it.value, x + 10, y + 13, 12.5, bold);
    });
    y -= 6;
  };

  // bandeau
  page.drawRectangle({ x: 0, y: A4[1] - 100, width: A4[0], height: 100, color: GREEN });
  const white = rgb(1, 1, 1);
  text('PayLumo', MARGIN, A4[1] - 44, 24, bold, white);
  text('Rapport d’analyse de bulletin de paie', MARGIN, A4[1] - 64, 12, regular, white);
  text(
    `${analysis.label}  ·  analyse du ${new Date(analysis.createdAt).toLocaleDateString('fr-FR')}`,
    MARGIN, A4[1] - 82, 9, regular, white,
  );
  y = A4[1] - 108;

  title('L’essentiel du mois');
  const known = (
    [
      { label: 'Salaire brut', v: p.gross.value || undefined, color: PAT_COLOR },
      { label: 'Net payé', v: p.netAPayer.value || undefined, color: NET_COLOR },
      { label: 'Net imposable', v: p.netImposable?.value, color: IMPOT_COLOR },
      { label: 'Net social', v: p.netSocial?.value, color: COTIS_COLOR },
    ] as const
  ).filter((t) => t.v != null);
  if (known.length) tiles(known.map((t) => ({ label: t.label, color: t.color, value: formatEuro(t.v!) })));

  const points = result.findings.filter((f) => f.severity !== 'info');
  const remarks = result.findings.filter((f) => f.severity === 'info');
  title(`Points à examiner (${points.length})`);
  if (points.length === 0) write('Rien d’anormal sur les points vérifiés.');
  for (const f of [...points, ...remarks]) {
    room(40);
    const impact =
      f.impactEuro != null && Math.abs(f.impactEuro) >= 0.5 ? ` (${formatSignedEuro(f.impactEuro)})` : '';
    write(`${SEVERITY[f.severity]} - ${f.title}${impact}`, { font: bold, after: 0 });
    if (f.expected || f.found) {
      write(`Attendu : ${f.expected ?? '—'}   Lu : ${f.found ?? '—'}`, { color: GREY, after: 0 });
    }
    write(f.detail, { size: 9, after: 7 });
  }

  // anneau : où va le salaire brut (mêmes montants que l'écran)
  const gross = p.gross.value;
  if (gross > 0) {
    const sal =
      p.contributionsTotal?.employee?.value ??
      p.contributions.reduce((n, c) => n + Math.abs(c.employee?.amount?.value ?? 0), 0);
    const tax = p.pas?.amount?.value ?? 0;
    const other = netDeductions(p).amount;
    const net = p.netAPayer.value || gross - sal - tax - other;
    const parts = [
      { label: 'Net à payer', v: net, color: NET_COLOR },
      { label: 'Cotisations sociales', v: sal, color: COTIS_COLOR },
      { label: 'Prélèvement à la source', v: tax, color: IMPOT_COLOR },
      { label: 'Autres retenues', v: other, color: OTHER_COLOR },
    ].filter((x) => x.v > 0);
    const total = parts.reduce((n, x) => n + x.v, 0);

    room(190);
    title('Où va votre salaire brut');
    const R = 62;
    const r = 40;
    const cx = MARGIN + R + 6;
    const cy = y - R - 6;
    let from = 0;
    for (const part of parts) {
      const to = from + Math.min(part.v / total, 0.9999) * 2 * Math.PI;
      // repère SVG (y vers le bas), 0 = midi, sens horaire
      const pt = (angle: number, radius: number) =>
        `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
      const large = to - from > Math.PI ? 1 : 0;
      page.drawSvgPath(
        `M ${pt(from, R)} A ${R} ${R} 0 ${large} 1 ${pt(to, R)} L ${pt(to, r)} A ${r} ${r} 0 ${large} 0 ${pt(from, r)} Z`,
        { x: cx, y: cy, color: hex(part.color), borderWidth: 0 },
      );
      from = to;
    }
    const centre = pdfSafe(formatEuro(net, 0));
    text(centre, cx - bold.widthOfTextAtSize(centre, 13) / 2, cy - 5, 13, bold);
    let ly = cy + (parts.length * 22) / 2 - 12;
    const lx = cx + R + 40;
    for (const part of parts) {
      box(lx, ly, 9, 9, hex(part.color));
      text(part.label, lx + 16, ly + 1, 9.5);
      const amount = pdfSafe(formatEuro(part.v));
      text(amount, MARGIN + WIDTH - bold.widthOfTextAtSize(amount, 9.5), ly + 1, 9.5, bold);
      ly -= 22;
    }
    y = cy - R - 8;
  }

  const cost = costBreakdown(p);
  if (cost) {
    room(130);
    title('Ce que vous coûtez, ce que vous touchez');
    tiles([
      { label: 'Coût total employeur', value: formatEuro(cost.cost), color: IMPOT_COLOR },
      { label: 'Charges patronales', value: formatEuro(cost.totalPat), color: PAT_COLOR },
      { label: 'Charges et impôts', value: formatEuro(cost.totalSal + cost.pas), color: COTIS_COLOR },
      { label: 'Net à payer', value: formatEuro(cost.netPaye), color: NET_COLOR },
    ]);
    const held = cost.totalSal + cost.pas;
    const bar = [
      { v: Math.max(0, cost.cost - cost.totalPat - held - cost.otherDeductions), color: NET_COLOR },
      { v: cost.otherDeductions, color: OTHER_COLOR },
      { v: held, color: COTIS_COLOR },
      { v: cost.totalPat, color: PAT_COLOR },
    ];
    y -= 14;
    let x = MARGIN;
    for (const seg of bar) {
      const w = (Math.max(0, seg.v) / cost.cost) * WIDTH;
      if (w > 0) box(x, y, Math.min(w, MARGIN + WIDTH - x), 12, hex(seg.color));
      x += w;
    }
    y -= 4;
    write(`Vous touchez ${Math.round((cost.netPaye / cost.cost) * 100)} % de ce que vous coûtez à votre entreprise.`, { size: 9.5 });
  }

  const mine = employeeCostByCategory(p);
  const theirs = employerCostByCategory(p);
  const families = [...new Set([...mine, ...theirs].map((c) => c.category))];
  if (families.length) {
    const value = (list: typeof mine, k: ContribCategory) => list.find((c) => c.category === k)?.euro ?? 0;
    const max = Math.max(...[...mine, ...theirs].map((c) => c.euro));
    room(40 + families.length * 30);
    title('Vos cotisations par famille');
    write('Barre pleine : votre part. Barre claire : part de l’employeur.', { size: 8.5, color: GREY });
    for (const k of families) {
      room(30);
      y -= 28;
      text(FAMILY[k], MARGIN, y + 10, 9.5);
      [value(mine, k), value(theirs, k)].forEach((v, i) => {
        const at = y + (i === 0 ? 13 : 2);
        const w = (v / max) * 270;
        if (v > 0) {
          page.drawRectangle({ x: MARGIN + 130, y: at, width: Math.max(2, w), height: 8, color: hex(CAT_COLOR[k]), opacity: i === 0 ? 1 : 0.4 });
        }
        text(v > 0 ? formatEuro(v) : '—', MARGIN + 138 + Math.max(2, w), at + 1, 8, i === 0 ? bold : regular, i === 0 ? INK : GREY);
      });
    }
    y -= 4;
  }

  const pas = comparePas(p);
  if (pas) {
    room(100);
    title('Prélèvement à la source');
    tiles([
      { label: 'Votre taux', value: formatPercent(pas.detectedRate), color: NET_COLOR },
      { label: 'Taux par défaut (grille officielle)', value: formatPercent(pas.defaultRate), color: IMPOT_COLOR },
      { label: 'Prélevé ce mois', value: formatEuro(pas.detectedAmount), color: COTIS_COLOR },
    ]);
    write('Le taux par défaut est un repère : un taux personnalisé peut légitimement s’en écarter.', { size: 8.5, color: GREY });
  }

  const pos = salaryPosition(p);
  if (pos) {
    room(120);
    title('Positionnement salarial');
    const { d1, median, d9 } = NATIONAL;
    write(`Net mensuel à temps plein : ${formatEuro(pos.eqtpNet, 0)}${pos.adjustment ? ' (mois ramené à un temps plein complet)' : ''}.`);
    const min = Math.min(pos.eqtpNet, d1) * 0.82;
    const max = Math.max(pos.eqtpNet, d9) * 1.06;
    const at = (v: number) => MARGIN + ((v - min) / (max - min)) * WIDTH;
    y -= 38;
    const edges = [min, d1, median, d9, max];
    ['#d7dbd8', '#d3ecd8', '#8fce9d', '#288d3f'].forEach((c, i) =>
      box(at(edges[i]), y + 12, at(edges[i + 1]) - at(edges[i]) - 1.5, 11, hex(c)),
    );
    page.drawCircle({ x: at(pos.eqtpNet), y: y + 17.5, size: 8, color: INK, borderColor: rgb(1, 1, 1), borderWidth: 2.5 });
    const you = 'Vous';
    text(you, at(pos.eqtpNet) - bold.widthOfTextAtSize(you, 9) / 2, y + 30, 9, bold);
    // seuils : une étiquette sous chaque limite
    [
      [d1, '10 % gagnent moins'],
      [median, 'médiane'],
      [d9, 'top 10 %'],
    ].forEach(([v, label]) => {
      for (const [t, dy] of [[formatEuro(v as number, 0), 1], [label as string, -8]] as const) {
        const safe = pdfSafe(t);
        text(safe, at(v as number) - regular.widthOfTextAtSize(safe, 7.5) / 2, y + dy, 7.5, regular, GREY);
      }
    });
    y -= 14;
    write(`Données INSEE ${INSEE_YEAR}, salariés du privé, net avant impôt. Comparaison indicative, sans tenir compte du métier, de la région ni de l’âge.`, { size: 8.5, color: GREY });
  }

  if (!result.summary.periodCovered) {
    write('Ce bulletin n’est pas de l’année du barème : les taux n’ont pas été comparés.', {
      color: GREY,
    });
  }

  if (result.passed?.length) {
    title('Points vérifiés, conformes');
    for (const c of result.passed) write(`• ${c.title}`, { after: 0 });
  }

  if (review) {
    title('Comparaison avec vos documents (interprétation par IA, à confirmer)');
    for (const d of review.documents.filter((d) => d.truncated)) {
      write(`Document long (${SOURCE[d.kind]}) : seuls les passages repérés comme liés à la paie ont été comparés.`, { color: GREY });
    }
    if (review.status === 'unavailable') write('La comparaison n’a pas pu aboutir.');
    else if (review.observations.length === 0) write('Aucun point ne s’applique clairement à ce bulletin.');
    for (const o of review.observations) {
      room(50);
      write(`${VERDICT[o.verdict]} - ${o.topic}`, { font: bold, after: 0 });
      write(`Sur le bulletin : ${[o.bulletinLine, o.onPayslip].filter(Boolean).join(' · ')}`, { size: 9, after: 0 });
      if (o.expected) write(`Le texte prévoit : ${o.expected}`, { size: 9, after: 0 });
      write(`« ${o.quote} » (${SOURCE[o.source]}${o.reference ? `, ${o.reference}` : ''})`, { size: 8.5, color: GREY, after: 0 });
      write(o.explanation, { size: 9, after: 7 });
    }
  }

  if (p.contributions.length) {
    // d’un seul bloc quand il tient sur une page
    room(Math.min(70 + p.contributions.length * 13, A4[1] - 2 * MARGIN - 20));
    title('Détail des cotisations');
    const widths = [215, 70, 50, 60, 44, 60];
    row(['Cotisation', 'Base', 'Taux sal.', 'Salarié', 'Taux pat.', 'Employeur'], widths, bold);
    const euro = (v?: number) => (v == null ? '' : formatEuro(v));
    const rate = (v?: number) => (v == null ? '' : formatPercent(v));
    for (const c of p.contributions) {
      row(
        [
          c.label,
          euro(c.base?.value),
          rate(c.employee?.rate?.value),
          euro(c.employee?.amount?.value),
          rate(c.employer?.rate?.value),
          euro(c.employer?.amount?.value),
        ],
        widths,
      );
    }
  }

  y -= 12;
  write(
    'Analyse indicative, établie à partir d’une lecture automatique du bulletin et du barème légal. ' +
      'Elle peut comporter des erreurs et ne remplace pas votre gestionnaire de paie ou un expert-comptable.',
    { size: 8.5, color: GREY },
  );

  const pages = doc.getPages();
  pages.forEach((pg, i) =>
    pg.drawText(`PayLumo - page ${i + 1} / ${pages.length}`, { x: MARGIN, y: 24, size: 8, font: regular, color: GREY }),
  );
  return doc.save();
}
