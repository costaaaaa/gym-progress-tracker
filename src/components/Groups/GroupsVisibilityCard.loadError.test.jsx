// Card «Gruppi e visibilità» con la lettura dell'elenco dei gruppi fallita: l'errore con «Riprova» al posto di «Non sei in nessun gruppo»,
// «Riprova» rilegge. Lo stato vuoto vero (lettura riuscita, zero gruppi) resta. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GroupsVisibilityCard from './GroupsVisibilityCard';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json, notJson } from '../../test/dom';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const NONE = 'Non sei in nessun gruppo.';
const RETRY = { name: 'Riprova' };
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));
const GROUPS = [{ id: 7, name: 'Palestra Rossi', my_role: 'member' }];

// Le risposte di list.php, una per lettura, nell'ordine; l'ultima vale anche per le successive
let reads;
const stub = (...answers) => {
  reads = 0;
  vi.stubGlobal('fetch', vi.fn((url) => (String(url).includes('groups/list.php')
    ? answers[Math.min(reads++, answers.length - 1)]()
    : Promise.resolve(json({ success: true })))));
};
const mount = async () => {
  auth.value = { user: { id: 1, modules: { groups: true } }, updateUser: () => {} };
  render(<MemoryRouter><ThemeModeProvider><GroupsVisibilityCard notify={() => {}} /></ThemeModeProvider></MemoryRouter>);
  await act(async () => {});
};

beforeEach(() => {
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Gruppi e visibilità: lettura dell\'elenco fallita', () => {
  it('rete assente: l\'errore con «Riprova», non «Non sei in nessun gruppo»', async () => {
    stub(networkDown);
    await mount();
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Vai ai gruppi' })).toBeNull();
    // «Cosa mostro» non dipende dall'elenco
    expect(screen.getAllByRole('switch')).toHaveLength(4);
  });

  it('risposta che non è JSON (504 in HTML): «Il server non risponde»', async () => {
    stub(() => Promise.resolve(notJson()));
    await mount();
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it('nessuna risposta in 30 secondi (TimeoutError di listGroups): «Il server non risponde» con «Riprova»', async () => {
    stub(() => Promise.reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
    await mount();
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it('errore del server con messaggio: il messaggio del server', async () => {
    stub(() => Promise.resolve(json({ success: false, message: 'Gruppi in manutenzione' }, 503)));
    await mount();
    expect(screen.getByText('Gruppi in manutenzione')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  it('«Riprova» riuscito con gruppi: l\'elenco, una lettura in più', async () => {
    stub(networkDown, () => Promise.resolve(json({ success: true, groups: GROUPS })));
    await mount();
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(screen.getByText('Palestra Rossi')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.queryByText(NONE)).toBeNull();
    expect(reads).toBe(2);
  });

  it('«Riprova» riuscito con zero gruppi: lo stato vuoto di sempre', async () => {
    stub(networkDown, () => Promise.resolve(json({ success: true, groups: [] })));
    await mount();
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(screen.getByText(NONE, { exact: false })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Vai ai gruppi' })).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
  });

  it('durante la rilettura né errore né stato vuoto; fallita di nuovo: di nuovo l\'errore', async () => {
    let answer;
    stub(networkDown, () => new Promise((resolve) => { answer = () => resolve(notJson()); }));
    await mount();
    fireEvent.click(screen.getByRole('button', RETRY));
    await act(async () => {});
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.queryByText(NONE)).toBeNull();
    await act(async () => { answer(); });
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(reads).toBe(2);
  });

  // Il bottone sparisce durante la rilettura: il fuoco passa al riquadro dell'elenco (tabindex="-1"), non al <body>
  it('«Riprova» riuscito: il fuoco passa al riquadro dell\'elenco dei gruppi', async () => {
    stub(networkDown, () => Promise.resolve(json({ success: true, groups: GROUPS })));
    await mount();
    const retry = screen.getByRole('button', RETRY);
    retry.focus();
    fireEvent.click(retry);
    const list = screen.getByRole('group', { name: 'I tuoi gruppi' });
    expect(list.id).toBe('groups-list');
    expect(document.activeElement).toBe(list);
    await act(async () => {});
    expect(screen.getByText('Palestra Rossi')).toBeTruthy();
    expect(document.activeElement).toBe(list);
  });

  it('«Riprova» fallito di nuovo: il fuoco è sul riquadro dell\'elenco e «Riprova» è di nuovo a schermo', async () => {
    stub(networkDown, () => Promise.resolve(notJson()));
    await mount();
    const retry = screen.getByRole('button', RETRY);
    retry.focus();
    fireEvent.click(retry);
    expect(document.activeElement).toBe(document.getElementById('groups-list'));
    await act(async () => {});
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(document.activeElement).toBe(document.getElementById('groups-list'));
  });

  it('lettura riuscita con zero gruppi, senza «Riprova»: lo stato vuoto come oggi', async () => {
    stub(() => Promise.resolve(json({ success: true, groups: [] })));
    await mount();
    expect(screen.getByText(NONE, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
  });
});

// Uscire da un gruppo quando la richiesta di uscita non arriva (rete assente) o è rifiutata dal server. L'uscita non ha il tempo massimo
// di 30 secondi: un tempo scaduto qui non può capitare (api/groups.js)
describe('Gruppi e visibilità: «Esci» senza risposta', () => {
  const leave = async (answer) => {
    vi.stubGlobal('fetch', vi.fn((url) => (String(url).includes('groups/list.php')
      ? Promise.resolve(json({ success: true, groups: GROUPS }))
      : answer())));
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Esci' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Esci' }));
    await act(async () => {});
  };

  it('rete assente: il testo di rete, il gruppo resta', async () => {
    await leave(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByText('Palestra Rossi')).toBeTruthy();
  });

  it('un rifiuto del server con messaggio: quel messaggio', async () => {
    await leave(() => Promise.resolve(json({ success: false, message: 'Sei il proprietario del gruppo' }, 403)));
    expect(screen.getByText('Sei il proprietario del gruppo')).toBeTruthy();
  });
});
