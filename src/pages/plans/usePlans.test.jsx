// Spostamento di un esercizio (un solo comando con la direzione; al primo e all'ultimo posto non parte nessuna richiesta, a spostamento riuscito le schede si rileggono subito),
// rilettura rimandata di updateExercise (parte una volta sola, 2 secondi dopo l'ultima modifica non trovata, con l'avviso; annullata allo smontaggio),
// creazione di una scheda e `plansLoaded`.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import usePlans from './usePlans';
import { json, notJson } from '../../test/dom';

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

  it('restituisce l\'id della scheda creata e rilegge le schede', async () => {
    vi.stubGlobal('fetch', answer(() => json({ plan: { id: 9 }, days: [] }, 201)));
    const { result } = await mounted();
    const reads = callsTo('read_plans.php').length;
    let id;
    await act(async () => { id = await result.current.createPlan({ name: 'A', description: '' }, 2); });
    expect(id).toBe(9);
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
