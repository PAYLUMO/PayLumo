import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const runAnalysis = vi.fn();
const runUpgrade = vi.fn();
class UnreadableError extends Error {}
class TransientError extends Error {}
class BusyError extends Error {}
vi.mock('../../server/analyze.js', () => ({ runAnalysis, runUpgrade, UnreadableError, TransientError, BusyError }));

const { default: app } = await import('../../server/app.js');
const { setStripeForTests, paymentConfig } = await import('../../server/payment.js');

const PDF_B64 = Buffer.from('%PDF-1.4\nfake').toString('base64');
const SESSION = 'cs_test_1234567890abcdef';
const DOC = { kind: 'convention', fileName: 'c.pdf', text: 'x'.repeat(300) };

const capture = vi.fn();
const cancel = vi.fn();
const create = vi.fn();
let session: { metadata: { offer: string }; payment_intent: Record<string, unknown> };

const held = (offer: 'essentiel' | 'complet', status = 'requires_capture') => ({
  metadata: { offer },
  payment_intent: { id: 'pi_1', status, amount_capturable: offer === 'complet' ? 499 : 199 },
});

const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const analyze = (extra: Record<string, unknown> = {}) =>
  post('/api/analyze', { pdf: PDF_B64, payment: SESSION, ...extra });

beforeEach(() => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x');
  vi.stubEnv('STRIPE_PUBLISHABLE_KEY', 'pk_test_x');
  vi.stubEnv('VERCEL_ENV', '');
  vi.stubEnv('PAYLUMO_ACCESS_CODE', 'code-de-test');
  for (const f of [runAnalysis, capture, cancel, create]) f.mockReset();
  runAnalysis.mockResolvedValue({ id: 'a', reader: 'ai' });
  session = held('essentiel');
  setStripeForTests({
    checkout: { sessions: { retrieve: async () => session, create } },
    paymentIntents: { capture, cancel },
  });
});
afterEach(() => vi.unstubAllEnvs());

describe('paiement : débit seulement après une analyse réussie', () => {
  it('réussite : débité une fois, au prix de l’offre', async () => {
    const res = await analyze();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ charged: 199 });
    expect(capture).toHaveBeenCalledWith('pi_1', { amount_to_capture: 199 });
  });

  it('bulletin illisible : rien débité, réservation annulée', async () => {
    runAnalysis.mockRejectedValue(new UnreadableError('x'));
    expect((await analyze()).status).toBe(422);
    expect(capture).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledWith('pi_1');
  });

  it('service saturé : rien débité, réservation gardée pour le nouvel essai', async () => {
    runAnalysis.mockRejectedValue(new BusyError('x'));
    expect((await analyze()).status).toBe(503);
    expect(capture).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    runAnalysis.mockResolvedValue({ id: 'a', reader: 'ai' });
    expect((await analyze()).status).toBe(200);
  });

  it('lecture de secours : résultat rendu, rien débité', async () => {
    runAnalysis.mockResolvedValue({ id: 'a', reader: 'local' });
    expect(await (await analyze()).json()).toMatchObject({ charged: 0 });
    expect(capture).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });

  it('Complet : 4,99 € si la comparaison aboutit, 1,99 € sinon', async () => {
    session = held('complet');
    runAnalysis.mockResolvedValue({ id: 'a', reader: 'ai', documentReview: { status: 'ok' } });
    expect(await (await analyze({ documents: [DOC] })).json()).toMatchObject({ charged: 499 });
    runAnalysis.mockResolvedValue({ id: 'a', reader: 'ai', documentReview: { status: 'unavailable' } });
    expect(await (await analyze({ documents: [DOC] })).json()).toMatchObject({ charged: 199 });
  });

  it('paiement déjà débité ou inconnu : refusé sans lancer l’analyse', async () => {
    session = held('essentiel', 'succeeded');
    expect((await analyze()).status).toBe(402);
    expect((await analyze({ payment: 'nimporte' })).status).toBe(402);
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it('un Essentiel ne donne pas droit à la comparaison de documents', async () => {
    expect((await analyze({ documents: [DOC] })).status).toBe(402);
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it('la même réservation ne sert pas deux fois en parallèle', async () => {
    let finish!: (v: unknown) => void;
    runAnalysis.mockReturnValue(new Promise((r) => (finish = r)));
    const first = analyze();
    await vi.waitFor(() => expect(runAnalysis).toHaveBeenCalledTimes(1));
    expect((await analyze()).status).toBe(402);
    finish({ id: 'a', reader: 'ai' });
    expect((await first).status).toBe(200);
  });
});

describe('paiement : garde-fous', () => {
  it('clés de test sur le site en production : le code d’accès reste exigé', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    expect((await analyze()).status).toBe(401);
    expect((await analyze({ code: 'code-de-test' })).status).toBe(200);
  });

  it('clés réelles : le paiement suffit', () => {
    const env = { STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_PUBLISHABLE_KEY: 'pk_live_x', VERCEL_ENV: 'production' };
    expect(paymentConfig(env)).toMatchObject({ enabled: true, test: false, codeRequired: false, codeAccepted: false });
  });

  it('clés réelles : le code d’accès n’ouvre plus rien, même correct', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_x');
    const res = await post('/api/analyze', { pdf: PDF_B64, code: 'code-de-test' });
    expect(res.status).toBe(402);
    expect(runAnalysis).not.toHaveBeenCalled();
    // configuration réelle incomplète : on ne rouvre pas l'accès par code
    vi.stubEnv('STRIPE_PUBLISHABLE_KEY', '');
    expect((await post('/api/analyze', { pdf: PDF_B64, code: 'code-de-test' })).status).toBe(402);
    expect(runAnalysis).not.toHaveBeenCalled();
  });

  it('pas de paiement ouvert sans la case cochée', async () => {
    expect((await post('/api/payment-session', { offer: 'essentiel' })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('sans clés : pas de paiement, le code reste la seule entrée', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    expect((await analyze()).status).toBe(401);
    expect((await post('/api/payment-session', { offer: 'essentiel' })).status).toBe(404);
  });

  it('le montant vient du serveur, et la somme est seulement réservée', async () => {
    create.mockResolvedValue({ id: SESSION, client_secret: 'secret' });
    const res = await post('/api/payment-session', { offer: 'complet', amount: 1, consent: true });
    expect(res.status).toBe(200);
    const params = create.mock.calls[0][0];
    expect(params.line_items[0].price_data.unit_amount).toBe(499);
    expect(params.payment_intent_data.capture_method).toBe('manual');
  });
});

describe('passage au Complet après un Essentiel', () => {
  const FIRST = 'cs_test_premier1234567890';
  const update = vi.fn();
  const paid = (extra: Record<string, unknown> = {}) => ({
    metadata: { offer: 'essentiel' },
    payment_intent: { id: 'pi_1', status: 'succeeded', amount_received: 199, metadata: {}, ...extra },
  });
  const upgradeHeld = {
    metadata: { offer: 'upgrade', from: FIRST },
    payment_intent: { id: 'pi_2', status: 'requires_capture', amount_capturable: 300 },
  };
  let origin: ReturnType<typeof paid>;

  beforeEach(() => {
    origin = paid();
    update.mockReset();
    runUpgrade.mockReset().mockResolvedValue({ status: 'ok' });
    create.mockResolvedValue({ id: SESSION, client_secret: 's' });
    setStripeForTests({
      checkout: { sessions: { retrieve: async (id: string) => (id === FIRST ? origin : upgradeHeld), create } },
      paymentIntents: { capture, cancel, update },
    });
  });
  const open = (from = FIRST) => post('/api/payment-session', { offer: 'upgrade', consent: true, from });
  const upgrade = (extra: Record<string, unknown> = {}) =>
    post('/api/upgrade', { pdf: PDF_B64, payment: SESSION, documents: [DOC], ...extra });

  it('le paiement de l’écart ne s’ouvre que pour un Essentiel débité et pas déjà complété', async () => {
    expect((await open()).status).toBe(200);
    expect(create.mock.calls[0][0].line_items[0].price_data.unit_amount).toBe(300);
    origin = paid({ metadata: { upgraded: 'oui' } });
    expect((await open()).status).toBe(402);
    origin = paid({ status: 'requires_capture' });
    expect((await open()).status).toBe(402);
  });

  it('comparaison réussie : 3 € débités et l’analyse marquée comme complétée', async () => {
    expect(await (await upgrade()).json()).toMatchObject({ charged: 300 });
    expect(capture).toHaveBeenCalledWith('pi_2', { amount_to_capture: 300 });
    expect(update).toHaveBeenCalledWith('pi_1', { metadata: { upgraded: 'oui' } });
  });

  it('comparaison non aboutie : rien débité', async () => {
    runUpgrade.mockResolvedValue({ status: 'unavailable' });
    expect(await (await upgrade()).json()).toMatchObject({ charged: 0 });
    expect(capture).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledWith('pi_2');
  });

  it('sans document, ou avec le paiement pour une analyse entière : refusé', async () => {
    expect((await upgrade({ documents: [] })).status).toBe(400);
    expect((await analyze()).status).toBe(402);
    expect(runAnalysis).not.toHaveBeenCalled();
  });
});
