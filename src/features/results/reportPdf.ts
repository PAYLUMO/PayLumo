/**
 * Rapport PDF d'une analyse, fabriqué dans le navigateur (rien n'est envoyé).
 * Il reprend les mêmes données que l'écran, sans refaire aucun calcul métier.
 */

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatEuro, formatPercent, formatSignedEuro } from '@shared/lib/money';
import type { StoredAnalysis } from '@shared/analysis/types';
import type { Severity } from '@shared/analysis/findings';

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
const SOURCE = { convention: 'convention collective', accord: 'accord d’entreprise' } as const;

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

  write('PayLumo', { size: 22, font: bold, color: GREEN, after: 0 });
  write('Rapport d’analyse de bulletin de paie', { size: 13, font: bold });
  write(analysis.label, { color: GREY, after: 0 });
  write(`Analyse du ${new Date(analysis.createdAt).toLocaleDateString('fr-FR')}`, { color: GREY });

  title('L’essentiel du mois');
  const figures: [string, number | undefined][] = [
    ['Salaire brut', p.gross.value || undefined],
    ['Net imposable', p.netImposable?.value],
    ['Net social', p.netSocial?.value],
    ['Prélèvement à la source', p.pas?.amount?.value],
    ['Net payé', p.netAPayer.value || undefined],
  ];
  for (const [label, value] of figures) {
    if (value != null) row([label, formatEuro(value)], [250, 100]);
  }

  if (!result.summary.periodCovered) {
    write('Ce bulletin n’est pas de l’année du barème : les taux n’ont pas été comparés.', {
      color: GREY,
    });
  }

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

  if (result.passed?.length) {
    title('Points vérifiés, conformes');
    for (const c of result.passed) write(`• ${c.title}`, { after: 0 });
  }

  if (review) {
    title('Comparaison avec vos documents (interprétation par IA, à confirmer)');
    for (const d of review.documents.filter((d) => d.truncated)) {
      write(`Document long (${SOURCE[d.kind]}) : seule sa première partie a été lue.`, { color: GREY });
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
