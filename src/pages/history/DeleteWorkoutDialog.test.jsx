// Conferma dell'eliminazione di un allenamento: la X «Chiudi» in testata vale «Annulla», i pulsanti in fondo restano.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXActsLikeCancel } from '../../test/closeX';
import DeleteWorkoutDialog from './DeleteWorkoutDialog';

const show = (props = {}) => render(
  <ThemeModeProvider>
    <DeleteWorkoutDialog workout={{ id: 1 }} onClose={() => {}} onConfirm={() => {}} previewDelete={() => Promise.resolve(null)} showLevels={false} weightUnit="kg" {...props} />
  </ThemeModeProvider>,
);

describe('DeleteWorkoutDialog', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Elimina» restano in fondo', () => {
    show();
    expectXInHeader(screen.getByRole('dialog'), ['Annulla', 'Elimina']);
  });

  it('la X chiude come «Annulla» e non elimina', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    show({ onClose, onConfirm });
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Annulla', onClose);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  // La X deve passare dal gestore che azzera l'anteprima, non da `onClose` grezzo: chiusa la finestra, quella del secondo allenamento
  // (ancora in caricamento) non mostra gli XP del primo. `onClose` finto non toglie `workout`, quindi la finestra resta montata.
  it('chiusa con la X, la finestra riaperta per un altro allenamento non mostra gli XP del primo', async () => {
    const onClose = vi.fn();
    const anteprima = (props) => (
      <ThemeModeProvider>
        <DeleteWorkoutDialog onClose={onClose} onConfirm={() => {}} showLevels weightUnit="kg" {...props} />
      </ThemeModeProvider>
    );
    const view = render(anteprima({
      workout: { id: 1 }, previewDelete: () => Promise.resolve({ success: true, xp_removed: 50, streak_before: 3, streak_after: 3 }),
    }));
    expect(await screen.findByText('Perderai 50 XP.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    view.rerender(anteprima({ workout: { id: 2 }, previewDelete: () => new Promise(() => {}) }));
    expect(screen.queryByText('Perderai 50 XP.')).toBeNull();
  });
});

// Anteprima chiesta e non arrivata: `previewDelete` risolve `null` se la richiesta cade o la risposta non è riuscita, oppure una
// risposta senza `success`. Con Livelli attivo una riga lo dice; la conferma resta attiva.
describe('anteprima non arrivata', () => {
  const FAILED = 'Non è stato possibile calcolare l\'effetto su XP e streak.';
  const finestra = (props) => (
    <ThemeModeProvider>
      <DeleteWorkoutDialog workout={{ id: 1 }} onClose={() => {}} onConfirm={() => {}} showLevels weightUnit="kg" {...props} />
    </ThemeModeProvider>
  );
  // `previewDelete` che si risolve a comando: `answer(valore)` lo risolve
  const trattenuta = () => {
    let answer;
    const previewDelete = vi.fn(() => new Promise((resolve) => { answer = resolve; }));
    return { previewDelete, answer: (value) => act(async () => { answer(value); }) };
  };

  it.each([
    ['richiesta caduta o risposta non riuscita (null)', null],
    ['risposta senza success', { message: 'Errore' }],
    ['risposta con success falso', { success: false }],
  ])('%s: la riga del fallimento, con Livelli attivo', async (_name, reply) => {
    render(finestra({ previewDelete: () => Promise.resolve(reply) }));
    expect(await screen.findByText(FAILED)).toBeTruthy();
  });

  it('con Livelli spento nessuna riga', async () => {
    const previewDelete = vi.fn(() => Promise.resolve(null));
    render(finestra({ previewDelete, showLevels: false }));
    await waitFor(() => expect(previewDelete).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('finché l\'anteprima è in arrivo nessuna riga; arrivata riuscita non c\'è la riga del fallimento', async () => {
    const { previewDelete, answer } = trattenuta();
    render(finestra({ previewDelete }));
    await act(async () => {});
    expect(previewDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(FAILED)).toBeNull();
    await answer({ success: true, xp_removed: 50, streak_before: 3, streak_after: 3 });
    expect(screen.getByText('Perderai 50 XP.')).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('la conferma resta attiva e funziona', async () => {
    const onConfirm = vi.fn();
    render(finestra({ previewDelete: () => Promise.resolve(null), onConfirm }));
    await screen.findByText(FAILED);
    const conferma = screen.getByRole('button', { name: 'Elimina' });
    expect(conferma.disabled).toBe(false);
    fireEvent.click(conferma);
    expect(onConfirm).toHaveBeenCalledWith({ id: 1 });
  });

  it('cambiato l\'allenamento dopo un fallimento la riga non c\'è finché non arriva l\'esito nuovo', async () => {
    const view = render(finestra({ workout: { id: 1 }, previewDelete: () => Promise.resolve(null) }));
    await screen.findByText(FAILED);
    const { previewDelete, answer } = trattenuta();
    view.rerender(finestra({ workout: { id: 2 }, previewDelete }));
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
    await answer(null);
    expect(screen.getByText(FAILED)).toBeTruthy();
  });

  it('chiusa con la X dopo un fallimento, riaperta per un altro allenamento: la riga non c\'è finché non arriva l\'esito nuovo', async () => {
    const view = render(finestra({ workout: { id: 1 }, previewDelete: () => Promise.resolve(null) }));
    await screen.findByText(FAILED);
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    const { previewDelete, answer } = trattenuta();
    view.rerender(finestra({ workout: { id: 2 }, previewDelete }));
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
    await answer(null);
    expect(screen.getByText(FAILED)).toBeTruthy();
  });

  it('la risposta fallita del primo allenamento, arrivata dopo che la finestra è passata al secondo, non accende la riga', async () => {
    const primo = trattenuta();
    const view = render(finestra({ workout: { id: 1 }, previewDelete: primo.previewDelete }));
    await act(async () => {});
    const secondo = trattenuta();
    view.rerender(finestra({ workout: { id: 2 }, previewDelete: secondo.previewDelete }));
    await act(async () => {});
    await primo.answer(null);
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

