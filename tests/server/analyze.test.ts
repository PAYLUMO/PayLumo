import { describe, it, expect, vi, beforeEach } from 'vitest';

// --- mocks (hoisted) ---
const runAnalysis = vi.fn();

class UnreadableError extends Error {}
class TransientError extends Error {}
class BusyError extends Error {}

vi.mock('../../server/analyze.js', () => ({ runAnalysis, UnreadableError, TransientError, BusyError }));

const { default: app } = await import('../../server/app.js');
const { MAX_DOC_CHARS } = await import('../../shared/analysis/documentReview.js');

const PDF_B64 = Buffer.from('%PDF-1.4\nfake').toString('base64');
const CODE = 'ASSIATA';

function analyze(body: unknown) {
  return app.request('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  runAnalysis.mockReset();
});

describe('GET /api/health', () => {
  it('signale l’état de la clé Anthropic sans jamais l’exposer', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(['missing', 'malformed', 'ok']).toContain(body.anthropicKey);
    expect(JSON.stringify(body)).not.toMatch(/sk-ant/);
  });
});

describe('POST /api/analyze', () => {
  it('code absent → 401, analyse non lancée', async () => {
    const res = await analyze({ pdf: PDF_B64 });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'bad_code' });
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it('mauvais code → 401', async () => {
    const res = await analyze({ code: 'nope', pdf: PDF_B64 });
    expect(res.status).toBe(401);
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it('code accepté insensible à la casse et aux espaces', async () => {
    runAnalysis.mockResolvedValue({ id: 'a_x' });
    const res = await analyze({ code: '  aSsIaTa ', pdf: PDF_B64 });
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe('a_x');
  });

  it('code OK + lecture OK → 200 + analyse', async () => {
    runAnalysis.mockResolvedValue({ id: 'a_x', result: { summary: { canAnalyze: true } } });
    const res = await analyze({ code: CODE, pdf: PDF_B64 });
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe('a_x');
  });

  it('bulletin illisible → 422 unreadable', async () => {
    runAnalysis.mockRejectedValue(new UnreadableError('scan'));
    const res = await analyze({ code: CODE, pdf: PDF_B64 });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'unreadable' });
  });

  it('panne transitoire → 502 retry', async () => {
    runAnalysis.mockRejectedValue(new TransientError('claude 529'));
    const res = await analyze({ code: CODE, pdf: PDF_B64 });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'retry' });
  });

  it('service saturé → 503 busy (le navigateur patientera)', async () => {
    runAnalysis.mockRejectedValue(new BusyError('529'));
    const res = await analyze({ code: CODE, pdf: PDF_B64 });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'busy' });
  });

  it('PDF non fourni → 400', async () => {
    const res = await analyze({ code: CODE });
    expect(res.status).toBe(400);
  });

  it('octets non-PDF → 415', async () => {
    const res = await analyze({ code: CODE, pdf: Buffer.from('hello').toString('base64') });
    expect(res.status).toBe(415);
  });
});

describe('POST /api/analyze — documents complémentaires', () => {
  const TEXT = 'Article 3 — prime d’ancienneté égale à 3 % du minimum conventionnel. '.repeat(10);
  const doc = (kind: string, text = TEXT) => ({ kind, fileName: `${kind}.pdf`, text });

  it('bulletin seul : analyse de base, aucun document transmis', async () => {
    runAnalysis.mockResolvedValue({ id: 'a_x' });
    const res = await analyze({ code: CODE, pdf: PDF_B64 });
    expect(res.status).toBe(200);
    expect(runAnalysis.mock.calls[0][3]).toEqual([]);
  });

  it('bulletin + convention + accord : les deux textes sont transmis à l’analyse', async () => {
    runAnalysis.mockResolvedValue({ id: 'a_x' });
    const res = await analyze({ code: CODE, pdf: PDF_B64, documents: [doc('convention'), doc('accord')] });
    expect(res.status).toBe(200);
    const passed = runAnalysis.mock.calls[0][3];
    expect(passed.map((d: { kind: string }) => d.kind)).toEqual(['convention', 'accord']);
    expect(passed[0].truncated).toBe(false);
  });

  it('mise en cache des documents : seulement si demandée (pack)', async () => {
    runAnalysis.mockResolvedValue({ id: 'a_x' });
    await analyze({ code: CODE, pdf: PDF_B64, documents: [doc('convention')] });
    await analyze({ code: CODE, pdf: PDF_B64, documents: [doc('convention')], cacheDocuments: true });
    await analyze({ code: CODE, pdf: PDF_B64, documents: [doc('convention')], cacheDocuments: 'oui' });
    expect(runAnalysis.mock.calls.map((c) => c[4].cacheDocuments)).toEqual([false, true, false]);
  });

  it('documents sans bulletin → 400, analyse non lancée', async () => {
    const res = await analyze({ code: CODE, documents: [doc('convention')] });
    expect(res.status).toBe(400);
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it.each([
    ['plus de 2 documents', [doc('convention'), doc('accord'), doc('convention')]],
    ['même type deux fois', [doc('convention'), doc('convention')]],
    ['type inconnu', [doc('contrat')]],
    ['texte trop court (PDF scanné)', [doc('convention', 'vide')]],
    ['pas un tableau', { kind: 'convention' }],
  ])('%s → 400 bad_documents', async (_label, documents) => {
    const res = await analyze({ code: CODE, pdf: PDF_B64, documents });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad_documents' });
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it('texte au-delà du plafond de lecture : tronqué et signalé', async () => {
    runAnalysis.mockResolvedValue({ id: 'a_x' });
    const huge = 'x'.repeat(MAX_DOC_CHARS + 5000);
    await analyze({ code: CODE, pdf: PDF_B64, documents: [doc('accord', huge)] });
    const passed = runAnalysis.mock.calls[0][3];
    expect(passed[0].text).toHaveLength(MAX_DOC_CHARS);
    expect(passed[0].truncated).toBe(true);
  });
});
