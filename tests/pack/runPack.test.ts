import { describe, it, expect, vi } from 'vitest';
import { runPack, type PackItem, type PackDeps } from '@/features/pack/runPack';
import type { AnalyzeOutcome } from '@/features/import/requestAnalysis';
import type { StoredAnalysis } from '@shared/analysis/types';

const file = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' });
const items = (n: number): PackItem[] =>
  Array.from({ length: n }, (_, i) => ({ key: `k${i}`, file: file(`b${i}.pdf`), status: { s: 'waiting' } }));

const ok = (id: string): AnalyzeOutcome => ({ kind: 'ok', analysis: { id } as StoredAnalysis });
const fail = (kind: 'retry' | 'error' | 'unreadable' | 'bad_code'): AnalyzeOutcome => ({ kind, message: kind });

function deps(outcomes: AnalyzeOutcome[]): PackDeps & { analyze: ReturnType<typeof vi.fn> } {
  const analyze = vi.fn();
  for (const o of outcomes) analyze.mockResolvedValueOnce(o);
  return { analyze, redact: async (f) => f, save: vi.fn(async () => {}) };
}

const states = (list: PackItem[]) => list.map((i) => i.status.s);

describe('runPack', () => {
  it('analyse chaque bulletin, dans l’ordre, et les enregistre', async () => {
    const d = deps([ok('a'), ok('b'), ok('c')]);
    const r = await runPack(items(3), d, () => {});
    expect(states(r.items)).toEqual(['done', 'done', 'done']);
    expect(r.stopped).toBeNull();
    expect(d.save).toHaveBeenCalledTimes(3);
  });

  it('panne du service : s’arrête après 2 échecs de suite, sans lancer les autres', async () => {
    const d = deps([fail('retry'), fail('retry')]);
    const r = await runPack(items(12), d, () => {});
    expect(d.analyze).toHaveBeenCalledTimes(2);
    expect(r.stopped?.reason).toBe('service');
    expect(states(r.items).filter((s) => s === 'waiting')).toHaveLength(10);
  });

  it('un échec isolé n’arrête pas le pack, et le compteur repart après une réussite', async () => {
    const d = deps([fail('retry'), ok('a'), fail('error'), ok('b')]);
    const r = await runPack(items(4), d, () => {});
    expect(d.analyze).toHaveBeenCalledTimes(4);
    expect(r.stopped).toBeNull();
    expect(states(r.items)).toEqual(['failed', 'done', 'failed', 'done']);
  });

  it('des bulletins illisibles ne sont pas pris pour une panne', async () => {
    const d = deps([fail('unreadable'), fail('unreadable'), fail('unreadable'), ok('a')]);
    const r = await runPack(items(4), d, () => {});
    expect(d.analyze).toHaveBeenCalledTimes(4);
    expect(r.stopped).toBeNull();
  });

  it('code d’accès refusé : arrêt immédiat', async () => {
    const d = deps([fail('bad_code')]);
    const r = await runPack(items(5), d, () => {});
    expect(d.analyze).toHaveBeenCalledTimes(1);
    expect(r.stopped?.reason).toBe('bad_code');
  });

  it('reprise : un bulletin déjà réussi n’est jamais relancé', async () => {
    const list = items(3);
    list[0].status = { s: 'done', analysisId: 'a' };
    list[1].status = { s: 'failed', message: 'x' };
    const d = deps([ok('b'), ok('c')]);
    const r = await runPack(list, d, () => {});
    expect(d.analyze).toHaveBeenCalledTimes(2);
    expect(states(r.items)).toEqual(['done', 'done', 'done']);
  });

  it('envoie la version masquée ; si le masquage échoue, l’original', async () => {
    const masked = file('masque.pdf');
    const d = deps([ok('a'), ok('b')]);
    let first = true;
    d.redact = async () => {
      if (first) {
        first = false;
        return masked;
      }
      throw new Error('canvas');
    };
    await runPack(items(2), d, () => {});
    expect(d.analyze.mock.calls[0][0]).toBe(masked);
    expect((d.analyze.mock.calls[1][0] as File).name).toBe('b1.pdf');
  });
});
