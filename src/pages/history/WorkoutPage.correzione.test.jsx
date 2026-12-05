// Correzione di una serie dalla pagina di un allenamento salvato (/storico/:id): la riga è un bottone, il modulo di correzione
// (lo stesso del Focus) la sostituisce, «Salva» chiama update_set.php e la pagina si aggiorna da sola. La fetch è il confine.
// Colore del tema chiaro scritto a mano: text.secondary #6b6663.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import WorkoutPage from './WorkoutPage';
import WorkoutDetail from './WorkoutDetail';
import i18n from '../../i18n';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json } from '../../test/dom';
import { setBrowserTimeZone } from '../../test/timeZone';
import { unnamedControls } from '../../test/accessibleNames';
import { exercise, workout, made, serve, historyReads } from '../../test/history';

vi.mock('../../components/ShareCardDialog', () => ({ default: () => null }));
const account = vi.hoisted(() => ({ isLoggedIn: true, loading: false, weightUnit: 'kg', user: undefined }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => account }));

const GREY = 'rgb(107, 102, 99)';

beforeEach(() => {
  setBrowserTimeZone('Europe/Rome');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 20, 12, 0));
  localStorage.setItem('themeMode', 'light');
});
afterEach(() => {
  account.weightUnit = 'kg';
  account.user = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// La risposta di update_set.php per la serie `set` (la forma di read.php) e il tonnellaggio
const saved = (set, volume = 5000) => json({
  success: true, message: 'Serie corretta.',
  set: { set_number: 1, weight: '60.00', reps: '8', intensity_technique: null, is_warmup: false, seconds_from_start: null, ...set },
  lifetime_volume_kg: volume,
});
const rejected = (message, code = 'invalid_weight') => json({ success: false, code, message }, 400);

// Le chiamate a update_set.php, con il corpo già letto
const corrections = () => fetch.mock.calls
  .filter(([url]) => url.includes('workout_history/update_set.php'))
  .map(([url, init]) => ({ url, init, body: JSON.parse(init.body) }));

const mount = async (workouts = [workout], { path = '/storico/7', on = {} } = {}) => {
  serve({ workouts, on });
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/storico" element={<div>ELENCO</div>} />
          <Route path="/storico/:id" element={<WorkoutPage />} />
        </Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
  await screen.findByText('Push A');
};
// Un allenamento solo, con le serie date (con id, come le manda read.php)
const withSets = (sets, over) => made({ exercises: [exercise(1, 'Panca piana', sets)], ...over });
// Il nome accessibile porta gli spazi stretti di formatSetText: si confronta con spazi normali
const spazi = (nome) => (accessibile) => {
  const normale = accessibile.replace(/\s/g, ' ');
  return nome instanceof RegExp ? nome.test(normale) : normale === nome;
};
const riga = (nome) => screen.getByRole('button', { name: spazi(nome) });
const PANCA_1 = 'Correggi Panca piana, Serie 1: 60 kg × 8';
const modulo = (nome = /^Correggi /) => screen.getByRole('group', { name: nome });
const peso = () => screen.getByLabelText(/^Peso \(/);
const ripetizioni = () => screen.getByRole('textbox', { name: 'Ripetizioni' });
const scrivi = (el, value) => fireEvent.change(el, { target: { value } });
const salva = () => within(modulo()).getByRole('button', { name: 'Salva' });
const riquadro = (nome) => within(screen.getByText(nome).parentElement);

describe('le righe', () => {
  it('ogni serie con un id è un bottone con esercizio, serie e valore nel nome', async () => {
    await mount();
    expect(riga(PANCA_1)).toBeTruthy();
    expect(riga('Correggi Croci, Serie 1: 60 kg × 8')).toBeTruthy();
    expect(riga('Correggi Dip, Serie 1: 60 kg × 8')).toBeTruthy();
  });

  it('il nome dice anche riscaldamento e tecnica; il bersaglio è da 44 px', async () => {
    const sets = [{ id: 11, set_number: 1, weight: 20, reps: 10, is_warmup: true }, { id: 12, set_number: 2, weight: 110, reps: 3, intensity_technique: 'Rest Pause' }];
    await mount([withSets(sets)]);
    expect(riga('Correggi Panca piana, Risc. (riscaldamento), serie 1: 20 kg × 10')).toBeTruthy();
    const conTecnica = riga(/^Correggi Panca piana, Serie 2: 110 kg × 3, /);
    expect(parseFloat(getComputedStyle(conTecnica).minHeight)).toBeGreaterThanOrEqual(44);
  });

  it('una riga senza id (forma vecchia, campi piatti) resta testo', async () => {
    const vecchia = made({ exercises: [{ exercise_id: 1, name: 'Panca piana', muscle_group: 'petto', set_number: 1, weight: 60, reps: 8 }] });
    await mount([vecchia]);
    expect(screen.getByText('60 kg × 8')).toBeTruthy();
    expect(screen.queryByRole('button', { name: spazi(/^Correggi/) })).toBeNull();
    expect(screen.queryByText('Tocca una serie per correggerla.')).toBeNull();
  });

  it('una serie senza id fra altre con id: solo quella senza resta testo', async () => {
    await mount([withSets([{ id: 11, set_number: 1, weight: 60, reps: 8 }, { set_number: 2, weight: 62, reps: 6 }])]);
    expect(riga('Correggi Panca piana, Serie 1: 60 kg × 8')).toBeTruthy();
    expect(screen.getByText('62 kg × 6')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: spazi(/^Correggi/) })).toHaveLength(1);
  });

  it('una sola riga d\'aiuto, grigia, sopra gli esercizi', async () => {
    await mount();
    const aiuto = screen.getAllByText('Tocca una serie per correggerla.');
    expect(aiuto).toHaveLength(1);
    expect(getComputedStyle(aiuto[0]).color).toBe(GREY);
    expect(parseFloat(getComputedStyle(aiuto[0]).fontSize)).toBeGreaterThanOrEqual(16);
    expect(aiuto[0].compareDocumentPosition(screen.getByText('Panca piana')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('WorkoutDetail senza il comando di correzione è di sola lettura', () => {
    render(<WorkoutDetail workout={workout} weightUnit="kg" />);
    expect(screen.getAllByText('60 kg × 8')).toHaveLength(3);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('Tocca una serie per correggerla.')).toBeNull();
  });

  it('ogni comando ha un nome, anche con il modulo aperto', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    expect(unnamedControls()).toEqual([]);
  });
});

describe('il modulo', () => {
  it('toccata la riga, al suo posto compare il modulo con peso e ripetizioni di prima e il fuoco sul peso', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    expect(screen.queryByRole('button', { name: spazi(PANCA_1) })).toBeNull();
    expect(within(modulo()).getByLabelText('Peso (kg)')).toBe(peso());
    expect(peso().value).toBe('60');
    expect(ripetizioni().value).toBe('8');
    expect(document.activeElement).toBe(peso());
    expect(within(modulo()).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(salva()).toBeTruthy();
  });

  it('uno alla volta: aprirne un altro chiude il primo, che torna una riga con i valori di prima', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '99');
    fireEvent.click(riga('Correggi Croci, Serie 1: 60 kg × 8'));
    expect(screen.getAllByRole('group', { name: /^Correggi /i })).toHaveLength(1);
    expect(modulo('Correggi Croci, Serie 1')).toBeTruthy();
    expect(riga(PANCA_1)).toBeTruthy();
  });

  it('«Annulla» chiude, non scrive e riporta il fuoco sulla riga', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '99');
    fireEvent.click(within(modulo()).getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(riga(PANCA_1));
    expect(corrections()).toEqual([]);
    expect(screen.queryByRole('status')?.textContent ?? '').toBe('');
  });

  it('Esc chiude il modulo (non la pagina) e riporta il fuoco sulla riga', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    fireEvent.keyDown(peso(), { key: 'Escape' });
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(riga(PANCA_1));
    expect(screen.getByText('Push A')).toBeTruthy();
  });

  it('Invio in un campo salva', async () => {
    await mount([workout], { on: { 'update_set.php': () => saved({ id: 101, weight: '65.00' }) } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '65');
    fireEvent.keyDown(ripetizioni(), { key: 'Enter' });
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.weight).toBe(65);
  });

  it('peso o ripetizioni non validi: «Salva» è spento; 250 va bene, 251 no, 0 no', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    scrivi(ripetizioni(), '251');
    expect(salva().disabled).toBe(true);
    scrivi(ripetizioni(), '0');
    expect(salva().disabled).toBe(true);
    scrivi(ripetizioni(), '250');
    expect(salva().disabled).toBe(false);
    scrivi(peso(), '1000');
    expect(salva().disabled).toBe(true);
    scrivi(peso(), '');
    expect(salva().disabled).toBe(true);
    scrivi(peso(), '0');
    expect(salva().disabled).toBe(false);
  });
});

describe('salvataggio', () => {
  const corretta = { 'update_set.php': () => saved({ id: 101, weight: '62.50', reps: '5' }) };

  it('chiama update_set.php con set_id, kg, ripetizioni e tecnica, e senza rileggere lo storico', async () => {
    await mount([workout], { on: corretta });
    expect(historyReads()).toBe(1);
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '62.5');
    scrivi(ripetizioni(), '5');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    const [call] = corrections();
    expect(call.init.method).toBe('POST');
    expect(call.init.credentials).toBe('include');
    expect(call.body).toEqual({ set_id: 101, weight: 62.5, reps: 5, intensity_technique: '' });
    await screen.findByRole('button', { name: spazi('Correggi Panca piana, Serie 1: 62,5 kg × 5') });
    expect(historyReads()).toBe(1);
  });

  it('riuscita: la riga torna col valore nuovo, il fuoco è sulla riga e un avviso dice «Serie corretta.»', async () => {
    await mount([workout], { on: corretta });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '62.5');
    fireEvent.click(salva());
    const nuova = await screen.findByRole('button', { name: spazi('Correggi Panca piana, Serie 1: 62,5 kg × 5') });
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(nuova);
    expect(screen.getByRole('status').textContent).toBe('Serie corretta.');
  });

  it('i riquadri e i record si ricalcolano dalle serie corrette', async () => {
    const prima = made({ id: 6, date: '2026-10-10 02:00:00', exercises: [exercise(1, 'Panca piana', [{ id: 61, set_number: 1, weight: 100, reps: 1 }])] });
    const vero = made({ id: 8, exercises: [exercise(1, 'Panca piana', [{ id: 81, set_number: 1, weight: 90, reps: 3 }])] });
    await mount([vero, prima], { path: '/storico/8', on: { 'update_set.php': () => saved({ id: 81, weight: '120.00', reps: '3' }) } });
    expect(riquadro('Volume').getByText('270 kg')).toBeTruthy();
    expect(screen.queryByText('Record', { selector: 'h2' })).toBeNull();
    fireEvent.click(riga('Correggi Panca piana, Serie 1: 90 kg × 3'));
    scrivi(peso(), '120');
    fireEvent.click(salva());
    await screen.findByRole('button', { name: spazi('Correggi Panca piana, Serie 1: 120 kg × 3') });
    expect(riquadro('Volume').getByText('360 kg')).toBeTruthy();
    expect(riquadro('Serie').getByText('1')).toBeTruthy();
    expect(screen.getByText('Record', { selector: 'h2' })).toBeTruthy();
  });

  it('una serie di riscaldamento corretta non cambia il volume', async () => {
    const sets = [{ id: 11, set_number: 1, weight: 20, reps: 10, is_warmup: true }, { id: 12, set_number: 2, weight: 60, reps: 8 }];
    await mount([withSets(sets)], { on: { 'update_set.php': () => saved({ id: 11, weight: '30.00', reps: '10', is_warmup: true }) } });
    expect(riquadro('Volume').getByText('480 kg')).toBeTruthy();
    fireEvent.click(riga('Correggi Panca piana, Risc. (riscaldamento), serie 1: 20 kg × 10'));
    scrivi(peso(), '30');
    fireEvent.click(salva());
    await screen.findByRole('button', { name: spazi('Correggi Panca piana, Risc. (riscaldamento), serie 1: 30 kg × 10') });
    expect(riquadro('Volume').getByText('480 kg')).toBeTruthy();
  });

  it('chi usa le libbre scrive in libbre e il server riceve kg', async () => {
    account.weightUnit = 'lb';
    await mount([workout], { on: { 'update_set.php': () => saved({ id: 101, weight: '102.06', reps: '8' }) } });
    fireEvent.click(riga('Correggi Panca piana, Serie 1: 132,25 lb × 8'));
    expect(within(modulo()).getByLabelText('Peso (lb)')).toBe(peso());
    expect(peso().value).toBe('132.25');
    scrivi(peso(), '225');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.weight).toBe(102.06);
  });

  it('in libbre, peso non toccato: i kg salvati restano identici, senza arrotondamenti di andata e ritorno', async () => {
    account.weightUnit = 'lb';
    await mount([withSets([{ id: 11, set_number: 1, weight: '102.50', reps: '8' }])], { on: { 'update_set.php': () => saved({ id: 11, weight: '102.50', reps: '9' }) } });
    fireEvent.click(riga('Correggi Panca piana, Serie 1: 226 lb × 8'));
    scrivi(ripetizioni(), '9');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.weight).toBe(102.5);
  });

  it('in kg, peso non toccato: i kg salvati restano quelli', async () => {
    await mount([withSets([{ id: 11, set_number: 1, weight: '34.50', reps: '8' }])], { on: { 'update_set.php': () => saved({ id: 11, weight: '34.50', reps: '9' }) } });
    fireEvent.click(riga('Correggi Panca piana, Serie 1: 34,5 kg × 8'));
    scrivi(ripetizioni(), '9');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.weight).toBe(34.5);
  });

  it('mentre aspetta «Salva» è occupato: due tocchi fanno una sola richiesta', async () => {
    let finish;
    const lenta = () => new Promise((resolve) => { finish = () => resolve(saved({ id: 101, weight: '65.00' })); });
    await mount([workout], { on: { 'update_set.php': lenta } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '65');
    fireEvent.click(salva());
    // Occupato ma non disabilitato: un bottone spento perde il fuoco e dopo un errore nessuno lo rimetterebbe nel modulo
    expect(salva().disabled).toBe(false);
    expect(salva().getAttribute('aria-disabled')).toBe('true');
    expect(salva().getAttribute('aria-busy')).toBe('true');
    expect(modulo().getAttribute('aria-busy')).toBe('true');
    fireEvent.click(salva());
    fireEvent.keyDown(ripetizioni(), { key: 'Enter' });
    expect(corrections()).toHaveLength(1);
    await act(async () => { finish(); });
    await screen.findByRole('button', { name: spazi('Correggi Panca piana, Serie 1: 65 kg × 8') });
    expect(corrections()).toHaveLength(1);
  });
});

describe('errori', () => {
  it('il server rifiuta: il messaggio sta nel modulo, che resta aperto con i valori scritti', async () => {
    await mount([workout], { on: { 'update_set.php': () => rejected('Peso non valido: usa un valore tra 0 e 999,99 kg.') } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '70');
    scrivi(ripetizioni(), '4');
    fireEvent.click(salva());
    const avviso = await within(modulo()).findByRole('alert');
    expect(avviso.textContent).toContain('Peso non valido: usa un valore tra 0 e 999,99 kg.');
    expect(peso().value).toBe('70');
    expect(ripetizioni().value).toBe('4');
    expect(salva().disabled).toBe(false);
    expect(riquadro('Volume').getByText('1.440 kg')).toBeTruthy();
    expect(screen.queryByRole('status')?.textContent ?? '').toBe('');
  });

  it('dopo un errore il fuoco è ancora su «Salva», dentro il modulo', async () => {
    await mount([workout], { on: { 'update_set.php': () => rejected('Peso non valido.') } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '70');
    salva().focus();
    fireEvent.click(salva());
    await within(modulo()).findByRole('alert');
    expect(salva().disabled).toBe(false);
    expect(salva().getAttribute('aria-disabled')).not.toBe('true');
    expect(document.activeElement).toBe(salva());
  });

  it('un 404 (serie non più sua) mostra il messaggio del server nel modulo', async () => {
    await mount([workout], { on: { 'update_set.php': () => json({ success: false, code: 'not_found', message: 'Serie non trovata o non appartiene all\'utente corrente.' }, 404) } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '70');
    fireEvent.click(salva());
    expect((await within(modulo()).findByRole('alert')).textContent).toContain('Serie non trovata');
  });

  it('la rete cade: messaggio nel modulo, valori scritti, si può riprovare', async () => {
    let n = 0;
    await mount([workout], { on: { 'update_set.php': () => { n += 1; if (n === 1) throw new TypeError('Failed to fetch'); return saved({ id: 101, weight: '70.00' }); } } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '70');
    fireEvent.click(salva());
    const avviso = await within(modulo()).findByRole('alert');
    expect(avviso.textContent).toContain('Non riesco a collegarmi');
    expect(peso().value).toBe('70');
    fireEvent.click(salva());
    await screen.findByRole('button', { name: spazi('Correggi Panca piana, Serie 1: 70 kg × 8') });
    expect(corrections()).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('una risposta senza messaggio dà un messaggio generico', async () => {
    await mount([workout], { on: { 'update_set.php': () => json({ success: false }, 503) } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '70');
    fireEvent.click(salva());
    expect((await within(modulo()).findByRole('alert')).textContent).toContain('Non è stato possibile correggere la serie');
  });

  it('chiuso il modulo l\'errore non resta: riaperto è pulito', async () => {
    await mount([workout], { on: { 'update_set.php': () => rejected('Peso non valido.') } });
    fireEvent.click(riga(PANCA_1));
    scrivi(peso(), '70');
    fireEvent.click(salva());
    await within(modulo()).findByRole('alert');
    fireEvent.click(within(modulo()).getByRole('button', { name: 'Annulla' }));
    fireEvent.click(riga(PANCA_1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(peso().value).toBe('60');
  });
});

describe('ripetizioni alte', () => {
  it('oltre 30 serve una conferma, con la sola soglia (nello Storico non c\'è la scheda)', async () => {
    await mount([workout], { on: { 'update_set.php': () => saved({ id: 101, reps: '31' }) } });
    fireEvent.click(riga(PANCA_1));
    scrivi(ripetizioni(), '31');
    fireEvent.click(salva());
    expect(corrections()).toEqual([]);
    const conferma = screen.getByRole('dialog');
    expect(within(conferma).getByText('Confermi 31 ripetizioni?')).toBeTruthy();
    fireEvent.click(within(conferma).getByRole('button', { name: 'Sì, confermo' }));
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.reps).toBe(31);
  });

  it('«Correggi» nella conferma torna al modulo senza salvare', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    scrivi(ripetizioni(), '45');
    fireEvent.click(salva());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Correggi' }));
    await waitFor(() => expect(screen.queryByText('Confermi 45 ripetizioni?')).toBeNull());
    expect(corrections()).toEqual([]);
    expect(ripetizioni().value).toBe('45');
  });

  it('30 ripetizioni salvano subito', async () => {
    await mount([workout], { on: { 'update_set.php': () => saved({ id: 101, reps: '30' }) } });
    fireEvent.click(riga(PANCA_1));
    scrivi(ripetizioni(), '30');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('tecnica', () => {
  const tecniche = () => within(modulo()).queryByRole('group', { name: 'Tecnica di intensità' });

  it('serie allenante con lo strumento acceso: si sceglie e parte nel corpo', async () => {
    await mount([workout], { on: { 'update_set.php': () => saved({ id: 101, intensity_technique: 'Rest Pause' }) } });
    fireEvent.click(riga(PANCA_1));
    fireEvent.click(within(tecniche()).getByRole('button', { name: /Rest/ }));
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.intensity_technique).toBe('Rest Pause');
  });

  it('la tecnica già salvata è quella scelta all\'apertura e si può togliere', async () => {
    await mount([withSets([{ id: 11, set_number: 1, weight: 60, reps: 8, intensity_technique: 'Rest Pause' }])], { on: { 'update_set.php': () => saved({ id: 11 }) } });
    fireEvent.click(riga(/^Correggi Panca piana, Serie 1: 60 kg × 8, /));
    const scelta = within(tecniche()).getByRole('button', { name: /Rest/ });
    expect(scelta.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(scelta);
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.intensity_technique).toBe('');
  });

  it('strumento spento: niente tecnica nel modulo e nel corpo la tecnica salvata resta com\'è', async () => {
    account.user = { focus_tools: { technique: false } };
    await mount([withSets([{ id: 11, set_number: 1, weight: 60, reps: 8, intensity_technique: 'Rest Pause' }])], { on: { 'update_set.php': () => saved({ id: 11 }) } });
    fireEvent.click(riga(/^Correggi Panca piana, Serie 1: 60 kg × 8, /));
    expect(tecniche()).toBeNull();
    scrivi(ripetizioni(), '9');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.intensity_technique).toBe('Rest Pause');
  });

  it('riscaldamento: niente tecnica, nemmeno con lo strumento acceso', async () => {
    await mount([withSets([{ id: 11, set_number: 1, weight: 20, reps: 10, is_warmup: true }])], { on: { 'update_set.php': () => saved({ id: 11, is_warmup: true }) } });
    fireEvent.click(riga('Correggi Panca piana, Risc. (riscaldamento), serie 1: 20 kg × 10'));
    expect(tecniche()).toBeNull();
    scrivi(peso(), '25');
    fireEvent.click(salva());
    await waitFor(() => expect(corrections()).toHaveLength(1));
    expect(corrections()[0].body.intensity_technique).toBe('');
  });
});

describe('ripetizioni salvate non intere (serie vecchie)', () => {
  const VECCHIA = /^Correggi Panca piana, Serie 1: 60 kg × 8-10/;
  const MOTIVO = 'Le ripetizioni devono essere un numero intero da 1 a 250.';
  const vecchia = () => [withSets([{ id: 11, set_number: 1, weight: 60, reps: '8-10' }])];

  it('«Salva» è spento e sotto il campo compare il motivo, legato al campo', async () => {
    await mount(vecchia());
    fireEvent.click(riga(VECCHIA));
    expect(ripetizioni().value).toBe('8-10');
    expect(salva().disabled).toBe(true);
    const motivo = screen.getByText(MOTIVO);
    expect(ripetizioni().getAttribute('aria-describedby')).toBe(motivo.id);
    expect(ripetizioni().getAttribute('aria-invalid')).toBe('true');
  });

  it('scritto un intero valido il motivo sparisce e «Salva» si accende', async () => {
    await mount(vecchia());
    fireEvent.click(riga(VECCHIA));
    scrivi(ripetizioni(), '10');
    expect(screen.queryByText(MOTIVO)).toBeNull();
    expect(ripetizioni().getAttribute('aria-describedby')).toBeNull();
    expect(salva().disabled).toBe(false);
  });

  it('lo stesso motivo per 0, 251 e il campo vuoto; per un valore valido niente', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    expect(screen.queryByText(MOTIVO)).toBeNull();
    for (const value of ['0', '251', '']) {
      scrivi(ripetizioni(), value);
      expect(screen.getByText(MOTIVO)).toBeTruthy();
    }
    scrivi(ripetizioni(), '250');
    expect(screen.queryByText(MOTIVO)).toBeNull();
  });

  it('in inglese', async () => {
    await act(async () => { await i18n.changeLanguage('en'); });
    await mount(vecchia());
    fireEvent.click(screen.getByRole('button', { name: spazi(/^Correct Panca piana, Set 1: 60 kg × 8-10/) }));
    expect(screen.getByText('Reps must be a whole number from 1 to 250.')).toBeTruthy();
  });
});

describe('aspetto nello Storico', () => {
  const tecniche = () => within(modulo()).getByRole('group', { name: 'Tecnica di intensità' });
  const RED = 'rgb(213, 0, 0)';

  it('sopra i campi resta l\'etichetta della riga, grigia a 16 px', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    const etichetta = within(modulo()).getByText('Serie 1');
    expect(getComputedStyle(etichetta).color).toBe(GREY);
    expect(parseFloat(getComputedStyle(etichetta).fontSize)).toBeGreaterThanOrEqual(16);
    expect(etichetta.compareDocumentPosition(peso()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('un riscaldamento mostra anche il segno «Risc.»', async () => {
    await mount([withSets([{ id: 11, set_number: 1, weight: 20, reps: 10, is_warmup: true }])]);
    fireEvent.click(riga('Correggi Panca piana, Risc. (riscaldamento), serie 1: 20 kg × 10'));
    const gruppo = within(modulo());
    expect(gruppo.getByText('Serie 1')).toBeTruthy();
    expect(gruppo.getByText('Risc.')).toBeTruthy();
  });

  it('la tecnica ha il testo a 16 px', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    const celle = within(tecniche()).getAllByRole('button');
    expect(celle.length).toBeGreaterThan(0);
    for (const cella of celle) expect(parseFloat(getComputedStyle(cella).fontSize)).toBeGreaterThanOrEqual(16);
  });

  it('il modulo non si allarga oltre 480 px', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    expect(getComputedStyle(modulo()).maxWidth).toBe('480px');
  });

  it('«Annulla» e la conferma delle ripetizioni hanno lo stile dei bottoni delle altre finestre (rosso del tema, non il grigio del Focus)', async () => {
    await mount();
    fireEvent.click(riga(PANCA_1));
    expect(getComputedStyle(within(modulo()).getByRole('button', { name: 'Annulla' })).color).toBe(RED);
    scrivi(ripetizioni(), '31');
    fireEvent.click(salva());
    const conferma = within(screen.getByRole('dialog'));
    expect(getComputedStyle(conferma.getByRole('button', { name: 'Correggi' })).color).toBe(RED);
    expect(getComputedStyle(conferma.getByRole('button', { name: 'Sì, confermo' })).color).toBe(RED);
  });
});

describe('in inglese', () => {
  it('righe, modulo, avviso ed errore di rete sono tradotti', async () => {
    await act(async () => { await i18n.changeLanguage('en'); });
    let n = 0;
    await mount([workout], { on: { 'update_set.php': () => { n += 1; if (n === 1) throw new TypeError('Failed to fetch'); return saved({ id: 101, weight: '70.00' }); } } });
    expect(screen.getByText('Tap a set to correct it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: spazi('Correct Panca piana, Set 1: 60 kg × 8') }));
    expect(screen.getByRole('group', { name: 'Correct Panca piana, Set 1' })).toBeTruthy();
    scrivi(screen.getByRole('textbox', { name: 'Reps' }), '9');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't connect");
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: spazi('Correct Panca piana, Set 1: 70 kg × 8') });
    expect(screen.getByRole('status').textContent).toBe('Set corrected.');
  });
});
