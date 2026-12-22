// Finestra di scelta dell'esercizio: la lettura dell'elenco che non riceve risposta si interrompe a 30 secondi, compare l'errore con
// «Riprova» e «Riprova» fa ripartire la lettura (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExerciseDialog from './ExerciseDialog';
import { AuthProvider } from '../context/AuthContext';
import { json } from '../test/dom';
import { hang, AfterProvider, advance } from '../test/hangingFetch';

const original = window.fetch;
const SERVER = 'Il server non risponde. Riprova tra poco.';
const RECORDS = [{ id: 2, name: 'Panca Piana', muscle_group: 'petto', equipment: 'bilanciere' }];

let reads; // i signal di ogni lettura di read_all.php
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('isLoggedIn', 'true');
  reads = [];
  window.fetch = vi.fn((url, init) => {
    if (!String(url).includes('exercise/read_all.php')) return Promise.resolve(json({ success: true, records: [] }));
    reads.push(init?.signal);
    return reads.length === 1 ? hang(init?.signal) : Promise.resolve(json({ records: RECORDS }));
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

describe('ExerciseDialog: lettura senza risposta', () => {
  it('l\'indicatore fino a 30 secondi, poi il testo del server con «Riprova», che rilegge', async () => {
    render(<MemoryRouter><AuthProvider><AfterProvider><ExerciseDialog open onClose={() => {}} onAdd={() => {}} dayIndex={0} /></AfterProvider></AuthProvider></MemoryRouter>);
    await advance(0);
    expect(reads).toHaveLength(1);

    await advance(29);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();

    await advance(1);
    expect(reads[0].aborted).toBe(true);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('combobox', { name: /^Gruppo muscolare/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crea' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(reads).toHaveLength(2);
    expect(screen.queryByText(SERVER)).toBeNull();
    expect(screen.getByRole('combobox', { name: /^Gruppo muscolare/ })).toBeTruthy();
  });
});
