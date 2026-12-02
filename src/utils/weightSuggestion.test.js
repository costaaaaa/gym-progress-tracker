import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { suggestSets, doneWeightInBlock } from './weightSuggestion';

// La regola è pura e si carica da sola: se nel suo grafo di import entra i18n (per esempio via plannedSets.js) il modulo fallisce
vi.mock('../i18n', () => { throw new Error('la regola del peso suggerito non deve caricare i18n'); });

// I casi stanno in tests/fixtures/suggestion_cases.json, gli stessi dell'altro client (copia identica): qui si eseguono tutti.
const FIXTURE_PATH = 'tests/fixtures/suggestion_cases.json'; // relativo alla radice del repo (cwd di vitest)
const { cases } = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

const toFixtureShape = (suggestion) => (suggestion === null
  ? null
  : { type: suggestion.type, suggested_kg: suggestion.suggestedKg, last_kg: suggestion.lastKg, ...(suggestion.fewerSets ? { fewer_sets: true } : {}) });

describe('suggestSets: casi condivisi (#148)', () => {
  it('il file ha i casi', () => {
    expect(cases.length).toBeGreaterThan(40);
  });

  it.each(cases.map((c) => [c.name, c]))('%s', (_name, c) => {
    const result = suggestSets({ lastSets: c.last, plannedSets: c.planned, equipment: c.equipment, unit: c.unit });
    expect(result.map(toFixtureShape)).toEqual(c.expect);
  });
});

describe('doneWeightInBlock: il peso dell\'ultima serie fatta nello stesso blocco', () => {
  const at = (lastKg) => ({ type: 'stay', suggestedKg: lastKg, lastKg });
  const topAndBackoff = [at(100), at(85), at(85)];

  it('nessuna serie fatta nel blocco: vuoto (la prima del back-off, dopo il top set)', () => {
    expect(doneWeightInBlock(topAndBackoff, 1, [{ workingIndex: 0, weight: 102.5 }])).toBe('');
  });

  it('una serie fatta nello stesso blocco: il peso con cui è stata fatta, come testo', () => {
    expect(doneWeightInBlock(topAndBackoff, 2, [{ workingIndex: 0, weight: 102.5 }, { workingIndex: 1, weight: 87.5 }])).toBe('87.5');
  });

  it('con una serie saltata in mezzo vale l\'ultima fatta dello stesso blocco, non quella del blocco di prima', () => {
    const sameBlock = [at(100), at(100), at(100)];
    expect(doneWeightInBlock(sameBlock, 2, [{ workingIndex: 0, weight: 102.5 }])).toBe('102.5');
    expect(doneWeightInBlock([at(100), at(100), at(85)], 2, [{ workingIndex: 0, weight: 102.5 }])).toBe('');
  });

  it('con più serie fatte nel blocco vale la più recente', () => {
    expect(doneWeightInBlock([at(60), at(60), at(60)], 2, [{ workingIndex: 0, weight: 60 }, { workingIndex: 1, weight: 62.5 }])).toBe('62.5');
  });

  it('senza suggerimento per la serie o senza serie fatte: vuoto', () => {
    expect(doneWeightInBlock([at(60), null], 1, [{ workingIndex: 0, weight: 60 }])).toBe('');
    expect(doneWeightInBlock([at(60), at(60)], 1, [])).toBe('');
    expect(doneWeightInBlock([], 0, [])).toBe('');
  });
});

describe('suggestSets: forme di ingresso', () => {
  const plan = [{ kind: 'working', reps_min: 8, reps_max: 8, to_failure: false }];

  it('senza scheda o senza serie dell\'ultima volta non rompe e non suggerisce', () => {
    expect(suggestSets({ lastSets: undefined, plannedSets: plan, equipment: 'bilanciere', unit: 'kg' })).toEqual([null]);
    expect(suggestSets({ lastSets: [{ weight: 60, reps: '8' }], plannedSets: undefined, equipment: 'bilanciere', unit: 'kg' })).toEqual([]);
  });

  it('non modifica gli ingressi, nemmeno quelli annidati', () => {
    const deepFreeze = (value) => {
      Object.values(value).forEach((inner) => { if (inner && typeof inner === 'object') deepFreeze(inner); });
      return Object.freeze(value);
    };
    const last = deepFreeze([{ weight: 60, reps: '8' }, { weight: 40, reps: '10', is_warmup: true }]);
    expect(() => suggestSets({ lastSets: last, plannedSets: deepFreeze(structuredClone(plan)), equipment: 'bilanciere', unit: 'kg' })).not.toThrow();
  });
});
