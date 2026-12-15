import { describe, it, expect } from 'vitest';
import { PERCENTS, RECENT_SESSIONS, repsAtPercent, loadStep, percentRows, bestRecentOneRepMax, bestRecentOneRepMaxOfSeries } from './percentTable';
import { buildExerciseHistoryIndex } from './workoutMetrics';
import { buildExerciseSeries } from './progressOverview';

const loads = (rows) => rows.map((row) => row.load);

describe('percentuali e ripetizioni', () => {
  it('le righe vanno da 100% a 60% a passi di 5', () => {
    expect(PERCENTS).toEqual([100, 95, 90, 85, 80, 75, 70, 65, 60]);
  });

  it('le ripetizioni circa per ogni percentuale (Epley inversa, come il calcolatore del blog)', () => {
    expect(PERCENTS.map(repsAtPercent)).toEqual([1, 2, 3, 5, 8, 10, 13, 16, 20]);
  });

  it('non scendono mai sotto 1, nemmeno oltre il 100%', () => {
    expect(repsAtPercent(100)).toBe(1);
    expect(repsAtPercent(99)).toBe(1);
    expect(repsAtPercent(110)).toBe(1);
  });
});

describe('passo del carico', () => {
  it.each([
    ['bilanciere', 'kg', 2.5], ['bilanciere', 'lb', 5],
    ['multipower', 'kg', 2.5], ['multipower', 'lb', 5],
    ['manubri', 'kg', 0.5], ['manubri', 'lb', 2.5],
    ['macchina', 'kg', 0.5], ['cavi', 'lb', 2.5],
    [null, 'kg', 0.5], [undefined, 'lb', 2.5], ['', 'kg', 0.5],
  ])('%s in %s: %s', (equipment, unit, step) => {
    expect(loadStep(equipment, unit)).toBe(step);
  });
});

describe('righe della tabella', () => {
  it('un 1RM di 100 kg a bilanciere dà 100, 95, ... 60 con le ripetizioni di ogni riga', () => {
    const rows = percentRows(100, 'bilanciere', 'kg');
    expect(rows).toHaveLength(9);
    expect(loads(rows)).toEqual([100, 95, 90, 85, 80, 75, 70, 65, 60]);
    expect(rows.map((row) => row.percent)).toEqual([100, 95, 90, 85, 80, 75, 70, 65, 60]);
    expect(rows.map((row) => row.reps)).toEqual([1, 2, 3, 5, 8, 10, 13, 16, 20]);
  });

  it('103,3 kg a bilanciere: multipli di 2,5 kg', () => {
    // 103,3 → 103,3 98,1 93,0 87,8 82,6 77,5 72,3 67,1 62,0
    expect(loads(percentRows(103.3, 'bilanciere', 'kg'))).toEqual([102.5, 97.5, 92.5, 87.5, 82.5, 77.5, 72.5, 67.5, 62.5]);
  });

  it('103,3 kg a manubri: multipli di 0,5 kg', () => {
    expect(loads(percentRows(103.3, 'manubri', 'kg'))).toEqual([103.5, 98, 93, 88, 82.5, 77.5, 72.5, 67, 62]);
  });

  it('senza attrezzo il passo è quello piccolo', () => {
    expect(loads(percentRows(103.3, undefined, 'kg'))).toEqual(loads(percentRows(103.3, 'manubri', 'kg')));
  });

  it('in libbre il 1RM è portato nell\'unità e il passo è 5 lb a bilanciere', () => {
    // 100 kg = 220,5 lb (al quarto) → 220,5 209,5 198,5 187,4 176,4 165,4 154,4 143,3 132,3
    expect(loads(percentRows(100, 'bilanciere', 'lb'))).toEqual([220, 210, 200, 185, 175, 165, 155, 145, 130]);
  });

  it('in libbre il passo è 2,5 lb per il resto', () => {
    expect(loads(percentRows(100, 'manubri', 'lb'))).toEqual([220, 210, 197.5, 187.5, 177.5, 165, 155, 142.5, 132.5]);
  });

  it('nessun residuo di virgola mobile nei carichi', () => {
    for (const equipment of ['bilanciere', 'manubri']) {
      for (const unit of ['kg', 'lb']) {
        for (const oneRm of [37.7, 72.5, 103.3, 117.9, 143.1]) {
          for (const { load } of percentRows(oneRm, equipment, unit)) {
            expect(String(load)).toMatch(/^\d+(\.5)?$/);
          }
        }
      }
    }
  });
});

describe('miglior 1RM stimato delle ultime sessioni', () => {
  const session = (...sets) => ({ sets: sets.map(([weight, reps, extra]) => ({ weight, reps, ...extra })) });

  it('prende il migliore, con la stessa stima di Focus (Epley, un decimale)', () => {
    // 60 kg × 10 → 80, 70 kg × 5 → 81,7
    expect(bestRecentOneRepMax([session([60, 10]), session([70, 5])])).toBe(81.7);
  });

  it('guarda solo le prime quattro sessioni date (le più recenti per prime)', () => {
    expect(RECENT_SESSIONS).toBe(4);
    const old = session([200, 10]);
    const four = [session([50, 10]), session([60, 10]), session([55, 10]), session([40, 10])];
    expect(bestRecentOneRepMax([...four, old])).toBe(80);
    expect(bestRecentOneRepMax([old, ...four])).toBe(266.7);
  });

  it('il riscaldamento non conta', () => {
    expect(bestRecentOneRepMax([session([100, 10, { is_warmup: true }], [40, 10])])).toBe(53.3);
  });

  it('serie senza peso o senza ripetizioni non contano: nessun 1RM', () => {
    expect(bestRecentOneRepMax([session([0, 15], [50, 0])])).toBe(0);
    expect(bestRecentOneRepMax([session([100, 10, { is_warmup: true }])])).toBe(0);
  });

  it('senza sessioni non c\'è nessun 1RM', () => {
    expect(bestRecentOneRepMax([])).toBe(0);
    expect(bestRecentOneRepMax(undefined)).toBe(0);
  });
});

// Focus e Progressi leggono lo stesso storico per due strade (l'indice dello storico, più recente per prima; la serie, in ordine di data):
// per gli stessi dati il 1RM di partenza della tabella deve essere lo stesso numero
describe('Focus e Progressi danno lo stesso 1RM', () => {
  // Dal più recente: l'esercizio 3 («Panca») ha sei sessioni; la più vecchia è la più pesante, e la quarta ha un riscaldamento pesante
  const WORKOUTS = [
    ['2026-10-20', [{ weight: 60, reps: 8 }]],
    ['2026-10-18', [{ weight: 62.5, reps: 6 }, { weight: 90, reps: 10, is_warmup: true }]],
    ['2026-10-16', [{ weight: 55, reps: 10 }, { weight: 0, reps: 20 }]],
    ['2026-10-14', [{ weight: 65, reps: 5 }]],
    ['2026-10-12', [{ weight: 100, reps: 12 }]],
    ['2026-10-10', [{ weight: 120, reps: 12 }]],
  ].map(([date, sets], i) => ({ id: 50 - i, date, started_at: `${date}T10:00:00+02:00`, time_zone: null, exercises: [{ exercise_id: 3, name: 'Panca', sets }] }));

  const fromFocus = (records) => bestRecentOneRepMax(buildExerciseHistoryIndex(records)[3]?.recentSessions);
  const fromProgress = (records) => bestRecentOneRepMaxOfSeries(buildExerciseSeries(records)[3]?.sessions);

  it('stessi dati, stesso numero', () => {
    // 60×8 → 76; 62,5×6 → 75; 55×10 → 73,3; 65×5 → 75,8: il migliore è 76 (il 100×12 = 140 è la quinta, fuori)
    expect(fromFocus(WORKOUTS)).toBe(76);
    expect(fromProgress(WORKOUTS)).toBe(76);
  });

  it('con una sessione in meno la quinta entra, in tutti e due', () => {
    const fewer = WORKOUTS.filter((w) => w.date !== '2026-10-20');
    expect(fromFocus(fewer)).toBe(140);
    expect(fromProgress(fewer)).toBe(140);
  });

  it('senza sessioni, nessun 1RM in tutti e due', () => {
    expect(fromFocus([])).toBe(0);
    expect(fromProgress([])).toBe(0);
  });
});
