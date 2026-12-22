// Card «Moduli»: a Gruppi non attivo e con l'elenco dei gruppi non letto compare l'avviso senza numero, con gli stessi collegamenti.
// La fetch è il confine; lo stato dell'account è un finto con uno stato, come in ModulesCard.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import ModulesCard from './ModulesCard';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import { json, notJson } from '../../test/dom';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const ALL = { body: true, recovery: true, levels: true, groups: true, ai: true };
const UNREAD = 'Non sono riuscito a leggere i tuoi gruppi. Se sei in un gruppo, ci resti e gli altri membri continuano a vedere ciò che hai scelto di mostrare.';
const COUNTED = /Resti ne[il] tuo/;
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));

let list; // la risposta di list.php (una funzione, così può restare sospesa)
const Harness = ({ modules }) => {
  const [user, setUser] = useState({ id: 1, modules });
  auth.value = { user, updateUser: (patch) => setUser((u) => ({ ...u, ...patch })) };
  return <MemoryRouter><ThemeModeProvider><ModulesCard notify={() => {}} /></ThemeModeProvider></MemoryRouter>;
};
const mount = (modules = { ...ALL, groups: false }) => render(<Harness modules={modules} />);
const sw = (name) => screen.getByRole('switch', { name });
const region = () => within(screen.getAllByRole('listitem')[3]).getByRole('status');

beforeEach(() => {
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  list = () => Promise.resolve(json({ success: true, groups: [] }));
  vi.stubGlobal('fetch', vi.fn((url, init) => (String(url).includes('groups/list.php')
    ? list()
    : Promise.resolve(json({ success: true, modules: { ...ALL, groups: false, ...JSON.parse(init?.body ?? '{}').modules } })))));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await i18n.changeLanguage('it');
});

describe('avviso senza numero (elenco dei gruppi non letto)', () => {
  it.each([
    ['rete assente', networkDown],
    ['risposta che non è JSON (504)', () => Promise.resolve(notJson())],
    ['errore del server', () => Promise.resolve(json({ success: false, message: 'Errore' }, 500))],
  ])('Gruppi non attivo e lettura fallita (%s): il testo senza numero con i due collegamenti, senza «Riprova»', async (_, failure) => {
    list = failure;
    mount();
    expect(await screen.findByText(UNREAD)).toBeTruthy();
    expect(region().contains(screen.getByText(UNREAD))).toBe(true);
    expect(screen.getByRole('link', { name: 'Cosa mostro' }).getAttribute('href')).toBe('/account/dati#groups-shown');
    expect(screen.getByRole('link', { name: 'Esci dai gruppi' }).getAttribute('href')).toBe('/account/dati#groups-list');
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();
    expect(screen.queryByText(COUNTED)).toBeNull();
  });

  it('i due collegamenti hanno un bersaglio di almeno 44 px', async () => {
    list = networkDown;
    mount();
    await screen.findByText(UNREAD);
    for (const name of ['Cosa mostro', 'Esci dai gruppi']) {
      expect(parseInt(getComputedStyle(screen.getByRole('link', { name })).minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
  });

  it('Gruppi non attivo e 2 gruppi letti: l\'avviso con il numero, come oggi', async () => {
    list = () => Promise.resolve(json({ success: true, groups: [{ id: 1 }, { id: 2 }] }));
    mount();
    expect(await screen.findByText('Resti nei tuoi 2 gruppi e gli altri membri continuano a vedere ciò che hai scelto di mostrare.')).toBeTruthy();
    expect(screen.queryByText(UNREAD)).toBeNull();
  });

  it('Gruppi non attivo e zero gruppi letti: niente', async () => {
    mount();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(region().textContent).toBe('');
    expect(screen.queryByRole('link', { name: 'Cosa mostro' })).toBeNull();
  });

  it('Gruppi attivo e lettura fallita: niente, e l\'elenco non viene nemmeno chiesto', async () => {
    list = networkDown;
    mount({ ...ALL, groups: true });
    await act(async () => {});
    expect(region().textContent).toBe('');
    expect(screen.queryByText(UNREAD)).toBeNull();
    expect(fetch.mock.calls.filter(([url]) => String(url).includes('groups/list.php'))).toHaveLength(0);
  });

  it('lettura in corso: nessun avviso, né con né senza numero; a lettura fallita compare quello senza numero', async () => {
    let fail;
    list = () => new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')); });
    mount();
    await act(async () => {});
    expect(region().textContent).toBe('');
    await act(async () => { fail(); });
    expect(await screen.findByText(UNREAD)).toBeTruthy();
  });

  it('spegnendo Gruppi con la lettura che fallisce: compare l\'avviso senza numero; riaccendendo sparisce', async () => {
    list = networkDown;
    mount({ ...ALL, groups: true });
    fireEvent.click(sw('Gruppi'));
    expect(await screen.findByText(UNREAD)).toBeTruthy();
    fireEvent.click(sw('Gruppi'));
    await waitFor(() => expect(screen.queryByText(UNREAD)).toBeNull());
  });

  it('riacceso e rispento con la lettura che ora riesce: l\'avviso con il numero, non quello senza', async () => {
    list = networkDown;
    mount({ ...ALL, groups: true });
    fireEvent.click(sw('Gruppi'));
    await screen.findByText(UNREAD);
    fireEvent.click(sw('Gruppi'));
    await waitFor(() => expect(screen.queryByText(UNREAD)).toBeNull());
    list = () => Promise.resolve(json({ success: true, groups: [{ id: 1 }] }));
    fireEvent.click(sw('Gruppi'));
    expect(await screen.findByText(/Resti nel tuo gruppo/)).toBeTruthy();
    expect(screen.queryByText(UNREAD)).toBeNull();
  });

  it('il testo segue la lingua', async () => {
    list = networkDown;
    mount();
    await screen.findByText(UNREAD);
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('I couldn\'t read your groups. If you\'re in a group, you stay in it and the other members keep seeing what you chose to show.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'What I show' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Leave the groups' })).toBeTruthy();
  });
});
