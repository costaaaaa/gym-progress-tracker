// Finestra di scelta dell'esercizio: «Crea» quando la richiesta di creazione non arriva (rete assente) o è rifiutata dal server.
// La creazione non ha il tempo massimo di 30 secondi: un tempo scaduto qui non può capitare (api/exercises.js).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ExerciseDialog from './ExerciseDialog';
import { json } from '../test/dom';

const NETWORK = 'Connessione non riuscita. Riprova.';
const RECORDS = [{ id: 2, name: 'Panca Piana', muscle_group: 'petto', equipment: 'bilanciere' }];

afterEach(() => { vi.unstubAllGlobals(); });

describe('ExerciseDialog: «Crea» senza risposta', () => {
  const create = async (answer) => {
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (String(url).includes('exercise/read_all.php')) return Promise.resolve(json({ records: RECORDS }));
      if (String(url).includes('exercise/similar.php')) return Promise.resolve(json({ success: true, records: [] }));
      return answer();
    }));
    render(<ExerciseDialog open onClose={() => {}} onAdd={() => {}} dayIndex={0} />);
    await act(async () => {});
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /^Gruppo muscolare/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Petto' }));
    await act(async () => {});
    fireEvent.change(screen.getByPlaceholderText(/Nuovo esercizio/), { target: { value: 'Panca Nuova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crea' }));
    await act(async () => {});
  };

  it('rete assente: il testo di rete', async () => {
    await create(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(screen.getByText(NETWORK)).toBeTruthy();
  });

  it('un rifiuto del server con messaggio: quel messaggio', async () => {
    await create(() => Promise.resolve(json({ success: false, code: 'invalid', message: 'Nome troppo corto' }, 400)));
    expect(screen.getByText('Nome troppo corto')).toBeTruthy();
  });
});
