// Finestra di scelta dell'esercizio con la lettura dell'elenco fallita: l'errore con «Riprova» al posto dell'elenco e della ricerca per
// gruppo, nessun esercizio da creare a mano finché l'elenco non arriva, «Riprova» rilegge. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import ExerciseDialog from './ExerciseDialog';
import i18n from '../i18n';
import { json, notJson } from '../test/dom';
import { expectXInHeader, expectXActsLikeCancel } from '../test/closeX';

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const GENERIC = 'Impossibile caricare gli esercizi. Riprova.';
const RETRY = { name: 'Riprova' };
const RECORDS = [
  { id: 1, name: 'Squat (Bilanciere)', muscle_group: 'gambe', equipment: 'bilanciere' },
  { id: 2, name: 'Panca Piana', muscle_group: 'petto', equipment: 'bilanciere' },
];
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));
const list = () => Promise.resolve(json({ records: RECORDS }));

// Le risposte di read_all.php, una per lettura, nell'ordine; l'ultima vale anche per le successive
let reads;
const stub = (...answers) => {
  reads = 0;
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (!String(url).includes('exercise/read_all.php')) return Promise.resolve(json({ success: true, records: [] }));
    return answers[Math.min(reads++, answers.length - 1)]();
  }));
};
const open = async (props = {}) => {
  render(<ExerciseDialog open onClose={() => {}} onAdd={() => {}} dayIndex={0} {...props} />);
  await act(async () => {});
};
const group = () => screen.queryByRole('combobox', { name: /^Gruppo muscolare/ });

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await i18n.changeLanguage('it');
});

describe('ExerciseDialog: lettura dell\'elenco fallita', () => {
  it('rete assente: il testo di rete con «Riprova», niente ricerca per gruppo, niente «Crea», «Aggiungi» spento', async () => {
    stub(networkDown);
    await open();
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(group()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crea' })).toBeNull();
    expect(screen.queryByPlaceholderText(/Nuovo esercizio/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Aggiungi' }).disabled).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('risposta che non è JSON (504 in HTML): «Il server non risponde»', async () => {
    stub(() => Promise.resolve(notJson()));
    await open();
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(group()).toBeNull();
  });

  it('errore del server con messaggio: il messaggio del server', async () => {
    stub(() => Promise.resolve(json({ success: false, message: 'Catalogo in aggiornamento' }, 503)));
    await open();
    expect(screen.getByText('Catalogo in aggiornamento')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('errore del server senza messaggio, o risposta senza elenco: «Impossibile caricare gli esercizi»', async () => {
    stub(() => Promise.resolve(json({}, 500)));
    await open();
    expect(screen.getByText(GENERIC)).toBeTruthy();
    expect(group()).toBeNull();
  });

  it('il 404 del catalogo vuoto (messaggio del server, senza success) è un elenco vuoto: nessun errore, nessun «Riprova»', async () => {
    stub(() => Promise.resolve(json({ message: 'Nessun esercizio trovato.' }, 404)));
    await open();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText('Nessun esercizio trovato.')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(group()).toBeTruthy();
    expect(reads).toBe(1);
  });

  it('un 404 senza messaggio JSON resta un errore con «Riprova»', async () => {
    stub(() => Promise.resolve(notJson(404)));
    await open();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(group()).toBeNull();
  });

  it('un 404 con `success: false` resta un errore con «Riprova»', async () => {
    stub(() => Promise.resolve(json({ message: 'Errore del server.', success: false }, 404)));
    await open();
    expect(screen.getByText('Errore del server.')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('un 500 resta un errore con «Riprova»', async () => {
    stub(() => Promise.resolve(json({ message: 'Nessun esercizio trovato.' }, 500)));
    await open();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(group()).toBeNull();
  });

  it('la X chiude come «Annulla», e restano in testata e in fondo', async () => {
    stub(networkDown);
    const onClose = vi.fn();
    await open({ onClose });
    expectXInHeader(screen.getByRole('dialog'), ['Annulla', 'Aggiungi']);
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Annulla', onClose);
  });

  it('il testo segue la lingua', async () => {
    stub(networkDown);
    await open();
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('Couldn\'t connect. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
  });

  it('riaperta la finestra con la lettura fallita dopo aver scelto un esercizio: «Aggiungi» spento anche con serie e ripetizioni compilate, e «onAdd» mai chiamato', async () => {
    stub(list, networkDown);
    const onAdd = vi.fn();
    const view = render(<ExerciseDialog open onClose={() => {}} onAdd={onAdd} dayIndex={0} />);
    await act(async () => {});
    fireEvent.mouseDown(group());
    fireEvent.click(screen.getByRole('option', { name: 'Petto' }));
    await act(async () => {});
    fireEvent.focus(screen.getByLabelText('Nome esercizio'));
    fireEvent.change(screen.getByLabelText('Nome esercizio'), { target: { value: 'Panca' } });
    await act(async () => {});
    fireEvent.click(screen.getByRole('option', { name: 'Panca Piana' }));
    view.rerender(<ExerciseDialog open={false} onClose={() => {}} onAdd={onAdd} dayIndex={0} />);
    view.rerender(<ExerciseDialog open onClose={() => {}} onAdd={onAdd} dayIndex={0} />);
    await act(async () => {});
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(group()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crea' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Serie'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    const add = screen.getByRole('button', { name: 'Aggiungi' });
    expect(add.disabled).toBe(true);
    fireEvent.click(add);
    expect(onAdd).not.toHaveBeenCalled();
  });
});

// Le risposte delle letture superate (finestra chiusa e riaperta mentre una lettura è ancora in corso) non cambiano quello che si vede
describe('ExerciseDialog: risposte fuori ordine', () => {
  const props = { onClose: () => {}, onAdd: () => {}, dayIndex: 0 };
  // La prima lettura resta appesa (la chiudo io a comando), le successive rispondono con `later`
  const staleStub = (later) => {
    let settleFirst;
    stub(() => new Promise((resolve, reject) => { settleFirst = { resolve, reject }; }), later);
    return { settle: (kind) => settleFirst[kind === 'ok' ? 'resolve' : 'reject'](kind === 'ok' ? json({ records: RECORDS }) : new TypeError('Failed to fetch')) };
  };
  const reopen = async () => {
    const view = render(<ExerciseDialog open {...props} />);
    await act(async () => {});
    view.rerender(<ExerciseDialog open={false} {...props} />);
    view.rerender(<ExerciseDialog open {...props} />);
    await act(async () => {});
  };

  it('la lettura vecchia che fallisce in ritardo non cancella l\'elenco appena riuscito', async () => {
    const first = staleStub(list);
    await reopen();
    expect(group()).toBeTruthy();
    await act(async () => { first.settle('fail'); });
    expect(group()).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
  });

  it('la lettura vecchia che riesce in ritardo non cancella l\'errore dell\'ultima lettura', async () => {
    const first = staleStub(networkDown);
    await reopen();
    expect(screen.getByText(NETWORK)).toBeTruthy();
    await act(async () => { first.settle('ok'); });
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(group()).toBeNull();
  });

  it('la lettura vecchia che finisce mentre quella nuova è in corso non spegne l\'indicatore', async () => {
    let answer;
    const first = staleStub(() => new Promise((resolve) => { answer = () => resolve(json({ records: RECORDS })); }));
    await reopen();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    await act(async () => { first.settle('fail'); });
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
    await act(async () => { answer(); });
    expect(group()).toBeTruthy();
  });

  it('chiusa la finestra durante un «Riprova», la risposta che arriva a finestra chiusa non vale alla riapertura: c\'è l\'indicatore', async () => {
    let settleRetry;
    stub(networkDown, () => new Promise((resolve) => { settleRetry = () => resolve(json({ records: RECORDS })); }), () => new Promise(() => {}));
    const view = render(<ExerciseDialog open {...props} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    view.rerender(<ExerciseDialog open={false} {...props} />);
    await act(async () => { settleRetry(); });
    view.rerender(<ExerciseDialog open {...props} />);
    await act(async () => {});
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(group()).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
  });
});

describe('ExerciseDialog: «Riprova»', () => {
  it('l\'indicatore durante la rilettura, una sola lettura in più, poi l\'elenco e la finestra che funziona', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(json({ records: RECORDS })); }));
    const onAdd = vi.fn();
    await open({ onAdd });
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.getByText('Caricamento esercizi...')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(reads).toBe(2);
    await act(async () => { answer(); });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(reads).toBe(2);

    fireEvent.mouseDown(group());
    fireEvent.click(screen.getByRole('option', { name: 'Petto' }));
    await act(async () => {});
    fireEvent.focus(screen.getByLabelText('Nome esercizio'));
    fireEvent.change(screen.getByLabelText('Nome esercizio'), { target: { value: 'Panca' } });
    await act(async () => {});
    fireEvent.click(screen.getByRole('option', { name: 'Panca Piana' }));
    fireEvent.change(screen.getByLabelText('Serie'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8-10' } });
    expect(screen.getByRole('button', { name: 'Crea' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd.mock.calls[0][1]).toMatchObject({ name: 'Panca Piana', id: 2, muscleGroup: 'Petto' });
  });

  it('fallito di nuovo: di nuovo l\'errore con «Riprova», una lettura per clic', async () => {
    stub(networkDown, () => Promise.resolve(notJson()), networkDown);
    await open();
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(group()).toBeNull();
    expect(reads).toBe(2);
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(reads).toBe(3);
  });
});

// Il fuoco da tastiera: «Riprova» sparisce durante la lettura; il fuoco non deve restare sul <body> né uscire dalla finestra.
// Resta sul riquadro che contiene la scelta del gruppo o l'errore, che non sparisce mai (ruolo «group» e nome «Gruppo muscolare»,
// così un lettore di schermo non trova un contenitore muto): il Tab seguente va al primo comando.
describe('ExerciseDialog: il fuoco da tastiera dopo «Riprova»', () => {
  const dialog = () => screen.getByRole('dialog');
  const focusIsInsideTheDialog = () => dialog().contains(document.activeElement) && document.activeElement !== document.body;

  it('lettura riuscita: il fuoco resta dentro la finestra, sul riquadro della scelta del gruppo', async () => {
    stub(networkDown, list);
    await open();
    act(() => screen.getByRole('button', RETRY).focus());
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(focusIsInsideTheDialog()).toBe(true);
    expect(document.activeElement.contains(group())).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Gruppo muscolare' }));
  });

  it('lettura fallita di nuovo: il fuoco resta dentro la finestra, sul riquadro del nuovo «Riprova»', async () => {
    stub(networkDown, networkDown);
    await open();
    act(() => screen.getByRole('button', RETRY).focus());
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(focusIsInsideTheDialog()).toBe(true);
    expect(document.activeElement.contains(within(dialog()).getByRole('button', RETRY))).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Gruppo muscolare' }));
  });
});
