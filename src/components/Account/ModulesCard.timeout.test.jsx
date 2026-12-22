// Card «Moduli»: la lettura dei gruppi (groups/list.php, in GET) che non riceve risposta si interrompe a 30 secondi; prima niente avviso,
// poi l'avviso senza numero (intercettatore vero di AuthProvider, fetch finto sotto, timer finti).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ModulesCard from './ModulesCard';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json } from '../../test/dom';
import { hang, AfterProvider, advance } from '../../test/hangingFetch';

const original = window.fetch;
const UNREAD = 'Non sono riuscito a leggere i tuoi gruppi. Se sei in un gruppo, ci resti e gli altri membri continuano a vedere ciò che hai scelto di mostrare.';
const MODULES = { body: true, recovery: true, levels: true, groups: false, ai: true };

let reads; // i signal di ogni lettura di list.php
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('themeMode', 'light');
  localStorage.setItem('isLoggedIn', 'true');
  reads = [];
  window.fetch = vi.fn((url, init) => {
    if (String(url).includes('groups/list.php')) {
      reads.push(init?.signal);
      return hang(init?.signal);
    }
    return Promise.resolve(json({ success: true, id: 1, modules: MODULES }));
  });
});
afterEach(() => {
  // Prima lo smontaggio: AuthProvider rimette la fetch che aveva trovato, poi qui torna quella vera
  cleanup();
  vi.useRealTimers();
  window.fetch = original;
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Moduli: lettura dei gruppi senza risposta', () => {
  it('niente avviso prima dei 30 secondi; a 30 secondi l\'avviso senza numero, con i due collegamenti', async () => {
    render(<MemoryRouter><ThemeModeProvider><AuthProvider><AfterProvider><ModulesCard notify={() => {}} /></AfterProvider></AuthProvider></ThemeModeProvider></MemoryRouter>);
    await advance(0);
    expect(reads).toHaveLength(1);

    await advance(29);
    expect(screen.queryByText(UNREAD)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Cosa mostro' })).toBeNull();

    await advance(1);
    expect(reads[0].aborted).toBe(true);
    expect(screen.getByText(UNREAD)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cosa mostro' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Esci dai gruppi' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();
  });
});
