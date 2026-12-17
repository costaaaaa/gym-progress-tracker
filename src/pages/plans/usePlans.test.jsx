// Spostamento di un esercizio (un solo comando con la direzione; al primo e all'ultimo posto non parte nessuna richiesta, a spostamento riuscito le schede si rileggono subito),
// rilettura rimandata di updateExercise (parte una volta sola, 2 secondi dopo l'ultima modifica non trovata, con l'avviso; annullata allo smontaggio),
// creazione di una scheda e `plansLoaded`.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import usePlans from './usePlans';
import { json } from '../../test/dom';

const day = { id: 11, exercises: [{ id: 101 }, { id: 102 }, { id: 103 }] };
const callsTo = (part) => fetch.mock.calls.filter(([url]) => String(url).includes(part));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ records: [] }))));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mounted = async () => {
  const hook = renderHook(() => usePlans());
  await waitFor(() => expect(hook.result.current.account.loaded).toBe(true));
  return hook;
};

describe('moveExercise', () => {
  it('su e giù mandano la direzione con il giorno e l\'esercizio', async () => {
    const { result } = await mounted();
    await act(async () => { await result.current.moveExercise(day, day.exercises[1], 'up'); });
    await act(async () => { await result.current.moveExercise(day, day.exercises[1], 'down'); });
    expect(callsTo('reorder_exercise.php').map(([, init]) => JSON.parse(init.body))).toEqual([
      { day_id: 11, exercise_id: 102, direction: 'up' },
      { day_id: 11, exercise_id: 102, direction: 'down' },
    ]);
  });

  it('il primo non va più su e l\'ultimo non va più giù', async () => {
    const { result } = await mounted();
    await act(async () => { await result.current.moveExercise(day, day.exercises[0], 'up'); });
    await act(async () => { await result.current.moveExercise(day, day.exercises[2], 'down'); });
    expect(callsTo('reorder_exercise.php')).toHaveLength(0);
  });

  it('il primo può andare giù e l\'ultimo su', async () => {
    const { result } = await mounted();
    await act(async () => { await result.current.moveExercise(day, day.exercises[0], 'down'); });
    await act(async () => { await result.current.moveExercise(day, day.exercises[2], 'up'); });
    expect(callsTo('reorder_exercise.php')).toHaveLength(2);
  });

  // Provato: la lettura è già stata chiesta a promessa risolta e non resta nessun timer (un lavoro rimandato
  // farebbe partire la lettura a test finito, con l'ambiente già smontato).
  it('a spostamento riuscito le schede sono già state rilette e non resta nessun timer', async () => {
    const { result } = await mounted();
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await act(async () => { await result.current.moveExercise(day, day.exercises[1], 'up'); });
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('updateExercise', () => {
  // Argomenti di una modifica che nei dati riletti non si trova mai.
  const notFound = [{ dayId: 11, exercise: { id: 101 } }, { plannedSets: [], rest: 60, notes: '' }, () => {}];

  // Se la modifica non risulta nei dati riletti l'hook riprova a rileggere dopo 2 secondi: smontato, non deve più farlo.
  it('smontato l\'hook, la rilettura rimandata dopo una modifica non trovata non parte', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const hook = await mounted();
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await act(async () => {
      await hook.result.current.updateExercise(...notFound);
    });
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
    expect(vi.getTimerCount()).toBe(1);
    hook.unmount();
    await vi.advanceTimersByTimeAsync(2000);
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
  });

  // Due modifiche non trovate di fila: la seconda sostituisce la rilettura rimandata della prima, ne resta una sola.
  it('con due modifiche non trovate di fila resta una sola rilettura rimandata, e smontato l\'hook non parte', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const hook = await mounted();
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await act(async () => {
      await hook.result.current.updateExercise(...notFound);
      await hook.result.current.updateExercise(...notFound);
    });
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    expect(vi.getTimerCount()).toBe(1);
    hook.unmount();
    await vi.advanceTimersByTimeAsync(2000);
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
  });

  // Hook montato: la rilettura rimandata parte davvero, una sola volta, 2 secondi dopo l'ultima modifica, e avvisa.
  it('con due modifiche non trovate a un secondo di distanza, a hook montato, parte una sola rilettura rimandata, 2 secondi dopo la seconda, e avvisa', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const hook = await mounted();
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await act(async () => { await hook.result.current.updateExercise(...notFound); });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    await act(async () => { await hook.result.current.updateExercise(...notFound); });
    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(callsTo('read_plans.php')).toHaveLength(before + 3);
    expect(hook.result.current.snackbar.severity).toBe('warning');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('createPlan', () => {
  const answer = (daysStatus) => vi.fn((url) => Promise.resolve(
    String(url).includes('create_plan.php') ? json({ plan: { id: 9 } }, 201)
      : String(url).includes('create_days.php') ? json({ message: 'no' }, daysStatus)
        : json({ records: [] }),
  ));

  it('restituisce l\'id della scheda creata', async () => {
    vi.stubGlobal('fetch', answer(201));
    const { result } = await mounted();
    let id;
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(id).toBe(9);
  });

  it('se i giorni non si creano restituisce null', async () => {
    vi.stubGlobal('fetch', answer(400));
    const { result } = await mounted();
    let id;
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(id).toBeNull();
  });
});

describe('plansLoaded', () => {
  it('è falso finché le schede non sono arrivate, poi vero', async () => {
    const { result } = await mounted();
    await waitFor(() => expect(result.current.plansLoaded).toBe(true));
  });
});
