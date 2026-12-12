// La differenza col peso dell'ultima volta, una sola per la riga del peso suggerito e per quella dei dischi.
import { describe, it, expect, beforeEach } from 'vitest';
import { suggestionDifference } from './suggestionWords';
import i18n from '../../i18n';

const NB = ' ';

beforeEach(async () => { await i18n.changeLanguage('it'); });

describe('suggestionDifference', () => {
  it('sale: segno più e virgola italiana', () => {
    expect(suggestionDifference({ suggestedKg: 100, lastKg: 97.5 }, 'kg')).toBe(`+2,5${NB}kg`);
  });

  it('scende: il segno meno vero (U+2212), non il trattino', () => {
    expect(suggestionDifference({ suggestedKg: 100, lastKg: 110 }, 'kg')).toBe(`−10${NB}kg`);
  });

  it('in libbre la differenza è fra i pesi mostrati (al quarto di libbra)', () => {
    expect(suggestionDifference({ suggestedKg: 102.06, lastKg: 99.79 }, 'lb')).toBe(`+5${NB}lb`);
  });

  it('in inglese il punto decimale', async () => {
    await i18n.changeLanguage('en');
    expect(suggestionDifference({ suggestedKg: 100, lastKg: 97.5 }, 'kg')).toBe(`+2.5${NB}kg`);
  });
});
