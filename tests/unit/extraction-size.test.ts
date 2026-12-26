import { describe, expect, it } from 'vitest';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { RawExtraction } from '../../shared/extraction';

/**
 * L'API refuse un schéma trop gros : chaque analyse échoue alors (vécu du
 * 28/11 au 26/12/2026). Mesuré le 26/12 : 3969 caractères acceptés, 4173
 * refusés. Avant de relever ce seuil, faire un appel réel.
 */
describe('taille du schéma de lecture envoyé à l’API', () => {
  it('reste sous la taille acceptée', () => {
    expect(JSON.stringify(zodOutputFormat(RawExtraction).schema).length).toBeLessThanOrEqual(3969);
  });
});
