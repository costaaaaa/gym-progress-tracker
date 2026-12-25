// Inserimento manuale di un allenamento: righe del riscaldamento della scheda (#67)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import RecordWorkoutDialog from './RecordWorkoutDialog';
import { json, notJson } from '../test/dom';
import { plannedSets } from '../test/plannedSets';
import { strayListChildren } from '../test/accessibleNames';
import { closeX, expectXInHeader, expectXActsLikeCancel } from '../test/closeX';
import { expectActionWrapsBelowText } from '../test/alertAction';

vi.mock('../utils/analytics', () => ({ track: vi.fn() }));
// Unità di peso dell'utente: kg salvo i test che la cambiano
const account = vi.hoisted(() => ({ weightUnit: 'kg' }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => account }));

// 2 riscaldamenti + 2 serie da 5, Rest pause sulla seconda
const squat = {
  id: 11, exercise_id: 5, exercise_name: 'Squat', rest: 60, equipment: 'bilanciere',
  planned_sets: plannedSets(2, [{ min: 5, max: 5 }, { min: 5, max: 5, technique: 'Rest Pause' }]),
};
const basePlan = { id: 5, name: 'Gambe', days: [{ id: 3, name: 'Gambe', exercises: [squat] }] };
// 1 riscaldamento + 3 serie con ripetizioni a lista
const listRepsPlan = { id: 5, name: 'Gambe', days: [{ id: 3, name: 'Gambe', exercises: [{ ...squat, planned_sets: plannedSets(1, [{ min: 8, max: 8 }, { min: 6, max: 6 }, { min: 4, max: 4 }]) }] }] };

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(json({ success: true })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); account.weightUnit = 'kg'; });

const open = (activePlan = basePlan) => {
  render(<RecordWorkoutDialog open onClose={() => {}} activePlan={activePlan} />);
  fireEvent.mouseDown(screen.getByRole('combobox'));
  fireEvent.click(screen.getByRole('option', { name: 'Gambe' }));
};
const toggles = () => [1, 2, 3, 4].map((n) => screen.getByRole('checkbox', { name: `Risc. (riscaldamento), serie ${n}` }));
const fill = (row, weight, reps) => {
  fireEvent.change(screen.getAllByLabelText('Peso (kg)')[row], { target: { value: weight } });
  fireEvent.change(screen.getAllByLabelText('Ripetizioni')[row], { target: { value: reps } });
};
const save = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salva' })); });
  const call = fetchMock.mock.calls.find(([url]) => url.includes('record_workout.php'));
  return JSON.parse(call[1].body);
};

describe('righe di un esercizio con riscaldamento', () => {
  it('prima le righe di riscaldamento (già attivate), poi le serie; la riga della scheda le conta a parte', () => {
    open();
    expect(toggles().map((c) => c.checked)).toEqual([true, true, false, false]);
    expect(screen.getByText('2 risc. + 2 × 5 · Rest pause sull\'ultima · recupero: 60s')).toBeTruthy();
  });

  it('in una riga di riscaldamento la tecnica è disabilitata e le ripetizioni non sono precompilate', () => {
    open();
    const reps = screen.getAllByLabelText('Ripetizioni').map((i) => i.value);
    expect(reps).toEqual(['', '', '5', '5']);
    // combobox: giorno, poi la tecnica di ogni riga
    const selects = screen.getAllByRole('combobox').slice(1);
    expect(selects.map((s) => s.getAttribute('aria-disabled') === 'true')).toEqual([true, true, false, false]);
  });

  it('ogni riga si può attivare o disattivare come riscaldamento', () => {
    open();
    fireEvent.click(toggles()[3]);
    fireEvent.click(toggles()[0]);
    expect(toggles().map((c) => c.checked)).toEqual([false, true, false, true]);
  });
});

describe('ripetizioni suggerite dalla scheda', () => {
  const placeholders = () => screen.getAllByLabelText('Ripetizioni').map((i) => i.getAttribute('placeholder') ?? '');

  it('seguono le righe che in questo momento non sono riscaldamento, non la loro posizione', () => {
    open(listRepsPlan);
    expect(placeholders()).toEqual(['', '8', '6', '4']);
    // Il riscaldamento passa in fondo: le tre serie allenanti ripartono da 8
    fireEvent.click(screen.getByRole('checkbox', { name: 'Risc. (riscaldamento), serie 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Risc. (riscaldamento), serie 4' }));
    expect(placeholders()).toEqual(['8', '6', '4', '']);
  });
});

describe('tecnica di una riga che smette di essere riscaldamento', () => {
  // combobox: giorno, poi la tecnica di ogni riga; true se la riga mostra la tecnica della scheda
  const hasTechnique = () => screen.getAllByRole('combobox').slice(1).map((s) => /Rest pause/.test(s.textContent));

  it('le righe partono con la tecnica della propria serie: Rest pause solo sull\'ultima', () => {
    open();
    expect(hasTechnique()).toEqual([false, false, false, true]);
  });

  it('una riga che torna allenante prende la tecnica della serie che le tocca', () => {
    open();
    fireEvent.click(toggles()[3]);
    expect(hasTechnique()).toEqual([false, false, false, false]);
    // Tornando allenante è di nuovo la seconda serie allenante
    fireEvent.click(toggles()[3]);
    expect(hasTechnique()).toEqual([false, false, false, true]);
  });
});

describe('ripetizioni precompilate dalla scheda', () => {
  const values = () => screen.getAllByLabelText('Ripetizioni').map((i) => i.value);

  it('scalano con le righe che non sono riscaldamento, salvo quelle già scritte', () => {
    open(listRepsPlan);
    expect(values()).toEqual(['', '8', '6', '4']);
    const warmup = screen.getByRole('checkbox', { name: 'Risc. (riscaldamento), serie 1' });
    fireEvent.click(warmup);
    // Quattro serie allenanti per una scheda da tre: l'ultima ripete l'ultimo valore
    expect(values()).toEqual(['8', '6', '4', '4']);
    fireEvent.click(warmup);
    expect(values()).toEqual(['', '8', '6', '4']);
    fireEvent.change(screen.getAllByLabelText('Ripetizioni')[2], { target: { value: '7' } });
    fireEvent.click(warmup);
    expect(values()).toEqual(['8', '6', '7', '4']);
  });
});

describe('salvataggio con il riscaldamento', () => {
  it('invia is_warmup e set_number = posizione della riga; il riscaldamento senza tecnica; le righe vuote restano fuori', async () => {
    open();
    fill(0, '20', '10');
    fill(2, '100', '5');
    fill(3, '100', '4');
    const body = await save();
    expect(body.workout_records.map((r) => [r.set_number, r.weight, r.reps, r.is_warmup, r.intensity_technique])).toEqual([
      [1, 20, '10', true, ''],
      [3, 100, '5', false, ''],
      [4, 100, '4', false, 'Rest Pause'],
    ]);
  });

  it('una riga trasformata in riscaldamento si salva come tale e senza tecnica', async () => {
    open();
    fill(2, '100', '6');
    fireEvent.click(toggles()[2]);
    const body = await save();
    expect(body.workout_records.map((r) => [r.set_number, r.is_warmup, r.intensity_technique])).toEqual([[3, true, '']]);
  });
});

describe('errore della richiesta di salvataggio', () => {
  // Il dialog non mostra l'errore: lo passa a chi lo ha aperto, con onClose(false, testo)
  const saveFailing = async (answer) => {
    vi.stubGlobal('fetch', vi.fn(answer));
    const onClose = vi.fn();
    render(<RecordWorkoutDialog open onClose={onClose} activePlan={basePlan} />);
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Gambe' }));
    fill(2, '100', '5');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salva' })); });
    return onClose;
  };

  it('rete assente: il testo tradotto, non quello del browser', async () => {
    const onClose = await saveFailing(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(onClose).toHaveBeenCalledWith(false, 'Connessione non riuscita. Riprova.');
  });

  it('risposta che non è JSON (504 in HTML): il server non risponde', async () => {
    const onClose = await saveFailing(() => Promise.resolve(notJson()));
    expect(onClose).toHaveBeenCalledWith(false, 'Il server non risponde. Riprova tra poco.');
  });

  it('il messaggio del server resta quello', async () => {
    const onClose = await saveFailing(() => Promise.resolve(json({ message: 'Scheda non trovata' }, 404)));
    expect(onClose).toHaveBeenCalledWith(false, 'Scheda non trovata');
  });
});

describe('ripetizioni insolite', () => {
  const trySave = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salva' })); }); };
  const saved = () => fetchMock.mock.calls.some(([url]) => url.includes('record_workout.php'));

  it('oltre la soglia e oltre la serie pianificata della riga chiede conferma prima di salvare', async () => {
    open();
    fill(2, '100', '40');
    await trySave();
    expect(screen.getByText('Confermi 40 ripetizioni?')).toBeTruthy();
    expect(saved()).toBe(false);
  });

  it('una serie pianificata a cedimento con minimo alto non chiede conferma sotto il minimo', async () => {
    const plan = { id: 5, name: 'Gambe', days: [{ id: 3, name: 'Gambe', exercises: [{ ...squat, planned_sets: plannedSets(0, [{ min: 5, max: 5 }, { min: 50, failure: true }]) }] }] };
    open(plan);
    fill(1, '100', '45');
    await trySave();
    expect(saved()).toBe(true);
  });
});

describe('nomi accessibili', () => {
  it('la select del giorno e quelle della tecnica di ogni riga hanno un\'etichetta', () => {
    open();
    expect(screen.getByRole('combobox', { name: /^Seleziona giorno/ })).toBeTruthy();
    [1, 2, 3, 4].forEach((n) => expect(screen.getByRole('combobox', { name: `Tecnica, Squat, serie ${n}` })).toBeTruthy());
  });

  it('la lista aperta della tecnica ha lo stesso nome della sua riga', () => {
    open();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Tecnica, Squat, serie 4' }));
    expect(screen.getByRole('listbox', { name: 'Tecnica, Squat, serie 4' })).toBeTruthy();
  });

  it('la lista aperta del giorno ha un nome', () => {
    render(<RecordWorkoutDialog open onClose={() => {}} activePlan={basePlan} />);
    fireEvent.mouseDown(screen.getByRole('combobox'));
    expect(screen.getByRole('listbox', { name: /^Seleziona giorno/ })).toBeTruthy();
  });
});

describe('struttura accessibile', () => {
  it('l\'elenco degli esercizi ha solo voci <li>: il separatore sta dentro la voce', () => {
    const row = { ...squat, id: 12, exercise_id: 6, exercise_name: 'Stacco' };
    open({ ...basePlan, days: [{ id: 3, name: 'Gambe', exercises: [squat, row] }] });
    const list = screen.getByRole('list');
    expect(list.children).toHaveLength(2);
    expect(strayListChildren(list)).toEqual([]);
  });
});

describe('HTML valido', () => {
  it('con le note lunghe (e l\'avviso con le note) nessun <p> contiene un <div> o un altro <p>', () => {
    const notes = 'Scendi lento, pausa di un secondo in basso e spingi forte fino in cima senza bloccare le ginocchia';
    open({ ...basePlan, days: [{ id: 3, name: 'Gambe', exercises: [{ ...squat, notes }] }] });
    // L'avviso con le note è nel DOM anche da chiuso
    expect(screen.getByText(notes)).toBeTruthy();
    expect(document.querySelectorAll('p div, p p')).toHaveLength(0);
  });
});

describe('nota lunga', () => {
  it('l\'avviso con la nota ha il pulsante che scende sotto il testo se non c\'è spazio (#287)', () => {
    const notes = 'Mantieni la schiena appoggiata alla panca e controlla la discesa';
    open({ ...basePlan, days: [{ id: 3, name: 'Gambe', exercises: [{ ...squat, notes }] }] });
    fireEvent.click(screen.getByRole('button', { name: 'mostra note' }));
    expectActionWrapsBelowText(screen.getByText(notes).closest('.MuiAlert-root'));
  });
});

describe('peso in libbre: dati sempre in kg', () => {
  beforeEach(() => { account.weightUnit = 'lb'; });
  const lbField = (row) => screen.getAllByLabelText('Peso (lb)')[row];

  it('il campo si chiama in lb, ha il limite in lb e nessun campo dice kg', () => {
    open();
    expect(screen.queryByLabelText('Peso (kg)')).toBeNull();
    expect(lbField(0).getAttribute('max')).toBe('2204.5');
    expect(lbField(0).getAttribute('step')).toBe('2.5');
  });

  it('ciò che l\'utente scrive in lb arriva al server in kg arrotondati a 0,01', async () => {
    open();
    fireEvent.change(lbField(2), { target: { value: '220' } });
    fireEvent.change(screen.getAllByLabelText('Ripetizioni')[2], { target: { value: '5' } });
    fireEvent.change(lbField(3), { target: { value: '225.5' } });
    fireEvent.change(screen.getAllByLabelText('Ripetizioni')[3], { target: { value: '4' } });
    const body = await save();
    expect(body.workout_records.map((r) => [r.set_number, r.weight])).toEqual([[3, 99.79], [4, 102.29]]);
  });

  it('un peso oltre il limite (2204,75 lb) non si salva; 0 lb sì (corpo libero)', async () => {
    open();
    fireEvent.change(lbField(2), { target: { value: '2204.75' } });
    fireEvent.change(screen.getAllByLabelText('Ripetizioni')[2], { target: { value: '5' } });
    expect(screen.getByRole('button', { name: 'Salva' }).disabled).toBe(true);
    fireEvent.change(lbField(2), { target: { value: '0' } });
    const body = await save();
    expect(body.workout_records.map((r) => [r.set_number, r.weight])).toEqual([[3, 0]]);
  });

  it('per un utente in kg il campo e il payload non cambiano', async () => {
    account.weightUnit = 'kg';
    open();
    expect(screen.getAllByLabelText('Peso (kg)')[0].getAttribute('max')).toBe('999.99');
    fill(2, '82.5', '5');
    const body = await save();
    expect(body.workout_records.map((r) => r.weight)).toEqual([82.5]);
  });
});

describe('tecniche offerte', () => {
  const optionsOfRow = (row) => {
    fireEvent.mouseDown(screen.getAllByRole('combobox').slice(1)[row]);
    return screen.getAllByRole('option').map((o) => o.textContent);
  };

  it('ogni riga offre «nessuna» e le sole quattro tecniche', () => {
    open();
    expect(optionsOfRow(3)).toEqual(['Nessuna', 'Drop set (stripping)', 'Rest pause', 'Myo-reps', 'Negative']);
  });

  it('una tecnica tolta presa dalla scheda si mostra e si salva finché non si cambia', async () => {
    const oldPlan = { ...basePlan, days: [{ id: 3, name: 'Gambe', exercises: [{ ...squat, planned_sets: plannedSets(0, [{ min: 5, max: 5 }, { min: 5, max: 5, technique: 'Super Set' }]) }] }] };
    open(oldPlan);
    const second = () => screen.getAllByRole('combobox').slice(1)[1];
    expect(second().textContent).toBe('Super set');
    expect(optionsOfRow(1)).toEqual(['Nessuna', 'Drop set (stripping)', 'Rest pause', 'Myo-reps', 'Negative', 'Super set']);
    fireEvent.click(screen.getByRole('option', { name: 'Negative' }));
    expect(second().textContent).toBe('Negative');
    expect(optionsOfRow(1)).not.toContain('Super set');
  });
});

describe('chiusura con la X', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Salva» restano in fondo', () => {
    open();
    expectXInHeader(screen.getByRole('dialog', { name: 'Registra allenamento' }), ['Annulla', 'Salva']);
  });

  it('la X chiude come «Annulla»: onClose(false)', () => {
    const onClose = vi.fn();
    render(<RecordWorkoutDialog open onClose={onClose} activePlan={basePlan} />);
    const dialog = screen.getByRole('dialog', { name: 'Registra allenamento' });
    expectXActsLikeCancel(dialog, 'Annulla', onClose);
    expect(onClose).toHaveBeenCalledWith(false);
  });

  describe('conferma delle ripetizioni insolite', () => {
    const NAME = 'Confermi 40 ripetizioni?';
    const openConfirm = async () => {
      open();
      fill(2, '100', '40');
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salva' })); });
      return screen.getByRole('dialog', { name: NAME });
    };

    it('la X è in testata, «Correggi» e «Sì, confermo» restano in fondo', async () => {
      expectXInHeader(await openConfirm(), ['Correggi', 'Sì, confermo']);
    });

    it('la X chiude come «Correggi»: la conferma sparisce, la finestra resta e non si salva', async () => {
      const dialog = await openConfirm();
      fireEvent.click(closeX(dialog));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: NAME })).toBeNull());
      await waitFor(() => expect(screen.getByRole('dialog', { name: 'Registra allenamento' })).toBeTruthy());
      expect(fetchMock.mock.calls.some(([url]) => url.includes('record_workout.php'))).toBe(false);
    });
  });
});
