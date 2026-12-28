// Schede: la lettura che non riceve risposta si interrompe a 30 secondi e le pagine (elenco e scheda) dicono il testo del server
// con «Riprova»; prima dei 30 secondi c'è l'indicatore (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import Plans from '../Plans';
import PlanPage from './PlanPage';
import { json } from '../../test/dom';
import { hang, AfterProvider, advance } from '../../test/hangingFetch';

const original = window.fetch;
const SERVER = 'Il server non risponde. Riprova tra poco.';
const plan = { id: 1, name: 'Scheda 1', description: '', is_active: 1, days: [{ id: 11, name: 'Giorno A', exercises: [] }], read_only: false, read_only_reason: null };

let reads; // i signal di ogni lettura di read_plans.php
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('themeMode', 'light');
  reads = [];
  window.fetch = vi.fn((url, init) => {
    if (!String(url).includes('read_plans.php')) return Promise.resolve(json({}));
    reads.push(init.signal);
    return reads.length === 1 ? hang(init.signal) : Promise.resolve(json({ records: [plan] }));
  });
});
afterEach(() => {
  // Prima lo smontaggio: AuthProvider rimette la fetch che aveva trovato, poi qui torna quella vera
  cleanup();
  vi.useRealTimers();
  window.fetch = original;
  vi.restoreAllMocks();
});

const mount = (element, path) => render(
  <ThemeModeProvider><AuthProvider><AfterProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/schede" element={element} />
        <Route path="/schede/:id" element={element} />
      </Routes>
    </MemoryRouter>
  </AfterProvider></AuthProvider></ThemeModeProvider>,
);

describe('Schede: lettura senza risposta', () => {
  it('elenco: indicatore fino a 30 secondi, poi l\'errore del server con «Riprova», che rilegge', async () => {
    mount(<Plans />, '/schede');
    await advance(29);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();

    await advance(1);
    expect(reads[0].aborted).toBe(true);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Nuova scheda' }).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(reads).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Scheda 1/ })).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();
  });

  it('pagina di una scheda: indicatore fino a 30 secondi, poi l\'errore del server con «Riprova», che rilegge', async () => {
    mount(<PlanPage />, '/schede/1');
    await advance(29);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(SERVER)).toBeNull();

    await advance(1);
    expect(reads[0].aborted).toBe(true);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
    expect(reads).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheda 1');
    expect(screen.queryByText(SERVER)).toBeNull();
  });
});

describe('Schede: «Rendi attiva» con la lettura dell\'obiettivo senza risposta', () => {
  const other = { ...plan, id: 2, name: 'Scheda 2', is_active: 0 };
  let userReads; // i signal delle letture dell'utente fatte dopo la prima (quella dell'accesso)
  let activations;
  beforeEach(() => {
    userReads = [];
    activations = 0;
    let first = true;
    window.fetch = vi.fn((url, init) => {
      const href = String(url);
      if (href.includes('read_plans.php')) return Promise.resolve(json({ records: [other, plan] }));
      if (href.includes('activate_plan.php')) { activations += 1; return Promise.resolve(json({ success: true })); }
      if (href.includes('user/read.php')) {
        if (first) { first = false; return Promise.resolve(json({})); }
        userReads.push(init.signal);
        return hang(init.signal);
      }
      return Promise.resolve(json({}));
    });
  });

  it('la lettura è una GET con il tempo massimo di 30 secondi: allo scadere la scheda si attiva come sempre, senza finestra', async () => {
    mount(<PlanPage />, '/schede/2');
    await advance(0);
    fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
    await advance(29);
    expect(userReads).toHaveLength(1);
    expect(userReads[0].aborted).toBe(false);
    expect(activations).toBe(0);

    await advance(1);
    expect(userReads[0].aborted).toBe(true);
    expect(activations).toBe(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
