// Pagina di una scheda (/schede/:id) con la lettura delle schede fallita: l'errore con «Riprova» al posto dell'indicatore senza fine,
// «Riprova» rilegge, una rilettura fallita dopo dati già letti non toglie la pagina. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PlanPage from './PlanPage';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json, notJson } from '../../test/dom';
import { plannedSets, times } from '../../test/plannedSets';
import i18n from '../../i18n';

const FREE = { success: true, email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, limits: { plans: 2, days_per_plan: 4, personal_exercises: 10 }, features: [] };
const ex = (id, name) => ({ id, exercise_name: name, muscle_group: 'petto', planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })), rest: 90, notes: '' });
const mk = (id, over = {}) => ({
  id, name: `Scheda ${id}`, description: '', is_active: id === 1 ? 1 : 0,
  days: [{ id: id * 100 + 1, name: 'Giorno A', exercises: [ex(id * 10, 'Panca piana')] }], read_only: false, read_only_reason: null, ...over,
});

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const RETRY = { name: 'Riprova' };
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));

// Le risposte di read_plans.php, una per lettura, nell'ordine; l'ultima vale anche per le successive
let readPlans;
let plansReads;
const stub = (...answers) => {
  readPlans = answers;
  plansReads = 0;
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (String(url).includes('read_plans.php')) return readPlans[Math.min(plansReads++, readPlans.length - 1)]();
    if (String(url).includes('user/read.php')) return Promise.resolve(json(FREE));
    return Promise.resolve(json({ success: true }));
  }));
};
const renderPage = (path = '/schede/1') => render(
  <ThemeModeProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/schede" element={<div>ELENCO</div>} />
        <Route path="/schede/:id" element={<PlanPage />} />
      </Routes>
    </MemoryRouter>
  </ThemeModeProvider>,
);
const settled = () => act(async () => {});
const ok = (records) => () => Promise.resolve(json({ records }));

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

describe('PlanPage: lettura delle schede fallita', () => {
  it('rete assente: l\'errore con «Riprova», senza indicatore di caricamento', async () => {
    stub(networkDown);
    renderPage();
    expect(await screen.findByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('ELENCO')).toBeNull();
  });

  it('con l\'errore la pagina ha un titolo e la freccia che torna all\'elenco', async () => {
    stub(networkDown);
    renderPage();
    await screen.findByText(NETWORK);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Schede');
    expect(screen.getByRole('link', { name: 'Schede' }).getAttribute('href')).toBe('/schede');
    fireEvent.click(screen.getByRole('link', { name: 'Schede' }));
    expect(await screen.findByText('ELENCO')).toBeTruthy();
  });

  it('risposta che non è JSON: «Il server non risponde»', async () => {
    stub(() => Promise.resolve(notJson()));
    renderPage();
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('errore leggibile del server senza `records`: l\'errore con il messaggio del server', async () => {
    stub(() => Promise.resolve(json({ message: 'Archivio schede non raggiungibile' }, 500)));
    renderPage();
    expect(await screen.findByText('Archivio schede non raggiungibile')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('errore del server senza messaggio e senza `records`: il testo di riserva', async () => {
    stub(() => Promise.resolve(json({}, 500)));
    renderPage();
    expect(await screen.findByText('Non sono riuscito a leggere le schede.')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('non compare più l\'avviso a scomparsa della lettura', async () => {
    stub(networkDown);
    renderPage();
    await screen.findByText(NETWORK);
    expect(screen.queryByText(/Errore nel caricamento delle schede/)).toBeNull();
  });

  it('«Riprova»: durante la rilettura l\'indicatore e nessun «Riprova», una sola lettura in più, poi la scheda', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(json({ records: [mk(1)] })); }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', RETRY));
    await settled();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(plansReads).toBe(2);
    await act(async () => { answer(); });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Scheda 1');
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(plansReads).toBe(2);
  });

  it('«Riprova» fallito di nuovo: di nuovo l\'errore con «Riprova»', async () => {
    stub(networkDown, () => Promise.resolve(notJson()));
    renderPage();
    fireEvent.click(await screen.findByRole('button', RETRY));
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(plansReads).toBe(2);
  });

  it('«Riprova» riuscito ma la scheda non c\'è: torna all\'elenco', async () => {
    stub(networkDown, ok([mk(2)]));
    renderPage('/schede/99');
    fireEvent.click(await screen.findByRole('button', RETRY));
    expect(await screen.findByText('ELENCO')).toBeTruthy();
  });

  it('il testo segue la lingua', async () => {
    stub(networkDown);
    renderPage();
    await screen.findByText(NETWORK);
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('Couldn\'t connect. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
  });

  it('una rilettura fallita dopo dati già letti lascia la scheda a schermo, senza l\'errore a pagina', async () => {
    stub(ok([mk(1, { is_active: 0 })]), networkDown);
    renderPage();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Scheda 1');
    fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
    await waitFor(() => expect(plansReads).toBe(2));
    await settled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheda 1');
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});
