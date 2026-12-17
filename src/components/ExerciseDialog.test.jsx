// Creazione di un esercizio personale: con gruppo "Gambe" va scelto anche il muscolo
// principale (obbligatorio, 5 opzioni); gli altri gruppi non mostrano la scelta.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ExerciseDialog from './ExerciseDialog';
import i18n from '../i18n';
import { json } from '../test/dom';
import { dialogReflows } from '../test/dialogWrap';
import { ownRulesOf } from '../test/containerCss';
import { expectXInHeader, expectXActsLikeCancel } from '../test/closeX';

const RECORDS = [
  { id: 1, name: 'Squat (Bilanciere)', muscle_group: 'gambe', equipment: 'bilanciere' },
  { id: 3, name: 'Croci Panca Piana (Cavi)', muscle_group: 'petto', equipment: 'cavi' },
  { id: 2, name: 'Panca Piana', muscle_group: 'petto', equipment: 'bilanciere' },
];

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn((url) => {
    if (String(url).includes('exercise/read_all.php')) {
      return Promise.resolve(json({ records: RECORDS }));
    }
    if (String(url).includes('exercise/similar.php')) {
      return Promise.resolve(json({ success: true, records: [] }));
    }
    return Promise.resolve(json({ success: true, exercise: { id: 99, name: 'Nuovo', muscle_group: 'gambe' } }, 201));
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

// Apre il dialog e aspetta che i gruppi muscolari (dal fetch) siano in stato
const apri = async () => {
  render(<ExerciseDialog open onClose={() => {}} onAdd={() => {}} dayIndex={0} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

// Apre la select del gruppo muscolare e sceglie l'opzione data (by id, stabile anche quando
// la select del muscolo principale compare/scompare più sotto nel form)
const scegliGruppo = async (label) => {
  fireEvent.mouseDown(document.getElementById('mui-component-select-muscleGroup'));
  fireEvent.click(screen.getByRole('option', { name: label }));
  await act(async () => {});
};

describe('ExerciseDialog · creazione con gruppo "Gambe"', () => {
  it('mostra la select obbligatoria del muscolo principale', async () => {
    await apri();
    await scegliGruppo('Gambe');

    expect(screen.getAllByText('Muscolo principale').length).toBeGreaterThan(0);
  });

  it('non mostra la select per un gruppo diverso da "Gambe"', async () => {
    await apri();
    await scegliGruppo('Petto');

    expect(screen.queryAllByText('Muscolo principale')).toHaveLength(0);
  });

  it('il bottone "Crea" resta disabilitato finché non si scegie il muscolo principale', async () => {
    await apri();
    await scegliGruppo('Gambe');
    fireEvent.change(screen.getByPlaceholderText(/Nuovo esercizio/), { target: { value: 'Affondi Manubri' } });

    expect(screen.getByRole('button', { name: 'Crea' }).disabled).toBe(true);
  });

  it('scelto il muscolo principale, crea invia primary_muscle al server', async () => {
    await apri();
    await scegliGruppo('Gambe');
    fireEvent.change(screen.getByPlaceholderText(/Nuovo esercizio/), { target: { value: 'Affondi Manubri' } });

    fireEvent.mouseDown(document.getElementById('mui-component-select-primaryMuscle'));
    fireEvent.click(screen.getByRole('option', { name: 'Adduttori' }));
    await act(async () => {});

    expect(screen.getByRole('button', { name: 'Crea' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Crea' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('exercise/create.php'));
    expect(call).toBeTruthy();
    const body = JSON.parse(call[1].body);
    expect(body).toMatchObject({ name: 'Affondi Manubri', muscle_group: 'Gambe', primary_muscle: 'adduttori' });
  });

  it('per un gruppo diverso da "Gambe" non invia primary_muscle (lo deriva il server)', async () => {
    await apri();
    await scegliGruppo('Petto');
    fireEvent.change(screen.getByPlaceholderText(/Nuovo esercizio/), { target: { value: 'Panca Nuova' } });

    expect(screen.getByRole('button', { name: 'Crea' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Crea' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('exercise/create.php'));
    const body = JSON.parse(call[1].body);
    expect(body.primary_muscle).toBeUndefined();
  });
});

// Scelgo l'esercizio esistente "Panca Piana" via autocomplete e riempio serie/ripetizioni/recupero
const scegliEsercizioEsistente = async () => {
  await scegliGruppo('Petto');
  const input = screen.getByLabelText('Nome esercizio');
  fireEvent.change(input, { target: { value: 'Panca' } });
  await act(async () => {});
  fireEvent.click(screen.getByRole('option', { name: 'Panca Piana' }));
  fireEvent.change(screen.getByLabelText('Serie'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8-10' } });
  fireEvent.change(screen.getByLabelText(/Recupero \(s\)/), { target: { value: '90' } });
};

describe('ExerciseDialog · serie di riscaldamento (#66)', () => {
  it('di base è 0 e non invalida il form', async () => {
    await apri();
    await scegliEsercizioEsistente();
    expect(screen.getByLabelText('Riscaldamento').value).toBe('0');
    expect(screen.getByRole('button', { name: 'Aggiungi' }).disabled).toBe(false);
  });

  it('fuori range (0-10) disabilita "Aggiungi"', async () => {
    await apri();
    await scegliEsercizioEsistente();
    fireEvent.change(screen.getByLabelText('Riscaldamento'), { target: { value: '11' } });
    expect(screen.getByRole('button', { name: 'Aggiungi' }).disabled).toBe(true);
  });

  it('passa a onAdd le serie pianificate: prima il riscaldamento, poi le allenanti', async () => {
    const onAdd = vi.fn();
    render(<ExerciseDialog open onClose={() => {}} onAdd={onAdd} dayIndex={0} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await scegliEsercizioEsistente();
    fireEvent.change(screen.getByLabelText('Riscaldamento'), { target: { value: '2' } });

    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi' }));

    const planned = onAdd.mock.calls[0][1].planned_sets;
    expect(planned.map((set) => set.kind)).toEqual(['warmup', 'warmup', 'working', 'working', 'working']);
    expect(planned.map((set) => set.set_number)).toEqual([1, 2, 3, 4, 5]);
    expect(planned[4]).toEqual({
      set_number: 5, kind: 'working', reps_min: 8, reps_max: 10, to_failure: false, intensity_technique: null,
    });
  });
});

describe('ExerciseDialog · recupero (onboarding)', () => {
  it('parte da 90 secondi ed è un campo obbligatorio', async () => {
    await apri();
    const rest = screen.getByLabelText(/Recupero \(s\)/);
    expect(rest.value).toBe('90');
    expect(rest.required).toBe(true);
  });

  it('dopo aver aggiunto un esercizio torna a 90', async () => {
    const onAdd = vi.fn();
    render(<ExerciseDialog open onClose={() => {}} onAdd={onAdd} dayIndex={0} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await scegliEsercizioEsistente();
    fireEvent.change(screen.getByLabelText(/Recupero \(s\)/), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi' }));

    expect(onAdd.mock.calls[0][1].rest).toBe('120');
    expect(screen.getByLabelText(/Recupero \(s\)/).value).toBe('90');
  });
});

describe('ExerciseDialog · ricerca per pertinenza', () => {
  it('"panca" propone "Panca Piana" prima di "Croci Panca Piana (Cavi)"', async () => {
    await apri();
    await scegliGruppo('Petto');
    // Senza il focus l'Autocomplete azzera il testo appena digitato
    const input = screen.getByLabelText('Nome esercizio');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'panca' } });
    await act(async () => {});
    const names = screen.getAllByRole('option').map((o) => o.textContent);
    expect(names).toEqual(['Panca Piana', 'Croci Panca Piana (Cavi)']);
  });
});

describe('ExerciseDialog · nomi accessibili', () => {
  it('le select del gruppo e del muscolo principale hanno un\'etichetta', async () => {
    await apri();
    expect(screen.getByRole('combobox', { name: /^Gruppo muscolare/ })).toBeTruthy();
    await scegliGruppo('Gambe');
    expect(screen.getByRole('combobox', { name: /^Muscolo principale/ })).toBeTruthy();
  });

  it('le liste aperte del gruppo e del muscolo principale hanno un nome', async () => {
    await apri();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /^Gruppo muscolare/ }));
    expect(screen.getByRole('listbox', { name: /^Gruppo muscolare/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'Gambe' }));
    await act(async () => {});
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /^Muscolo principale/ }));
    expect(screen.getByRole('listbox', { name: /^Muscolo principale/ })).toBeTruthy();
  });
});

describe('ExerciseDialog · etichette attrezzo', () => {
  it('i filtri per attrezzo seguono la lingua', async () => {
    await i18n.changeLanguage('en');
    await apri();
    await scegliGruppo('Chest');
    expect(screen.getByText('Barbell')).toBeTruthy();
    expect(screen.getByText('Cables')).toBeTruthy();
    expect(screen.queryByText('Bilanciere')).toBeNull();
  });
});

describe('ExerciseDialog · esercizi personali al limite', () => {
  const MSG = 'Hai già 10 esercizi personali: non puoi crearne altri.';
  const provaACreare = async (plansLink) => {
    fetchMock.mockImplementation((url) => Promise.resolve(
      String(url).includes('exercise/read_all.php')
        ? json({ records: RECORDS })
        : json({ success: false, code: 'too_many_exercises', message: MSG, limit: 10 }, 409),
    ));
    render(<ExerciseDialog open onClose={() => {}} onAdd={() => {}} dayIndex={0} plansLink={plansLink} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await scegliGruppo('Petto');
    fireEvent.change(screen.getByPlaceholderText(/Nuovo esercizio/), { target: { value: 'Panca Nuova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crea' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };

  it('con il piano Gratis resta il messaggio del server e c\'è il link ai piani', async () => {
    await provaACreare(true);
    expect(screen.getByText(MSG, { exact: false })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Confronta i piani' }).getAttribute('href')).toBe('/piani');
  });

  it('senza il piano Gratis c\'è solo il messaggio', async () => {
    await provaACreare(false);
    expect(screen.getByText(MSG, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Confronta i piani' })).toBeNull();
  });
});

// Testo al 200% (WCAG 1.4.4): la finestra si spezza, i pulsanti vanno a capo e il campo del nuovo esercizio va sopra il pulsante
// (jsdom non fa il layout: si controlla il CSS scritto)
describe('ExerciseDialog · testo al 200%', () => {
  it('il testo si spezza e i pulsanti vanno a capo con la finestra stretta', async () => {
    await apri();
    expect(dialogReflows({ grown: true })).toBe(true);
  });

  // Il campo non scende sotto la larghezza del suo segnaposto (rientri compresi), nella lingua in uso: se non ci sta con «Crea» accanto,
  // va sopra a tutta larghezza e «Crea» sotto. Come si misura: FieldFitToText (jsdom non fa il layout: si controlla la struttura)
  it.each([
    ['it', /Nuovo esercizio/],
    ['en', /New exercise/],
  ])('in %s «Nuovo esercizio» e «Crea» vanno a capo; il campo non scende sotto il suo segnaposto', async (lang, placeholder) => {
    await i18n.changeLanguage(lang);
    await apri();
    await scegliGruppo(lang === 'en' ? 'Chest' : 'Petto');
    const field = screen.getByPlaceholderText(placeholder);
    expect(field.tagName).toBe('TEXTAREA');
    const cell = field.closest('.MuiFormControl-root').parentElement;
    const row = cell.parentElement;
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    // Un elemento nascosto con lo stesso testo del segnaposto e lo stesso carattere del campo (corpo del tema), più i 14 px di rientro per lato
    const ruler = cell.querySelector(':scope > [aria-hidden="true"]');
    expect(ruler.textContent).toBe(field.getAttribute('placeholder'));
    const rules = ownRulesOf(ruler);
    expect(rules).toContain('visibility:hidden');
    expect(rules).toContain('font-size:1rem');
    expect(rules).toContain('padding-left:14px');
    expect(rules).toContain('padding-right:14px');
    expect(rules).toContain('box-sizing:border-box');
    // A 200% il segnaposto può essere più largo della finestra: il tetto è la larghezza della finestra (il contenitore) meno i rientri
    // del contenuto, così il campo non esce e il segnaposto va a capo tra le parole
    expect(rules).toContain('max-width:calc(100cqw - 48px)');
    expect(rules).toContain('overflow:clip');
    // La cella non scende sotto l'elemento; dove ci sta, il campo prende lo spazio che resta accanto a «Crea», come prima
    expect(ownRulesOf(cell)).toContain('flex:1 1 0rem');
    expect(ownRulesOf(cell)).toContain('min-width:min-content');
    expect(ownRulesOf(cell)).not.toContain('ch +');
  });

  // «Crea» ha 8 px di rientro per lato (non i 18 del tema): è largo quanto basta a stare accanto al campo a 412-414 px, dove `main` tiene
  // il segnaposto intero e «Crea» schiacciato; con il rientro pieno scenderebbe sotto il campo (+52 px) dove `main` non ha difetti
  it('«Crea» ha 8 px di rientro per lato', async () => {
    await apri();
    await scegliGruppo('Petto');
    const rules = ownRulesOf(screen.getByRole('button', { name: 'Crea' }));
    expect(rules).toContain('padding-left:8px');
    expect(rules).toContain('padding-right:8px');
  });
});

describe('ExerciseDialog · chiusura con la X', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Aggiungi» restano in fondo', async () => {
    await apri();
    expectXInHeader(screen.getByRole('dialog'), ['Annulla', 'Aggiungi']);
  });

  it('la X chiude come «Annulla»', async () => {
    const onClose = vi.fn();
    render(<ExerciseDialog open onClose={onClose} onAdd={() => {}} dayIndex={0} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Annulla', onClose);
  });
});
