// Conferma dell'eliminazione di un allenamento: la X «Chiudi» in testata vale «Annulla», i pulsanti in fondo restano.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
