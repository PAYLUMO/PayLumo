import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';
import { buildReportPdf, pdfSafe } from '@/features/results/reportPdf';

describe('rapport PDF', () => {
  it('remplace les caractères que le PDF ne sait pas écrire', () => {
    expect(pdfSafe('1 823,03 € → 13ᵉ mois ≈ ✓')).toBe('1 823,03 € -> 13e mois ~ ?');
  });

  it('se fabrique à partir d’une analyse, sur plusieurs pages si nécessaire', async () => {
    const raw = RawExtraction.parse(
      JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8')),
    );
    raw.contributions = [...raw.contributions, ...raw.contributions, ...raw.contributions];
    const payslip = payslipFromRaw(raw);
    const bytes = await buildReportPdf({
      id: 'x', createdAt: 0, fileName: 'x.pdf', label: 'Juin 2026 · ACME', reader: 'ai',
      payslip, result: analyzePayslip(payslip),
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });
});
