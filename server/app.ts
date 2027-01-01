/**
 * API PayLumo — analyse d'un bulletin de paie.
 *
 * App Hono partagée par le dev local (`server/dev.ts`) et Vercel (`api/*.ts`).
 *   POST /api/analyze   { code | payment, pdf, fileName, convention?, documents? } → StoredAnalysis
 *   GET  /api/payment-config · POST /api/payment-session · POST /api/payment-cancel
 *   `pdf` (le bulletin) est obligatoire ; `documents` : jusqu'à 5 textes
 *   (convention collective, accord d'entreprise, autre) déjà extraits côté navigateur.
 *
 * L'analyse est débloquée par un paiement réservé puis débité après succès (voir
 * `payment.ts`), ou, tant que le paiement réel n'est pas ouvert, par un code
 * d'accès (`PAYLUMO_ACCESS_CODE`).
 * Ne journalise ni ne stocke le contenu du PDF.
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { keyStatus, modelName } from './claude.js';
import { runAnalysis, runUpgrade, BusyError, TransientError, UnreadableError } from './analyze.js';
import { findConventionByLabel } from '../shared/data/conventions.js';
import { docBudget, type ReviewDocument } from '../shared/analysis/documentReview.js';
import type { DocSource } from '../shared/extraction.js';
import { parseDeclared } from '../shared/parsing/declared.js';
import { PRICE_CENTS, isOfferId } from '../shared/prices.js';
import {
  capturePayment,
  createCheckout,
  findHeldPayment, findUpgradable, markUpgraded,
  paymentConfig,
  releasePayment,
  type HeldPayment,
} from './payment.js';

const MAX_PDF_BYTES = (Number(process.env.MAX_PDF_MB) || 8) * 1024 * 1024;
const RATE_LIMIT_PER_HOUR = Number(process.env.RATE_LIMIT_PER_HOUR) || 30;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** Code d'accès attendu — comparé sans casse ni espaces. Lu à l'appel : .env est chargé après l'import. */
function codeOk(input: unknown): boolean {
  const expected = (process.env.PAYLUMO_ACCESS_CODE || 'ASSIATA').trim().toLowerCase();
  return typeof input === 'string' && input.trim().toLowerCase() === expected;
}

// Rate-limit : en mémoire (best-effort, se réinitialise au cold start).
// Prod : Vercel KV / Upstash.
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const since = now - 3_600_000;
  const arr = (hits.get(ip) ?? []).filter((t) => t > since);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > RATE_LIMIT_PER_HOUR;
}

function decodePdf(raw: unknown): { bytes: Buffer } | { error: string; status: 400 | 413 | 415 } {
  const b64 = typeof raw === 'string' ? raw.replace(/^data:[^;]*;base64,/, '') : '';
  if (!b64) return { error: 'missing_pdf', status: 400 };
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length === 0) return { error: 'empty', status: 400 };
  if (bytes.length > MAX_PDF_BYTES) return { error: 'too_large', status: 413 };
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return { error: 'not_pdf', status: 415 };
  return { bytes };
}

const DOC_KINDS = new Set<string>(['convention', 'accord', 'autre', 'delib2', 'delib3']);
const MIN_DOC_CHARS = 200;

/** Documents complémentaires : au plus un par type, texte déjà extrait côté navigateur. */
function parseDocuments(raw: unknown): ReviewDocument[] | { error: 'bad_documents' } {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > DOC_KINDS.size) return { error: 'bad_documents' };
  const seen = new Set<string>();
  const docs: ReviewDocument[] = [];
  for (const item of raw) {
    const d = item as { kind?: unknown; fileName?: unknown; text?: unknown; truncated?: unknown };
    if (typeof d.kind !== 'string' || !DOC_KINDS.has(d.kind) || seen.has(d.kind)) {
      return { error: 'bad_documents' };
    }
    if (typeof d.text !== 'string' || d.text.trim().length < MIN_DOC_CHARS) {
      return { error: 'bad_documents' };
    }
    seen.add(d.kind);
    docs.push({
      kind: d.kind as DocSource,
      fileName: typeof d.fileName === 'string' ? d.fileName.slice(0, 120) : 'document.pdf',
      text: d.text.slice(0, docBudget(raw.length)),
      truncated: d.truncated === true || d.text.length > docBudget(raw.length),
    });
  }
  return docs;
}

/** Paiements en cours d'analyse (évite qu'une réservation serve deux fois en même temps). */
const inProgress = new Set<string>();

const ipOf = (header: (name: string) => string | undefined) =>
  header('x-forwarded-for')?.split(',')[0]?.trim() || header('x-real-ip') || 'local';

const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: (origin) => (ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]),
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['content-type'],
  }),
);

app.get('/api/health', (c) => c.json({ ok: true, model: modelName, anthropicKey: keyStatus() }));

app.get('/api/payment-config', (c) => c.json(paymentConfig()));

app.post('/api/payment-session', async (c) => {
  if (!paymentConfig().enabled) return c.json({ error: 'payment_unavailable' }, 404);
  if (rateLimited(ipOf((n) => c.req.header(n)))) return c.json({ error: 'rate_limited' }, 429);
  const body = (await c.req.json().catch(() => null)) as { offer?: unknown; consent?: unknown } | null;
  const offer = body?.offer;
  if (!isOfferId(offer) && offer !== 'upgrade') return c.json({ error: 'bad_offer' }, 400);
  if (body?.consent !== true) return c.json({ error: 'consent_required' }, 400);
  try {
    if (offer === 'upgrade') {
      const from = (body as { from?: unknown }).from;
      if (!(await findUpgradable(from))) return c.json({ error: 'not_upgradable' }, 402);
      return c.json(await createCheckout(offer, from as string));
    }
    return c.json(await createCheckout(offer));
  } catch (err) {
    console.error('[paiement] ouverture:', err instanceof Error ? err.message : err);
    return c.json({ error: 'payment_unavailable' }, 502);
  }
});

app.post('/api/payment-cancel', async (c) => {
  if (!paymentConfig().enabled) return c.json({ error: 'payment_unavailable' }, 404);
  const body = (await c.req.json().catch(() => null)) as { id?: unknown } | null;
  const held = await findHeldPayment(body?.id).catch(() => null);
  if (held && !inProgress.has(held.intentId)) await releasePayment(held.intentId);
  return c.json({ ok: true });
});

app.post('/api/analyze', async (c) => {
  const ip = ipOf((n) => c.req.header(n));
  if (rateLimited(ip)) return c.json({ error: 'rate_limited' }, 429);

  let body: {
    code?: unknown;
    pdf?: unknown;
    fileName?: unknown;
    convention?: unknown;
    documents?: unknown;
    effectif?: unknown;
    regime?: unknown;
    secteur?: unknown;
    enfants?: unknown;
    payment?: unknown;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'bad_json' }, 400);
  }

  const payment = paymentConfig();
  const usesPayment = payment.enabled && body.payment != null;
  if (!payment.codeAccepted) {
    if (!usesPayment) return c.json({ error: 'payment_required' }, 402);
  } else if ((!usesPayment || payment.codeRequired) && !codeOk(body.code)) {
    return c.json({ error: 'bad_code' }, 401);
  }

  const decoded = decodePdf(body.pdf);
  if ('error' in decoded) return c.json({ error: decoded.error }, decoded.status);
  const { bytes } = decoded;
  // Le bulletin est obligatoire (vérifié ci-dessus) ; les documents sont facultatifs.
  const documents = parseDocuments(body.documents);
  if ('error' in documents) return c.json({ error: documents.error }, 400);
  const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 120) : 'bulletin.pdf';
  // On ne retient que les libellés connus du référentiel (pas de texte arbitraire).
  const conventionLabel =
    typeof body.convention === 'string' && findConventionByLabel(body.convention)
      ? body.convention
      : null;

  let held: HeldPayment | null = null;
  if (usesPayment) {
    try {
      held = await findHeldPayment(body.payment);
    } catch (err) {
      console.error('[paiement] vérification:', err instanceof Error ? err.message : err);
      return c.json({ error: 'retry' }, 502);
    }
    // un paiement de complément ne lance pas une analyse entière
    if (!held || held.offer === 'upgrade' || inProgress.has(held.intentId)) return c.json({ error: 'payment_invalid' }, 402);
    if (held.offer === 'essentiel' && documents.length > 0) return c.json({ error: 'payment_offer' }, 402);
    inProgress.add(held.intentId);
  }

  try {
    const analysis = await runAnalysis(bytes.toString('base64'), fileName, conventionLabel, documents, parseDeclared(body.effectif, body.regime, body.secteur, body.enfants));
    if (!held) return c.json(analysis);
    if (analysis.reader !== 'ai') {
      // lecture de secours, moins fiable : on ne fait pas payer
      await releasePayment(held.intentId);
      return c.json({ ...analysis, charged: 0 });
    }
    // le Complet sans comparaison aboutie est facturé au prix de l'Essentiel
    const compared = analysis.documentReview?.status === 'ok';
    const amount = held.offer === 'complet' && !compared ? PRICE_CENTS.essentiel : held.amount;
    try {
      await capturePayment(held.intentId, amount);
    } catch (err) {
      console.error('[paiement] débit:', err instanceof Error ? err.message : err);
      return c.json({ error: 'retry' }, 502);
    }
    // un Essentiel débité pourra être complété plus tard
    const receipt = amount === PRICE_CENTS.essentiel ? { receipt: body.payment as string } : {};
    return c.json({ ...analysis, ...receipt, charged: amount });
  } catch (err) {
    if (err instanceof BusyError) {
      console.error('[analyze] saturé:', err.message);
      return c.json({ error: 'busy' }, 503);
    }
    if (err instanceof TransientError) {
      console.error('[analyze] transitoire:', err.message);
      return c.json({ error: 'retry' }, 502);
    }
    if (err instanceof UnreadableError) {
      // échec définitif pour ce fichier : la réservation est annulée
      if (held) await releasePayment(held.intentId);
      return c.json({ error: 'unreadable' }, 422);
    }
    console.error('[analyze] inattendu:', err instanceof Error ? err.message : err);
    return c.json({ error: 'server_error' }, 500);
  } finally {
    if (held) inProgress.delete(held.intentId);
  }
});

app.post('/api/upgrade', async (c) => {
  if (rateLimited(ipOf((n) => c.req.header(n)))) return c.json({ error: 'rate_limited' }, 429);
  const body = (await c.req.json().catch(() => null)) as {
    code?: unknown;
    pdf?: unknown;
    documents?: unknown;
    secteur?: unknown;
    payment?: unknown;
  } | null;
  if (!body) return c.json({ error: 'bad_json' }, 400);

  const payment = paymentConfig();
  const usesPayment = payment.enabled && body.payment != null;
  if (!payment.codeAccepted) {
    if (!usesPayment) return c.json({ error: 'payment_required' }, 402);
  } else if ((!usesPayment || payment.codeRequired) && !codeOk(body.code)) {
    return c.json({ error: 'bad_code' }, 401);
  }
  const decoded = decodePdf(body.pdf);
  if ('error' in decoded) return c.json({ error: decoded.error }, decoded.status);
  const documents = parseDocuments(body.documents);
  if ('error' in documents || documents.length === 0) return c.json({ error: 'bad_documents' }, 400);

  let held: HeldPayment | null = null;
  if (usesPayment) {
    try {
      held = await findHeldPayment(body.payment);
    } catch (err) {
      console.error('[paiement] vérification:', err instanceof Error ? err.message : err);
      return c.json({ error: 'retry' }, 502);
    }
    if (!held || held.offer !== 'upgrade' || inProgress.has(held.intentId)) {
      return c.json({ error: 'payment_invalid' }, 402);
    }
    inProgress.add(held.intentId);
  }

  try {
    const review = await runUpgrade(decoded.bytes.toString('base64'), documents, body.secteur === 'public');
    if (!held) return c.json({ documentReview: review });
    if (review.status !== 'ok') {
      // comparaison non aboutie : rien n'est débité
      await releasePayment(held.intentId);
      return c.json({ documentReview: review, charged: 0 });
    }
    try {
      await capturePayment(held.intentId, held.amount);
    } catch (err) {
      console.error('[paiement] débit:', err instanceof Error ? err.message : err);
      return c.json({ error: 'retry' }, 502);
    }
    if (held.from) {
      const origin = await findUpgradable(held.from).catch(() => null);
      if (origin) await markUpgraded(origin);
    }
    return c.json({ documentReview: review, charged: held.amount });
  } finally {
    if (held) inProgress.delete(held.intentId);
  }
});

export default app;
