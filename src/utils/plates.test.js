import { describe, it, expect } from 'vitest';
import { DEFAULT_PLATES, platesPerSide } from './plates';

// Dischi attivi all'inizio e bilanciere olimpico, ognuno nella sua unità
const KG = DEFAULT_PLATES.kg;
const LB = DEFAULT_PLATES.lb;
const KG_WITH_25 = [25, ...KG];

describe('platesPerSide: calcolo dei dischi per lato', () => {
  // [peso totale, bilanciere, dischi attivi, dischi per lato dal più grande, quanto manca al peso scritto]
  const CASES = [
    // kg, olimpico da 20
    [100, 20, KG, [20, 20], 0],
    [60, 20, KG, [20], 0],
    [62.5, 20, KG, [20, 1.25], 0],
    [102.5, 20, KG, [20, 20, 1.25], 0],
    [85, 20, KG, [20, 10, 2.5], 0],
    [140, 20, KG, [20, 20, 20], 0],
    [27.5, 20, KG, [2.5, 1.25], 0],
    // kg non componibili: il più vicino sotto e quanto manca
    [61, 20, KG, [20], 1],
    [62, 20, KG, [20], 2],
    [60.3, 20, KG, [20], 0.3],
    [62.6, 20, KG, [20, 1.25], 0.1],
    [20.5, 20, KG, [], 0.5],
    // lb, olimpico da 45
    [135, 45, LB, [45], 0],
    [225, 45, LB, [45, 45], 0],
    [185, 45, LB, [45, 25], 0],
    [100, 45, LB, [25, 2.5], 0],
    [137.5, 45, LB, [45], 2.5],
    [47, 45, LB, [], 2],
    // senza bilanciere (0): i dischi sono tutto il peso
    [50, 0, KG_WITH_25, [25], 0],
    [2.5, 0, KG, [1.25], 0],
    [0.5, 0, KG, [], 0.5],
    // altri bilancieri
    [40, 10, KG, [15], 0],
    [60, 25, KG, [15, 2.5], 0],
  ];

  it.each(CASES)('%s con bilanciere da %s: per lato %j, manca %s', (weight, bar, plates, perSide, missing) => {
    const result = platesPerSide(weight, bar, plates);
    expect(result.plates).toEqual(perSide);
    expect(result.missing).toBe(missing);
  });

  it('peso uguale al bilanciere: solo bilanciere', () => {
    expect(platesPerSide(20, 20, KG)).toEqual({ status: 'bar_only', plates: [], missing: 0 });
    expect(platesPerSide(45, 45, LB)).toEqual({ status: 'bar_only', plates: [], missing: 0 });
  });

  it('peso sotto il bilanciere: meno del bilanciere', () => {
    expect(platesPerSide(15, 20, KG)).toEqual({ status: 'below_bar', plates: [], missing: 0 });
    expect(platesPerSide(0, 20, KG).status).toBe('below_bar');
  });

  it('con i dischi in uso lo stato è «plates»', () => {
    expect(platesPerSide(60, 20, KG).status).toBe('plates');
    expect(platesPerSide(61, 20, KG).status).toBe('plates');
  });

  it('un peso che non si carica nemmeno col disco più piccolo resta «solo bilanciere» e dice quanto manca', () => {
    expect(platesPerSide(21, 20, KG)).toEqual({ status: 'bar_only', plates: [], missing: 1 });
  });

  it('senza dischi attivi non si carica nulla', () => {
    expect(platesPerSide(60, 20, [])).toEqual({ status: 'bar_only', plates: [], missing: 40 });
  });

  it('bilanciere a 0 e peso 0: solo bilanciere', () => {
    expect(platesPerSide(0, 0, KG)).toEqual({ status: 'bar_only', plates: [], missing: 0 });
  });

  it('il totale più alto che non supera il peso, anche quando il disco più grande non basta: 2 e 1,25 per 2,5 kg per lato', () => {
    // Prendere sempre il disco più grande che entra darebbe 2 e «manca 1 kg»
    expect(platesPerSide(25, 20, [2, 1.25])).toEqual({ status: 'plates', plates: [1.25, 1.25], missing: 0 });
    expect(platesPerSide(26.5, 20, [2, 1.25])).toEqual({ status: 'plates', plates: [2, 1.25], missing: 0 });
  });

  it('a parità di totale vincono i dischi più grandi', () => {
    expect(platesPerSide(30, 20, [5, 2.5]).plates).toEqual([5]);
    expect(platesPerSide(80, 20, [20, 10]).plates).toEqual([20, 10]);
    expect(platesPerSide(26.5, 20, [2, 1.25, 1]).plates).toEqual([2, 1.25]);
  });

  it('i dischi attivi si usano in qualunque ordine arrivino', () => {
    expect(platesPerSide(100, 20, [1.25, 20, 5]).plates).toEqual([20, 20]);
  });

  it('un disco spento non si usa', () => {
    expect(platesPerSide(100, 20, [15, 10, 5]).plates).toEqual([15, 15, 10]);
  });

  it('un peso che non è un numero non ha risultato', () => {
    expect(platesPerSide(NaN, 20, KG)).toBeNull();
    expect(platesPerSide(null, 20, KG)).toBeNull();
  });
});
