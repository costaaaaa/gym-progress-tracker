// Casella «Resta collegato per 30 giorni» del login: spenta all'apertura, il suo valore parte nel corpo
// della richiesta come `remember`. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Login from './Login';
import i18n from '../i18n';
import { ThemeModeProvider } from '../context/ThemeModeContext';

vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => () => {} }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, isLoggedIn: false, loading: false, login: () => {} }),
}));

const renderLogin = () => render(
  <MemoryRouter><ThemeModeProvider><Login /></ThemeModeProvider></MemoryRouter>,
);

const sentBody = (fetchMock) => JSON.parse(fetchMock.mock.calls[0][1].body);

describe('Login: Resta collegato', () => {
  let fetchMock;

  beforeEach(async () => {
    await i18n.changeLanguage('it');
    fetchMock = vi.fn(() => Promise.resolve({ ok: true, json: async () => ({ success: true, user: { id: 1, username: 'mario' } }) }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const submit = async (username = 'mario', password = 'Segreta!2026') => {
    fireEvent.change(screen.getByLabelText(/^Username/), { target: { value: username } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Accedi' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  };

  it('la casella c\'è, ha l\'etichetta cliccabile e non è spuntata', () => {
    renderLogin();
    const box = screen.getByRole('checkbox', { name: 'Resta collegato per 30 giorni' });
    expect(box.checked).toBe(false);
  });

  it('senza spunta invia remember: false', async () => {
    renderLogin();
    await submit();
    expect(sentBody(fetchMock)).toEqual({ username: 'mario', password: 'Segreta!2026', remember: false });
  });

  it('con la spunta invia remember: true (anche cliccando l\'etichetta)', async () => {
    renderLogin();
    fireEvent.click(screen.getByText('Resta collegato per 30 giorni'));
    expect(screen.getByRole('checkbox').checked).toBe(true);
    await submit();
    expect(sentBody(fetchMock).remember).toBe(true);
  });

  it('in inglese l\'etichetta è «Stay signed in for 30 days»', async () => {
    await i18n.changeLanguage('en');
    renderLogin();
    expect(screen.getByRole('checkbox', { name: 'Stay signed in for 30 days' }).checked).toBe(false);
    await i18n.changeLanguage('it');
  });
});

describe('Login: occhio della password', () => {
  beforeEach(async () => { await i18n.changeLanguage('it'); });

  it('il clic sull\'occhio non toglie il focus al campo e mostra la password', () => {
    renderLogin();
    const eye = screen.getByRole('button', { name: 'Mostra o nascondi la password' });
    expect(fireEvent.mouseDown(eye)).toBe(false);
    expect(screen.getByLabelText(/^Password/).getAttribute('type')).toBe('password');
    fireEvent.click(eye);
    expect(screen.getByLabelText(/^Password/).getAttribute('type')).toBe('text');
    fireEvent.click(eye);
    expect(screen.getByLabelText(/^Password/).getAttribute('type')).toBe('password');
  });
});

describe('Login: errore della richiesta', () => {
  beforeEach(async () => { await i18n.changeLanguage('it'); });
  afterEach(() => vi.unstubAllGlobals());

  const submitWith = async (fetchMock) => {
    vi.stubGlobal('fetch', fetchMock);
    renderLogin();
    fireEvent.change(screen.getByLabelText(/^Username/), { target: { value: 'mario' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accedi' }));
  };

  it('rete assente: il testo tradotto, non quello del browser', async () => {
    await submitWith(vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    expect((await screen.findByRole('alert')).textContent).toBe('Connessione non riuscita. Riprova.');
  });

  it('risposta che non è JSON (504 in HTML): il server non risponde', async () => {
    await submitWith(vi.fn(() => Promise.resolve({ ok: false, status: 504, json: () => Promise.reject(new SyntaxError('Unexpected token <')) })));
    expect((await screen.findByRole('alert')).textContent).toBe('Il server non risponde. Riprova tra poco.');
  });

  it('il messaggio del server resta quello', async () => {
    await submitWith(vi.fn(() => Promise.resolve({ ok: false, status: 401, json: async () => ({ message: 'Credenziali non valide' }) })));
    expect((await screen.findByRole('alert')).textContent).toBe('Credenziali non valide');
  });
});
