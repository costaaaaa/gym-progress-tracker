// Schede: la lettura che non riceve risposta si interrompe a 30 secondi e l'avviso dice il testo del server
// (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { AuthProvider } from '../../context/AuthContext';
import usePlans from './usePlans';
import { json } from '../../test/dom';

const original = window.fetch;

// Nessuna risposta, ma la richiesta si ferma se il suo signal scatta (come fa fetch)
const hang = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

// Le pagine sono caricate a pigrizia: partono dopo che AuthProvider ha installato l'intercettatore
const AfterProvider = ({ children }) => {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? children : null;
};

const Plans = () => {
  const { snackbar } = usePlans();
  return <p>{snackbar.open ? snackbar.message : 'nessun avviso'}</p>;
};

const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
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
