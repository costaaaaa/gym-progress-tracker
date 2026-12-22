// Volume (Progressi): la lettura che non riceve risposta si interrompe a 30 secondi, compare l'errore della pagina con «Riprova»
// e «Riprova» fa ripartire la lettura (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import Volume from './Volume';
import { AuthProvider } from '../context/AuthContext';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json } from '../test/dom';
import { hang, AfterProvider, advance } from '../test/hangingFetch';
import { emptyWeek } from '../test/weeklyStats';

const original = window.fetch;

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
  // Prima lo smontaggio: AuthProvider rimette la fetch che aveva trovato, poi qui torna quella vera
  cleanup();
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
    expect(dashboardCalls[0]?.aborted).toBe(true);
    expect(screen.getByText('Impossibile caricare i dati della settimana.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(dashboardCalls).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Questa settimana' })).toBeTruthy();
    expect(screen.queryByText('Impossibile caricare i dati della settimana.')).toBeNull();
  });
});
