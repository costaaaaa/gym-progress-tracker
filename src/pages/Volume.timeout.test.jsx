// Volume (Progressi): la lettura che non riceve risposta si interrompe a 30 secondi, compare l'errore della pagina con «Riprova»
// e «Riprova» fa ripartire la lettura (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useEffect, useState } from 'react';
import Volume from './Volume';
import { AuthProvider } from '../context/AuthContext';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json } from '../test/dom';

const original = window.fetch;

const MUSCLES = ['petto', 'schiena', 'spalle', 'bicipiti', 'tricipiti', 'addome', 'quadricipiti', 'femorali', 'glutei', 'adduttori', 'abduttori', 'polpacci'];
const ZERO = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
const emptyWeek = {
  success: true,
  detail: 'full',
  weekly_volume: { total_weight: 0, total_reps: 0 },
  weekly_sets: { week: ZERO, previous_to_date: ZERO, previous_total: 0 },
  recovery: {},
};

// Nessuna risposta, ma la richiesta si ferma se il suo signal scatta (come fa fetch)
const hang = (signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));

// Le pagine sono caricate a pigrizia: partono dopo che AuthProvider ha installato l'intercettatore
const AfterProvider = ({ children }) => {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? children : null;
};

const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });

let dashboardCalls;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('themeMode', 'light');
  dashboardCalls = [];
  window.fetch = vi.fn((url, init) => {
    if (!String(url).includes('dashboard.php')) return Promise.resolve(json({}));
    dashboardCalls.push(init?.signal);
    return dashboardCalls.length === 1 ? hang(init?.signal) : Promise.resolve(json(emptyWeek));
  });
});
afterEach(() => {
  vi.useRealTimers();
  window.fetch = original;
  vi.restoreAllMocks();
});

describe('Volume: lettura senza risposta', () => {
  it('a 30 secondi si interrompe, compare l\'errore con «Riprova» e «Riprova» rilegge', async () => {
    render(<ThemeModeProvider><AuthProvider><AfterProvider><Volume /></AfterProvider></AuthProvider></ThemeModeProvider>);
    await advance(0);

    await advance(29);
    expect(screen.queryByText('Impossibile caricare i dati della settimana.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();

    await advance(1);
    expect(dashboardCalls[0].aborted).toBe(true);
    expect(screen.getByText('Impossibile caricare i dati della settimana.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(dashboardCalls).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Questa settimana' })).toBeTruthy();
    expect(screen.queryByText('Impossibile caricare i dati della settimana.')).toBeNull();
  });
});
