import { describe, it, expect, vi } from 'vitest';
import { QUEUE_DELAYS, waitInLine } from '@/features/import/waitInLine';
import type { AnalyzeOutcome } from '@/features/import/requestAnalysis';

const busy: AnalyzeOutcome = { kind: 'busy', message: 'occupé' };
const failed: AnalyzeOutcome = { kind: 'error', message: 'panne' };
const opts = { onWait: () => {}, cancelled: () => false, sleep: async () => {} };

describe('file d’attente', () => {
  it('relance tant que le service est saturé', async () => {
    const attempt = vi.fn().mockResolvedValueOnce(busy).mockResolvedValueOnce(busy).mockResolvedValue(failed);
    expect(await waitInLine(attempt, opts)).toEqual(failed);
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it('une autre erreur n’est jamais relancée', async () => {
    const attempt = vi.fn().mockResolvedValue(failed);
    await waitInLine(attempt, opts);
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('abandonne après un nombre d’essais limité', async () => {
    const attempt = vi.fn().mockResolvedValue(busy);
    expect((await waitInLine(attempt, opts)).kind).toBe('busy');
    expect(attempt).toHaveBeenCalledTimes(QUEUE_DELAYS.length + 1);
  });

  it('quitter la file arrête les appels', async () => {
    const attempt = vi.fn().mockResolvedValue(busy);
    await waitInLine(attempt, { ...opts, cancelled: () => true });
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
