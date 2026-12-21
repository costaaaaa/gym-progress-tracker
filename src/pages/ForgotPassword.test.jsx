// Recupero della password: l'avviso quando la richiesta non va a buon fine. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ForgotPassword from './ForgotPassword';
import i18n from '../i18n';

beforeEach(async () => { await i18n.changeLanguage('it'); });
afterEach(() => vi.unstubAllGlobals());

const sendWith = (fetchMock) => {
  vi.stubGlobal('fetch', fetchMock);
  const { container } = render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'mario@example.com' } });
  fireEvent.submit(container.querySelector('form'));
};

describe('ForgotPassword: errore della richiesta', () => {
  it('rete assente: il testo tradotto, non quello del browser', async () => {
    sendWith(vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    expect((await screen.findByRole('alert')).textContent).toBe('Connessione non riuscita. Riprova.');
  });

  it('risposta che non è JSON (504 in HTML): il server non risponde', async () => {
    sendWith(vi.fn(() => Promise.resolve({ ok: false, status: 504, json: () => Promise.reject(new SyntaxError('Unexpected token <')) })));
    expect((await screen.findByRole('alert')).textContent).toBe('Il server non risponde. Riprova tra poco.');
  });

  it('il messaggio del server resta quello', async () => {
    sendWith(vi.fn(() => Promise.resolve({ ok: false, status: 429, json: async () => ({ message: 'Troppe richieste' }) })));
    expect((await screen.findByRole('alert')).textContent).toBe('Troppe richieste');
  });
});
