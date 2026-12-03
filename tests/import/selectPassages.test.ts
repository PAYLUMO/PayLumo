import { describe, it, expect } from 'vitest';
import { bulletinTerms, selectPassages, type DocLine } from '@/features/import/selectPassages';

/** convention fictive de 500 pages : remplissage, avec des règles cachées loin. */
function convention(): DocLine[] {
  const lines: DocLine[] = [];
  for (let page = 1; page <= 500; page++) {
    lines.push({ page, text: `Article ${page} - Dispositions générales` });
    for (let i = 0; i < 20; i++) {
      lines.push({ page, text: 'Les parties signataires conviennent de se réunir pour examiner la situation de la branche.' });
    }
    if (page === 212) lines.push({ page, text: 'Prime d’ancienneté : 3 % du salaire minimum après trois ans.' });
    if (page === 377) lines.push({ page, text: 'Heures supplémentaires : majoration de 25 % pour les huit premières.' });
    if (page === 468) lines.push({ page, text: 'Une allocation de scaphandrier de 12 euros est versée par plongée.' });
  }
  return lines;
}

describe('sélection des passages d’un document long', () => {
  const MAX = 150_000; // petite limite : force la sélection

  it('retrouve les règles de paie cachées loin dans le document, dans la limite', () => {
    const r = selectPassages(convention(), MAX);
    expect(r.excerpts).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(MAX);
    expect(r.text).toContain('Prime d’ancienneté : 3 %');
    expect(r.text).toContain('majoration de 25 %');
    expect(r.text).toContain('[page 212]');
    expect(r.text.indexOf('ancienneté')).toBeLessThan(r.text.indexOf('majoration de 25'));
  });

  it('une ligne du bulletin fait remonter son passage', () => {
    const terms = bulletinTerms(['Allocation scaphandrier 1,00 12,00', 'Jean Dupontel']);
    expect(terms).toContain('scaphandrier');
    expect(terms).not.toContain('dupontel');
    expect(selectPassages(convention(), MAX, terms).text).toContain('scaphandrier de 12 euros');
    expect(selectPassages(convention(), MAX).text).not.toContain('scaphandrier de 12 euros');
  });

  it('un document court est envoyé en entier', () => {
    const r = selectPassages([{ page: 1, text: 'Accord court.' }], MAX);
    expect(r).toEqual({ text: '[page 1]\nAccord court.\n', excerpts: false });
  });
});
