// Pagina Livelli con la lettura del profilo fallita: l'errore con «Riprova» al posto di «Profilo non disponibile.», «Riprova» rilegge.
// La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Levels from './Levels';
import Layout from '../components/Layout/Layout';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json, notJson } from '../test/dom';
import i18n from '../i18n';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ weightUnit: 'kg', user: { modules: undefined }, isLoggedIn: true, loading: false, updateUser: () => {} }),
}));

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const UNAVAILABLE = 'Profilo non disponibile.';
const RETRY = { name: 'Riprova' };
const profile = {
  success: true, level: 7, total_xp: 3140, xp_into_level: 340, xp_for_next_level: 600,
  lifetime_volume_kg: 184250, total_sessions: 58, longest_streak: 5, exercises: [], achievements: [],
};
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));

// Le risposte di profile.php, una per lettura, nell'ordine; l'ultima vale anche per le successive
let reads;
const stub = (...answers) => {
  reads = 0;
  vi.stubGlobal('fetch', vi.fn(() => answers[Math.min(reads++, answers.length - 1)]()));
};
const renderLevels = () => render(<ThemeModeProvider><MemoryRouter><Levels /></MemoryRouter></ThemeModeProvider>);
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

describe('Livelli: lettura del profilo fallita', () => {
  it('rete assente: l\'errore con «Riprova», non «Profilo non disponibile.»', async () => {
    stub(networkDown);
    renderLevels();
    expect(await screen.findByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('risposta che non è JSON (504 in HTML): «Il server non risponde»', async () => {
    stub(() => Promise.resolve(notJson()));
    renderLevels();
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('errore del server con messaggio: il messaggio del server', async () => {
    stub(() => Promise.resolve(json({ success: false, message: 'Profilo in aggiornamento' }, 503)));
    renderLevels();
    expect(await screen.findByText('Profilo in aggiornamento')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('errore del server senza messaggio: «Profilo non disponibile.» con «Riprova»', async () => {
    stub(() => Promise.resolve(json({}, 500)));
    renderLevels();
    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('«Riprova»: la rotella e nessun «Riprova» durante la rilettura, una sola lettura in più, poi il profilo', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(json(profile)); }));
    renderLevels();
    fireEvent.click(await screen.findByRole('button', RETRY));
    await settled();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(reads).toBe(2);
    await act(async () => { answer(); });
    expect(await screen.findByText('Livello 7')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(reads).toBe(2);
  });

  it('«Riprova» fallito di nuovo: di nuovo l\'errore con «Riprova»', async () => {
    stub(networkDown, () => Promise.resolve(notJson()));
    renderLevels();
    fireEvent.click(await screen.findByRole('button', RETRY));
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('il testo segue la lingua', async () => {
    stub(networkDown);
    renderLevels();
    await screen.findByText(NETWORK);
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('Couldn\'t connect. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

// Il fuoco da tastiera dopo «Riprova»: la pagina sta dentro il Layout vero, il cui <main id="main-content" tabindex="-1"> è il
// contenitore più vicino che può riceverlo. «Riprova» sparisce durante la rilettura: senza lo spostamento il fuoco finirebbe sul <body>.
describe('Livelli nel Layout: il fuoco da tastiera dopo «Riprova»', () => {
  const renderInLayout = () => render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={['/livelli']}>
        <Routes><Route element={<Layout />}><Route path="/livelli" element={<Levels />} /></Route></Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
  const clickRetryWithKeyboardFocus = async () => {
    const retry = await screen.findByRole('button', RETRY);
    retry.focus();
    expect(document.activeElement).toBe(retry);
    fireEvent.click(retry);
  };

  it('durante la rilettura e a lettura riuscita il fuoco è sul <main>, mai sul <body>', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(json(profile)); }));
    renderInLayout();
    await clickRetryWithKeyboardFocus();
    await settled();
    const main = screen.getByRole('main');
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(document.activeElement).toBe(main);
    expect(main.id).toBe('main-content');
    await act(async () => { answer(); });
    expect(await screen.findByText('Livello 7')).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(main.contains(document.activeElement)).toBe(true);
  });

  it('a lettura fallita di nuovo il fuoco resta nel <main> e «Riprova» è di nuovo a schermo', async () => {
    stub(networkDown, () => Promise.resolve(notJson()));
    renderInLayout();
    await clickRetryWithKeyboardFocus();
    expect(await screen.findByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);
  });
});
