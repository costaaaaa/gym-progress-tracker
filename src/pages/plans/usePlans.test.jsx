// Spostamento di un esercizio (un solo comando con la direzione; al primo e all'ultimo posto non parte nessuna richiesta, a spostamento riuscito le schede si rileggono subito),
// rilettura rimandata di updateExercise (parte una volta sola, 2 secondi dopo l'ultima modifica non trovata, con l'avviso; annullata allo smontaggio),
// salvataggio riuscito di updateExercise (valori salvati subito a schermo, rilettura in sottofondo ritentata dopo 2 e 5 secondi senza errori;
// dopo un salvataggio più recente le letture di quello prima non scrivono e non avvisano),
// creazione di una scheda, l'errore di createPlan, updatePlan, addDay e renameDay dato a `onError` (la finestra) al posto della notifica, e `plansLoaded`,
// riletture superate da un'azione più recente (ogni rilettura delle schede passa dallo stesso contatore: l'ultima a partire è l'unica che scrive e avvisa).
import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import usePlans from './usePlans';
import { json, notJson } from '../../test/dom';
import { setBrowserTimeZone } from '../../test/timeZone';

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

// Il valore di ritorno dice alla pagina se spostare il fuoco: true solo se il server ha spostato l'esercizio
describe('moveExercise: il valore di ritorno', () => {
  it('true se il server ha spostato l\'esercizio', async () => {
    const { result } = await mounted();
    let done;
    await act(async () => { done = await result.current.moveExercise(day, day.exercises[1], 'up'); });
    expect(done).toBe(true);
  });

  it('false al primo che andrebbe su e all\'ultimo che andrebbe giù, senza nessuna richiesta', async () => {
    const { result } = await mounted();
    const done = [];
    await act(async () => { done.push(await result.current.moveExercise(day, day.exercises[0], 'up')); });
    await act(async () => { done.push(await result.current.moveExercise(day, day.exercises[2], 'down')); });
    expect(done).toEqual([false, false]);
    expect(callsTo('reorder_exercise.php')).toHaveLength(0);
  });

  it('false con un rifiuto del server', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = await mounted();
    fetch.mockImplementation(() => Promise.resolve(json({ success: false, message: 'Esercizio non trovato.' }, 404)));
    let done;
    await act(async () => { done = await result.current.moveExercise(day, day.exercises[1], 'up'); });
    expect(done).toBe(false);
  });

  it('false con la rete assente', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = await mounted();
    fetch.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    let done;
    await act(async () => { done = await result.current.moveExercise(day, day.exercises[1], 'down'); });
    expect(done).toBe(false);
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

// Il salvataggio di un esercizio è riuscito: l'esito non dipende dalla rilettura delle schede che segue.
describe('updateExercise: salvataggio riuscito', () => {
  const dayId = 11;
  const target = { dayId, exercise: { id: 101 } };
  const oldSets = [{ set_number: 1, kind: 'working', reps_min: 8, reps_max: 8, to_failure: false, intensity_technique: null }];
  const newSets = [
    { set_number: 1, kind: 'working', reps_min: 6, reps_max: 8, to_failure: false, intensity_technique: null },
    { set_number: 2, kind: 'working', reps_min: 6, reps_max: 8, to_failure: false, intensity_technique: null },
  ];
  const values = { plannedSets: newSets, rest: '90', notes: 'Pausa in basso' };
  const exerciseOf = (extra = {}) => ({ id: 101, exercise_name: 'Panca', rest: 60, notes: '', planned_sets: oldSets, ...extra });
  const planWith = (exercise) => ({ id: 1, name: 'Scheda', is_active: 1, days: [{ id: dayId, exercises: [exercise, { id: 102, exercise_name: 'Croci', rest: 45, notes: '', planned_sets: oldSets }] }] });
  const saved = exerciseOf({ rest: 90, notes: 'Pausa in basso', planned_sets: newSets });
  // Un secondo salvataggio dello stesso esercizio e la risposta del server
  const second = { plannedSets: newSets, rest: '120', notes: 'Secondo' };
  const secondSaved = { ...saved, rest: 120, notes: 'Secondo' };
  const exerciseNow = (hook, id = 101) => hook.result.current.workoutPlans[0].days[0].exercises.find((e) => e.id === id);
  const lastSnackbar = (hook) => hook.result.current.snackbar;

  // Prima lettura: l'esercizio com'era. Poi `reads` risponde, una voce per lettura (l'ultima si ripete).
  const setUp = async ({ update = () => Promise.resolve(json({ success: true, workout_exercise: saved })), reads = [] } = {}) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let readCount = 0;
    vi.stubGlobal('fetch', vi.fn((url, init) => {
      if (String(url).includes('update_exercise.php')) return update(init);
      if (String(url).includes('read_plans.php')) {
        const answer = readCount === 0 ? () => Promise.resolve(json({ records: [planWith(exerciseOf())] })) : reads[Math.min(readCount - 1, reads.length - 1)];
        readCount += 1;
        return answer();
      }
      return Promise.resolve(json({ success: true }));
    }));
    const hook = renderHook(() => usePlans());
    await waitFor(() => expect(hook.result.current.plansLoaded).toBe(true));
    await waitFor(() => expect(hook.result.current.account.loaded).toBe(true));
    return hook;
  };
  const reject = () => Promise.reject(new TypeError('Failed to fetch'));
  const save = async (hook, onAnswered, v = values) => {
    await act(async () => { await hook.result.current.updateExercise(target, v, onAnswered); });
  };

  it('rilettura che cade: nessun errore, una sola risposta, avviso di riuscita e valori salvati a schermo', async () => {
    const hook = await setUp({ reads: [reject] });
    const onAnswered = vi.fn();
    await save(hook, onAnswered);
    await act(async () => {});
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Esercizio aggiornato con successo', severity: 'success' });
    expect(exerciseNow(hook)).toEqual(saved);
    expect(exerciseNow(hook, 102).rest).toBe(45);
  });

  it('i valori a schermo sono quelli della risposta del server, fusi sull\'esercizio che c\'è', async () => {
    const fromServer = { ...saved, notes: 'Scritto dal server' };
    const hook = await setUp({ update: () => Promise.resolve(json({ success: true, workout_exercise: fromServer })), reads: [reject] });
    await save(hook, vi.fn());
    expect(exerciseNow(hook).notes).toBe('Scritto dal server');
    expect(exerciseNow(hook).exercise_name).toBe('Panca');
  });

  it.each([
    ['la risposta non ha l\'esercizio', { success: true }],
    ['l\'esercizio della risposta è un altro', { success: true, workout_exercise: { ...saved, id: 999, notes: 'altro' } }],
    ['le serie della risposta non sono un elenco', { success: true, workout_exercise: { ...saved, planned_sets: null, notes: 'rotto' } }],
  ])('%s: a schermo i valori inviati', async (_, body) => {
    const hook = await setUp({ update: () => Promise.resolve(json(body)), reads: [reject] });
    await save(hook, vi.fn());
    expect(exerciseNow(hook)).toEqual({ ...exerciseOf(), rest: 90, notes: 'Pausa in basso', planned_sets: newSets });
  });

  it('la rilettura viene ritentata dopo 2 secondi: se riesce lo stato è quello riletto', async () => {
    const reread = planWith(exerciseOf({ rest: 90, notes: 'Pausa in basso', planned_sets: newSets, muscle_group: 'Petto' }));
    const hook = await setUp({ reads: [reject, () => Promise.resolve(json({ records: [reread] }))] });
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await save(hook, vi.fn());
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    expect(exerciseNow(hook).muscle_group).toBe('Petto');
    expect(lastSnackbar(hook).severity).toBe('success');
    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['rete assente', reject],
    ['risposta che non è JSON', () => Promise.resolve(notJson())],
    ['risposta senza records', () => Promise.resolve(json({ message: 'Errore' }, 500))],
  ])('%s: tre letture in tutto (subito, dopo 2 s, dopo altri 5 s), poi basta e in silenzio, con i valori salvati a schermo', async (_, failure) => {
    const hook = await setUp({ reads: [failure] });
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await save(hook, vi.fn());
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    await act(() => vi.advanceTimersByTimeAsync(4999));
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(callsTo('read_plans.php')).toHaveLength(before + 3);
    await act(() => vi.advanceTimersByTimeAsync(120000));
    expect(callsTo('read_plans.php')).toHaveLength(before + 3);
    expect(vi.getTimerCount()).toBe(0);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Esercizio aggiornato con successo', severity: 'success' });
    expect(exerciseNow(hook)).toEqual(saved);
  });

  it('rilettura riuscita ma senza la modifica: l\'avviso giallo dopo una nuova lettura a 2 secondi', async () => {
    const stale = planWith(exerciseOf());
    const hook = await setUp({ reads: [() => Promise.resolve(json({ records: [stale] }))] });
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await save(hook, vi.fn());
    expect(exerciseNow(hook)).toEqual(saved);
    expect(lastSnackbar(hook).severity).toBe('success');
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(callsTo('read_plans.php')).toHaveLength(before + 2);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Modifiche salvate, ricarica la pagina se non vedi i cambiamenti', severity: 'warning' });
  });

  it('rilettura riuscita con la modifica: lo stato è quello riletto, nessun avviso giallo', async () => {
    const reread = planWith(exerciseOf({ rest: 90, notes: 'Pausa in basso', planned_sets: newSets, muscle_group: 'Petto' }));
    const hook = await setUp({ reads: [() => Promise.resolve(json({ records: [reread] }))] });
    vi.useFakeTimers();
    await save(hook, vi.fn());
    expect(exerciseNow(hook).muscle_group).toBe('Petto');
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Esercizio aggiornato con successo', severity: 'success' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('salvataggio rifiutato dal server: l\'errore del server, una sola risposta, stato invariato, nessuna rilettura', async () => {
    const hook = await setUp({ update: () => Promise.resolve(json({ message: 'Recupero non valido' }, 400)) });
    const before = callsTo('read_plans.php').length;
    const onAnswered = vi.fn();
    await save(hook, onAnswered);
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Recupero non valido', severity: 'error' });
    expect(exerciseNow(hook)).toEqual(exerciseOf());
    expect(callsTo('read_plans.php')).toHaveLength(before);
  });

  it('salvataggio rigettato dalla rete: il testo della rete, una sola risposta, stato invariato', async () => {
    const hook = await setUp({ update: reject });
    const before = callsTo('read_plans.php').length;
    const onAnswered = vi.fn();
    await save(hook, onAnswered);
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Connessione non riuscita. Riprova.', severity: 'error' });
    expect(exerciseNow(hook)).toEqual(exerciseOf());
    expect(callsTo('read_plans.php')).toHaveLength(before);
  });

  it('due salvataggi di fila: la rilettura del primo, che arriva dopo il secondo, non copre i valori del secondo', async () => {
    const firstReread = planWith(saved);
    let releaseFirst;
    const held = () => new Promise((resolve) => { releaseFirst = () => resolve(json({ records: [firstReread] })); });
    let updates = 0;
    const hook = await setUp({
      update: () => Promise.resolve(json({ success: true, workout_exercise: updates++ === 0 ? saved : secondSaved })),
      reads: [held, () => Promise.resolve(json({ records: [planWith(secondSaved)] }))],
    });
    await save(hook, vi.fn());
    await save(hook, vi.fn(), second);
    expect(exerciseNow(hook).notes).toBe('Secondo');
    await act(async () => { releaseFirst(); });
    expect(exerciseNow(hook)).toEqual(secondSaved);
  });

  // La nuova lettura a 2 secondi appartiene al primo salvataggio: dopo il secondo, se partisse e cadesse, resterebbe un errore di caricamento
  it('modifica non trovata, poi un secondo salvataggio riuscito: la nuova lettura a 2 secondi del primo non parte', async () => {
    let updates = 0;
    const hook = await setUp({
      update: () => Promise.resolve(json({ success: true, workout_exercise: updates++ === 0 ? saved : secondSaved })),
      reads: [() => Promise.resolve(json({ records: [planWith(exerciseOf())] })), () => Promise.resolve(json({ records: [planWith(secondSaved)] })), reject],
    });
    vi.useFakeTimers();
    await save(hook, vi.fn());
    await act(() => vi.advanceTimersByTimeAsync(500));
    await save(hook, vi.fn(), second);
    const before = callsTo('read_plans.php').length;
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(callsTo('read_plans.php')).toHaveLength(before);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Esercizio aggiornato con successo', severity: 'success' });
    expect(exerciseNow(hook)).toEqual(secondSaved);
  });

  // La nuova lettura a 2 secondi del primo salvataggio è già partita quando arriva il secondo: qualunque sia il suo esito, non conta più
  it.each([
    ['cade', (settle) => settle.reject(new TypeError('Failed to fetch'))],
    ['arriva con i dati vecchi', (settle) => settle.resolve(json({ records: [planWith(exerciseOf())] }))],
  ])('modifica non trovata, nuova lettura in corso, poi un secondo salvataggio riuscito: la lettura che %s non tocca né i valori né l\'avviso', async (_, finish) => {
    let settle;
    const held = () => new Promise((resolve, reject) => { settle = { resolve, reject }; });
    let updates = 0;
    const hook = await setUp({
      update: () => Promise.resolve(json({ success: true, workout_exercise: updates++ === 0 ? saved : secondSaved })),
      reads: [() => Promise.resolve(json({ records: [planWith(exerciseOf())] })), held, () => Promise.resolve(json({ records: [planWith(secondSaved)] }))],
    });
    vi.useFakeTimers();
    await save(hook, vi.fn());
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await save(hook, vi.fn(), second);
    await act(async () => { finish(settle); });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(exerciseNow(hook)).toEqual(secondSaved);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Esercizio aggiornato con successo', severity: 'success' });
  });

  it('modifica non trovata e nuova lettura a 2 secondi che cade: solo l\'avviso giallo, nessun errore di caricamento', async () => {
    const hook = await setUp({ reads: [() => Promise.resolve(json({ records: [planWith(exerciseOf())] })), reject] });
    vi.useFakeTimers();
    await save(hook, vi.fn());
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Modifiche salvate, ricarica la pagina se non vedi i cambiamenti', severity: 'warning' });
    expect(console.error.mock.calls.flat().join(' ')).not.toMatch(/Error fetching workout plans/);
    expect(exerciseNow(hook)).toEqual(saved);
  });

  it('se onAnswered lancia, il salvataggio riuscito è comunque a schermo e la rilettura è partita', async () => {
    const hook = await setUp({ reads: [() => Promise.resolve(json({ records: [planWith(saved)] }))] });
    const before = callsTo('read_plans.php').length;
    await act(async () => {
      await hook.result.current.updateExercise(target, values, () => { throw new Error('finestra già chiusa'); }).catch(() => {});
    });
    expect(exerciseNow(hook)).toEqual(saved);
    expect(lastSnackbar(hook)).toMatchObject({ message: 'Esercizio aggiornato con successo', severity: 'success' });
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
  });

  it('smontato l\'hook con un tentativo in attesa, dopo non parte nessuna lettura', async () => {
    const hook = await setUp({ reads: [reject] });
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await save(hook, vi.fn());
    expect(vi.getTimerCount()).toBe(1);
    hook.unmount();
    await vi.advanceTimersByTimeAsync(120000);
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
  });

  it('smontato l\'hook mentre la prima rilettura è in corso, non si pianifica nessun tentativo', async () => {
    let failFirst;
    const hook = await setUp({ reads: [() => new Promise((_, rej) => { failFirst = () => rej(new TypeError('Failed to fetch')); })] });
    vi.useFakeTimers();
    const before = callsTo('read_plans.php').length;
    await save(hook, vi.fn());
    hook.unmount();
    await act(async () => { failFirst(); });
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(120000);
    expect(callsTo('read_plans.php')).toHaveLength(before + 1);
  });
});

describe('createPlan', () => {
  // La scheda e i suoi giorni partono in una sola richiesta a create_plan.php (tutto o niente, lo decide il server)
  const answer = (createResponse) => vi.fn((url) => Promise.resolve(
    String(url).includes('create_plan.php') ? createResponse() : json({ records: [] }),
  ));
  const bodyOf = ([, init]) => JSON.parse(init.body);

  it('manda una sola richiesta a create_plan.php con i giorni di nome predefinito e nessuna a create_days.php', async () => {
    vi.stubGlobal('fetch', answer(() => json({ plan: { id: 9 }, days: [] }, 201)));
    const { result } = await mounted();
    await act(async () => { await result.current.createPlan({ name: 'A', description: 'd' }, 3); });
    expect(callsTo('create_plan.php')).toHaveLength(1);
    expect(callsTo('create_days.php')).toHaveLength(0);
    expect(bodyOf(callsTo('create_plan.php')[0])).toEqual({
      name: 'A',
      description: 'd',
      days: [{ name: 'Giorno 1' }, { name: 'Giorno 2' }, { name: 'Giorno 3' }],
    });
  });

  it('restituisce l\'id della scheda creata (senza avviso sull\'obiettivo se non è nata attiva) e rilegge le schede', async () => {
    vi.stubGlobal('fetch', answer(() => json({ plan: { id: 9, is_active: 0 }, days: [] }, 201)));
    const { result } = await mounted();
    const reads = callsTo('read_plans.php').length;
    let created;
    await act(async () => { created = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(created).toEqual({ id: 9, notice: null });
    expect(callsTo('read_plans.php')).toHaveLength(reads + 1);
  });

  it('rete assente: avviso «Connessione non riuscita. Riprova.», null, e riprovando parte di nuovo una sola richiesta', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', answer(() => Promise.reject(new TypeError('Failed to fetch'))));
    const { result } = await mounted();
    let id;
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(id).toBeNull();
    expect(result.current.snackbar.message).toBe('Connessione non riuscita. Riprova.');
    expect(callsTo('create_plan.php')).toHaveLength(1);
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(id).toBeNull();
    expect(callsTo('create_plan.php')).toHaveLength(2);
    expect(callsTo('create_days.php')).toHaveLength(0);
  });

  it('il tetto (409): il testo del server e null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', answer(() => json({ success: false, code: 'too_many_days', message: 'Una scheda può avere al massimo 4 giorni.' }, 409)));
    const { result } = await mounted();
    let id;
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(id).toBeNull();
    expect(result.current.snackbar.message).toBe('Una scheda può avere al massimo 4 giorni.');
  });

  // Chi la chiama da una finestra passa `onError`: il testo va alla finestra (che lo legge al proprio interno), non alla notifica della pagina
  it.each([
    ['rete assente', () => Promise.reject(new TypeError('Failed to fetch')), 'Connessione non riuscita. Riprova.'],
    ['tetto (409)', () => json({ success: false, code: 'too_many_days', message: 'Una scheda può avere al massimo 4 giorni.' }, 409), 'Una scheda può avere al massimo 4 giorni.'],
    ['errore senza testo', () => json({}, 500), 'Errore nella creazione della scheda'],
  ])('con onError (%s): il testo va a onError, la notifica non si apre, null', async (_name, response, text) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', answer(response));
    const { result } = await mounted();
    const onError = vi.fn();
    let id;
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2, onError); });
    expect(id).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(text);
    expect(result.current.snackbar.open).toBe(false);
  });

  it('con onError, a creazione riuscita onError non parte', async () => {
    vi.stubGlobal('fetch', answer(() => json({ plan: { id: 9 }, days: [] }, 201)));
    const { result } = await mounted();
    const onError = vi.fn();
    await act(async () => { await result.current.createPlan({ name: 'A', description: '' }, 2, onError); });
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.snackbar.open).toBe(false);
  });
});

// Dopo un'azione che cambia l'obiettivo automatico l'avviso rilegge l'utente e dice l'obiettivo in vigore, o da quale lunedì vale
const GOAL_TIME_ZONES = ['UTC', 'Europe/Rome', 'America/Los_Angeles', 'Asia/Tokyo'];

describe('createPlan: l\'obiettivo settimanale nell\'avviso', () => {
  const user = (over) => () => Promise.resolve(json({ weekly_goal: null, weekly_goal_default: 3, ...over }));
  const LATER = { weekly_goal_default_pending: { goal: 5, from: '2027-01-04' } };
  const bornActive = () => json({ plan: { id: 9, is_active: 1 } }, 201);
  // Dopo il montaggio: user/read.php risponde `read` (la lettura dopo la creazione, l'unica che serve)
  const world = async ({ read = user(), create = bornActive } = {}) => {
    const hook = await mounted();
    fetch.mockImplementation((url) => {
      const target = String(url);
      if (target.includes('create_plan.php')) return Promise.resolve(create());
      if (target.includes('user/read.php')) return read();
      return Promise.resolve(json({ records: [] }));
    });
    return hook;
  };
  const create = async (hook, numDays = 5) => {
    let created;
    await act(async () => { created = await hook.result.current.createPlan({ name: 'A', description: '' }, numDays); });
    return created;
  };

  it('nata attiva da 5 giorni, obiettivo in vigore cambiato (lunedì o martedì): «Scheda creata.» e l\'obiettivo', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 5 }) });
    expect(await create(hook)).toEqual({ id: 9, notice: 'Scheda creata. Obiettivo settimanale: 5 allenamenti.' });
  });

  it('nata attiva da 5 giorni, salita rimandata al lunedì: l\'avviso dice da quando vale', async () => {
    const hook = await world({ read: user(LATER) });
    expect(await create(hook)).toEqual({ id: 9, notice: 'Scheda creata. Obiettivo settimanale da lunedì 04/01: 5 allenamenti.' });
  });

  it.each(GOAL_TIME_ZONES)('la data è «04/01» anche con il fuso del browser %s', async (zone) => {
    setBrowserTimeZone(zone);
    const hook = await world({ read: user(LATER) });
    expect((await create(hook)).notice).toBe('Scheda creata. Obiettivo settimanale da lunedì 04/01: 5 allenamenti.');
  });

  it('nata attiva da 5 giorni: una sola lettura dell\'utente, dopo la creazione', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 5 }) });
    await create(hook);
    const order = fetch.mock.calls.map(([url]) => String(url)).filter((u) => u.includes('create_plan.php') || u.includes('user/read.php'));
    expect(order.slice(-2).map((u) => (u.includes('create_plan.php') ? 'crea' : 'utente'))).toEqual(['crea', 'utente']);
    expect(order.filter((u) => u.includes('user/read.php'))).toHaveLength(2); // quella del montaggio e quella dopo la creazione
  });

  it('nata attiva da 3 giorni (l\'obiettivo senza scheda): nessuna lettura dell\'utente e l\'avviso di sempre', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 4 }) });
    const reads = callsTo('user/read.php').length;
    expect(await create(hook, 3)).toEqual({ id: 9, notice: null });
    expect(callsTo('user/read.php')).toHaveLength(reads);
  });

  it('con un obiettivo scelto: nessun avviso sull\'obiettivo', async () => {
    const hook = await world({ read: user({ weekly_goal: 4, weekly_goal_default: 5 }) });
    expect((await create(hook)).notice).toBeNull();
  });

  it('con un obiettivo scelto che parte lunedì (6): l\'automatico resta 3 e la salita a 5 non ha effetto, quindi nessun avviso', async () => {
    const hook = await world({ read: user({ weekly_goal_pending: { goal: 6, from: '2027-01-04' }, ...LATER }) });
    expect(await create(hook)).toEqual({ id: 9, notice: null });
  });

  it('non nata attiva (ce n\'era già una): nessun avviso e nessuna lettura dell\'utente', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 5 }), create: () => json({ plan: { id: 9, is_active: 0 } }, 201) });
    const reads = callsTo('user/read.php').length;
    expect(await create(hook)).toEqual({ id: 9, notice: null });
    expect(callsTo('user/read.php')).toHaveLength(reads);
  });

  it('la lettura dopo la creazione cade: la scheda è creata e l\'avviso non dice l\'obiettivo', async () => {
    const hook = await world({ read: () => Promise.reject(new TypeError('Failed to fetch')) });
    expect(await create(hook)).toEqual({ id: 9, notice: null });
    expect(hook.result.current.snackbar.open).toBe(false);
  });

  it('se la creazione fallisce non si legge niente dopo e il risultato è null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const hook = await world({ read: user({ weekly_goal_default: 5 }), create: () => json({ message: 'No' }, 409) });
    const reads = callsTo('user/read.php').length;
    expect(await create(hook)).toBeNull();
    expect(callsTo('user/read.php')).toHaveLength(reads);
  });
});

describe('activatePlan: l\'obiettivo settimanale nell\'avviso', () => {
  const user = (over) => () => Promise.resolve(json({ weekly_goal: null, weekly_goal_default: 3, ...over }));
  const LATER = { weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } };
  const world = async ({ read, activate = () => json({ success: true }) }) => {
    const hook = await mounted();
    fetch.mockImplementation((url) => {
      const target = String(url);
      if (target.includes('activate_plan.php')) return Promise.resolve(activate());
      if (target.includes('user/read.php')) return read();
      return Promise.resolve(json({ records: [] }));
    });
    return hook;
  };
  const activate = async (hook, options) => {
    let ok;
    await act(async () => { ok = await hook.result.current.activatePlan(7, options); });
    return ok;
  };
  const message = (hook) => hook.result.current.snackbar.message;

  it('senza showGoal: «Scheda attivata con successo» e nessuna lettura dell\'utente', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 4 }) });
    const reads = callsTo('user/read.php').length;
    expect(await activate(hook)).toBe(true);
    expect(message(hook)).toBe('Scheda attivata con successo');
    expect(callsTo('user/read.php')).toHaveLength(reads);
  });

  it('con showGoal rilegge l\'utente dopo la risposta e dice l\'obiettivo in vigore, con il plurale', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 4 }) });
    expect(await activate(hook, { showGoal: true })).toBe(true);
    expect(message(hook)).toBe('Scheda attivata. Obiettivo settimanale: 4 allenamenti.');
    expect(hook.result.current.snackbar).toMatchObject({ open: true, severity: 'success' });
    const order = fetch.mock.calls.map(([url]) => String(url)).filter((u) => u.includes('activate_plan.php') || u.includes('user/read.php'));
    expect(order.at(-2)).toContain('activate_plan.php');
    expect(order.at(-1)).toContain('user/read.php');
  });

  it('un solo allenamento: singolare', async () => {
    const hook = await world({ read: user({ weekly_goal_default: 1 }) });
    await activate(hook, { showGoal: true });
    expect(message(hook)).toBe('Scheda attivata. Obiettivo settimanale: 1 allenamento.');
  });

  it('con la salita rimandata al lunedì dice da quando vale', async () => {
    const hook = await world({ read: user(LATER) });
    await activate(hook, { showGoal: true });
    expect(message(hook)).toBe('Scheda attivata. Obiettivo settimanale da lunedì 04/01: 4 allenamenti.');
  });

  it.each(GOAL_TIME_ZONES)('la data è «04/01» anche con il fuso del browser %s', async (zone) => {
    setBrowserTimeZone(zone);
    const hook = await world({ read: user(LATER) });
    await activate(hook, { showGoal: true });
    expect(message(hook)).toBe('Scheda attivata. Obiettivo settimanale da lunedì 04/01: 4 allenamenti.');
  });

  it.each([
    ['la rilettura cade', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['la risposta non è JSON', () => Promise.resolve(notJson())],
    ['obiettivo scelto in vigore', user({ weekly_goal: 5 })],
  ])('%s: l\'avviso resta quello di prima e la scheda è attivata', async (_name, read) => {
    const hook = await world({ read });
    expect(await activate(hook, { showGoal: true })).toBe(true);
    expect(hook.result.current.snackbar).toMatchObject({ severity: 'success', message: 'Scheda attivata con successo' });
  });

  it('con onError il rifiuto del server va a onError, la notifica non si apre, false', async () => {
    const hook = await world({ read: user(), activate: () => json({ message: 'Scheda non trovata' }, 404) });
    const onError = vi.fn();
    const reads = callsTo('user/read.php').length;
    expect(await activate(hook, { showGoal: true, onError })).toBe(false);
    expect(onError).toHaveBeenCalledWith('Scheda non trovata');
    expect(hook.result.current.snackbar.open).toBe(false);
    expect(callsTo('user/read.php')).toHaveLength(reads);
  });

  it('senza onError il rifiuto del server esce nella notifica, come prima', async () => {
    const hook = await world({ read: user(), activate: () => json({ message: 'Scheda non trovata' }, 404) });
    expect(await activate(hook, { showGoal: true })).toBe(false);
    expect(hook.result.current.snackbar).toMatchObject({ severity: 'error', message: 'Scheda non trovata' });
  });
});

describe('updatePlan: l\'errore di una finestra', () => {
  const answer = (updateResponse) => vi.fn((url) => Promise.resolve(
    String(url).includes('update_plan.php') ? updateResponse() : json({ records: [] }),
  ));
  const plan = { id: 1, is_active: 0 };

  it.each([
    ['rete assente', () => Promise.reject(new TypeError('Failed to fetch')), 'Connessione non riuscita. Riprova.'],
    ['rifiuto del server (409)', () => json({ success: false, message: 'Scheda in sola lettura.' }, 409), 'Scheda in sola lettura.'],
    ['errore senza testo', () => json({}, 500), 'Errore nell\'aggiornamento della scheda'],
  ])('con onError (%s): il testo va a onError, la notifica non si apre, false', async (_name, response, text) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', answer(response));
    const { result } = await mounted();
    const onError = vi.fn();
    let ok;
    await act(async () => { ok = await result.current.updatePlan(plan, { name: 'A', description: '' }, onError); });
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(text);
    expect(result.current.snackbar.open).toBe(false);
  });

  it('con onError, a salvataggio riuscito onError non parte e la riuscita esce nella notifica', async () => {
    vi.stubGlobal('fetch', answer(() => json({ success: true })));
    const { result } = await mounted();
    const onError = vi.fn();
    let ok;
    await act(async () => { ok = await result.current.updatePlan(plan, { name: 'A', description: '' }, onError); });
    expect(ok).toBe(true);
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'success', message: 'Scheda aggiornata con successo' });
  });

  it('senza onError l\'errore esce nella notifica, come prima', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', answer(() => json({ success: false, message: 'Scheda in sola lettura.' }, 409)));
    const { result } = await mounted();
    await act(async () => { await result.current.updatePlan(plan, { name: 'A', description: '' }); });
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'error', message: 'Scheda in sola lettura.' });
  });
});

describe('plansLoaded', () => {
  it('è falso finché le schede non sono arrivate, poi vero', async () => {
    const { result } = await mounted();
    await waitFor(() => expect(result.current.plansLoaded).toBe(true));
  });
});

describe('errori di rete e di lettura: il testo tradotto', () => {
  const ex = { id: 101 };
  const commands = [
    ['createPlan', (r) => r.createPlan({ name: 'A', description: '' }, 2)],
    ['updatePlan', (r) => r.updatePlan({ id: 1, is_active: 0 }, { name: 'A', description: '' })],
    ['activatePlan', (r) => r.activatePlan(1)],
    ['deletePlan', (r) => r.deletePlan(1)],
    ['deleteDay', (r) => r.deleteDay(day)],
    ['addExercise', (r) => r.addExercise(11, { id: 5, planned_sets: [], rest: '60', notes: '' })],
    ['deleteExercise', (r) => r.deleteExercise({ dayId: 11, exercise: ex })],
    ['updateExercise', (r) => r.updateExercise({ dayId: 11, exercise: ex }, { plannedSets: [], rest: '60', notes: '' }, () => {})],
    ['moveExercise', (r) => r.moveExercise(day, day.exercises[1], 'up')],
  ];
  const notJsonResponse = () => Promise.resolve(notJson());
  const message = (hook) => hook.result.current.snackbar.message;
  const run = async (command, answer) => {
    const hook = await mounted();
    fetch.mockImplementation(answer);
    await act(async () => { await command(hook.result.current); });
    return hook;
  };

  it.each(commands)('%s: rete assente mostra il testo della rete, non quello del browser', async (_name, command) => {
    const hook = await run(command, () => Promise.reject(new TypeError('Failed to fetch')));
    expect(message(hook)).toBe('Connessione non riuscita. Riprova.');
  });

  it.each(commands)('%s: risposta che non è JSON mostra «Il server non risponde»', async (_name, command) => {
    const hook = await run(command, notJsonResponse);
    expect(message(hook)).toBe('Il server non risponde. Riprova tra poco.');
  });

  it('il messaggio del server resta quello', async () => {
    const hook = await run((r) => r.activatePlan(1), () => Promise.resolve(json({ message: 'Scheda non trovata' }, 404)));
    expect(message(hook)).toBe('Scheda non trovata');
  });

  it('un errore del server senza messaggio mostra il testo di riserva del punto', async () => {
    const hook = await run((r) => r.activatePlan(1), () => Promise.resolve(json({}, 500)));
    expect(message(hook)).toBe('Errore nell\'attivazione della scheda');
  });

  it('la prima lettura delle schede con la rete assente: l\'errore resta nell\'hook, nessun avviso, schede non lette', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const hook = renderHook(() => usePlans());
    await waitFor(() => expect(hook.result.current.plansError).toBeInstanceOf(TypeError));
    expect(hook.result.current.plansLoaded).toBe(false);
    expect(hook.result.current.snackbar.open).toBe(false);
  });

  it('prima lettura rifiutata, poi una lettura riuscita partita per un\'altra via: l\'errore sparisce e le schede sono lette', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let reads = 0;
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (String(url).includes('read_plans.php')) {
        return reads++ === 0 ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(json({ records: [{ id: 1, name: 'A' }] }));
      }
      return Promise.resolve(json({ success: true }));
    }));
    const hook = renderHook(() => usePlans());
    await waitFor(() => expect(hook.result.current.plansError).toBeInstanceOf(TypeError));
    // non da reloadPlans: la rilettura che segue una scrittura riuscita
    await act(async () => { await hook.result.current.activatePlan(1); });
    expect(hook.result.current.plansLoaded).toBe(true);
    expect(hook.result.current.plansError).toBeNull();
  });

  it('una rilettura che fallisce dopo dati già letti tiene i dati, nessun errore di lettura, l\'avviso c\'è', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = await mounted();
    await waitFor(() => expect(result.current.plansLoaded).toBe(true));
    fetch.mockImplementation((url) => (String(url).includes('read_plans.php')
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve(json({ success: true }))));
    await act(async () => { await result.current.deletePlan(1); });
    expect(result.current.plansLoaded).toBe(true);
    expect(result.current.plansError).toBeNull();
    expect(message({ result })).toBe('Errore nel caricamento delle schede: Connessione non riuscita. Riprova.');
  });
});

describe('addDay', () => {
  const plan = { id: 7, name: 'Scheda', is_active: 1, days: [{ id: 71, name: 'Giorno 1', exercises: [] }, { id: 72, name: 'Giorno 3', exercises: [] }] };
  const bodyOf = ([, init]) => JSON.parse(init.body);
  const created = { id: '73', name: 'Giorno 4', day_order: '3' };
  // read_plans: `records` (cambia dopo l'aggiunta con `afterAdd`); create_days: `create`
  const world = ({ create = () => json({ message: 'ok', days: [created], weekly_goal: 3 }, 201), afterAdd, user = () => json({}) } = {}) => {
    let added = false;
    vi.stubGlobal('fetch', vi.fn((url) => {
      const target = String(url);
      if (target.includes('create_days.php')) { added = true; return Promise.resolve(create()); }
      if (target.includes('read_plans.php')) return afterAdd && added ? afterAdd() : Promise.resolve(json({ records: [plan] }));
      if (target.includes('user/read.php')) return Promise.resolve(user());
      return Promise.resolve(json({}));
    }));
  };
  const withPlans = async () => {
    const hook = await mounted();
    await waitFor(() => expect(hook.result.current.plansLoaded).toBe(true));
    return hook;
  };

  it('una sola richiesta a create_days.php con il nome libero e senza keep_weekly_goal', async () => {
    world();
    const { result } = await withPlans();
    await act(async () => { await result.current.addDay(plan); });
    expect(callsTo('create_days.php')).toHaveLength(1);
    expect(bodyOf(callsTo('create_days.php')[0])).toEqual({ plan_id: 7, days: [{ name: 'Giorno 4' }] });
  });

  it('con un buco nei nomi («Giorno 1», «Giorno 3») il nome è «Giorno 4»; se anche quello c\'è sale ancora', async () => {
    world();
    const { result } = await withPlans();
    await act(async () => { await result.current.addDay(plan); });
    expect(bodyOf(callsTo('create_days.php')[0]).days[0].name).toBe('Giorno 4');
    const withFour = { ...plan, days: [...plan.days, { id: 73, name: 'Giorno 4', exercises: [] }, { id: 74, name: 'Giorno 5', exercises: [] }] };
    await act(async () => { await result.current.addDay(withFour); });
    expect(bodyOf(callsTo('create_days.php')[1]).days[0].name).toBe('Giorno 6');
  });

  it('keepGoal manda keep_weekly_goal: true', async () => {
    world();
    const { result } = await withPlans();
    await act(async () => { await result.current.addDay(plan, { keepGoal: true }); });
    expect(bodyOf(callsTo('create_days.php')[0])).toEqual({ plan_id: 7, days: [{ name: 'Giorno 4' }], keep_weekly_goal: true });
  });

  it('a risposta riuscita il giorno compare subito dalla risposta, con id e ordine numerici e senza esercizi, e l\'avviso è «Giorno aggiunto.»', async () => {
    world({ afterAdd: () => new Promise(() => {}) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.addDay(plan); });
    expect(ok).toBe(true);
    expect(result.current.workoutPlans[0].days.at(-1)).toEqual({ id: 73, name: 'Giorno 4', day_order: 3, exercises: [] });
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'success', message: 'Giorno aggiunto.' });
  });

  describe('l\'avviso con l\'obiettivo (showGoal)', () => {
    const user = (over) => () => json({ weekly_goal: null, weekly_goal_default: 3, ...over });
    const addWithGoal = async () => {
      const { result } = await withPlans();
      await act(async () => { await result.current.addDay(plan, { showGoal: true }); });
      return result.current.snackbar.message;
    };

    it('«porta a»: rilegge l\'utente e dice l\'obiettivo in vigore, con il plurale', async () => {
      world({ user: user({ weekly_goal_default: 4 }) });
      expect(await addWithGoal()).toBe('Giorno aggiunto. Obiettivo settimanale: 4 allenamenti.');
      world({ user: user({ weekly_goal_default: 1 }) });
      expect(await addWithGoal()).toBe('Giorno aggiunto. Obiettivo settimanale: 1 allenamento.');
    });

    it('«porta a» da mercoledì: dice da quale lunedì vale l\'obiettivo nuovo, non quello in vigore', async () => {
      world({ create: () => json({ message: 'ok', days: [created], weekly_goal: 3 }, 201), user: user({ weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } }) });
      expect(await addWithGoal()).toBe('Giorno aggiunto. Obiettivo settimanale da lunedì 04/01: 4 allenamenti.');
    });

    it('«porta a» con un obiettivo scelto che parte lunedì (6) e una salita dell\'automatico: l\'avviso non promette il lunedì', async () => {
      world({ user: user({ weekly_goal_pending: { goal: 6, from: '2027-01-04' }, weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } }) });
      expect(await addWithGoal()).toBe('Giorno aggiunto. Obiettivo settimanale: 3 allenamenti.');
    });

    it('«porta a»: la rilettura parte dopo la risposta di create_days.php', async () => {
      world({ user: user({ weekly_goal_default: 4 }) });
      await addWithGoal();
      const order = fetch.mock.calls.map(([url]) => String(url)).filter((u) => u.includes('create_days.php') || u.includes('user/read.php'));
      expect(order.at(-2)).toContain('create_days.php');
      expect(order.at(-1)).toContain('user/read.php');
    });

    it.each([
      ['la rilettura cade', () => Promise.reject(new TypeError('Failed to fetch'))],
      ['la risposta non è JSON', () => notJson()],
      ['obiettivo scelto in vigore', user({ weekly_goal: 5 })],
    ])('«porta a», %s: l\'avviso resta «Giorno aggiunto.» e il giorno è a schermo', async (_name, answer) => {
      world({ user: answer, afterAdd: () => new Promise(() => {}) });
      const { result } = await withPlans();
      let ok;
      await act(async () => { ok = await result.current.addDay(plan, { showGoal: true }); });
      expect(ok).toBe(true);
      expect(result.current.snackbar).toMatchObject({ severity: 'success', message: 'Giorno aggiunto.' });
      expect(result.current.workoutPlans[0].days.at(-1)).toMatchObject({ id: 73 });
    });

    it('«resta a»: come prima, l\'obiettivo della risposta e nessuna rilettura dell\'utente', async () => {
      world({ create: () => json({ message: 'ok', days: [created], weekly_goal: 2 }, 201), user: user({ weekly_goal_default: 4 }) });
      const { result } = await withPlans();
      const reads = callsTo('user/read.php').length;
      await act(async () => { await result.current.addDay(plan, { keepGoal: true, showGoal: true }); });
      expect(result.current.snackbar.message).toBe('Giorno aggiunto. Obiettivo settimanale: 2 allenamenti.');
      expect(callsTo('user/read.php')).toHaveLength(reads);
    });

    it('senza showGoal: «Giorno aggiunto.» e nessuna rilettura dell\'utente', async () => {
      world({ user: user({ weekly_goal_default: 4 }) });
      const { result } = await withPlans();
      const reads = callsTo('user/read.php').length;
      await act(async () => { await result.current.addDay(plan); });
      expect(result.current.snackbar.message).toBe('Giorno aggiunto.');
      expect(callsTo('user/read.php')).toHaveLength(reads);
    });
  });

  it('la rilettura silenziosa parte dopo l\'aggiunta e il suo stato sostituisce quello locale', async () => {
    const reread = { ...plan, days: [...plan.days, { id: 73, name: 'Giorno 4', exercises: [] }] };
    world({ afterAdd: () => Promise.resolve(json({ records: [reread] })) });
    const { result } = await withPlans();
    const before = callsTo('read_plans.php').length;
    await act(async () => { await result.current.addDay(plan); });
    await waitFor(() => expect(callsTo('read_plans.php')).toHaveLength(before + 1));
    expect(result.current.workoutPlans[0].days.map((d) => d.name)).toEqual(['Giorno 1', 'Giorno 3', 'Giorno 4']);
  });

  it('se la rilettura cade il giorno resta a schermo, nessun avviso rosso e una riga in console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ afterAdd: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { result } = await withPlans();
    await act(async () => { await result.current.addDay(plan); });
    await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(1));
    expect(result.current.workoutPlans[0].days.map((d) => d.name)).toEqual(['Giorno 1', 'Giorno 3', 'Giorno 4']);
    expect(result.current.snackbar).toMatchObject({ severity: 'success', message: 'Giorno aggiunto.' });
  });

  // Le riletture arrivano nell'ordine che si vuole: `reads[n]` si risolve a mano
  const lateReads = ({ start, creates }) => {
    const reads = [];
    let createCount = 0;
    vi.stubGlobal('fetch', vi.fn((url) => {
      const target = String(url);
      if (target.includes('create_days.php')) { const next = creates[createCount]; createCount += 1; return Promise.resolve(json(next, 201)); }
      if (target.includes('update_exercise.php')) return Promise.resolve(json({ success: true }));
      if (target.includes('read_plans.php')) {
        if (reads.length === 0 && !callsTo('create_days.php').length) { reads.push(null); return Promise.resolve(json({ records: [start] })); }
        return new Promise((resolve) => reads.push(resolve));
      }
      return Promise.resolve(json({}));
    }));
    return reads;
  };
  const three = { id: 7, name: 'Scheda', is_active: 1, days: [1, 2, 3].map((n) => ({ id: 70 + n, name: `Giorno ${n}`, exercises: [] })) };
  const dayRecord = (n) => ({ id: 70 + n, name: `Giorno ${n}`, exercises: [] });
  const createDaysAnswer = (n) => ({ message: 'ok', days: [{ id: String(70 + n), name: `Giorno ${n}`, day_order: String(n) }], weekly_goal: n });
  // La risposta di read_plans.php, da dare a mano a una lettura in sospeso
  const readAnswer = (records) => ({ ok: true, status: 200, json: async () => ({ records }) });

  it('due aggiunte di fila: la rilettura della prima, arrivata dopo quella della seconda, non copre lo stato più nuovo', async () => {
    const reads = lateReads({ start: three, creates: [createDaysAnswer(4), createDaysAnswer(5)] });
    const { result } = await withPlans();
    await act(async () => { await result.current.addDay(three); });
    const afterFirst = result.current.workoutPlans[0];
    await act(async () => { await result.current.addDay(afterFirst); });
    expect(result.current.workoutPlans[0].days.map((d) => d.name)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3', 'Giorno 4', 'Giorno 5']);
    // reads[1] = rilettura della prima aggiunta (vede 4 giorni), reads[2] = quella della seconda (vede 5)
    await act(async () => { reads[2](readAnswer([{ ...three, days: [1, 2, 3, 4, 5].map(dayRecord) }])); });
    await act(async () => { reads[1](readAnswer([{ ...three, days: [1, 2, 3, 4].map(dayRecord) }])); });
    expect(result.current.workoutPlans[0].days.map((d) => d.name)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3', 'Giorno 4', 'Giorno 5']);
  });

  // Una scheda da 3 giorni con un esercizio nel primo, e le riletture in sospeso (`reads`, vedi lateReads)
  const planWithExercise = () => {
    const sets = [{ set_number: 1, kind: 'working', reps_min: 8, reps_max: 8, to_failure: false, intensity_technique: null }];
    const exercise = { id: 701, exercise_name: 'Panca', rest: 60, notes: '', planned_sets: sets };
    const start = { ...three, days: [{ ...dayRecord(1), exercises: [exercise] }, dayRecord(2), dayRecord(3)] };
    return { sets, exercise, start, reads: lateReads({ start, creates: [createDaysAnswer(4)] }) };
  };
  it('aggiunta e poi salvataggio di un esercizio: la rilettura dell\'aggiunta, arrivata dopo il salvataggio con i valori vecchi, non li rimette', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sets, exercise, start, reads } = planWithExercise();
    const { result } = await withPlans();
    await act(async () => { await result.current.addDay(start); });
    await act(async () => { await result.current.updateExercise({ dayId: 71, exercise }, { plannedSets: sets, rest: '120', notes: 'Nuove' }, vi.fn()); });
    const exerciseNow = () => result.current.workoutPlans[0].days[0].exercises[0];
    expect(exerciseNow()).toMatchObject({ rest: 120, notes: 'Nuove' });
    // la rilettura dell'aggiunta (reads[1]) arriva ora, con i valori di prima del salvataggio
    await act(async () => { reads[1](readAnswer([{ ...start, days: [...start.days, dayRecord(4)] }])); });
    expect(exerciseNow()).toMatchObject({ rest: 120, notes: 'Nuove' });
  });

  it('salvataggio e poi aggiunta: la rilettura del salvataggio, arrivata dopo l\'aggiunta, non fa sparire il giorno nuovo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sets, exercise, start, reads } = planWithExercise();
    const { result } = await withPlans();
    await act(async () => { await result.current.updateExercise({ dayId: 71, exercise }, { plannedSets: sets, rest: '120', notes: 'Nuove' }, vi.fn()); });
    await act(async () => { await result.current.addDay(result.current.workoutPlans[0]); });
    expect(result.current.workoutPlans[0].days).toHaveLength(4);
    // la rilettura del salvataggio (reads[1]) arriva ora, quando il giorno nuovo non c'era ancora
    const saved = { ...exercise, rest: 120, notes: 'Nuove' };
    await act(async () => { reads[1](readAnswer([{ ...start, days: [{ ...dayRecord(1), exercises: [saved] }, dayRecord(2), dayRecord(3)] }])); });
    expect(result.current.workoutPlans[0].days.map((d) => d.name)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3', 'Giorno 4']);
  });

  it('rete assente: «Connessione non riuscita. Riprova.», false e nessun giorno', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ create: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.addDay(plan); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Connessione non riuscita. Riprova.' });
    expect(result.current.workoutPlans[0].days).toHaveLength(2);
  });

  it('409: il testo del server, false e nessun giorno', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ create: () => json({ success: false, code: 'too_many_days', message: 'Una scheda può avere al massimo 4 giorni.' }, 409) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.addDay(plan); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Una scheda può avere al massimo 4 giorni.' });
    expect(result.current.workoutPlans[0].days).toHaveLength(2);
    expect(callsTo('read_plans.php')).toHaveLength(1);
  });

  // Dalla finestra della scelta sull'obiettivo si passa `onError`: il testo va lì, non alla notifica della pagina
  it.each([
    ['rete assente', () => Promise.reject(new TypeError('Failed to fetch')), 'Connessione non riuscita. Riprova.'],
    ['409', () => json({ success: false, code: 'too_many_days', message: 'Una scheda può avere al massimo 4 giorni.' }, 409), 'Una scheda può avere al massimo 4 giorni.'],
    ['errore senza testo', () => json({}, 500), 'Errore nell\'aggiunta del giorno'],
  ])('con onError (%s): il testo va a onError, la notifica non si apre, false e nessun giorno', async (_name, create, text) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ create });
    const { result } = await withPlans();
    const onError = vi.fn();
    let ok;
    await act(async () => { ok = await result.current.addDay(plan, { keepGoal: true, showGoal: true, onError }); });
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(text);
    expect(result.current.snackbar.open).toBe(false);
    expect(result.current.workoutPlans[0].days).toHaveLength(2);
  });

  it('con onError, ad aggiunta riuscita onError non parte e la riuscita esce nella notifica', async () => {
    world();
    const { result } = await withPlans();
    const onError = vi.fn();
    await act(async () => { await result.current.addDay(plan, { onError }); });
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'success', message: 'Giorno aggiunto.' });
  });
});

describe('renameDay e la rilettura silenziosa dopo la rinomina e dopo l\'aggiunta di un giorno', () => {
  const plan = {
    id: 7, name: 'Scheda', is_active: 1,
    days: [{ id: 71, name: 'Giorno 1', day_order: 1, exercises: [] }, { id: 72, name: 'Giorno 2', day_order: 2, exercises: [] }],
  };
  const bodyOf = ([, init]) => JSON.parse(init.body);
  const answer = (name = 'Gambe', id = 72) => json({ success: true, message: 'Giorno rinominato.', day: { id, name, day_order: 2 } });
  const names = (result) => result.current.workoutPlans[0].days.map((d) => d.name);
  // read_plans: `records` (dopo la rinomina `afterUpdate`, se c'è); update_day: `update`
  const world = ({ update = () => answer(), afterUpdate } = {}) => {
    let updated = false;
    vi.stubGlobal('fetch', vi.fn((url) => {
      const target = String(url);
      if (target.includes('update_day.php')) { updated = true; return Promise.resolve(update()); }
      if (target.includes('read_plans.php')) return afterUpdate && updated ? afterUpdate() : Promise.resolve(json({ records: [plan] }));
      return Promise.resolve(json({}));
    }));
  };
  const withPlans = async () => {
    const hook = await mounted();
    await waitFor(() => expect(hook.result.current.plansLoaded).toBe(true));
    return hook;
  };

  it('una sola richiesta a update_day.php, con l\'id del giorno e il nome', async () => {
    world();
    const { result } = await withPlans();
    await act(async () => { await result.current.renameDay(plan.days[1], 'Gambe'); });
    expect(callsTo('update_day.php')).toHaveLength(1);
    expect(callsTo('update_day.php')[0][1].method).toBe('POST');
    expect(bodyOf(callsTo('update_day.php')[0])).toEqual({ day_id: 72, name: 'Gambe' });
  });

  it('a risposta riuscita il nome a schermo è quello della risposta, subito, anche se la rilettura non arriva mai; avviso «Giorno rinominato.»', async () => {
    world({ update: () => answer('Gambe'), afterUpdate: () => new Promise(() => {}) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.renameDay(plan.days[1], '  Gambe  '); });
    expect(ok).toBe(true);
    expect(names(result)).toEqual(['Giorno 1', 'Gambe']);
    expect(result.current.workoutPlans[0].days[1]).toMatchObject({ id: 72, day_order: 2, exercises: [] });
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'success', message: 'Giorno rinominato.' });
  });

  it('se la rilettura cade il nome nuovo resta, nessun avviso rosso e una riga in console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ afterUpdate: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { result } = await withPlans();
    await act(async () => { await result.current.renameDay(plan.days[1], 'Gambe'); });
    await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(1));
    expect(names(result)).toEqual(['Giorno 1', 'Gambe']);
    expect(result.current.snackbar).toMatchObject({ severity: 'success', message: 'Giorno rinominato.' });
  });

  it('la rilettura silenziosa parte dopo la rinomina e il suo stato sostituisce quello locale', async () => {
    const reread = { ...plan, days: [plan.days[0], { ...plan.days[1], name: 'Gambe' }, { id: 73, name: 'Aggiunto altrove', day_order: 3, exercises: [] }] };
    world({ afterUpdate: () => Promise.resolve(json({ records: [reread] })) });
    const { result } = await withPlans();
    const before = callsTo('read_plans.php').length;
    await act(async () => { await result.current.renameDay(plan.days[1], 'Gambe'); });
    await waitFor(() => expect(callsTo('read_plans.php')).toHaveLength(before + 1));
    await waitFor(() => expect(names(result)).toEqual(['Giorno 1', 'Gambe', 'Aggiunto altrove']));
  });

  // Le riletture arrivano nell'ordine che si vuole: `reads[n]` si risolve a mano
  const lateReads = () => {
    const reads = [];
    vi.stubGlobal('fetch', vi.fn((url) => {
      const target = String(url);
      if (target.includes('update_day.php')) {
        const sent = JSON.parse(fetch.mock.calls.findLast(([u]) => String(u).includes('update_day.php'))[1].body);
        return Promise.resolve(answer(sent.name, sent.day_id));
      }
      if (target.includes('read_plans.php')) {
        if (reads.length === 0) { reads.push(null); return Promise.resolve(json({ records: [plan] })); }
        return new Promise((resolve) => reads.push(resolve));
      }
      return Promise.resolve(json({}));
    }));
    return reads;
  };
  const readAnswer = (days) => ({ ok: true, status: 200, json: async () => ({ records: [{ ...plan, days }] }) });
  const dayNamed = (id, name) => ({ id, name, day_order: id - 70, exercises: [] });

  it('due rinomine di fila: la rilettura della prima, arrivata dopo quella della seconda, non copre lo stato più nuovo', async () => {
    const reads = lateReads();
    const { result } = await withPlans();
    await act(async () => { await result.current.renameDay(plan.days[1], 'Prima'); });
    await act(async () => { await result.current.renameDay(plan.days[1], 'Seconda'); });
    expect(names(result)).toEqual(['Giorno 1', 'Seconda']);
    // reads[1] = rilettura della prima rinomina (vede «Prima»), reads[2] = quella della seconda (vede «Seconda»)
    await act(async () => { reads[2](readAnswer([dayNamed(71, 'Giorno 1'), dayNamed(72, 'Seconda')])); });
    await act(async () => { reads[1](readAnswer([dayNamed(71, 'Giorno 1'), dayNamed(72, 'Prima')])); });
    expect(names(result)).toEqual(['Giorno 1', 'Seconda']);
  });

  it('rinomina e poi aggiunta di un giorno: la rilettura della rinomina, arrivata dopo l\'aggiunta, non fa sparire il giorno nuovo', async () => {
    const reads = lateReads();
    const { result } = await withPlans();
    await act(async () => { await result.current.renameDay(plan.days[1], 'Gambe'); });
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (String(url).includes('create_days.php')) return Promise.resolve(json({ message: 'ok', days: [{ id: '73', name: 'Giorno 3', day_order: '3' }], weekly_goal: 3 }, 201));
      return new Promise(() => {});
    }));
    await act(async () => { await result.current.addDay(result.current.workoutPlans[0]); });
    expect(names(result)).toEqual(['Giorno 1', 'Gambe', 'Giorno 3']);
    await act(async () => { reads[1](readAnswer([dayNamed(71, 'Giorno 1'), dayNamed(72, 'Gambe')])); });
    expect(names(result)).toEqual(['Giorno 1', 'Gambe', 'Giorno 3']);
  });

  // Smontato l'hook, la rilettura silenziosa che risolve dopo non scrive più lo stato. React 18 non avvisa e non cambia
  // nulla a schermo, quindi lo si vede da `activeFirst`, che gira solo se la rilettura viene applicata: ordina le schede
  // e legge `is_active` di ciascuna (qui con un contatore).
  const lateRereadOfTwoPlans = () => {
    let resolveReread;
    let reads = 0;
    const countedPlan = (id) => ({ id, name: `Scheda ${id}`, days: [], get is_active() { reads += 1; return 0; } });
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      if (target.includes('update_day.php')) return Promise.resolve(answer('Gambe'));
      if (target.includes('create_days.php')) return Promise.resolve(json({ message: 'ok', days: [{ id: '73', name: 'Giorno 3', day_order: '3' }], weekly_goal: 3 }, 201));
      if (target.includes('read_plans.php') && fetchMock.mock.calls.filter(([u]) => String(u).includes('read_plans.php')).length > 1) {
        return new Promise((resolve) => { resolveReread = () => resolve(json({ records: [countedPlan(1), countedPlan(2)] })); });
      }
      return Promise.resolve(json({ records: [plan] }));
    });
    vi.stubGlobal('fetch', fetchMock);
    return { resolveReread: () => resolveReread(), reads: () => reads };
  };

  it.each([
    ['la rinomina', (hook) => hook.result.current.renameDay(plan.days[1], 'Gambe')],
    ['l\'aggiunta di un giorno', (hook) => hook.result.current.addDay(plan)],
  ])('smontato l\'hook prima che la rilettura silenziosa dopo %s risolva, la risposta si scarta senza toccare lo stato e senza errori', async (_label, act1) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { resolveReread, reads } = lateRereadOfTwoPlans();
    const hook = await withPlans();
    await act(async () => { await act1(hook); });
    expect(callsTo('read_plans.php')).toHaveLength(2);
    hook.unmount();
    await act(async () => { resolveReread(); });
    expect(reads()).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it('rete assente: «Connessione non riuscita. Riprova.», false, il nome resta e nessuna rilettura', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ update: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.renameDay(plan.days[1], 'Gambe'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Connessione non riuscita. Riprova.' });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2']);
    expect(callsTo('read_plans.php')).toHaveLength(1);
  });

  it.each([
    [409, { success: false, code: 'plan_read_only', message: 'Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni.' }],
    [400, { success: false, code: 'day_name_invalid', message: 'Il nome del giorno può avere al massimo 50 caratteri.' }],
  ])('%i: il testo del server, false, il nome resta e nessuna rilettura', async (status, body) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ update: () => json(body, status) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.renameDay(plan.days[1], 'Gambe'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: body.message });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2']);
    expect(callsTo('read_plans.php')).toHaveLength(1);
  });

  it('risposta senza testo (nemmeno JSON): il testo del server tradotto', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ update: () => notJson(504) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.renameDay(plan.days[1], 'Gambe'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Il server non risponde. Riprova tra poco.' });
  });

  it('un 404 senza JSON (l\'endpoint non c\'è: immagine precedente con la pagina già aperta): il testo del server tradotto, false, il nome resta', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ update: () => notJson(404) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.renameDay(plan.days[1], 'Gambe'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Il server non risponde. Riprova tra poco.' });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2']);
  });

  // Dalla finestra «Rinomina giorno» si passa `onError`: il testo va lì, non alla notifica della pagina
  it.each([
    ['rete assente', () => Promise.reject(new TypeError('Failed to fetch')), 'Connessione non riuscita. Riprova.'],
    ['409', () => json({ success: false, code: 'plan_read_only', message: 'Scheda in sola lettura.' }, 409), 'Scheda in sola lettura.'],
    ['risposta che non è JSON', () => notJson(504), 'Il server non risponde. Riprova tra poco.'],
    ['errore senza testo', () => json({}, 500), 'Errore nella rinomina del giorno'],
  ])('con onError (%s): il testo va a onError, la notifica non si apre, false, il nome resta', async (_name, update, text) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ update });
    const { result } = await withPlans();
    const onError = vi.fn();
    let ok;
    await act(async () => { ok = await result.current.renameDay(plan.days[1], 'Gambe', onError); });
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(text);
    expect(result.current.snackbar.open).toBe(false);
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2']);
  });

  it('con onError, a rinomina riuscita onError non parte e la riuscita esce nella notifica', async () => {
    world();
    const { result } = await withPlans();
    const onError = vi.fn();
    await act(async () => { await result.current.renameDay(plan.days[1], 'Gambe', onError); });
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'success', message: 'Giorno rinominato.' });
  });
});

describe('moveDay', () => {
  const dayOf = (id, name, order, exercises = []) => ({ id, name, day_order: order, exercises });
  const plan = {
    id: 7, name: 'Scheda', is_active: 1,
    days: [dayOf(71, 'Giorno 1', 1, [{ id: 701 }]), dayOf(72, 'Giorno 2', 2, [{ id: 702 }]), dayOf(73, 'Giorno 3', 3)],
  };
  const bodyOf = ([, init]) => JSON.parse(init.body);
  const names = (result) => result.current.workoutPlans[0].days.map((d) => d.name);
  // La risposta di reorder_day.php con i giorni nell'ordine dato (id e nome, day_order 1..n)
  const answer = (...order) => json({ success: true, message: 'Ordine dei giorni aggiornato.', days: order.map((d, i) => ({ id: d.id, name: d.name, day_order: i + 1 })) });
  // Dopo lo spostamento read_plans risponde con `afterMove` (se c'è), prima con la scheda com'è
  const world = ({ move = () => answer(plan.days[1], plan.days[0], plan.days[2]), afterMove } = {}) => {
    let moved = false;
    vi.stubGlobal('fetch', vi.fn((url) => {
      const target = String(url);
      if (target.includes('reorder_day.php')) { moved = true; return Promise.resolve(move()); }
      if (target.includes('read_plans.php')) return afterMove && moved ? afterMove() : Promise.resolve(json({ records: [plan] }));
      return Promise.resolve(json({}));
    }));
  };
  const withPlans = async () => {
    const hook = await mounted();
    await waitFor(() => expect(hook.result.current.plansLoaded).toBe(true));
    return hook;
  };

  it('una sola POST a reorder_day.php, con l\'id del giorno e la direzione', async () => {
    world();
    const { result } = await withPlans();
    await act(async () => { await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(callsTo('reorder_day.php')).toHaveLength(1);
    expect(callsTo('reorder_day.php')[0][1].method).toBe('POST');
    expect(bodyOf(callsTo('reorder_day.php')[0])).toEqual({ day_id: 71, direction: 'down' });
  });

  it('a risposta riuscita l\'ordine a schermo è quello della risposta, subito, anche se la rilettura non arriva mai; i giorni tengono i loro esercizi e il day_order nuovo; avviso di riuscita', async () => {
    world({ afterMove: () => new Promise(() => {}) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(ok).toBe(true);
    expect(names(result)).toEqual(['Giorno 2', 'Giorno 1', 'Giorno 3']);
    expect(result.current.workoutPlans[0].days.map((d) => [d.id, d.day_order, d.exercises.map((e) => e.id)])).toEqual([[72, 1, [702]], [71, 2, [701]], [73, 3, []]]);
    expect(result.current.snackbar).toMatchObject({ open: true, severity: 'success', message: 'Ordine dei giorni aggiornato.' });
  });

  it('se la rilettura cade l\'ordine nuovo resta, nessun avviso rosso e una riga in console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ afterMove: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { result } = await withPlans();
    await act(async () => { await result.current.moveDay(plan, plan.days[0], 'down'); });
    await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(1));
    expect(names(result)).toEqual(['Giorno 2', 'Giorno 1', 'Giorno 3']);
    expect(result.current.snackbar).toMatchObject({ severity: 'success' });
  });

  it('la rilettura silenziosa parte dopo lo spostamento e il suo stato sostituisce quello locale', async () => {
    const reread = { ...plan, days: [plan.days[1], plan.days[0], plan.days[2], dayOf(74, 'Aggiunto altrove', 4)] };
    world({ afterMove: () => Promise.resolve(json({ records: [reread] })) });
    const { result } = await withPlans();
    const before = callsTo('read_plans.php').length;
    await act(async () => { await result.current.moveDay(plan, plan.days[0], 'down'); });
    await waitFor(() => expect(callsTo('read_plans.php')).toHaveLength(before + 1));
    await waitFor(() => expect(names(result)).toEqual(['Giorno 2', 'Giorno 1', 'Giorno 3', 'Aggiunto altrove']));
  });

  it('un giorno della risposta che a schermo non c\'è non si inventa; uno che nella risposta manca resta in fondo', async () => {
    world({ move: () => answer(plan.days[2], dayOf(99, 'Altrove', 2), plan.days[0]), afterMove: () => new Promise(() => {}) });
    const { result } = await withPlans();
    await act(async () => { await result.current.moveDay(plan, plan.days[2], 'up'); });
    expect(names(result)).toEqual(['Giorno 3', 'Giorno 1', 'Giorno 2']);
  });

  // Le riletture arrivano nell'ordine che si vuole: `reads[n]` si risolve a mano
  const lateReads = () => {
    const reads = [];
    vi.stubGlobal('fetch', vi.fn((url) => {
      const target = String(url);
      if (target.includes('reorder_day.php')) {
        const sent = JSON.parse(fetch.mock.calls.findLast(([u]) => String(u).includes('reorder_day.php'))[1].body);
        return Promise.resolve(sent.direction === 'down' ? answer(plan.days[1], plan.days[0], plan.days[2]) : answer(plan.days[0], plan.days[1], plan.days[2]));
      }
      if (target.includes('read_plans.php')) {
        if (reads.length === 0) { reads.push(null); return Promise.resolve(json({ records: [plan] })); }
        return new Promise((resolve) => reads.push(resolve));
      }
      return Promise.resolve(json({}));
    }));
    return reads;
  };
  const readOf = (...days) => ({ ok: true, status: 200, json: async () => ({ records: [{ ...plan, days }] }) });

  it('due spostamenti di fila: la rilettura del primo, arrivata dopo quella del secondo, non copre lo stato più nuovo', async () => {
    const reads = lateReads();
    const { result } = await withPlans();
    await act(async () => { await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(names(result)).toEqual(['Giorno 2', 'Giorno 1', 'Giorno 3']);
    await act(async () => { await result.current.moveDay(plan, plan.days[0], 'up'); });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3']);
    // reads[1] = rilettura del primo spostamento (vede il giorno 2 per primo), reads[2] = quella del secondo
    await act(async () => { reads[2](readOf(plan.days[0], plan.days[1], plan.days[2])); });
    await act(async () => { reads[1](readOf(plan.days[1], plan.days[0], plan.days[2])); });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3']);
  });

  it('smontato l\'hook prima che la rilettura risolva, la risposta si scarta senza toccare lo stato e senza errori', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    let resolveReread;
    let reads = 0;
    const countedPlan = (id) => ({ id, name: `Scheda ${id}`, days: [], get is_active() { reads += 1; return 0; } });
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      if (target.includes('reorder_day.php')) return Promise.resolve(answer(plan.days[1], plan.days[0], plan.days[2]));
      if (target.includes('read_plans.php') && fetchMock.mock.calls.filter(([u]) => String(u).includes('read_plans.php')).length > 1) {
        return new Promise((resolve) => { resolveReread = () => resolve(json({ records: [countedPlan(1), countedPlan(2)] })); });
      }
      return Promise.resolve(json({ records: [plan] }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const hook = await withPlans();
    await act(async () => { await hook.result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(callsTo('read_plans.php')).toHaveLength(2);
    hook.unmount();
    await act(async () => { resolveReread(); });
    expect(reads).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('rete assente: «Connessione non riuscita. Riprova.», false, l\'ordine resta e nessuna rilettura', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ move: () => Promise.reject(new TypeError('Failed to fetch')) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Connessione non riuscita. Riprova.' });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3']);
    expect(callsTo('read_plans.php')).toHaveLength(1);
  });

  it.each([
    [404, { success: false, message: 'Risorsa non trovata.' }],
    [409, { success: false, code: 'plan_read_only', message: 'Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni.' }],
    [400, { success: false, message: 'Direzione non valida. Usare "up" o "down".' }],
  ])('%i: il testo del server, false, l\'ordine resta e nessuna rilettura', async (status, body) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ move: () => json(body, status) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: body.message });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3']);
    expect(callsTo('read_plans.php')).toHaveLength(1);
  });

  it('un 404 senza JSON (l\'endpoint non c\'è: immagine precedente con la pagina già aperta): il testo del server tradotto, false, l\'ordine resta', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ move: () => notJson(404) });
    const { result } = await withPlans();
    let ok;
    await act(async () => { ok = await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(ok).toBe(false);
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Il server non risponde. Riprova tra poco.' });
    expect(names(result)).toEqual(['Giorno 1', 'Giorno 2', 'Giorno 3']);
  });

  it('un errore senza testo del server mostra il testo di riserva dello spostamento', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    world({ move: () => json({ success: false }, 500) });
    const { result } = await withPlans();
    await act(async () => { await result.current.moveDay(plan, plan.days[0], 'down'); });
    expect(result.current.snackbar).toMatchObject({ severity: 'error', message: 'Errore nello spostamento del giorno' });
  });
});

describe('l\'obiettivo settimanale prima di un\'azione', () => {
  const user = (over) => ({ weekly_goal: null, weekly_goal_default: 3, ...over });
  const readWith = (answer) => vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve(
    String(url).includes('user/read.php') ? answer() : json({ records: [] }),
  )));
  const rise = (from, to) => ({ from, to, rises: true });
  const drop = (from, to) => ({ from, to, rises: false });

  describe('readGoalBeforeAddDay(giorni della scheda)', () => {
    it('obiettivo automatico uguale ai giorni (3): aggiungendo sale da 3 a 4', async () => {
      readWith(() => json(user()));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeAddDay(3)).resolves.toEqual(rise(3, 4));
    });

    it('obiettivo scelto dall\'utente: nessuna scelta', async () => {
      readWith(() => json(user({ weekly_goal: 5 })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeAddDay(3)).resolves.toBeNull();
    });

    it('con un obiettivo scelto che parte lunedì (6): la salita dell\'automatico non ha effetto, nessuna scelta', async () => {
      readWith(() => json(user({ weekly_goal_pending: { goal: 6, from: '2027-01-04' } })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeAddDay(3)).resolves.toBeNull();
    });

    it('primo giorno di una scheda attiva senza giorni (obiettivo 3 → 1): è una discesa che vale subito, nessuna scelta', async () => {
      readWith(() => json(user()));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeAddDay(0)).resolves.toBeNull();
    });

    it('con una salita già rimandata (in vigore 3, da lunedì 4) e un altro giorno sulla scheda da 4: sale da 3 a 5, da quello in vigore', async () => {
      readWith(() => json(user({ weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeAddDay(4)).resolves.toEqual(rise(3, 5));
    });

    it('server vecchio (nessun campo del cambio rimandato): come senza salita rimandata', async () => {
      readWith(() => json({ weekly_goal: null, weekly_goal_default: 3 }));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeAddDay(3)).resolves.toEqual(rise(3, 4));
    });

    it('con 7 giorni o più non serve nemmeno leggere: nessuna scelta', async () => {
      readWith(() => json(user({ weekly_goal_default: 7 })));
      const { result } = await mounted();
      const reads = callsTo('user/read.php').length;
      await expect(result.current.readGoalBeforeAddDay(7)).resolves.toBeNull();
      await expect(result.current.readGoalBeforeAddDay(9)).resolves.toBeNull();
      expect(callsTo('user/read.php')).toHaveLength(reads);
    });

    it('lettura che rigetta: avviso di rete, undefined', async () => {
      const hook = await mounted();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      readWith(() => Promise.reject(new TypeError('Failed to fetch')));
      let outcome = 'non chiamata';
      await act(async () => { outcome = await hook.result.current.readGoalBeforeAddDay(3); });
      expect(outcome).toBeUndefined();
      expect(hook.result.current.snackbar).toMatchObject({ severity: 'error', message: 'Connessione non riuscita. Riprova.' });
    });

    it.each([
      ['la lettura arriva', (settle) => settle.resolve(json(user()))],
      ['la lettura cade', (settle) => settle.reject(new TypeError('Failed to fetch'))],
    ])('hook smontato mentre l\'obiettivo si legge, poi %s: undefined (non si aggiunge niente), nessun errore in console', async (_name, finish) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const hook = await mounted();
      const settle = {};
      vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve, reject) => { settle.resolve = resolve; settle.reject = reject; })));
      const read = hook.result.current.readGoalBeforeAddDay(3);
      hook.unmount();
      finish(settle);
      await expect(read).resolves.toBeUndefined();
      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  describe('readGoalBeforeDeleteDay(giorni della scheda)', () => {
    it('con l\'obiettivo automatico uguale ai giorni (4) scende da 4 a 3', async () => {
      readWith(() => json(user({ weekly_goal_default: 4 })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeDeleteDay(4)).resolves.toEqual(drop(4, 3));
    });

    it('nella settimana di una salita rimandata (in vigore 3, da lunedì 5) e un giorno tolto dalla scheda da 5: resta una salita, da 3 a 4', async () => {
      readWith(() => json(user({ weekly_goal_default_pending: { goal: 5, from: '2027-01-04' } })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeDeleteDay(5)).resolves.toEqual(rise(3, 4));
    });

    it('la salita rimandata si annulla (in vigore 3, da lunedì 4, scheda da 4 senza un giorno): nessuna riga', async () => {
      readWith(() => json(user({ weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeDeleteDay(4)).resolves.toBeNull();
    });

    it.each([
      ['obiettivo scelto', user({ weekly_goal: 5, weekly_goal_default: 4 }), 4],
      ['più di 7 giorni: l\'obiettivo resta 7', user({ weekly_goal_default: 7 }), 8],
    ])('eliminando: %s: nessuna riga', async (_name, answer, days) => {
      readWith(() => json(answer));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeDeleteDay(days)).resolves.toBeNull();
    });

    it('con più di 7 giorni non legge niente', async () => {
      readWith(() => json(user({ weekly_goal_default: 7 })));
      const { result } = await mounted();
      const reads = callsTo('user/read.php').length;
      await result.current.readGoalBeforeDeleteDay(8);
      expect(callsTo('user/read.php')).toHaveLength(reads);
    });

    it('eliminando, lettura che rigetta: nessuna riga e nessun avviso', async () => {
      const hook = await mounted();
      readWith(() => Promise.reject(new TypeError('Failed to fetch')));
      await expect(hook.result.current.readGoalBeforeDeleteDay(4)).resolves.toBeNull();
      expect(hook.result.current.snackbar.open).toBe(false);
    });
  });

  describe('readGoalAfterDelete(): senza scheda attiva l\'obiettivo vale 3', () => {
    it('da 5 scende a 3', async () => {
      readWith(() => json(user({ weekly_goal_default: 5 })));
      const { result } = await mounted();
      await expect(result.current.readGoalAfterDelete()).resolves.toEqual(drop(5, 3));
    });

    it('da 1 o 2 sale a 3 (da mercoledì vale dal lunedì)', async () => {
      readWith(() => json(user({ weekly_goal_default: 1 })));
      const { result } = await mounted();
      await expect(result.current.readGoalAfterDelete()).resolves.toEqual(rise(1, 3));
    });

    it.each([
      ['già 3', user()],
      ['obiettivo scelto', user({ weekly_goal: 2, weekly_goal_default: 1 })],
      ['una salita rimandata che si annulla (in vigore 3, da lunedì 4)', user({ weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } })],
    ])('%s: nessuna riga', async (_name, answer) => {
      readWith(() => json(answer));
      const { result } = await mounted();
      await expect(result.current.readGoalAfterDelete()).resolves.toBeNull();
    });

    it('lettura che rigetta: nessuna riga e nessun avviso', async () => {
      const hook = await mounted();
      readWith(() => Promise.reject(new TypeError('Failed to fetch')));
      await expect(hook.result.current.readGoalAfterDelete()).resolves.toBeNull();
      expect(hook.result.current.snackbar.open).toBe(false);
    });
  });

  describe('readGoalBeforeActivate(giorni della scheda da attivare)', () => {
    it('sale se la scheda ha più giorni dell\'obiettivo in vigore', async () => {
      readWith(() => json(user()));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeActivate(4)).resolves.toEqual(rise(3, 4));
    });

    it('scende se ne ha meno', async () => {
      readWith(() => json(user({ weekly_goal_default: 5 })));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeActivate(3)).resolves.toEqual(drop(5, 3));
    });

    it.each([
      ['la scheda ha tanti giorni quanto l\'obiettivo', user(), 3],
      ['obiettivo scelto', user({ weekly_goal: 2 }), 5],
      ['una scheda senza giorni vale 3', user(), 0],
      ['la scheda porta a quello che già arriverà da lunedì', user({ weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } }), 4],
    ])('%s: nessuna riga', async (_name, answer, days) => {
      readWith(() => json(answer));
      const { result } = await mounted();
      await expect(result.current.readGoalBeforeActivate(days)).resolves.toBeNull();
    });

    it('lettura che rigetta: null e nessun avviso (si attiva senza finestra)', async () => {
      const hook = await mounted();
      readWith(() => Promise.reject(new TypeError('Failed to fetch')));
      await expect(hook.result.current.readGoalBeforeActivate(4)).resolves.toBeNull();
      expect(hook.result.current.snackbar.open).toBe(false);
    });

    it('risposta che non è JSON: null', async () => {
      const hook = await mounted();
      readWith(() => notJson());
      await expect(hook.result.current.readGoalBeforeActivate(4)).resolves.toBeNull();
    });
  });
});

// Ogni rilettura delle schede, quella delle azioni sugli esercizi, sui giorni, sulla scheda e la prima lettura, prende un numero
// quando parte e scrive o avvisa solo se è ancora l'ultima. Le riletture arrivano nell'ordine che si vuole: `reads[n]` si
// risolve o rigetta a mano (reads[0] è la prima lettura, già arrivata).
describe('riletture superate da un\'azione più recente', () => {
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });
  const sets = [{ set_number: 1, kind: 'working', reps_min: 8, reps_max: 8, to_failure: false, intensity_technique: null }];
  const exerciseOf = (id, name) => ({ id, exercise_name: name, rest: 60, notes: '', planned_sets: sets });
  const dayOf = (n, exercises = []) => ({ id: 70 + n, name: `Giorno ${n}`, day_order: n, exercises });
  const start = { id: 7, name: 'Scheda', is_active: 1, days: [dayOf(1, [exerciseOf(701, 'Panca'), exerciseOf(702, 'Croci')]), dayOf(2), dayOf(3)] };
  const names = (result) => result.current.workoutPlans[0].days.map((d) => d.name);
  // La scheda com'è per il server dopo le azioni di `onScreen`: quello che dice la rilettura più recente
  const serverAfter = (onScreen) => ({ ...onScreen[0], days: [...onScreen[0].days, { ...dayOf(9), name: 'Dal server' }] });

  const heldReads = () => {
    const reads = [];
    vi.stubGlobal('fetch', vi.fn((url, init) => {
      const target = String(url);
      if (target.includes('read_plans.php')) {
        if (reads.length === 0) { reads.push(null); return Promise.resolve(json({ records: [start] })); }
        return new Promise((resolve, reject) => { reads.push({ resolve, reject }); });
      }
      if (target.includes('reorder_day.php')) {
        const order = JSON.parse(init.body).direction === 'down' ? [2, 1, 3] : [1, 2, 3];
        return Promise.resolve(json({ success: true, days: order.map((n, i) => ({ id: 70 + n, name: `Giorno ${n}`, day_order: i + 1 })) }));
      }
      if (target.includes('create_days.php')) return Promise.resolve(json({ message: 'ok', days: [{ id: '74', name: 'Giorno 4', day_order: '4' }], weekly_goal: 4 }, 201));
      if (target.includes('update_day.php')) return Promise.resolve(json({ success: true, day: { id: 72, name: 'Gambe', day_order: 2 } }));
      return Promise.resolve(json({ success: true }));
    }));
    return reads;
  };
  const withPlans = async () => {
    const hook = await mounted();
    await waitFor(() => expect(hook.result.current.plansLoaded).toBe(true));
    return hook;
  };
  // Lancia il comando senza aspettare la fine (moveExercise aspetta la sua rilettura) e lascia passare le risposte pronte;
  // ritorna `{ done }` perché una promessa ritornata da una funzione async verrebbe aspettata
  const launch = async (hook, command) => {
    let done;
    await act(async () => { done = command(hook.result.current); await settle(); });
    return { done };
  };
  const arrive = async (read, records) => { await act(async () => { read.resolve(json({ records })); await settle(); }); };
  const fail = async (read) => { await act(async () => { read.reject(new TypeError('Failed to fetch')); await settle(); }); };

  // Azioni che rileggono con fetchWorkoutPlans (dalla pagina di una scheda)
  const rereadingActions = {
    'aggiungere un esercizio': (r) => r.addExercise(71, { id: 5, planned_sets: sets, rest: '60', notes: '' }),
    'eliminare un esercizio': (r) => r.deleteExercise({ dayId: 71, exercise: start.days[0].exercises[0] }),
    'spostare un esercizio': (r) => r.moveExercise(start.days[0], start.days[0].exercises[1], 'up'),
    'eliminare un giorno': (r) => r.deleteDay(start.days[2]),
    'modificare la scheda': (r) => r.updatePlan(start, { name: 'Nuova', description: '' }),
    'attivare la scheda': (r) => r.activatePlan(7),
  };
  // Azioni che rileggono in sottofondo, dopo aver messo a schermo il loro risultato
  const quietActions = {
    'aggiungere un giorno': (r) => r.addDay(start),
    'rinominare un giorno': (r) => r.renameDay(start.days[1], 'Gambe'),
    'spostare un giorno': (r) => r.moveDay(start, start.days[0], 'down'),
    'salvare un esercizio': (r) => r.updateExercise({ dayId: 71, exercise: start.days[0].exercises[0] }, { plannedSets: sets, rest: '120', notes: 'Nuove' }, () => {}),
  };
  const cross = (first, second) => Object.keys(first).flatMap((a) => Object.keys(second).map((b) => [a, b]));

  it.each(cross(rereadingActions, quietActions))('%s, poi %s: la rilettura del primo comando, arrivata dopo, non riporta lo stato vecchio', async (olderName, newerName) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    const older = await launch(hook, rereadingActions[olderName]);
    await launch(hook, quietActions[newerName]);
    const onScreen = hook.result.current.workoutPlans;
    expect(onScreen).not.toEqual([start]);
    // reads[1] = rilettura del primo comando (vede la scheda di prima), reads[2] = quella dell'azione più recente
    await arrive(reads[1], [start]);
    expect(hook.result.current.workoutPlans).toEqual(onScreen);
    await arrive(reads[2], [serverAfter(onScreen)]);
    expect(hook.result.current.workoutPlans).toEqual([serverAfter(onScreen)]);
    await older.done;
  });

  it.each(cross(quietActions, rereadingActions))('%s, poi %s: la rilettura in sottofondo del primo, arrivata dopo quella del secondo, non copre lo stato più nuovo', async (olderName, newerName) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    await launch(hook, quietActions[olderName]);
    const onScreen = hook.result.current.workoutPlans;
    const newer = await launch(hook, rereadingActions[newerName]);
    await arrive(reads[2], [serverAfter(onScreen)]);
    expect(hook.result.current.workoutPlans).toEqual([serverAfter(onScreen)]);
    // la rilettura del primo vede il suo risultato ma non quello che il server ha dopo
    await arrive(reads[1], onScreen);
    expect(hook.result.current.workoutPlans).toEqual([serverAfter(onScreen)]);
    await newer.done;
  });

  it('due azioni che rileggono con fetchWorkoutPlans: la rilettura della prima, arrivata dopo quella della seconda, non copre lo stato più nuovo', async () => {
    const reads = heldReads();
    const hook = await withPlans();
    const first = await launch(hook, rereadingActions['eliminare un esercizio']);
    const second = await launch(hook, rereadingActions['aggiungere un esercizio']);
    const newest = { ...start, days: [dayOf(1), dayOf(2)] };
    await arrive(reads[2], [newest]);
    await arrive(reads[1], [start]);
    expect(hook.result.current.workoutPlans).toEqual([newest]);
    await Promise.all([first.done, second.done]);
  });

  it.each(Object.keys(rereadingActions))('%s, poi lo spostamento di un giorno: la rilettura del primo, superata, che cade non avvisa e non cambia niente', async (olderName) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    const older = await launch(hook, rereadingActions[olderName]);
    await launch(hook, quietActions['spostare un giorno']);
    const onScreen = hook.result.current.workoutPlans;
    const snackbar = hook.result.current.snackbar;
    expect(snackbar).toMatchObject({ severity: 'success', message: 'Ordine dei giorni aggiornato.' });
    await fail(reads[1]);
    expect(hook.result.current.snackbar).toBe(snackbar);
    expect(hook.result.current.workoutPlans).toBe(onScreen);
    expect(hook.result.current.plansError).toBeNull();
    expect(hook.result.current.plansLoaded).toBe(true);
    expect(consoleError).toHaveBeenCalledWith('Error fetching workout plans:', expect.any(TypeError));
    // lo schermo riceve il risultato dalla rilettura più recente
    await arrive(reads[2], [serverAfter(onScreen)]);
    expect(hook.result.current.workoutPlans).toEqual([serverAfter(onScreen)]);
    await older.done;
  });

  it('una rilettura non superata che cade dopo il primo caricamento avvisa in rosso e tiene le schede', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    const onScreen = hook.result.current.workoutPlans;
    const older = await launch(hook, rereadingActions['eliminare un esercizio']);
    await fail(reads[1]);
    expect(hook.result.current.snackbar).toMatchObject({ severity: 'error', message: 'Errore nel caricamento delle schede: Connessione non riuscita. Riprova.' });
    expect(hook.result.current.workoutPlans).toBe(onScreen);
    expect(hook.result.current.plansError).toBeNull();
    await older.done;
  });

  // Limite accettato: la rilettura più recente cade e quella superata, riuscita, è già stata scartata
  it('limite accettato: se cade la rilettura più recente, resta a schermo il risultato dell\'azione e la rilettura superata, anche riuscita, non torna', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    const older = await launch(hook, rereadingActions['eliminare un esercizio']);
    await launch(hook, quietActions['spostare un giorno']);
    const onScreen = hook.result.current.workoutPlans;
    expect(names(hook.result)).toEqual(['Giorno 2', 'Giorno 1', 'Giorno 3']);
    await arrive(reads[1], [start]);
    await fail(reads[2]);
    expect(hook.result.current.workoutPlans).toEqual(onScreen);
    expect(names(hook.result)).toEqual(['Giorno 2', 'Giorno 1', 'Giorno 3']);
    expect(hook.result.current.snackbar).toMatchObject({ severity: 'success', message: 'Ordine dei giorni aggiornato.' });
    expect(hook.result.current.plansError).toBeNull();
    await older.done;
  });

  it('un tentativo ritardato di rereadAfterUpdate, partito prima di una fetchWorkoutPlans, non la supera: il suo risultato vecchio non va a schermo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const exercise = start.days[0].exercises[0];
    await act(async () => { hook.result.current.updateExercise({ dayId: 71, exercise }, { plannedSets: sets, rest: '90', notes: '' }, () => {}); });
    // la prima rilettura cade, il tentativo si ripete dopo 2 secondi (reads[2], in sospeso)
    await act(async () => { reads[1].reject(new TypeError('Failed to fetch')); });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(reads).toHaveLength(3);
    // parte una fetchWorkoutPlans (reads[3]) e arriva prima del tentativo, con l'esercizio aggiunto
    await act(async () => { hook.result.current.addExercise(71, { id: 5, planned_sets: sets, rest: '60', notes: '' }); });
    expect(reads).toHaveLength(4);
    const added = { ...start, days: [{ ...start.days[0], exercises: [...start.days[0].exercises, exerciseOf(5, 'Squat')] }, dayOf(2), dayOf(3)] };
    await act(async () => { reads[3].resolve(json({ records: [added] })); });
    // il tentativo ritardato arriva dopo, con la modifica ma senza l'esercizio aggiunto
    const edited = { ...start, days: [{ ...start.days[0], exercises: [{ ...exercise, rest: 90 }, start.days[0].exercises[1]] }, dayOf(2), dayOf(3)] };
    await act(async () => { reads[2].resolve(json({ records: [edited] })); });
    expect(hook.result.current.workoutPlans).toEqual([added]);
  });

  it('smontato l\'hook con una rilettura in volo: all\'arrivo non scrive niente e non lascia errori in console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reads = heldReads();
    const hook = await withPlans();
    let touched = 0;
    const counted = (id) => ({ id, name: `Scheda ${id}`, days: [], get is_active() { touched += 1; return 0; } });
    const older = await launch(hook, rereadingActions['eliminare un esercizio']);
    hook.unmount();
    await act(async () => { reads[1].resolve(json({ records: [counted(1), counted(2)] })); await settle(); });
    await older.done;
    expect(touched).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
  });

  describe('la prima lettura in StrictMode (sviluppo: l\'effetto parte due volte)', () => {
    // Nessuna lettura risponde da sola: reads[0] è la prima delle due, reads[1] la seconda
    const strictReads = () => {
      const reads = [];
      vi.stubGlobal('fetch', vi.fn((url) => {
        if (String(url).includes('read_plans.php')) return new Promise((resolve, reject) => { reads.push({ resolve, reject }); });
        return Promise.resolve(json({}));
      }));
      return reads;
    };

    it('la prima lettura, superata dalla seconda, non copre le schede della seconda', async () => {
      const reads = strictReads();
      const hook = renderHook(() => usePlans(), { wrapper: StrictMode });
      await waitFor(() => expect(reads).toHaveLength(2));
      await arrive(reads[1], [start]);
      await waitFor(() => expect(hook.result.current.plansLoaded).toBe(true));
      await arrive(reads[0], [{ ...start, name: 'Vecchia' }]);
      expect(hook.result.current.workoutPlans[0].name).toBe('Scheda');
    });

    it('la prima lettura che cade, superata dalla seconda, non lascia nessun errore: se cade anche la seconda l\'errore c\'è', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const reads = strictReads();
      const hook = renderHook(() => usePlans(), { wrapper: StrictMode });
      await waitFor(() => expect(reads).toHaveLength(2));
      await fail(reads[0]);
      expect(hook.result.current.plansError).toBeNull();
      expect(hook.result.current.snackbar.open).toBe(false);
      await fail(reads[1]);
      expect(hook.result.current.plansError).toBeInstanceOf(TypeError);
      expect(hook.result.current.plansLoaded).toBe(false);
      expect(hook.result.current.snackbar.open).toBe(false);
    });
  });
});
