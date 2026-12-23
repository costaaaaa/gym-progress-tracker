// Pagina Schede (/schede) con la lettura delle schede fallita: l'errore con «Riprova» al posto dell'elenco, «Nuova scheda» spenta
// finché l'elenco non è stato letto, «Riprova» rilegge. La fetch è il confine.
import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Plans from './Plans';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json, notJson } from '../test/dom';
import i18n from '../i18n';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: true, loading: false }) }));

const FREE = { success: true, email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, limits: { plans: 2, days_per_plan: 4, personal_exercises: 10 }, features: [] };
const mk = (id) => ({ id, name: `Scheda ${id}`, description: '', is_active: id === 1 ? 1 : 0, days: [{ id: id * 100, name: 'Giorno A', exercises: [] }], read_only: false, read_only_reason: null });

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const RETRY = { name: 'Riprova' };
const NEW_PLAN = { name: 'Nuova scheda' };
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));
const ok = (records) => () => Promise.resolve(json({ records }));

// Le risposte di read_plans.php, una per lettura, nell'ordine; l'ultima vale anche per le successive
let plansReads;
const stub = (...answers) => {
  plansReads = 0;
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (String(url).includes('read_plans.php')) return answers[Math.min(plansReads++, answers.length - 1)]();
    if (String(url).includes('user/read.php')) return Promise.resolve(json(FREE));
    if (String(url).includes('create_plan.php')) return Promise.resolve(json({ plan: { id: 9 } }, 201));
    return Promise.resolve(json({ success: true }));
  }));
};
const renderPlans = () => render(<ThemeModeProvider><MemoryRouter><Plans /></MemoryRouter></ThemeModeProvider>);
const renderPlansStrict = () => render(<StrictMode><ThemeModeProvider><MemoryRouter><Plans /></MemoryRouter></ThemeModeProvider></StrictMode>);
const settled = () => act(async () => {});

beforeEach(() => {
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await i18n.changeLanguage('it');
});

describe('Schede: lettura dell\'elenco fallita', () => {
  it('rete assente: l\'errore con «Riprova» al posto dell\'elenco, «Nuova scheda» spenta, la card degli esercizi resta', async () => {
    stub(networkDown);
    renderPlans();
    expect(await screen.findByText(NETWORK)).toBeTruthy();
    await settled();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(true);
    expect(screen.getByRole('link', { name: /Tutti gli esercizi/ })).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('risposta che non è JSON: «Il server non risponde»', async () => {
    stub(() => Promise.resolve(notJson()));
    renderPlans();
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('errore leggibile del server senza `records`: il suo messaggio', async () => {
    stub(() => Promise.resolve(json({ message: 'Archivio schede non raggiungibile' }, 500)));
    renderPlans();
    expect(await screen.findByText('Archivio schede non raggiungibile')).toBeTruthy();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(true);
  });

  it('non compare l\'avviso a scomparsa della lettura', async () => {
    stub(networkDown);
    renderPlans();
    await screen.findByText(NETWORK);
    expect(screen.queryByText(/Errore nel caricamento delle schede/)).toBeNull();
  });

  it('durante la lettura iniziale c\'è l\'indicatore e «Nuova scheda» è spenta; letta l\'elenco si accende', async () => {
    let answer;
    stub(() => new Promise((resolve) => { answer = () => resolve(json({ records: [mk(1)] })); }));
    renderPlans();
    await settled();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(true);
    await act(async () => { answer(); });
    expect(await screen.findByRole('link', { name: /Scheda 1/ })).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(false);
  });

  it('elenco letto con zero schede: «Nuova scheda» accesa, nessun errore', async () => {
    stub(ok([]));
    renderPlans();
    await settled();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(false);
    expect(screen.queryByRole('button', RETRY)).toBeNull();
  });

  it('al tetto del piano «Nuova scheda» resta spenta anche a elenco letto', async () => {
    stub(ok([mk(1), mk(2)]));
    renderPlans();
    await screen.findByRole('link', { name: /Scheda 2/ });
    await settled();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(true);
  });

  it('«Riprova»: indicatore e nessun «Riprova» durante la rilettura, «Nuova scheda» spenta, una sola lettura in più, poi l\'elenco', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(json({ records: [mk(1)] })); }));
    renderPlans();
    fireEvent.click(await screen.findByRole('button', RETRY));
    await settled();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(true);
    expect(plansReads).toBe(2);
    await act(async () => { answer(); });
    expect(await screen.findByRole('link', { name: /Scheda 1/ })).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(false);
    expect(plansReads).toBe(2);
  });

  it('«Riprova» fallito di nuovo: di nuovo l\'errore con «Riprova»', async () => {
    stub(networkDown, () => Promise.resolve(notJson()));
    renderPlans();
    fireEvent.click(await screen.findByRole('button', RETRY));
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.getByRole('button', NEW_PLAN).disabled).toBe(true);
  });

  it('il testo segue la lingua', async () => {
    stub(networkDown);
    renderPlans();
    await screen.findByText(NETWORK);
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('Couldn\'t connect. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  // In sviluppo (React.StrictMode) l'effetto parte due volte: la prima lettura rifiutata, la seconda riuscita
  it('prima lettura rifiutata e seconda riuscita (StrictMode): le schede, nessun «Riprova»', async () => {
    stub(networkDown, ok([mk(1), mk(2)]));
    renderPlansStrict();
    expect(await screen.findByText('Scheda 1')).toBeTruthy();
    await settled();
    expect(plansReads).toBe(2);
    expect(screen.getByText('Scheda 2')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  // La creazione di una scheda rilegge l'elenco; la rilettura fallisce dopo dati già letti: le schede restano, nessun blocco
  it('una rilettura che fallisce dopo dati già letti: le schede restano, nessun blocco', async () => {
    stub(ok([mk(1)]), networkDown);
    renderPlans();
    expect(await screen.findByText('Scheda 1')).toBeTruthy();
    await settled();
    fireEvent.click(screen.getByRole('button', NEW_PLAN));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Nome scheda'), { target: { value: 'Nuova' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crea' }));
    await waitFor(() => expect(plansReads).toBe(2));
    await settled();
    expect(screen.getByText('Scheda 1')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
  });
});

// Il fuoco da tastiera dopo «Riprova»: il bottone sparisce durante la rilettura, il fuoco passa al contenitore con tabindex="-1"
// (nell'app è il <main> del Layout) invece di finire sul <body>
describe('Schede: il fuoco da tastiera dopo «Riprova»', () => {
  const renderInMain = () => render(<ThemeModeProvider><MemoryRouter><main tabIndex={-1}><Plans /></main></MemoryRouter></ThemeModeProvider>);
  const clickRetryWithKeyboardFocus = async () => {
    const retry = await screen.findByRole('button', RETRY);
    retry.focus();
    fireEvent.click(retry);
  };

  it('rilettura riuscita: durante la rilettura e dopo il fuoco è nel <main>, non sul <body>', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(json({ records: [mk(1)] })); }));
    renderInMain();
    await clickRetryWithKeyboardFocus();
    await settled();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('main'));
    await act(async () => { answer(); });
    expect(await screen.findByRole('link', { name: /Scheda 1/ })).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);
  });

  it('rilettura fallita di nuovo: il fuoco resta nel <main> e «Riprova» è di nuovo a schermo', async () => {
    stub(networkDown, () => Promise.resolve(notJson()));
    renderInMain();
    await clickRetryWithKeyboardFocus();
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);
  });
});

