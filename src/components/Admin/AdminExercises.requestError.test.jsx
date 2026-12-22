// Elenco degli esercizi in Admin: la lettura (GET, con il tempo massimo di 30 secondi) che non arriva. Il testo dice che cosa è successo
// (api/exercises.js): rete assente → testo di rete, tempo scaduto → il server non risponde. La fetch è il confine.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import AdminExercises from './AdminExercises';

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';

afterEach(() => { vi.unstubAllGlobals(); });

const mount = async (error) => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(error)));
  render(<AdminExercises />);
  await act(async () => {});
};

describe('Admin, esercizi: lettura dell\'elenco senza risposta', () => {
  it('rete assente: il testo di rete', async () => {
    await mount(new TypeError('Failed to fetch'));
    expect(screen.getByText(NETWORK)).toBeTruthy();
  });

  it('nessuna risposta in 30 secondi (TimeoutError): «Il server non risponde»', async () => {
    await mount(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
  });
});
