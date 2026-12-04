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
    expect(cases.length).toBeGreaterThan(100);
  });

  it.each(cases.map((c) => [c.name, c]))('%s', (_name, c) => {
    const result = suggestSets({ lastSets: c.last, earlierSessions: c.earlier, plannedSets: c.planned, equipment: c.equipment, unit: c.unit });
    expect(result.map(toFixtureShape)).toEqual(c.expect);
  });
});

describe('doneWeightInBlock: il peso della serie fatta nello stesso blocco che chiedeva almeno le ripetizioni di questa', () => {
  const at = (lastKg) => ({ type: 'stay', suggestedKg: lastKg, lastKg });
  // Scheda: un numero = ripetizioni fisse; { min, max } = intervallo; { failure: true, min? } = a cedimento (senza o con minimo)
  const plan = (...targets) => targets.map((t) => (typeof t === 'number'
    ? { kind: 'working', reps_min: t, reps_max: t, to_failure: false }
    : t.failure
      ? { kind: 'working', reps_min: t.min ?? null, reps_max: null, to_failure: true }
      : { kind: 'working', reps_min: t.min, reps_max: t.max, to_failure: false }));
  const sameBlock = [at(60), at(60), at(60)]; // l'ultima volta 3 serie a 60 kg: un blocco solo
  const done = (...pairs) => pairs.map(([workingIndex, weight]) => ({ workingIndex, weight }));

  it('top set da 5 e back-off da 8: il back-off non eredita il peso del top set; il secondo eredita quello del primo', () => {
    const scheda = plan(5, 8, 8);
    expect(doneWeightInBlock(sameBlock, scheda, 1, done([0, 70]))).toBe('');
    expect(doneWeightInBlock(sameBlock, scheda, 2, done([0, 70], [1, 55]))).toBe('55');
  });

  it('ripetizioni che scendono (12 / 10 / 8): ogni serie eredita dalla precedente', () => {
    const scheda = plan(12, 10, 8);
    expect(doneWeightInBlock(sameBlock, scheda, 1, done([0, 50]))).toBe('50');
    expect(doneWeightInBlock(sameBlock, scheda, 2, done([0, 50], [1, 47.5]))).toBe('47.5');
  });

  it('stesse ripetizioni con peso che cala: la serie dopo parte dal peso più basso appena usato', () => {
    expect(doneWeightInBlock(sameBlock, plan(8, 8, 8), 2, done([0, 60], [1, 57.5]))).toBe('57.5');
  });

  it('vale la più recente che chiede almeno le sue ripetizioni, non la più recente in assoluto (8 / 5 / 8)', () => {
    expect(doneWeightInBlock(sameBlock, plan(8, 5, 8), 2, done([0, 60], [1, 70]))).toBe('60');
  });

  it('con una serie saltata in mezzo vale l\'ultima fatta dello stesso blocco, non quella del blocco di prima', () => {
    expect(doneWeightInBlock(sameBlock, plan(8, 8, 8), 2, done([0, 102.5]))).toBe('102.5');
    expect(doneWeightInBlock([at(100), at(100), at(85)], plan(8, 8, 8), 2, done([0, 102.5]))).toBe('');
  });

  it('«Torna a X» e il suo blocco di S1: il top set (back) non passa il peso alle serie con lo stesso lastKg ma un altro tipo', () => {
    const blocks = [{ type: 'back', suggestedKg: 100, lastKg: 90 }, { type: 'up', suggestedKg: 92.5, lastKg: 90 }, { type: 'up', suggestedKg: 92.5, lastKg: 90 }];
    const scheda = plan(5, 5, 5);
    expect(doneWeightInBlock(blocks, scheda, 1, done([0, 100]))).toBe('');
    expect(doneWeightInBlock(blocks, scheda, 2, done([0, 100], [1, 92.5]))).toBe('92.5');
  });

  it('stesso lastKg e stesso tipo ma un altro peso suggerito: non è lo stesso blocco', () => {
    const blocks = [{ type: 'up', suggestedKg: 62.5, lastKg: 60 }, { type: 'up', suggestedKg: 65, lastKg: 60 }];
    expect(doneWeightInBlock(blocks, plan(8, 8), 1, done([0, 62.5]))).toBe('');
  });

  it('blocchi diversi (top set a 100, back-off a 85): restano separati', () => {
    const blocks = [at(100), at(85), at(85)];
    expect(doneWeightInBlock(blocks, plan(5, 8, 8), 1, done([0, 102.5]))).toBe('');
    expect(doneWeightInBlock(blocks, plan(5, 8, 8), 2, done([0, 102.5], [1, 87.5]))).toBe('87.5');
  });

  it('intervalli: conta il massimo (8-10 poi 6-8: passa; 6-8 poi 8-10: non passa)', () => {
    expect(doneWeightInBlock(sameBlock, plan({ min: 8, max: 10 }, { min: 6, max: 8 }), 1, done([0, 60]))).toBe('60');
    expect(doneWeightInBlock(sameBlock, plan({ min: 6, max: 8 }, { min: 8, max: 10 }), 1, done([0, 60]))).toBe('');
  });

  it('a cedimento senza minimo, come serie fatta o da riempire: la condizione non si applica e il peso passa', () => {
    expect(doneWeightInBlock(sameBlock, plan({ failure: true }, 8), 1, done([0, 60]))).toBe('60');
    expect(doneWeightInBlock(sameBlock, plan(8, { failure: true }), 1, done([0, 60]))).toBe('60');
  });

  it('a cedimento con minimo 6: dopo una serie da 8 passa (6 <= 8), una serie da 8 dopo il cedimento non passa', () => {
    expect(doneWeightInBlock(sameBlock, plan(8, { failure: true, min: 6 }), 1, done([0, 60]))).toBe('60');
    expect(doneWeightInBlock(sameBlock, plan({ failure: true, min: 6 }, 8), 1, done([0, 60]))).toBe('');
  });

  it('ripetizioni scritte come testo («8»), come le tollera suggestSets: la condizione vale lo stesso (5 / 8 / 8)', () => {
    const scheda = plan(5, 8, 8).map((set) => ({ ...set, reps_min: String(set.reps_min), reps_max: String(set.reps_max) }));
    expect(doneWeightInBlock(sameBlock, scheda, 1, done([0, 70]))).toBe('');
    expect(doneWeightInBlock(sameBlock, scheda, 2, done([0, 70], [1, 55]))).toBe('55');
  });

  it('i riscaldamenti della scheda non contano: gli indici sono quelli delle serie allenanti', () => {
    const scheda = [{ kind: 'warmup', reps_min: null, reps_max: null, to_failure: false }, ...plan(5, 8)];
    expect(doneWeightInBlock(sameBlock, scheda, 1, done([0, 70]))).toBe('');
  });

  it('senza suggerimento per la serie o senza serie fatte: vuoto', () => {
    expect(doneWeightInBlock([at(60), null], plan(8, 8), 1, done([0, 60]))).toBe('');
    expect(doneWeightInBlock([at(60), at(60)], plan(8, 8), 1, [])).toBe('');
    expect(doneWeightInBlock([], [], 0, [])).toBe('');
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
    const earlier = deepFreeze([[{ weight: 60, reps: '7' }], [{ weight: 60, reps: '7' }, { weight: 40, reps: '10', is_warmup: true }]]);
    expect(() => suggestSets({ lastSets: last, earlierSessions: earlier, plannedSets: deepFreeze(structuredClone(plan)), equipment: 'bilanciere', unit: 'kg' })).not.toThrow();
  });

  it('senza sessioni precedenti (assenti, vuote o non una lista) dà lo stesso risultato di oggi', () => {
    const last = [{ weight: 60, reps: '7' }];
    const today = suggestSets({ lastSets: last, plannedSets: plan, equipment: 'bilanciere', unit: 'kg' });
    expect(today).toEqual([{ type: 'stay', suggestedKg: 60, lastKg: 60 }]);
    [[], null, 'x', [null, undefined]].forEach((earlierSessions) => {
      expect(suggestSets({ lastSets: last, earlierSessions, plannedSets: plan, equipment: 'bilanciere', unit: 'kg' })).toEqual(today);
    });
  });
});
