// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestAnalysis } from '../../src/features/import/requestAnalysis';

const pdf = (size = 10) => new File([new Uint8Array(size)], 'bulletin.pdf', { type: 'application/pdf' });

/** Le serveur répond `body` (chaîne brute : pas forcément du JSON). */
function answer(status: number, body: string) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
}

afterEach(() => vi.unstubAllGlobals());

describe('requestAnalysis — réponses du serveur', () => {
  it('une réponse 200 tronquée propose de réessayer au lieu de planter', async () => {
    answer(200, '{"id":"a_1",');
    expect((await requestAnalysis('code', pdf())).kind).toBe('retry');
  });

  it.each([502, 503, 504])('erreur d’hébergeur %i sans JSON : réessayer', async (status) => {
    answer(status, '<html>timeout</html>');
    expect((await requestAnalysis('code', pdf())).kind).toBe('retry');
  });

  it('413 de l’hébergeur : on parle de la taille', async () => {
    answer(413, 'Request Entity Too Large');
    const out = await requestAnalysis('code', pdf());
    expect(out).toMatchObject({ kind: 'error', message: expect.stringContaining('volumineux') });
  });

  it('les codes d’erreur connus gardent leur sens', async () => {
    answer(503, '{"error":"busy"}');
    expect((await requestAnalysis('code', pdf())).kind).toBe('busy');
    answer(401, '{"error":"bad_code"}');
    expect((await requestAnalysis('code', pdf())).kind).toBe('bad_code');
    answer(422, '{"error":"unreadable"}');
    expect((await requestAnalysis('code', pdf())).kind).toBe('unreadable');
  });

  it('bulletin trop gros sans document : rien n’est envoyé et le message ne parle pas de documents', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const out = await requestAnalysis('code', pdf(3_300_000));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(out).toMatchObject({ kind: 'error' });
    expect(out.kind === 'error' && out.message).not.toContain('document');
  });
});
