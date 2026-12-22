// Card «Gruppi e visibilità»: la lettura dell'elenco che non riceve risposta si interrompe a 30 secondi, compare l'errore con «Riprova»
// e «Riprova» fa ripartire la lettura (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GroupsVisibilityCard from './GroupsVisibilityCard';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json } from '../../test/dom';
import { hang, AfterProvider, advance } from '../../test/hangingFetch';

const original = window.fetch;
const SERVER = 'Il server non risponde. Riprova tra poco.';

let reads; // i signal di ogni lettura di list.php
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('themeMode', 'light');
  localStorage.setItem('isLoggedIn', 'true');
  reads = [];
  window.fetch = vi.fn((url, init) => {
    if (!String(url).includes('groups/list.php')) return Promise.resolve(json({ success: true }));
    reads.push(init?.signal);
    return reads.length === 1 ? hang(init?.signal) : Promise.resolve(json({ success: true, groups: [{ id: 7, name: 'Palestra Rossi', my_role: 'member' }] }));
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

describe('Gruppi e visibilità: lettura senza risposta', () => {
  it('dopo 30 secondi il testo del server con «Riprova», non «Non sei in nessun gruppo»; «Riprova» rilegge', async () => {
    render(<MemoryRouter><ThemeModeProvider><AuthProvider><AfterProvider><GroupsVisibilityCard notify={() => {}} /></AfterProvider></AuthProvider></ThemeModeProvider></MemoryRouter>);
    await advance(0);
    expect(reads).toHaveLength(1);

    await advance(29);
    expect(screen.queryByText(SERVER)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();
    expect(screen.queryByText(/Non sei in nessun gruppo/)).toBeNull();

    await advance(1);
    expect(reads[0].aborted).toBe(true);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByText(/Non sei in nessun gruppo/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(reads).toHaveLength(2);
    expect(screen.getByText('Palestra Rossi')).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();
  });
});
