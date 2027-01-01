import type { Payslip } from '../parsing/model.js';
import type { AnalysisResult } from './findings.js';
import type { DocumentReviewResult } from './documentReview.js';

/** Une analyse complète, telle que stockée localement (IndexedDB). */
export interface StoredAnalysis {
  id: string;
  createdAt: number;
  fileName: string;
  /** ex. « Juin 2026 · ACME TECH SARL » */
  label: string;
  /** mode de lecture du PDF ayant produit l'analyse. */
  reader: 'local' | 'ai';
  payslip: Payslip;
  result: AnalysisResult;
  /** relecture avec convention collective / accord d'entreprise ; absente si aucun document joint. */
  documentReview?: DocumentReviewResult;
  /** paiement Essentiel de cette analyse : ouvre le passage au Complet au prix de l'écart. */
  receipt?: string;
}
