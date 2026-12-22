// Schede: la lettura che non riceve risposta si interrompe a 30 secondi e l'avviso dice il testo del server
// (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AuthProvider } from '../../context/AuthContext';
import usePlans from './usePlans';
import { json } from '../../test/dom';
import { hang, AfterProvider, advance } from '../../test/hangingFetch';

const original = window.fetch;

const Plans = () => {
  const { snackbar } = usePlans();
  return <p>{snackbar.open ? snackbar.message : 'nessun avviso'}</p>;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  // Prima lo smontaggio: AuthProvider rimette la fetch che aveva trovato, poi qui torna quella vera
  cleanup();
  vi.useRealTimers();
  window.fetch = original;
  vi.restoreAllMocks();
});

describe('usePlans: lettura delle schede senza risposta', () => {
  it('dopo 30 secondi si interrompe e l\'avviso dice «Il server non risponde. Riprova tra poco.»', async () => {
    window.fetch = vi.fn((url, init) => (String(url).includes('read_plans.php') ? hang(init.signal) : Promise.resolve(json({}))));
    render(<AuthProvider><AfterProvider><Plans /></AfterProvider></AuthProvider>);

    await advance(29);
    expect(screen.getByText('nessun avviso')).toBeTruthy();
    await advance(1);
    expect(screen.getByText('Errore nel caricamento delle schede: Il server non risponde. Riprova tra poco.')).toBeTruthy();
  });
});
