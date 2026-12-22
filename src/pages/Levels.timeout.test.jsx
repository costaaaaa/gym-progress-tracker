// Livelli: la lettura del profilo che non riceve risposta si interrompe a 30 secondi, compare l'errore con «Riprova» e «Riprova»
// fa ripartire la lettura (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Levels from './Levels';
import { AuthProvider } from '../context/AuthContext';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json } from '../test/dom';
import { hang, AfterProvider, advance } from '../test/hangingFetch';

const original = window.fetch;
const SERVER = 'Il server non risponde. Riprova tra poco.';
const profile = {
  success: true, level: 7, total_xp: 3140, xp_into_level: 340, xp_for_next_level: 600,
  lifetime_volume_kg: 184250, total_sessions: 58, longest_streak: 5, exercises: [], achievements: [],
};

let reads; // i signal di ogni lettura di profile.php
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('themeMode', 'light');
  localStorage.setItem('isLoggedIn', 'true');
  reads = [];
  window.fetch = vi.fn((url, init) => {
    if (!String(url).includes('gamification/profile.php')) return Promise.resolve(json({ success: true }));
    reads.push(init?.signal);
    return reads.length === 1 ? hang(init?.signal) : Promise.resolve(json(profile));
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

describe('Livelli: lettura senza risposta', () => {
  it('rotella fino a 30 secondi, poi il testo del server con «Riprova», che rilegge', async () => {
    render(<ThemeModeProvider><MemoryRouter><AuthProvider><AfterProvider><Levels /></AfterProvider></AuthProvider></MemoryRouter></ThemeModeProvider>);
    await advance(0);
    expect(reads).toHaveLength(1);

    await advance(29);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();

    await advance(1);
    expect(reads[0].aborted).toBe(true);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByText('Profilo non disponibile.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(reads).toHaveLength(2);
    expect(screen.getByText('Livello 7')).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();
  });
});
